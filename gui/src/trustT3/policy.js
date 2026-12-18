// Trusted boundary: verifier callbacks MUST authenticate canonical event contents,
// resolve identity/group from an independent registry and attest recovery authorization.
// This module is synchronous and in-memory; no persistence or cryptographic PKI included.
import {configT3,createDirectT3,stepDirectT3,summarizeDirectT3,robustReputationT3,createDetectorT3,stepDetectorT3} from "./core.js";
import {qualificationConfig,createQualification,stepQualification} from "./qualification.js";
import {sequentialConfig,createSequential,stepSequential} from "./sequential.js";
import {contextConfigT3,createContextDetectorT3,stepContextDetectorT3,diagnoseContextT3,createContextEDetectorT3,stepContextEDetectorT3} from "./context.js";
import {boundedMeanT3,boundedMeanProfilesT3,diagnoseBoundedContextT3} from "./boundedMean.js";
import {sparseMeanT3} from "./sparseMean.js";
import {stepAvailabilityT3} from "./availability.js";
import {localRosterT3} from "./localRoster.js";
import {rollingConfigT3,createRollingT3,stepRollingT3} from "./rollingQualification.js";
import {adaptiveRosterConfigT3,selectAdaptiveRosterT3,updateAdaptiveDeliveryT3,T3_ADAPTIVE_ROSTER_VERSION} from "./adaptiveRoster.js";
export const T3_POLICY_VERSION="t3-policy-0.13.0";
export const T3_RESEARCH_ARMS=Object.freeze(["baseline","without_cusum","without_fast_history","without_certificate"]);
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
const key=(...x)=>JSON.stringify(x);
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.ceil((s.length-1)/2)])/2};
export function createT3Policy(options){return makePolicy(options,"baseline");}
// Deliberate counterfactuals for simulation only. Never use to authorize real decisions.
export function createResearchT3Policy(options,arm){
  ok(T3_RESEARCH_ARMS.includes(arm),"unknown research arm");return makePolicy(options,arm);
}
function makePolicy({agents,contexts,model={},policy={},verifyEvidence,verifyRecovery,verifyContext},researchArm){
  ok(Array.isArray(agents)&&agents.length>0&&agents.every(id)&&new Set(agents).size===agents.length,"invalid agents");
  ok(Array.isArray(contexts)&&contexts.length>0&&contexts.every(id)&&new Set(contexts).size===contexts.length,"invalid contexts");
  ok(typeof verifyEvidence==="function"&&typeof verifyRecovery==="function","trusted verifiers required");
  const full=configT3({...model,agents:agents.length,contexts:contexts.length,detectors:1});
  const scheduled=policy.qualificationMode==="scheduled",sequential=policy.qualificationMode==="sequential";
  ok(policy.qualificationMode===undefined||["legacy","scheduled","sequential"].includes(policy.qualificationMode),"invalid qualification mode");
  const c=configT3({...full,systemRisk:scheduled||sequential?full.systemRisk/2:full.systemRisk});
  const local=policy.contextObserverRoster!==undefined,adaptive=policy.contextAdaptiveRoster!==undefined;
  ok(!adaptive||!local&&researchArm==="baseline"&&policy.contextStatistic==="sparseMean"&&policy.detectorMode==="contextual"&&sequential&&full.maxDrift===0,"adaptive roster requires sparse sequential context policy; running-mean scope only");
  const adaptiveDesign=adaptive?adaptiveRosterConfigT3(agents,policy.contextAdaptiveRoster,policy.badBound??1):null;
  ok(!adaptive||policy.contextExpectedGroups===adaptiveDesign.size,"adaptive roster size mismatch");
  const variable=adaptive&&adaptiveDesign.sizes.length>1,rolling=policy.qualificationRollingWindow!==undefined;
  ok(!rolling||adaptive,"rolling qualification is adaptive research only");
  const guarded=policy.qualificationRestartDeliveryFloor!==undefined;
  ok(!guarded||adaptive&&!rolling&&policy.qualificationRestartAfterGood===true&&unit(policy.qualificationRestartDeliveryFloor),"delivery guard requires adaptive deferred restart");
  ok(!local||policy.contextStatistic==="sparseMean"&&policy.detectorMode==="contextual"&&sequential,"local roster requires sparse sequential context policy");
  const roster=local?localRosterT3(agents,policy.contextObserverRoster,{groups:policy.contextExpectedGroups,badBound:policy.badBound??1}):null;
  const rosterSets=local?new Map(Object.entries(roster).map(([k,v])=>[k,new Set(v)])):null;
  const observerLists=local?roster:Object.fromEntries(agents.map(target=>[target,agents.filter(x=>x!==target)]));
  const observers=target=>observerLists[target];
  const p=Object.freeze({admitLower:.6,retainLower:.5,minMass:20,minEss:30,fastFloor:.5,
    badBound:1,weightRatio:2,recoveryTicks:5,maxEventsPerTick:10000,...policy,
    ...(local?{contextObserverRoster:roster}:{}),
    ...(adaptive?{contextAdaptiveRoster:Object.freeze({size:adaptiveDesign.size,memory:adaptiveDesign.memory,...(variable?{sizes:adaptiveDesign.sizes}:{})})}:{}),
    ...(policy.contextProfiles&&Object.getPrototypeOf(policy.contextProfiles)===Object.prototype?{contextProfiles:Object.freeze({...policy.contextProfiles})}:{}),
    ...(policy.contextProfileSets&&Object.getPrototypeOf(policy.contextProfileSets)===Object.prototype?{contextProfileSets:Object.freeze(Object.fromEntries(Object.entries(policy.contextProfileSets).map(([k,v])=>[k,Array.isArray(v)?Object.freeze([...v]):v])))}:{})});
  ok([p.admitLower,p.retainLower,p.fastFloor].every(unit)&&p.retainLower<=p.admitLower,"invalid thresholds");
  ok([p.minMass,p.minEss].every(x=>Number.isFinite(x)&&x>0)&&[p.badBound,p.recoveryTicks,p.maxEventsPerTick].every(nat)&&p.recoveryTicks>0&&p.maxEventsPerTick>0&&Number.isFinite(p.weightRatio)&&p.weightRatio>=1,"invalid policy");
  const qc=scheduled?qualificationConfig({window:policy.qualificationWindow??40,stride:policy.qualificationStride??40,horizon:c.horizon,agents:c.agents,contexts:c.contexts,risk:full.systemRisk/2,maxDrift:c.maxDrift,fastFloor:p.fastFloor}):null;
  const sc=sequential?sequentialConfig({horizon:c.horizon,agents:c.agents,contexts:c.contexts,risk:full.systemRisk/2,maxEpisodes:policy.qualificationEpisodes??2,minSamples:policy.qualificationMinSamples??5,revocationPatience:policy.qualificationRevocationPatience??1,missingRevocationPatience:policy.qualificationMissingRevocationPatience??null,restartAfterGood:policy.qualificationRestartAfterGood??false,restartUnqualified:policy.qualificationRestartUnqualified??false,restartGoodTicks:policy.qualificationRestartGoodTicks??1,maxDrift:c.maxDrift,fastFloor:p.fastFloor,admitLower:p.admitLower,retainLower:p.retainLower}):null;
  const rc=rolling?rollingConfigT3(sc,policy.qualificationRollingWindow):null;
  const contextual=policy.detectorMode==="contextual";
  ok(policy.detectorMode===undefined||["fixed","contextual"].includes(policy.detectorMode),"invalid detector mode");
  ok(!contextual||typeof verifyContext==="function","trusted context verifier required");
  const eprocess=policy.contextDetectorMethod==="eprocess";
  ok(policy.contextDetectorMethod===undefined||contextual&&["cusum","eprocess"].includes(policy.contextDetectorMethod),"invalid context detector method");
  const sparse=policy.contextStatistic==="sparseMean";
  const bounded=policy.contextStatistic==="boundedMean"||sparse;
  ok(policy.contextStatistic===undefined||contextual&&["median","boundedMean","sparseMean"].includes(policy.contextStatistic),"invalid context statistic");
  ok(policy.contextProfileSets===undefined||bounded,"profile sets require bounded mean");
  const availabilityPatience=policy.contextAvailabilityPatience??3;
  ok(policy.contextAvailabilityPatience===undefined||sparse&&nat(availabilityPatience)&&availabilityPatience>0,"invalid availability diagnostic patience");
  const meanDesign=bounded?Object.freeze({groups:policy.contextExpectedGroups,badBound:p.badBound}):null;
  if(bounded&&!local&&!adaptive)ok(meanDesign.groups===agents.length-1,"bounded mean requires complete distinct observer groups per target");
  const sourceProfiles=contextual?(bounded?boundedMeanProfilesT3(policy.contextProfiles,meanDesign,policy.contextProfileSets):policy.contextProfiles):null;
  // Encode the predetermined size/profile product internally. The external
  // verifier receives only the declared context label, never this mapping.
  const profileKey=(m,z)=>JSON.stringify([m,z]);
  const detectorProfiles=variable?Object.fromEntries(adaptiveDesign.sizes.flatMap(m=>Object.entries(boundedMeanProfilesT3(policy.contextProfiles,{groups:m,badBound:p.badBound},policy.contextProfileSets)).map(([z,b])=>[profileKey(m,z),b]))):sourceProfiles;
  const dc=contextual?contextConfigT3(c,detectorProfiles):null;
  const targetBadBound=policy.contextTargetBadBound??p.badBound;
  ok(!contextual||nat(targetBadBound),"invalid target diagnostic bound");
  const A=[...agents],C=[...contexts],allowed=new Set(A),ctx=new Set(C);
  let tick=0,tracks=new Map(),states=new Map(),seen=new Set(),bindings=new Map(),recoverySeen=new Set();
  for(const z of C)for(const target of A){
    states.set(key(z,target),{status:"PROBATION",detector:dc?(eprocess?createContextEDetectorT3(dc):createContextDetectorT3(dc)):createDetectorT3(c),recoveryCount:0,qualification:rc?createRollingT3(rc):sc?createSequential(sc):qc?createQualification(qc):null});
    for(const observer of observers(target))tracks.set(key(z,target,observer),createDirectT3(c));
  }
  let deliveryHistory=new Map(),previousRosters=new Map();
  let advancing=false;
  function advance(events=[],authorizations=[],contextRecords=[]){
    ok(!advancing,"reentrant advance forbidden");
    advancing=true;
    try{return advanceInternal(events,authorizations,contextRecords);}finally{advancing=false;}
  }
  function advanceInternal(events,authorizations,contextRecords){
    ok(tick<c.horizon,"horizon exhausted");
    ok(Array.isArray(events)&&events.length<=p.maxEventsPerTick&&Array.isArray(authorizations)&&authorizations.length<=A.length*C.length,"invalid batch");
    const next=tick+1, localSeen=new Set(),localBindings=new Map(bindings),localRecovery=new Set(recoverySeen),rows=new Map(),groups=new Map(),auth=new Map();
    // Context assertions are verified before processing current observations.
    // Authenticity alone does not establish predictability or model validity.
    ok(Array.isArray(contextRecords)&&contextRecords.length<=C.length,"invalid context batch");
    const verifiedProfiles=new Map(),contextCounts=new Map();
    if(dc){
      for(const x of contextRecords)if(x&&ctx.has(x.context))contextCounts.set(x.context,(contextCounts.get(x.context)??0)+1);
      for(const x of contextRecords){
        if(!x||!ctx.has(x.context)||contextCounts.get(x.context)!==1||x.tick!==next||typeof x.profile!=="string"||!Object.hasOwn(variable?sourceProfiles:dc.profiles,x.profile))continue;
        const canonical=Object.freeze({tick:next,context:x.context,profile:x.profile});
        if(verifyContext(canonical,x.proof)===true)verifiedProfiles.set(x.context,x.profile);
      }
    }
    // Freeze selection before verifying or inspecting any current evidence.
    const selectedRosters=new Map(),selectedSets=new Map(),nextDelivery=new Map();
    if(adaptive)for(const z of C)for(const target of A){const sk=key(z,target),list=selectAdaptiveRosterT3(adaptiveDesign,target,deliveryHistory.get(sk)??new Map());selectedRosters.set(sk,list);selectedSets.set(sk,new Set(list));}
    const rejected={invalid:0,replay:0,duplicatePair:0,groupConflict:0};
    const verifiedRows=[],eventCounts=new Map();
    // Reject malformed/unverified inputs without altering the evidence state.
    for(const e of events){
      if(!e||!id(e.eventId)||e.tick!==next||!allowed.has(e.observer)||!allowed.has(e.target)||e.observer===e.target||!ctx.has(e.context)||!unit(e.q)||!unit(e.weight)||e.weight===0){rejected.invalid++;continue;}
      const canonical=Object.freeze({eventId:e.eventId,tick:e.tick,observer:e.observer,target:e.target,context:e.context,q:e.q,weight:e.weight});
      const v=verifyEvidence(canonical,e.proof);
      if(!v||v.verified!==true||!id(v.group)){rejected.invalid++;continue;}
      if((local&&(!rosterSets.get(e.target).has(e.observer)||v.group!==e.observer))||(adaptive&&v.group!==e.observer)){rejected.invalid++;continue;}
      verifiedRows.push({...canonical,group:v.group});
      eventCounts.set(e.eventId,(eventCounts.get(e.eventId)??0)+1);
    }
    const candidateGroups=new Map();
    for(const e of verifiedRows){if(seen.has(e.eventId)||eventCounts.get(e.eventId)>1)continue;
      if(!candidateGroups.has(e.observer))candidateGroups.set(e.observer,new Set());candidateGroups.get(e.observer).add(e.group);}
    for(const e of verifiedRows){
      if(seen.has(e.eventId)||eventCounts.get(e.eventId)>1){rejected.replay++;localSeen.add(e.eventId);continue;}
      localSeen.add(e.eventId);
      const old=localBindings.get(e.observer);
      if((old===undefined&&candidateGroups.get(e.observer).size!==1)||(old!==undefined&&old!==e.group)){rejected.groupConflict++;continue;}
      localBindings.set(e.observer,e.group);
      const k=key(e.context,e.target,e.observer);
      if(!rows.has(k))rows.set(k,[]);
      rows.get(k).push(e);
    }
    // Multiple distinct events for one ordered pair/tick are ambiguous: reject all.
    for(const [k,list] of rows){
      if(list.length!==1){rejected.duplicatePair+=list.length;rows.delete(k);continue;}
      const e=list[0],sk=key(e.context,e.target);
      if(adaptive){if(!nextDelivery.has(sk))nextDelivery.set(sk,new Set());nextDelivery.get(sk).add(e.observer);if(!selectedSets.get(sk).has(e.observer)){rows.delete(k);continue;}}
      const gk=key(e.context,e.target,e.group);
      if(!groups.has(gk))groups.set(gk,[]);
      groups.get(gk).push(e);
    }
    for(const a of authorizations){
      if(!a||!id(a.authorizationId)||a.tick!==next||!allowed.has(a.target)||!ctx.has(a.context)||localRecovery.has(a.authorizationId))continue;
      const canonical=Object.freeze({authorizationId:a.authorizationId,tick:a.tick,target:a.target,context:a.context});
      if(verifyRecovery(canonical,a.proof)!==true)continue;
      localRecovery.add(a.authorizationId);auth.set(key(a.context,a.target),true);
    }
    // Index accepted provenance groups by target, avoiding a full scan for each target.
    const targetGroups=new Map(),groupMasses=new Map();
    for(const [gk,list] of groups){
      const [z,target]=JSON.parse(gk),sk=key(z,target);
      if(!targetGroups.has(sk))targetGroups.set(sk,[]);
      targetGroups.get(sk).push(median(list.map(x=>x.q)));
      groupMasses.set(gk,list.reduce((s,x)=>s+x.weight,0));
    }
    const distinctRoster=local||adaptive||!sparse||new Set(localBindings.values()).size===localBindings.size;
    const nt=new Map(),ns=new Map(),results=[];
    for(const z of C)for(const target of A){
      const sk=key(z,target),old=states.get(sk),fresh=[],byGroup=new Map();
      for(const observer of observers(target)){
        const k=key(z,target,observer),e=rows.get(k)?.[0],group=localBindings.get(observer);
        // Group mass cap across identities, per target/context/tick.
        const groupMass=e?groupMasses.get(key(z,target,e.group)):0;
        const s=stepDirectT3(tracks.get(k),e?{verified:true,q:e.q,weight:e.weight/Math.max(1,groupMass)}:null,c);
        nt.set(k,s);
        if(e){if(!byGroup.has(group))byGroup.set(group,[]);byGroup.get(group).push(summarizeDirectT3(s,c));}
      }
      for(const [g,list] of byGroup){
        const med=k=>median(list.map(x=>x.channels[2][k]));
        const current=median(list.map(x=>x.mu));
        fresh.push({id:g,mu:med("mu"),current,lower:med("lower"),upper:med("upper"),weight:1,
          mass:med("mass"),neff:med("neff"),fast:median(list.map(x=>x.channels[0].empirical))});
      }
      const rep=robustReputationT3(fresh,{badBound:p.badBound,weightRatio:p.weightRatio});
      const quorum=rep.available;
      // Detector statistic is one equally weighted group median per tick.
      const rawQ=quorum?median(targetGroups.get(sk)):null;
      const profile=dc?(verifiedProfiles.get(z)??null):null;
      const selectedDesign=variable?{groups:selectedRosters.get(sk).length,badBound:p.badBound}:meanDesign;
      const detectorProfile=variable&&profile!==null?profileKey(selectedDesign.groups,profile):profile;
      const meanEvidence=sparse?sparseMeanT3(distinctRoster?(targetGroups.get(sk)??[]):[],selectedDesign):bounded?boundedMeanT3(targetGroups.get(sk)??[],selectedDesign):null;
      // Detector and admission have different estimands. Never lower the absolute gate.
      const q=sparse?(profile!==null&&distinctRoster&&quorum&&meanEvidence.quorum?meanEvidence.admissionLowerMedian:null):dc&&(profile===null||bounded&&!meanEvidence.available)?null:rawQ;
      // Under arbitrary value-dependent delivery, upper completion cannot
      // increase evidence of a downward change. Do not selectively skip
      // incomplete ticks; even an empty/colliding roster contributes one.
      const detectorQ=sparse?(profile===null?null:meanEvidence.detectorUpper):bounded?(profile!==null&&meanEvidence.available?meanEvidence.mean:null):q;
      let detector=dc?(eprocess?stepContextEDetectorT3(old.detector,detectorQ,detectorProfile,dc):stepContextDetectorT3(old.detector,detectorQ,detectorProfile,dc)):stepDetectorT3(old.detector,q,c),status=old.status,count=old.recoveryCount,reason="insufficient_evidence";
      const sufficient=quorum&&fresh.filter(g=>g.mass>=p.minMass&&g.neff>=p.minEss).length>2*p.badBound;
      // Recompute strict quorum from qualified groups, not all available groups.
      const qualified=fresh.filter(g=>g.mass>=p.minMass&&g.neff>=p.minEss);
      const strict=robustReputationT3(qualified,{badBound:p.badBound,weightRatio:p.weightRatio});
      const fast=quorum?median(fresh.map(g=>g.fast)):null;
      const currentScore=quorum?median(fresh.map(g=>g.current)):null;
      const deliveryFraction=adaptive?(nextDelivery.get(sk)?.size??0)/(A.length-1):null;
      const restartGate=!guarded||deliveryFraction>=p.qualificationRestartDeliveryFloor;
      const qualification=rc?stepRollingT3(old.qualification,q,rc):sc?stepSequential(old.qualification,q,sc,restartGate):qc?stepQualification(old.qualification,q,qc):null;
      const admissionLower=(qc||sc)?qualification.lower:(strict.available?strict.lower:0);
      // Scheduled qualification is a separate estimand; legacy pair bounds remain diagnostics.
      const admissionEvidence=(qc||sc)?quorum&&qualification.certificate!==null&&qualification.suspended!==true:sufficient&&strict.available;
      const fastOK=researchArm==="without_fast_history"||(fast!==null&&fast>=p.fastFloor);
      const certified=researchArm==="without_certificate"?quorum:admissionEvidence;
      const good=certified&&(researchArm==="without_certificate"||admissionLower>=p.admitLower)&&fastOK&&q!==null&&q>=p.fastFloor;
      const retain=certified&&(researchArm==="without_certificate"||admissionLower>=p.retainLower)&&fastOK&&q!==null&&q>=p.fastFloor;
      if(old.status==="QUARANTINED"){
        status="QUARANTINED";reason="latched";
        if(auth.has(sk)&&q!==null&&q>=p.fastFloor){status="RECOVERY";count=0;reason="authorized_recovery";}
      }else if(old.status==="RECOVERY"){
        // Original latch is retained; recovery cannot erase the statistical budget.
        // No readmission in this horizon: independent new risk allocation required.
        count=good?count+1:0;status="RECOVERY";reason=count>=p.recoveryTicks?"new_epoch_required":"recovery_observation";
        if(q!==null&&q<p.fastFloor){status="QUARANTINED";count=0;reason="recovery_failed";}
      }else if(detector.latched&&researchArm!=="without_cusum"){status="QUARANTINED";reason="cusum";}
      else if(old.status==="ADMITTED"&&retain){status="ADMITTED";reason="retained";}
      else if(good){status="ADMITTED";reason="strict_admission";}
      else {status="PROBATION";reason=quorum?"bounds_or_fast_gate":"no_quorum";}
      const availability=sparse?stepAvailabilityT3(old.availability,{groups:selectedDesign.groups,observed:fresh.length,badBound:p.badBound,contextVerified:profile!==null,distinctRoster,patience:availabilityPatience}):null;
      ns.set(sk,{status,detector,recoveryCount:count,qualification,...(sparse?{availability}: {})});
      const selected=adaptive?selectedRosters.get(sk):null,priorRoster=adaptive?previousRosters.get(sk):null;
      results.push({context:z,target,status,admissionInput:q,detectorInput:detectorQ,...(adaptive?{adaptiveRoster:{selected:[...selected],size:selected.length,deliveryFraction,restartGate,replacements:priorRoster?selected.filter(a=>!priorRoster.includes(a)).length:0,telemetryObserved:nextDelivery.get(sk)?.size??0,selectionTick:next-1,scope:"past verified delivery; selected-stream running mean"}}:{}),eligible:status==="ADMITTED",reason,...(dc?{rawQuality:rawQ,contextProfile:profile,contextVerified:profile!==null,detectorQuality:detectorQ,...(bounded?{meanEvidence}: {}),...(sparse?{admissionQuality:q,distinctRoster,availability,...(local?{rosterSize:meanDesign.groups}: {})}: {})}:{}),groups:fresh.length,qualifiedGroups:qualified.length,
        slowLower:strict.available?strict.lower:0,admissionLower,qualificationMode:rc?"rolling":sc?"sequential":qc?"scheduled":"legacy",qualificationEpisode:qualification?.episode??null,qualificationSuspended:qualification?.suspended??false,qualificationWaitingRestart:qualification?.waitingRestart??false,qualificationExhausted:qualification?.exhausted??false,qualificationCheckpoint:qualification?.checkpoint??false,fast,detector:{...detector,...(detector.logActive?{logActive:[...detector.logActive]}:{})},recoveryCount:count,
        score:currentScore,slowScore:rep.available?rep.mu:null,conditionalBounds:true,researchArm,authorizationGuarantee:adaptive?"research_only":researchArm==="baseline"?"conditional":"none"});
    }
    // Commit only after all verifier calls and calculations succeed.
    if(adaptive){const updated=new Map();for(const z of C)for(const target of A){const sk=key(z,target);updated.set(sk,updateAdaptiveDeliveryT3(adaptiveDesign,target,deliveryHistory.get(sk)??new Map(),nextDelivery.get(sk)??new Set()));}deliveryHistory=updated;previousRosters=selectedRosters;}
    tracks=nt;states=ns;for(const eventId of localSeen)seen.add(eventId);bindings=localBindings;recoverySeen=localRecovery;tick=next;
    if(dc){
      const diagnostics=C.map(z=>{
        const local=results.filter(r=>r.context===z);
        const d=diagnoseContextT3(local.map(r=>r.rawQuality),{targetBadBound,lowThreshold:p.fastFloor});
        return {context:z,profile:verifiedProfiles.get(z)??null,...d,targets:local.map(r=>r.target),...(bounded?{boundedMean:diagnoseBoundedContextT3(local.map(r=>r.meanEvidence),{targetBadBound,lowThreshold:p.fastFloor})}:{})};
      });
      return {tick,rejected,results,contextDiagnostics:diagnostics};
    }
    return {tick,rejected,results};
  }
  return Object.freeze({advance,get tick(){return tick;},model:c,policy:p,qualificationConfig:rc?Object.freeze({...rc.config,window:rc.window,mode:"rolling"}):sc??qc,totalRisk:full.systemRisk,researchArm,...(adaptive?{adaptivePassport:Object.freeze({version:variable||rolling||guarded?"t3-adaptive-roster-0.16.0":T3_ADAPTIVE_ROSTER_VERSION,totalRisk:full.systemRisk,groups:adaptiveDesign.size,...(variable?{sizes:adaptiveDesign.sizes}:{}),...(rolling?{qualificationWindow:rc.window}:{}),...(guarded?{restartDeliveryFloor:p.qualificationRestartDeliveryFloor,restartGoodTicks:sc.restartGoodTicks}:{}),badBound:p.badBound,memory:adaptiveDesign.memory,selection:variable?"past authenticated unique delivery; variable size; all peers telemetry":"past authenticated unique delivery; fixed size; all peers telemetry",estimand:rolling?"fixed suffix running conditional mean of selected lower-completed median; not instantaneous or roster-specific":"running conditional mean of selected lower-completed median; not instantaneous or roster-specific",operationalAuthorization:false})}:{}),...(dc?{contextConfig:dc}: {})});
}

// OPT-P2 research extension. Historical jointP2 remains unchanged unless opted in.
// Exact arbitrary physical subsets N<=6; common finite validation universe.
import {validateOptP2,physicalSource,observations,score,rowAt,paired,p2Front,queueCoverage,compoundTV,certificateCeilings} from "./optimizationP2.js";
import {fitOptimizationPartition,enumeratePartitions} from "./structureOptimization.js";
import {conditionalGraph,originalPartition} from "./groupDiscovery.js";
import {optimizationPolicyEvaluator,seedFor,tables} from "./extendedModel.js";
import {random} from "./kernel.js";
import {annuity} from "./structureEconomics.js";
import {rankPopulation} from "./partitionEvolution.js";
import {structureBounds,finiteObjectiveGap} from "./optimizationP0.js";
export const RESEARCH_SCHEMA="optimization-research-p2-1";
export const RESEARCH_DEFAULTS={optResearch:false,optResearchWork:16,optResearchLibrary:96,optResearchNear:.05,optResearchHorizon:1000,optResearchDiscount:1,optResearchLossValue:1,optResearchAgentRun:.001,optResearchGroupRun:.002,optResearchStaffRun:.01,optResearchSwitchFixed:1,optResearchSwitchAgent:1,optResearchSwitchPair:.1,optResearchSwitchStaff:1,optResearchBaselineStaff:1};
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),finite=Number.isFinite,real=(v,a,b)=>finite(v)&&v>=a&&v<=b,int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const label=p=>p.map(g=>g.map(i=>i+1).join(",")).join(" | "),key=p=>p.map(g=>g.join(",")).join("|"),canonical=p=>p.map(g=>g.slice().sort((a,b)=>a-b)).filter(g=>g.length).sort((a,b)=>a[0]-b[0]),sortRisk=(a,b)=>a.upperRisk-b.upperRisk||a.cost-b.cost||a.id.localeCompare(b.id);
export function subsetLibrary(N,minN,maxSize){
 if(!int(N,2,6)||!int(minN,2,N)||!int(maxSize,1,N))throw Error("OPT-P2: точное множество подмножеств — 2–6 физических агентов");
 const out=[];
 for(let mask=1;mask<(1<<N);mask++){
  const ids=seq(N).filter(i=>mask&(1<<i)),n=ids.length;if(n<minN)continue;
  for(const p of enumeratePartitions(n,Math.min(n,maxSize))){
   const partition=p.map(g=>g.map(i=>ids[i]));
   out.push({id:key(partition),p:partition,agents:n,groups:partition.length,prefix:ids.every((v,i)=>v===i)});
  }
 }
 return out;
}
// For larger systems use a prespecified bounded library, not a purported
// exhaustive reference. The random generator never sees any data blocks.
export function researchLibrary(c){
 const N=sum(c.groups);
 if(N<=6)return {full:true,rows:subsetLibrary(N,c.optP2MinAgents,c.structMax)};
 const rng=random(seedFor(c.seed,699999)),archive=new Map(),add=p=>{p=canonical(p);const id=key(p),ids=p.flat().sort((a,b)=>a-b);if(p.length&&p.every(g=>g.length<=c.structMax)&&ids.length>=c.optP2MinAgents&&new Set(ids).size===ids.length&&!archive.has(id)&&archive.size<c.optResearchLibrary)archive.set(id,{id,p,agents:ids.length,groups:p.length,prefix:ids.every((v,i)=>v===i)});};
 add(originalPartition(c.groups));
 for(let n=c.optP2MinAgents;n<=N;n++){
  add(seq(n).map(i=>[i]));
  add(originalPartition(c.groups).map(g=>g.filter(i=>i<n)));
 }
 for(let t=0;t<c.optResearchLibrary*100&&archive.size<c.optResearchLibrary;t++){
  const n=c.optP2MinAgents+(t%(N-c.optP2MinAgents+1)),ids=seq(N);
  if(t%3!==0)for(let i=N-1;i>0;i--){const j=Math.floor(rng()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
  const p=[];for(const id of ids.slice(0,n)){const pool=p.filter(g=>g.length<c.structMax),j=Math.floor(rng()*(pool.length+1));if(j===pool.length)p.push([id]);else pool[j].push(id);}add(p);
 }
 return {full:false,rows:[...archive.values()]};
}
export function validateResearch(raw){
 const c=validateOptP2({...RESEARCH_DEFAULTS,...raw}),N=sum(c.groups);
 if(typeof c.optResearch!=="boolean")throw Error("OPT-P2: флаг расширенного исследования");
 if(!c.optResearch)return c;
 if(!int(c.optResearchLibrary,32,256)||!int(c.optResearchWork,1,128)||!real(c.optResearchNear,0,1)||!int(c.optResearchHorizon,1,20000)||!real(c.optResearchDiscount,.9,1)||!real(c.optResearchLossValue,1e-8,1e6)||!int(c.optResearchBaselineStaff,1,20))throw Error("OPT-P2: неверные параметры протокола");
 for(const k of ["optResearchAgentRun","optResearchGroupRun","optResearchStaffRun","optResearchSwitchFixed","optResearchSwitchAgent","optResearchSwitchPair","optResearchSwitchStaff"])if(!real(c[k],0,1e6))throw Error("OPT-P2: "+k);
 if(c.optP2Queue&&!int(c.optResearchBaselineStaff,c.optP2StaffMin,c.optP2StaffMax))throw Error("OPT-P2: базовый штат вне планового диапазона");
 const P=researchLibrary(c).rows.length,K=P*c.optMethods.length,S=c.optP2Queue?c.optP2StaffMax-c.optP2StaffMin+1:1;
 if(c.optResearchWork>P||K*S>6000||3*K*c.structBlock*N*c.structReps>6e7||3*c.optResearchWork*c.structBlock*N*c.structReps>1e7)throw Error("OPT-P2: превышен бюджет или число оцениваемых проектов меньше квоты");
 return c;
}
export function researchPreflight(raw){
 const c=validateResearch({...raw,optResearch:true}),lib=researchLibrary(c),K=3*lib.rows.length*c.optMethods.length,alpha=c.alpha/(2*c.structReps),n=c.structBlock,L=Math.max(c.b,c.f,c.d,c.c),eps=c.optTV,log=Math.log(4*K/alpha),need=(margin,vacuous)=>vacuous?1:margin>0?Math.ceil(log/(2*margin*margin)):null;
 const fn=need(c.optFNMax-eps,c.optFNMax>=1),fp=need(c.optFPMax-eps,c.optFPMax>=1),required=c.optP2Queue?Math.max(c.requiredCoverage,queueCoverage(c,c.optP2StaffMax)):c.requiredCoverage,coverage=need(1-required-eps,required===0),risk=need(c.riskLimit/L-eps,c.riskLimit>=L),total=[fn,fp,coverage,risk].some(v=>v===null)?null:Math.max(fn+fp,coverage,risk),minCost=c.agentCost*c.optP2MinAgents+c.groupCost*Math.ceil(c.optP2MinAgents/c.structMax)+(c.optP2Queue?c.optP2StaffMin*c.optP2StaffCost:0);
 return {partitions:lib.rows.length,fullUniverse:lib.full,K,alpha,n,necessaryClassN1:fn,necessaryClassN0:fp,necessaryTotal:total,requiredCoverage:required,minCost,insufficient:total===null||total>n||minCost>c.optCostMax+1e-12,scope:"optimistic_necessary_certificate_conditions_only"};
}
function membership(p,N){const a=Array(N).fill(-1);p.forEach((g,i)=>g.forEach(j=>a[j]=i));return a;}
export function reconstruction(a,b,N){
 const A=membership(a,N),B=membership(b,N);let added=0,removed=0,changedPairs=0,commonPairs=0;
 for(let i=0;i<N;i++){added+=+(A[i]<0&&B[i]>=0);removed+=+(A[i]>=0&&B[i]<0);for(let j=i+1;j<N;j++)if(A[i]>=0&&A[j]>=0&&B[i]>=0&&B[j]>=0){commonPairs++;changedPairs+=+((A[i]===A[j])!==(B[i]===B[j]));}}
 return {added,removed,changedPairs,commonPairs};
}
const distance=(a,b,N)=>{const d=reconstruction(a,b,N);return d.added+d.removed+d.changedPairs;};
function splitSource(c,seed,n,stress=false){const next=physicalSource(c,seed,stress);return seq(n).map(i=>next(i));}
const validClasses=rows=>[0,1].every(x=>rows.filter(r=>r.x===x).length>=2);
const strip=v=>v?Object.fromEntries(Object.entries(v).filter(([k])=>k!=="losses")):null;
function fitted(c,p,calibration,methods){
 const model=fitOptimizationPartition(c,p,calibration);if(!model)throw Error("OPT-P2: empty calibration class");
 const evalMethod=optimizationPolicyEvaluator(model.conf,model.T,model.counts,methods,model.M);
 return {model,act:m=>r=>evalMethod(m,observations(model,r))};
}
function discoveryObjective(c,p,train,check){
 const fit=fitted(c,p,train,[6]),v=score(c,fit.act(6),check);
 return [v.loss,1-v.coverage,c.agentCost*p.flat().length+c.groupCost*p.length];
}
export function equalWorkArchives(c,library,train,check,seed,evaluator=discoveryObjective){
 if(!validClasses(train)||!validClasses(check))return {status:"insufficient_discovery_classes",runs:[]};
 const N=sum(c.groups),Q=c.optResearchWork,graph=conditionalGraph(train.map(r=>({x:r.x,agents:[r.full]})),N),L=Math.max(c.b,c.f,c.d,c.c),C=Math.max(1,c.agentCost*N+c.groupCost*N),base=library.find(v=>v.id===key(originalPartition(c.groups))),rng=random(seed);
 // Graph priority includes empirical discrimination and pairwise CMI from
 // discovery training only; it is a proposal heuristic, not a certificate.
 const discr=seq(N).map(i=>{const a=[0,1].map(x=>{const r=train.filter(v=>v.x===x);return sum(r.map(v=>v.full[i]))/r.length;});return Math.abs(a[1]-a[0]);});
 const graphRank=v=>{const m=membership(v.p,N),ids=v.p.flat(),pairs=graph.edges.filter(e=>m[e.i]>=0&&m[e.j]>=0),between=sum(pairs.filter(e=>m[e.i]!==m[e.j]).map(e=>e.cmi))/Math.max(1,pairs.length);return between-sum(ids.map(i=>discr[i]))/ids.length;};
 const ranked=library.map(v=>({...v,rank:graphRank(v)})).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)),by=new Map(library.map(v=>[v.id,v]));
 const runs=[];
 for(const algorithm of ["graph_rank","local_walk","evolutionary"]){
  const archive=new Map(),remaining=new Set(library.map(v=>v.id)),history=[],scalar=v=>v.values[0]/L+v.values[1]+v.values[2]/C;
  let proposals=0;
  for(let t=0;t<Q;t++){
   let candidate;
   if(t===0)candidate=base;
   else if(algorithm==="graph_rank")candidate=ranked.find(v=>remaining.has(v.id));
   else if(algorithm==="local_walk"){
    const current=[...archive.values()].sort((a,b)=>scalar(a)-scalar(b)||a.key.localeCompare(b.key))[0];
    candidate=[...remaining].map(id=>by.get(id)).map(v=>({v,d:distance(current.p,v.p,N)})).sort((a,b)=>a.d-b.d||a.v.id.localeCompare(b.v.id))[0]?.v;
   }else{
    const population=rankPopulation([...archive.values()].map(v=>({...v}))).sort((a,b)=>a.rank-b.rank||(a.crowding===b.crowding?0:a.crowding>b.crowding?-1:1)||a.key.localeCompare(b.key));
    const pick=()=>{const a=Math.floor(rng()*population.length),b=Math.floor(rng()*population.length);return population[Math.min(a,b)];},a=pick(),b=pick();
    const available=[...remaining].map(id=>by.get(id));
    // Recombine two parent partitions using a common finite neighbourhood;
    // every fifth proposal is exploration. Not the historical NSGA-II.
    candidate=t%5===0?available[Math.floor(rng()*available.length)]:available.map(v=>({v,d:distance(a.p,v.p,N)+distance(b.p,v.p,N)})).sort((x,y)=>x.d-y.d||x.v.id.localeCompare(y.v.id))[0]?.v;
   }
   if(!candidate||!remaining.delete(candidate.id))throw Error("OPT-P2: invalid work proposal");
   proposals++;
   const values=evaluator(c,candidate.p,train,check);
   if(!Array.isArray(values)||values.length!==3||!values.every(finite))throw Error("OPT-P2: invalid discovery objective");
   archive.set(candidate.id,{p:candidate.p,key:candidate.id,values});
   history.push({step:t+1,id:candidate.id,best:Math.min(...[...archive.values()].map(v=>v.values[0]))});
  }
  runs.push({algorithm,ids:[...archive.keys()],discoveryFits:archive.size,discoveryPolicyScores:archive.size,discoveryRowsScored:archive.size*check.length,proposals,history,scope:"equal_actual_discovery_fit_and_M6_score_calls_not_equal_CPU"});
 }
 return {status:"complete",runs};
}
export function nearFront(rows,front,c,tolerance){
 if(!front.length)return [];
 const L=Math.max(c.b,c.f,c.d,c.c),C=Math.max(1,...rows.map(v=>v.cost).filter(finite)),vec=r=>[r.upperRisk/L,1-r.tight,r.cost/C,-r.robustRadius],fv=front.map(vec),ids=new Set(front.map(v=>v.id));
 return rows.filter(v=>v.status==="feasible").map(r=>{const q=vec(r),distance=Math.min(...fv.map(v=>Math.max(0,...q.map((z,i)=>z-v[i]))));return {id:r.id,distance,front:ids.has(r.id),method:r.method,agents:r.agents,staff:r.staff,upperRisk:r.upperRisk,tight:r.tight,cost:r.cost,robustRadius:r.robustRadius};}).filter(r=>r.distance<=tolerance+1e-12).sort((a,b)=>a.distance-b.distance||a.upperRisk-b.upperRisk||a.id.localeCompare(b.id));
}
export function economics(c,base,next,baseP,nextP,N){
 const d=reconstruction(baseP,nextP,N),a=baseP.flat().length,b=nextP.flat().length,baseStaff=base.staff??0,nextStaff=next.staff??0;
 const operation=(n,g,s)=>n*c.optResearchAgentRun+g*c.optResearchGroupRun+s*c.optResearchStaffRun;
 const operatingGain=operation(a,baseP.length,baseStaff)-operation(b,nextP.length,nextStaff);
 // Existing baseline capital is sunk; no credit for retired equipment.
 const incrementalCapital=d.added*c.agentCost+Math.max(0,nextP.length-baseP.length)*c.groupCost+Math.max(0,nextStaff-baseStaff)*c.optP2StaffCost;
 const change=d.added+d.removed+d.changedPairs+Math.abs(nextStaff-baseStaff)+Number(base.method!==next.method);
 const switchCharge=(change?c.optResearchSwitchFixed:0)+(d.added+d.removed)*c.optResearchSwitchAgent+d.changedPairs*c.optResearchSwitchPair+Math.abs(nextStaff-baseStaff)*c.optResearchSwitchStaff;
 const upfront=incrementalCapital+switchCharge,A=annuity(c.optResearchHorizon,c.optResearchDiscount).value;
 const upperLifecycle=upfront+A*(operation(b,nextP.length,nextStaff)+c.optResearchLossValue*next.upperRisk);
 return {...d,incrementalCapital,switchCharge,upfront,operatingGain,annuity:A,upperLifecycle,scope:"incremental_sunk_baseline_model_costs"};
}
export function economicEvidence(c,e,gain){
 if(!gain)return null;
 const L=Math.max(c.b,c.f,c.d,c.c),lo=Math.max(-L,gain.lo-2*L*c.optTV),hi=Math.min(L,gain.hi+2*L*c.optTV),per=v=>e.operatingGain+c.optResearchLossValue*v,A=e.annuity;
 const low=A*per(lo)-e.upfront,high=A*per(hi)-e.upfront,point=A*per(gain.mean)-e.upfront;
 let payback=null;if(per(lo)>0){let s=0,w=1;for(let i=1;i<=c.optResearchHorizon;i++){s+=w;w*=c.optResearchDiscount;if(s*per(lo)>e.upfront){payback=i;break;}}}
 return {pointNPV:point,lowerNPV:low,upperNPV:high,lowerGain:lo,upperGain:hi,payback,accepted:low>0,scope:"stationary_discounted_requests_fixed_prior_TV_conditional"};
}
const policySpec=(c,p,method,model)=>({schema:"optimization-frozen-rule-1",physicalN:sum(c.groups),agentIds:seq(sum(c.groups)).map(i=>"A"+(i+1)),p,method,conf:model.conf,counts:model.counts,M:model.M});
function actionFromSpec(spec){
 const T=tables(spec.conf,spec.counts,spec.M),evaluate=optimizationPolicyEvaluator(spec.conf,T,spec.counts,[spec.method],spec.M);
 return r=>evaluate(spec.method,observations({p:spec.p},r));
}
export function researchOptimization(raw,unit={rep:0}){
 const c=validateResearch({...raw,optResearch:true}),N=sum(c.groups),rep=unit.rep??0;
 if(!int(rep,0,c.structReps-1))throw Error("OPT-P2: invalid repeat");
 const universe=researchLibrary(c),library=universe.rows,P=library.length,staff=c.optP2Queue?seq(c.optP2StaffMax-c.optP2StaffMin+1).map(i=>c.optP2StaffMin+i):[0],B={rules:3*P*c.optMethods.length,alphaValidation:c.alpha/(2*c.structReps),alphaTest:c.alpha/(2*c.structReps*16),testSlots:16},seeds=seq(7).map(i=>seedFor(c.seed,700000+rep*64+i)),n=c.structBlock;
 const D=splitSource(c,seeds[0],n),cal=[splitSource(c,seeds[1],n),splitSource(c,seeds[2],n),splitSource(c,seeds[3],n,true)],V=splitSource(c,seeds[4],n),T=splitSource(c,seeds[5],c.structTest),S=splitSource(c,seeds[6],c.structTest,true),cut=Math.floor(n/2);
 const N1=V.filter(r=>r.x===1).length,ceilings=certificateCeilings(c,B.rules,B.alphaValidation,V.length-N1,N1);
 const common={schema:RESEARCH_SCHEMA,unit,planned:B,seeds,ceilings,partitions:P,fullUniverse:universe.full,referenceScope:universe.full?"all_physical_subsets_and_partitions":"prespecified_bounded_physical_library",ruleEvaluations:0,operationalApproval:false,scientificAcceptance:false};
 if(cal.some(a=>!validClasses(a))||!validClasses(D.slice(0,cut))||!validClasses(D.slice(cut)))return {...common,status:"insufficient_calibration_or_discovery",runs:[],recalibration:[],near:[]};
 const work=equalWorkArchives(c,library,D.slice(0,cut),D.slice(cut),seedFor(c.seed,710000+rep)),qcov=new Map(staff.map(s=>[s,c.optP2Queue?queueCoverage(c,s):null])),actions=[new Map(),new Map(),new Map()],models=[new Map(),new Map(),new Map()],all=[];
 for(let k=0;k<cal.length;k++){
  const rows=[];
  for(const v of library){
   const f=fitted(c,v.p,cal[k],c.optMethods);models[k].set(v.id,f.model);
   for(const method of c.optMethods){
    const id=v.id+":M"+method,act=f.act(method),validation=strip(score(c,act,V)),rule={id,agents:v.agents,partition:label(v.p),method,projectCost:c.agentCost*v.agents+c.groupCost*v.groups,validation};
    actions[k].set(id,act);
    for(const s of staff)rows.push({...rowAt(c,rule,s,c.optTV,B.rules,B.alphaValidation,qcov.get(s)),partitionKey:v.id,p:v.p,prefix:v.prefix,validation});
   }
  }all.push(rows);
 }
 const nominal=all[0],front=p2Front(nominal),best=nominal.filter(v=>v.status==="feasible").sort(sortRisk)[0]??null,baselineP=originalPartition(c.groups),baseStaff=c.optP2Queue?c.optResearchBaselineStaff:0,base=nominal.find(v=>v.partitionKey===key(baselineP)&&v.method===6&&v.staff===baseStaff);
 if(!base)throw Error("OPT-P2: original baseline absent");
 const baseTest=score(c,actions[0].get(base.ruleId),T),baseStress=score(c,actions[0].get(base.ruleId),S);
 let testCalls=0;
 function evaluate(name,selected,k=0){
  if(!selected)return {name,status:"no_certified_candidate",selected:null,test:null,gain:null};
  // Every comparison is fixed from discovery/calibration/validation only.
  if(++testCalls>B.testSlots)throw Error("OPT-P2: test budget exceeded");
  const act=actions[k].get(selected.ruleId),test=score(c,act,T),stress=score(c,act,S),rule={id:selected.ruleId,agents:selected.agents,partition:selected.partition,method:selected.method,projectCost:c.agentCost*selected.agents+c.groupCost*selected.p.length,validation:strip(test)},testBounds=rowAt(c,rule,selected.staff,c.optTV,1,B.alphaTest/2,qcov.get(selected.staff)),gain=paired(c,baseTest.losses,test.losses,B.alphaTest/2),e=economics(c,base,selected,baselineP,selected.p,N);
  const economic=economicEvidence(c,e,gain);
  return {name,status:selected.status,selected,test:strip(test),testBounds,stress:strip(stress),gain,economics:{...e,...economic,jointConfirmed:selected.status==="feasible"&&testBounds.status==="feasible"&&economic.accepted},gap:best&&k===0?finiteObjectiveGap(selected.upperRisk,best.upperRisk):null,frozen:policySpec(c,selected.p,selected.method,models[k].get(selected.partitionKey))};
 }
 const runs=[evaluate(universe.full?"exact_subsets":"library_subsets",best),evaluate(universe.full?"exact_prefix":"library_prefix",nominal.filter(v=>v.prefix&&v.status==="feasible").sort(sortRisk)[0]??null)];
 for(const w of work.runs){
  const ids=new Set(w.ids),rows=nominal.filter(v=>ids.has(v.partitionKey)),chosen=rows.filter(v=>v.status==="feasible").sort(sortRisk)[0]??null,F=p2Front(rows),Fids=new Set(F.map(v=>v.id));
  runs.push({...evaluate(w.algorithm,chosen),work:{...w,validationRules:w.ids.length*c.optMethods.length,projects:rows.length},frontRecall:front.length?front.filter(v=>Fids.has(v.id)).length/front.length:null});
 }
 const economicRows=nominal.filter(v=>v.status==="feasible").map(v=>({...v,valuation:economics(c,base,v,baselineP,v.p,N)})).sort((a,b)=>a.valuation.upperLifecycle-b.valuation.upperLifecycle||sortRisk(a,b)),economic=economicRows[0]??null;
 const economicRun=evaluate("economic_joint",economic);
 runs.push(economicRun);
 const recalibration=[];
 for(let k=1;k<3;k++){
  const changed=all[k].filter(v=>v.status==="feasible").sort(sortRisk)[0]??null,fixed=best?all[k].find(v=>v.id===best.id):null;
  // Fixed policy identity may cease to be admissible: keep diagnostic
  // independent test, do not mislabel it as a new authorized selection.
  recalibration.push({mode:k===1?"independent_nominal":"independent_shifted_full_audits",sameProject:best&&changed?best.id===changed.id:null,sameMethod:best&&changed?best.method===changed.method:null,fixed:evaluate("fixed_refit",fixed??null,k),reoptimized:evaluate("reoptimized",changed,k)});
 }
 const methodPreference=c.optMethods.map(method=>{const a=nominal.filter(v=>v.method===method&&v.status==="feasible").sort(sortRisk);return {method,count:a.length,best:a[0]?.id??null,upperRisk:a[0]?.upperRisk??null};});
 const staffProfile=staff.map(s=>{const a=economicRows.filter(v=>v.staff===s),v=a[0];return {staff:s,admitted:a.length,project:v?.id??null,upperLifecycle:v?.valuation.upperLifecycle??null,upperRisk:v?.upperRisk??null,queueWait:v?.queueWait??null};});
 return {...common,status:"complete",ruleEvaluations:B.rules,projectEvaluations:all.reduce((s,a)=>s+a.length,0),nominalRows:nominal,front,near:nearFront(nominal,front,c,c.optResearchNear),baseline:{row:base,test:strip(baseTest),stress:strip(baseStress),frozen:policySpec(c,baselineP,6,models[0].get(base.partitionKey))},runs,recalibration,methodPreference,staffProfile,testCalls,stressTV:compoundTV(c),scope:"physical_subsets_common_validation_universe_discovery_work_control"};
}
// A separate labelled external holdout only. Provenance is a declared contract,
// not proven by a file name. No refit, no threshold tuning, no field certification.
export function externalHoldout(c,spec,data,{alpha=.05,epsilon=0}={}){
 if(spec?.schema!=="optimization-frozen-rule-1"||!int(spec.physicalN,2,12)||![3,4,6,7,8,9,11].includes(spec.method)||!Array.isArray(spec.p)||!spec.p.length||spec.p.some(g=>!Array.isArray(g)||!g.length)||spec.p.flat().length<2||spec.p.flat().some(i=>!int(i,0,spec.physicalN-1))||new Set(spec.p.flat()).size!==spec.p.flat().length||JSON.stringify(spec.p.map(g=>g.length))!==JSON.stringify(spec.conf?.groups)||["prior","b","f","d","c"].some(k=>c[k]!==spec.conf[k]))throw Error("OPT-P2: invalid frozen policy");
 if(!data||typeof data.source!=="string"||!data.source.trim()||data.independentAttested!==true||!Array.isArray(data.trainingIds)||!Array.isArray(data.rows)||!int(data.rows.length,2,100000)||!real(alpha,1e-8,.5)||!real(epsilon,0,1))throw Error("OPT-P2: external data contract");
 if(!Array.isArray(data.agentIds)||JSON.stringify(data.agentIds)!==JSON.stringify(spec.agentIds)||JSON.stringify(spec.agentIds)!==JSON.stringify(seq(spec.physicalN).map(i=>"A"+(i+1)))||data.trainingIds.some(v=>typeof v!=="string"||!v))throw Error("OPT-P2: physical identity order or training IDs mismatch");
 const seen=new Set(),training=new Set(data.trainingIds);for(const r of data.rows){if(typeof r.id!=="string"||!r.id||training.has(r.id)||seen.has(r.id)||![0,1].includes(r.x)||!Array.isArray(r.observed)||r.observed.length!==spec.physicalN||r.observed.some(v=>v!==null&&v!==0&&v!==1))throw Error("OPT-P2: invalid or overlapping external row");seen.add(r.id);}
 const act=actionFromSpec(spec),test=strip(score(c,act,data.rows));
 // No fixed-prior TV claim if external prior differs or is unknown.
 const assumed=data.iidAttested===true&&data.fixedPriorAttested===true,projectCost=c.agentCost*spec.p.flat().length+c.groupCost*spec.p.length;
 const bound=assumed?structureBounds({...c,optTV:epsilon},{...test,cost:projectCost},1,alpha):null;
 return {schema:RESEARCH_SCHEMA,source:data.source,N:test.N,metrics:test,bounds:bound?{upperRisk:bound.upperRisk,tight:bound.tight,fnUpper:bound.fnUpper,fpUpper:bound.fpUpper,scope:"statistical_metrics_only_no_queue_or_operational_admission"}:null,assumptionsAttested:assumed,provenanceVerified:false,scope:"external_holdout_only_no_reselection_no_operational_approval",operationalApproval:false};
}
export function methodRegions(development,confirmation){
 const ids=new Set();for(const r of [...development,...confirmation]){if(typeof r.id!=="string"||ids.has(r.id))throw Error("OPT-P2: region phases overlap");ids.add(r.id);}
 const contexts=[...new Set(development.map(r=>r.context))].sort();
 return contexts.map(context=>{const a=development.filter(v=>v.context===context),b=confirmation.filter(v=>v.context===context),counts=new Map();for(const r of a)if(r.method!=null)counts.set(r.method,(counts.get(r.method)??0)+1);const ranked=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0]),method=ranked.length&&ranked[0][1]>(ranked[1]?.[1]??0)?ranked[0][0]:null;return {context,method,development:a.length,developmentAdmitted:a.filter(v=>v.method!=null).length,confirmation:b.length,confirmationAdmitted:b.filter(v=>v.method!=null).length,matched:method===null?null:b.filter(v=>v.method===method).length,confirmedMatch:method===null?null:b.filter(v=>v.method===method&&v.testStatus==="feasible").length,scope:"discrete_scenario_independent_confirmation_descriptive"};});
}

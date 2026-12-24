// E2.50 prospectively specified cross-stage confirmation.
// 10 blocks x 512 base configurations x 22 calculation units.
// Deterministic sweeps are NOT independent stochastic replicates.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {BASE,seedFor,exactExt,simulateExt} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {SAFE_DEFAULTS,safeDecisionStudy} from "../../gui/src/automaticDecisions/safeDecision.js";
import {JC_DEFAULTS,jointSafeStudy} from "../../gui/src/automaticDecisions/jointSafeCertificate.js";
import {JI_DEFAULTS,jointInteractionStudy} from "../../gui/src/automaticDecisions/jointInteraction.js";
import {ADMISSION_DEFAULTS,sequentialAdmissionStudy} from "../../gui/src/automaticDecisions/sequentialAdmission.js";
import {safeStructureStudy} from "../../gui/src/automaticDecisions/safeStructure.js";
import {robustVOIStudy} from "../../gui/src/automaticDecisions/robustInformation.js";
import {longPomdp} from "../../gui/src/automaticDecisions/longPomdp.js";
import {robustJointQueue} from "../../gui/src/automaticDecisions/robustJointQueue.js";
import {multiRareStudy} from "../../gui/src/automaticDecisions/multiRareMC.js";
import {campaignConfig as structureConfig} from "./e2-safe-structure-campaign.mjs";
import {config as jointConfig} from "./e2-joint-safe-campaign.mjs";
import {config as voiConfig} from "./e2-robust-voi-campaign.mjs";
import {config as longConfig} from "./e2-long-pomdp-campaign.mjs";
import {config as queueConfig} from "./e2-robust-joint-campaign.mjs";
import {config as rareConfig} from "./e2-multi-rare-campaign.mjs";
export const ROOT=20261283,COUNT=512,UNITS=22;
export const BLOCKS=["core","safe","joint","interaction","admission","structure","voi","long","queue","rare"];
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),eps=1e-8,hash=v=>createHash("sha256").update(typeof v==="string"?v:JSON.stringify(v)).digest("hex");
function check(v,m){if(!v)throw Error(m);}
export function baseConfig(block,i){
 const k=BLOCKS.indexOf(block);check(k>=0&&Number.isInteger(i)&&i>=0&&i<COUNT,"Invalid case");
 const seed=seedFor(ROOT,50000000+k*COUNT+i),r=random(seed),groups=i%2?[1,2]:[2,2];
 const b={...BASE,...SAFE_DEFAULTS,seed,reps:1,groups,u:[groups.map(()=>.015+.25*r()),groups.map(()=>.72+.265*r())],rho:groups.map(()=>.005+.35*r()),prior:.04+.90*r(),drop:.02+.45*r(),m:[500,2000,8000,20000][i%4],b:4+3*r(),f:1.5+r(),d:.1,c:1.25,alpha:.05,safeRiskCap:1.25,safeValidationN:[500,2000,5000,10000][(i>>2)%4],safeLevels:4,safeFN:i%2?.01:.10,safeFP:i%2?.05:.20,safeCoverage:i%2?.85:.30};
 const a=512+i;
 if(block==="joint")return {...jointConfig(a),seed,reps:1,jcEpochs:1,m:b.m,safeValidationN:b.safeValidationN,jcAudit:4000,safeLevels:4,safeFN:b.safeFN,safeFP:b.safeFP,safeCoverage:b.safeCoverage};
 if(block==="interaction")return {...b,...JI_DEFAULTS,jiDepth:5};
 if(block==="admission")return {...b,...ADMISSION_DEFAULTS,steps:1200+(i%4)*400,delay:[0,5,20,50][i%4],updateEvery:100,changeAt:.25,admissionTrain:150,admissionValidation:300,admissionPartialN:100,admissionPartialTTL:500,admissionResponse:"staged",admissionFullFamily:"strict_grid",admissionDependence:"observed",admissionStress:["driftAll","cross","mnar"][i%3],admissionSecond:i%4===0,admissionAttempts:2,alarmAlpha:.05,safeCoverage:b.safeCoverage};
 if(block==="structure")return {...structureConfig(a),seed,reps:1,groups:[1,1],u:[[b.u[0][0],b.u[0][1]],[b.u[1][0],b.u[1][1]]],rho:b.rho,structMax:2,structSearch:"exact",steps:1200+(i%4)*200,structBlock:100,structEvidenceMax:160,structCheck:40,structPaybackHorizon:250,structEconomyStableHorizon:250,structPeriod:100,delay:[0,5,20,40][i%4],structSafeMaxCandidates:4};
 if(block==="voi")return {...voiConfig(a),seed,reps:1,steps:100,m:b.m};
 if(block==="long"){const c=longConfig(512+4*i+i%2);return {...c,seed,reps:1,pomdpHorizon:[3,8,16,30][i%4],pomdpAgents:c.pomdpAgents.slice(0,1+(i%2)),longGrid:8,longExact:false,pomdpResourceQueries:1+(i%3)};}
 if(block==="queue")return {...queueConfig(512+4*i+i%2),seed,reps:1,jqExact:true,jqMaxNodes:10000};
 if(block==="rare"){const c=rareConfig(a);return {...c,seed,reps:1,groups, u:b.u,rho:b.rho,m:b.m,mcN:1000,mrPilot:200,mrGrid:2,mrAudit:false};}
 return b;
}
export function unitConfig(block,i,j){
 check(Number.isInteger(j)&&j>=0&&j<UNITS,"Invalid unit");
 const k=BLOCKS.indexOf(block),base=baseConfig(block,i),seed=seedFor(ROOT,4000000*k+32*(i*UNITS+j));
 const c={...base,seed};
 // Meaningful distinct deterministic input levels, not repeated RNG labels.
 if(block==="interaction")return {...c,prior:Math.min(.99,Math.max(.01,base.prior*.7+.3*(j+1)/23))};
 if(block==="long")return {...c,longNodes:100+100*(j%11),longShift:j<11?0:Math.max(.02,base.longShift)};
 if(block==="queue")return {...c,jqStaffCost:.025+.075*(j%11),riskLimit:j<11?1:1.8};
 return c;
}
function pack(c,r){
 return {coverage:r.coverage,loss:r.loss,miss:r.miss,false:r.false,fn:r.fn??null,fp:r.fp??null};
}
function hist(events,n){const H=seq(n).map(()=>[[0,0,0],[0,0,0]]);for(const v of events)v.actions.forEach((a,j)=>H[j][v.x][a]++);return H;}
export function run(block,c,i,j){
 const shift=i%2===0?0:.5+.5*(i%7)/6;
 if(block==="core"){
  const e=exactExt(c),m=simulateExt(c,500,seedFor(c.seed,20),e.counts);
  return {counts:e.counts,hist:m.hist,N:m.N,testSeed:m.seed,exact:pack(c,e),observed:pack(c,m),interval:[m.coverageLow,m.coverageHigh,m.lossLow,m.lossHigh],certificate:{lower:e.lower,tight:e.tight,upperRisk:e.upperRisk,violation:e.violation},summary:[pack(c,e),pack(c,m)]};
 }
 if(block==="safe"){
  const r=safeDecisionStudy(c);return {summary:r.summary,selected:r.selected,requirements:r.requirements,counts:r.counts,validationHist:r.validationHist,candidates:r.candidates,calSeed:r.calSeed,validationSeed:r.validationSeed};
 }
 if(block==="joint"){
  const r=jointSafeStudy(c),e=r.epochs[0];return {summary:r.summary,scope:e.scope,covered:e.covered,selected:e.fit.selected,violation:e.violation,alpha:e.fit.alpha,counts:e.input.counts,validation:e.input.validation,audit:e.input.audit,prior:e.fit.P,choices:e.fit.candidates.map(v=>({id:v.id,feasible:v.feasible,bounds:v.bounds})),actual:e.all};
 }
 if(block==="interaction"){
  const r=jointInteractionStudy(c);return {summary:r.summary,weights:r.weights,corners:r.corners,areas:r.areas,regions:r.regions.length};
 }
 if(block==="admission"){
  const r=sequentialAdmissionStudy(c,{kind:"admission",rep:0,shift});
  check(r.events.length===c.steps,"Admission horizon");
  for(const v of r.events)check(v.phase==="active"||v.partialActive||v.actions[2]===2,"Withdrawn action");
  return {summary:r.summary,H:hist(r.events,3),steps:r.events.length,partial:r.events.filter(v=>v.partialActive).length,revoked:r.events.filter(v=>v.phase!=="active").length,shift,attempts:r.attempts.map(v=>({epoch:v.epoch,at:v.at,selected:v.selected})),alarms:r.alarms,partialGates:r.partialGates.map(v=>({epoch:v.epoch,at:v.at,feasible:v.feasible,alpha:v.alpha})),seeds:r.seeds};
 }
 if(block==="structure"){
  const r=safeStructureStudy(c,{kind:"regroup",rep:0,shift});
  check(r.events.length===c.steps,"Structure horizon");
  for(const v of r.commits)check(!v.comparison||v.comparison.accepted&&v.comparison.lowerNPV>c.structEconomyMinNPV,"Economic admission");
  return {summary:r.summary,H:hist(r.events,5),steps:r.events.length,shift,commits:r.commits.map(v=>({policy:v.policy,start:v.start,endExclusive:v.endExclusive,comparison:v.comparison?{accepted:v.comparison.accepted,lowerNPV:v.comparison.lowerNPV}:null,oracleApplicable:v.oracleApplicable??null,oracleIntervalViolation:v.oracleIntervalViolation??null})),seeds:[r.seed,r.testSeed,r.auditSeed]};
 }
 if(block==="voi"){
  const r=robustVOIStudy(c,0);
  return {summary:r.summary,selected:r.selected,nominalAudit:r.nominalAudit,stressAudit:r.stressAudit,shiftTV:r.shiftTV,counts:r.counts,seeds:[r.calSeed,r.testSeed]};
 }
 if(block==="long"){
  const r=longPomdp(c);return {summary:r.summary,lower:r.lowerBound,upper:r.upperBound,gap:r.optimalityGap,status:r.long.status,searches:r.long.searches.map(s=>({nodes:s.nodes,lower:s.lower,upper:s.upper}))};
 }
 if(block==="queue"){
  const r=robustJointQueue(c);return {summary:r.summary,selected:r.selected,best:r.best,lower:r.lowerBound,upper:r.upperBound,gap:r.optimalityGap,status:r.status,designs:r.designs};
 }
 if(block==="rare"){
  const r=multiRareStudy(c,0);return {summary:r.summary,trace:r.trace,truth:r.truth.truth,pilot:r.pilot.selected,counts:r.counts??null};
 }
 throw Error("Unknown block");
}
export function unit(block,i,j){
 const config=unitConfig(block,i,j),result=run(block,config,i,j);
 check(Array.isArray(result.summary)&&result.summary.length,"Missing metrics");
 return {block,i,j,config,baseHash:hash(baseConfig(block,i)),result};
}
export function execute(out,block,first,last,units=UNITS){
 check(BLOCKS.includes(block)&&Number.isInteger(first)&&Number.isInteger(last)&&first>=0&&first<last&&last<=COUNT&&Number.isInteger(units)&&units>=1&&units<=UNITS,"Invalid shard");
 fs.mkdirSync(out,{recursive:true});
 const file=path.join(out,"units.jsonl"),fd=fs.openSync(file,"wx"),start=performance.now(),seen=new Set(),baseHashes=new Set();
 try{
  for(let i=first;i<last;i++){
   for(let j=0;j<units;j++){const v=unit(block,i,j);check(!seen.has(v.config.seed),"Duplicate unit seed");seen.add(v.config.seed);baseHashes.add(v.baseHash);fs.writeSync(fd,JSON.stringify(v)+"\n");}
   if((i-first)%8===0)console.log("E2.50 CONFIG "+block+" "+i);
  }
  fs.fsyncSync(fd);
 }finally{fs.closeSync(fd);}
 check(baseHashes.size===last-first,"Duplicate base config");
 const manifest={schema:"imas-e2-final-shard-v1",block,first,last,units,baseConfigurations:last-first,calculationUnits:(last-first)*units,root:ROOT,sha256:hash(fs.readFileSync(file,"utf8")),elapsedMs:Math.round(performance.now()-start)};
 fs.writeFileSync(path.join(out,"manifest.json"),JSON.stringify(manifest,null,2),{flag:"wx"});console.log("E2.50 SHARD "+JSON.stringify(manifest));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){const [out,block,first,last,units]=process.argv.slice(2);execute(out,block,Number(first),Number(last),units===undefined?UNITS:Number(units));}


import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor,groupGeometry,spaceSize,transform,marginal,lawsExt,mixLaw} from "../../gui/src/automaticDecisions/extendedModel.js";
import {jointState} from "../../gui/src/automaticDecisions/jointCalibration.js";
import {ADMISSION_DEFAULTS,sequentialAdmissionStudy} from "../../gui/src/automaticDecisions/sequentialAdmission.js";
import {SCHEDULES,chooseAdmissionSchedule} from "../../gui/src/automaticDecisions/admissionSchedule.js";
const out=process.argv[2]||"admission-final",phase=process.argv[3]||"pilot",shard=Number(process.argv[4]||0),shards=Number(process.argv[5]||1),PILOT=16,CONFIRM=128;
if(!["pilot","confirm"].includes(phase)||!Number.isInteger(shard)||shard<0||shard>=shards)throw Error("Invalid phase/shard");
fs.mkdirSync(out,{recursive:true});
const sum=a=>a.reduce((s,v)=>s+v,0),round=v=>Math.round(v*100)/100;
function config(i){
 const root=phase==="pilot"?20261251:20261253,R=random(seedFor(root,i)),strict=i%2===0;
 const groups=[2,2],u=[groups.map(()=>round(.02+.06*R())),groups.map(()=>round(.92+.06*R()))];
 return {...BASE,...ADMISSION_DEFAULTS,groups,u,rho:groups.map(()=>round(.02+.06*R())),prior:[.35,.5,.65][i%3],drop:round(.02+.06*R()),b:6,f:2,d:.1,c:1.25,seed:seedFor(root,100000+16*i),steps:12000,delay:[0,20,100][i%3],updateEvery:200,changeAt:.20,admissionStress:["driftAll","mnar","cross"][Math.floor(i/2)%3],admissionSecond:i%4===0,admissionTrain:1000,admissionValidation:1600,admissionAttempts:3,admissionAudit:i%4===1?.8:1,admissionRegret:.05,safeFN:strict?.01:.05,safeFP:strict?.05:.10,safeCoverage:strict?.85:.6,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,alpha:.05,alarmAlpha:.05,admissionPartialN:400,admissionPartialCoverage:.10,admissionPartialTTL:4000,admissionDependence:i%4===2?"full":"observed",admissionPartialDrift0:0,admissionPartialDriftRate:i%4===3?.00001:0,admissionFullFamily:"strict_grid"};
}
function observed(c,shift){
 const G=c.groups.map(groupGeometry),shape=G.map(g=>g.pairs.length),post={...c,stress:c.admissionStress==="driftAll"?"none":c.admissionStress,eta:shift},q=lawsExt(post).test;
 if(c.admissionStress==="driftAll")q[1]=c.groups.map((n,g)=>mixLaw(n,(1-shift)*c.u[1][g]+shift*.30,c.rho[g]*c.rhoScale));
 const T=transform(post,G,true),m=marginal(T,q),cross=post.stress==="cross"?shift:0;
 const product=(a,ix)=>a.reduce((s,v,g)=>s*v[ix[g]],1);
 return [0,1].map(x=>{
  const F=q[x].map(row=>{let s=0;return row.map(v=>Math.min(1,s+=v));});
  const cuts=[...new Set([0,1,...F.flat()])].sort((a,b)=>a-b);
  const atoms=cuts.slice(1).map((b,j)=>({w:b-cuts[j],ix:F.map(f=>{let k=f.findIndex(v=>v>(b+cuts[j])/2);return k<0?f.length-1:k;})})).filter(a=>a.w>0);
  const p=Array.from({length:spaceSize(c)},(_,i)=>{const ix=jointState(shape,i);return (1-cross)*product(m[x],ix)+cross*sum(atoms.map(a=>a.w*T.reduce((s,t,g)=>s*t[ix[g]][a.ix[g]],1)));});
  if(Math.abs(sum(p)-1)>1e-10)throw Error("Oracle normalization");return p;
 });
}
// Oracle diagnostics are applied after execution; they are not input to policy.
function oracle(r){
 const c=r.appliedModel,dist=[observed(c,0),observed(c,r.unit.shift)],reg=t=>+(r.unit.shift>0&&t>=r.switchAt&&t<r.secondAt);
 const tv=Math.max(...[0,1].map(x=>sum(dist[0][x].map((v,i)=>Math.abs(v-dist[1][x][i])))/2));
 const regime=times=>{const a=new Set(times.flat().map(reg));return a.size===1?[...a][0]:null;};
 let mixed=0,outside=0,applicable=0,violations=0,fullOutside=0,fullApplicable=0,fullViolations=0;
 function metric(P,acts){
  let fn=0,fp=0,coverage=0,risk=0,regret=0,strict=true;
  for(let i=0;i<acts.length;i++){const a=acts[i],z0=(1-c.prior)*P[0][i],z1=c.prior*P[1][i],z=z0+z1;if(a===2)continue;
   coverage+=z;if(a===0)fn+=P[1][i];else fp+=P[0][i];
   if(z>0){const p=z1/z,ra=a===0?c.b*p:c.f+(c.d-c.f)*p,other=a===0?c.f+(c.d-c.f)*p:c.b*p;risk=Math.max(risk,ra);regret=Math.max(regret,ra-other);strict&&=ra<other;}
  }return {fn,fp,coverage,risk,regret,strict};
 }
 for(const g of r.partialGates.filter(g=>g.feasible)){
  const end=r.partialEnds.find(z=>z.epoch===g.epoch),ref=regime(g.trainTimes);
  if(ref===null)mixed++;
  const met=dist.map(P=>metric(P,g.actions));
  for(let t=g.at;t<end.t;t++){
   const k=reg(t),delta=Math.min(1,c.admissionPartialDrift0+c.admissionPartialDriftRate*(t-g.at));
   if(ref===null||(ref!==k&&tv>delta+1e-10)){outside++;continue;}
   applicable++;const m=met[k];
   if(m.fn>c.safeFN+1e-8||m.fp>c.safeFP+1e-8||m.coverage<c.admissionPartialCoverage-1e-8||m.risk>Math.min(c.c,c.safeRiskCap)+1e-8||m.regret>c.admissionRegret+1e-8)violations++;
  }
 }
 for(const g of r.attempts.filter(g=>g.selected)){
  const end=r.guardEvidence.find(z=>z.epoch===g.epoch)?.end??c.steps,ref=g.initial?0:regime([...g.trainTimes,...g.valTimes]);
  const met=dist.map(P=>metric(P,g.validation.selected.actions));
  for(let t=g.at;t<end;t++){
   const k=reg(t);if(ref===null||ref!==k&&tv>1e-10){fullOutside++;continue;}
   fullApplicable++;const m=met[k];
   if(m.fn>c.safeFN+1e-8||m.fp>c.safeFP+1e-8||m.coverage<c.safeCoverage-1e-8||m.risk>Math.min(c.c,c.safeRiskCap)+1e-8||c.admissionFullFamily==="strict_grid"&&!m.strict)fullViolations++;
  }
 }
 return {tv,mixedPartialBlocks:mixed,partialOutside:outside,partialApplicable:applicable,partialViolations:violations,fullOutside,fullApplicable,fullViolations};
}
const chosen=phase==="confirm"?JSON.parse(fs.readFileSync(process.env.E2_SCHEDULE||path.join(out,"selection.json"),"utf8")).selected:null;
if(chosen&&!SCHEDULES.some(s=>s.id===chosen.id&&s.admissionPartialLooks===chosen.admissionPartialLooks&&s.admissionPartialSchedule===chosen.admissionPartialSchedule))throw Error("Invalid frozen selection");
const variants=phase==="pilot"?SCHEDULES.map(s=>({id:s.id,options:{...s,admissionResponse:"staged"}})):[
 {id:"enhanced",options:{admissionResponse:"enhanced"}},
 {id:"single",options:{...SCHEDULES[0],admissionResponse:"staged"}},
 {id:"selected",options:{...chosen,admissionResponse:"staged"}},
 {id:"legacy",options:{...chosen,admissionResponse:"staged",admissionFullFamily:"legacy"}}
];
const rows=[],seen=new Set(),total=phase==="pilot"?PILOT:CONFIRM;
for(let i=shard;i<total;i+=shards){
 const base=config(i),shift=[.5,.75,1,1][Math.floor(i/6)%4];
 for(const intensity of [0,shift]){
  let sig=null;
  for(const v of variants){
   const {id,...opts}=v.options,c={...base,...opts},r=sequentialAdmissionStudy(c,{kind:"admission",rep:0,shift:intensity});
   const data=JSON.stringify(r.events.map(z=>[z.x,z.i,z.audited,z.reveal]));
   if(sig!==null&&data!==sig)throw Error("Paired trajectory mismatch");sig=data;
   if(v===variants[0]&&intensity===0){for(const k of r.seeds){if(seen.has(k))throw Error("Seed collision");seen.add(k);}}
   const z=r.summary[2],audit=oracle(r);
   const row={phase,i,key:phase+":"+i+":"+intensity,schedule:v.id,stress:base.admissionStress,strict:base.safeFN===.01,shift:intensity,safeFN:base.safeFN,safeFP:base.safeFP,safeCoverage:base.safeCoverage,...z,...audit,gateStatus:r.attempts.map(a=>a.validation.diagnosis?.status??"legacy")};
   rows.push(row);
   // All gate and trajectory records are retained; reference reads these.
   fs.writeFileSync(path.join(out,"run-"+phase+"-"+i+"-"+intensity+"-"+v.id+".json"),JSON.stringify({i,campaignPhase:phase,variant:v.id,...r,oracle:audit}));
  }
 }
 console.log("E2.44 CONFIG "+phase+" "+i);
}
fs.writeFileSync(path.join(out,"rows.json"),JSON.stringify(rows));
if(phase==="pilot"){
 if(shards!==1)throw Error("Pilot must be complete before selection");
 const selection=chooseAdmissionSchedule(rows);fs.writeFileSync(path.join(out,"selection.json"),JSON.stringify(selection,null,2));console.log("E2.44 SELECTION "+JSON.stringify(selection));
}
console.log("E2.44 SHARD "+JSON.stringify({phase,shard,configurations:rows.length/(2*variants.length),runs:rows.length}));

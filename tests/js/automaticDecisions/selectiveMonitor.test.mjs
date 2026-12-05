import test from "node:test";
import assert from "node:assert/strict";
import {auditSelection,weightedAuditValues,riskVector,createAuditAccounting} from "../../../gui/src/automaticDecisions/selectiveAudit.js";
import {subsetParityFeatures,parityUniforms,fullCellFeatures} from "../../../gui/src/automaticDecisions/higherOrderMonitor.js";
import {monitorStudy,monitorSummary,createRecoveryGuard,referenceInterval} from "../../../gui/src/automaticDecisions/adequacyMonitor.js";
import {EXTRA_DEFAULTS,validateStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...EXTRA_DEFAULTS,groups:[1,1,1,1],u:[[.15,.2,.3,.25],[.85,.8,.7,.75]],rho:[0,0,0,0],prior:.4,m:1000,steps:1200,window:100,shortWindow:20,monitorMin:20,delay:5,changeAt:.4,updateEvery:20,monitorRef:2000,monitorReps:1,experiment:"monitor",monitorStress:"driftAll",monitorDependence:"omnibus",monitorAuditMode:"selective",monitorAuditBase:.25,monitorAuditPriority:.5,monitorAuditCost:.02};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+" != "+b);
test("Exact randomized audit enumeration gives unbiased bounded HT terms",()=>{
 for(const a of [0,1,2])for(const x of [0,1]){
  const expected=riskVector(c,a,x),sum=expected.map(()=>0);let n=0,base=0;
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
   const sel=auditSelection(a,.25,.5,(i+.5)/4,(j+.5)/4);
   n+=+sel.audited;base+=+sel.random;
   const v=weightedAuditValues(c,{...sel,action:a,x:sel.audited?x:null},.25);
   v.forEach(([,y],k)=>{assert.ok(y>=0&&y<=1);sum[k]+=y/16;});
  }
  near(base/16,.25);near(n/16,a===2?.625:.25);
  sum.forEach((v,k)=>near(v,.25*expected[k]));
 }
 assert.throws(()=>auditSelection(0,0,.5,.5,.5));
 assert.throws(()=>weightedAuditValues(c,{audited:true,propensity:.1,action:0,x:1},.25));
});
test("All-order parity contrasts preserve lower-order uniform marginals",()=>{
 const g=[1,1,1,1],p=Array(16).fill(0);
 for(let i=0;i<8;i++){
  const bits=[i>>2&1,i>>1&1,i&1],draws=bits.map(v=>v?.75:.25).concat([.25,.25,.25,.25]);
  const u=parityUniforms(()=>draws.shift(),4,4),b=u.map(v=>+(v>=.5));
  assert.equal(b.reduce((a,v)=>a^v,0),0);p[b.reduce((a,v)=>2*a+v,0)]++;
  const features=subsetParityFeatures(g,b);assert.equal(features.length,5);assert.equal(features.at(-1)[0],"parity0_1_2_3");assert.equal(features.at(-1)[1],1);
  assert.equal(fullCellFeatures(g,b).filter(v=>v[1]).length,1);
 }
 for(let omit=0;omit<4;omit++){
  const q=Array(8).fill(0);
  p.forEach((v,j)=>{let ix=0;for(let k=0;k<4;k++)if(k!==omit)ix=2*ix+(j>>(3-k)&1);q[ix]+=v;});
  assert.deepEqual(q,Array(8).fill(1));
 }
});
test("Selective monitoring preserves common data and reconstructs delayed HT without labels of nonaudits",()=>{
 const r=monitorStudy(c,{kind:"monitor",rep:0,shift:.7}),f=monitorStudy({...c,monitorAuditMode:"full"},{kind:"monitor",rep:0,shift:.7});
 assert.deepEqual(r.events.map(v=>[v.x,v.ix,v.actions[0]]),f.events.map(v=>[v.x,v.ix,v.actions[0]]));
 // HT denominators include every matured request, also unaudited zero
 // contributions. A null label-reveal time must never be compared to a number.
 const processed=r.events.filter(v=>v.t+Math.max(1,c.delay)<c.steps),selected=processed.filter(v=>v.auditRequested),base=processed.filter(v=>v.auditRandom);
 assert.equal(processed.length,c.steps-c.delay);
 for(const v of r.events)assert.equal(v.reveal,v.auditRequested?v.t+Math.max(1,c.delay):null);
 assert.ok(r.audit.randomReleased<=r.audit.released&&r.audit.released<=r.audit.processed&&r.audit.processed<=c.steps);
 assert.equal(r.audit.processed,processed.length);assert.equal(r.audit.released,selected.length);assert.equal(r.audit.randomReleased,base.length);assert.equal(r.audit.requested,r.events.filter(v=>v.auditRequested).length);
 const L=Math.max(c.b,c.f,c.d,c.c),W=selected.map(v=>1/v.propensity),sum=W.reduce((a,v)=>a+v,0);
 near(r.audit.effectiveN,sum**2/W.reduce((a,v)=>a+v*v,0));
 const s=selected.reduce((a,v)=>a+riskVector(c,v.actions[0],v.x)[0]*L/v.propensity,0);
 near(r.audit.estimates.loss,s/processed.length);
 for(const v of r.events){assert.equal(v.propensity,v.actions[0]===2?.625:.25);assert.equal(v.auditRequested,v.auditRandom||v.auditExtra);assert.ok(!v.auditExtra||v.actions[0]===2);if(v.eAlarm!==null)assert.equal(v.actions[2],2);}
 for(const a of r.summary.slice(1))near(a.totalLoss,a.loss+r.audit.requested*c.monitorAuditCost/c.steps);
 assert.equal(r.summary[0].auditCost,0);assert.ok(r.referenceStats.some(v=>v.feature==="ht:loss"));assert.ok(r.referenceStats.some(v=>v.feature==="x1:parity0_1_2_3"));
 const S=monitorSummary([r]);assert.equal(S.rows.length,r.summary.length);assert.ok(S.rows.every(v=>Number.isFinite(v.totalLoss)));
});
test("Strong fourth-order alternative is detected with independent random audits",()=>{
 const z={...c,u:[[.5,.5,.5,.5],[.5,.5,.5,.5]],prior:.5,drop:0,monitorStress:"higherOrder",monitorOrder:4,monitorAuditBase:.8,monitorRef:10000,steps:10000,window:500,shortWindow:100,monitorMin:100,changeAt:.2,updateEvery:100};
 const r=monitorStudy(z,{kind:"monitor",rep:0,shift:1});
 assert.ok(r.eAlarm!==null&&r.eAlarm>=r.switchAt);
 assert.ok(r.locations.some(v=>v.feature.endsWith("parity0_1_2_3")&&v.groups==="1, 2, 3, 4"&&v.eFirst!==null));
});
test("Post-admission guard ignores preceding requests and latches a new harmful shift",()=>{
 const g=createRecoveryGuard(Array(10000).fill(.05),{...c,steps:1000},.025,100);
 for(let t=0;t<=100;t++)g.push(1,t,t+5);
 assert.equal(g.status().n,0);assert.equal(g.status().alarm,null);
 for(let t=101;t<500&&g.status().alarm===null;t++)g.push(1,t,t+5);
 const a=g.status();assert.ok(a.alarm>105&&a.n>0);g.push(0,900,905);assert.deepEqual(g.status(),a);
 const [lo,hi]=referenceInterval(Array(1000).fill(.125),1,.05,.25);assert.ok(lo<.125&&hi>.125&&hi<.25);
});
test("Guard and selective configuration validate and recovery receives only base audits",()=>{
 const z={...c,monitorRecovery:"observedKL",monitorRecoveryGuard:"on",recoveryTrain:100,recoveryValidation:100};
 validateStudy("dynamics",z);
 const r=monitorStudy(z,{kind:"monitor",rep:0,shift:.9});
 if(r.recovery)for(const t of [...r.recovery.train,...r.recovery.validation])assert.ok(r.events[t].auditRandom&&t>r.eAlarm&&r.events[t].reveal<c.steps);
 if(r.recovery?.guard?.alarm!=null)for(const v of r.events.filter(v=>v.t>=r.recovery.guard.alarm))assert.equal(v.actions[4],2);
});

test("Delayed selective HT: exact horizon boundary, missing labels and zero matured denominator",()=>{
 for(const delay of [0,1,5,99,100,101]){
  const z={...c,steps:100,window:20,shortWindow:10,monitorMin:10,monitorRef:200,monitorDependence:"legacy",monitorRecovery:"off",delay};
  const r=monitorStudy(z,{kind:"monitor",rep:0,shift:.7}),d=Math.max(1,delay),N=Math.max(0,z.steps-d);
  const matured=r.events.slice(0,N),audited=matured.filter(v=>v.auditRequested),random=audited.filter(v=>v.auditRandom);
  assert.equal(r.events.length,z.steps);
  assert.equal(r.audit.processed,N);
  assert.equal(r.released,N);
  assert.equal(r.audit.released,audited.length);
  assert.equal(r.audit.randomReleased,random.length);
  assert.equal(r.audit.requested,r.events.filter(v=>v.auditRequested).length);
  assert.ok(r.audit.randomReleased<=r.audit.released&&r.audit.released<=r.audit.processed&&r.audit.processed<=z.steps);
  for(const [t,v] of r.events.entries()){
   assert.equal(v.t,t);
   assert.equal(v.reveal,v.auditRequested?t+d:null);
   assert.equal(v.released,Math.max(0,t-d+1));
  }
  const W=audited.map(v=>1/v.propensity),sum=W.reduce((a,b)=>a+b,0),squares=W.reduce((a,b)=>a+b*b,0);
  near(r.audit.weightSum,sum);near(r.audit.weightSquareSum,squares);
  near(r.audit.effectiveN,squares?sum*sum/squares:0);
  if(!N){assert.ok(Object.values(r.audit.estimates).every(v=>v===null));continue;}
  // Reconstruct from the evaluation ledger, never use unaudited labels.
  const expected={loss:0,autoLoss:0,miss:0,false:0,prior:0,risk0:0,risk1:0};
  for(const v of audited){
   const a=v.actions[0],x=v.x,w=1/v.propensity,L=a===0?z.b*x:a===1?z.f*(1-x)+z.d*x:z.c;
   expected.loss+=w*L;expected.autoLoss+=w*(a===2?0:L);
   expected.miss+=w*+(a===0&&x===1);expected.false+=w*+(a===1&&x===0);
   expected.prior+=w*x;expected.risk0+=w*(x===0?L:0);expected.risk1+=w*(x===1?L:0);
  }
  for(const [key,value] of Object.entries(expected))near(r.audit.estimates[key],value/N);
 }
});
test("Unaudited HT contribution has no label and does not disappear from processed denominator",()=>{
 const a=createAuditAccounting(.25),v={action:0,x:null,audited:false,random:false,extra:false,propensity:.25};
 a.request(v);
 assert.equal(a.summary(c,1).estimates.loss,null);
 assert.ok(a.release(c,v).every(([,x])=>x===0));
 const out=a.summary(c,1);
 assert.equal(out.processed,1);assert.equal(out.released,0);assert.equal(out.randomReleased,0);
 assert.equal(out.effectiveN,0);assert.ok(Object.values(out.estimates).every(x=>x===0));
});

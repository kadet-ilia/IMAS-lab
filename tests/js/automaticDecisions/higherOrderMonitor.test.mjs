import test from "node:test";
import assert from "node:assert/strict";
import {parityUniforms,fullCellFeatures,higherOrderSampler,tripleParityFeatures} from "../../../gui/src/automaticDecisions/higherOrderMonitor.js";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {random} from "../../../gui/src/automaticDecisions/kernel.js";
import {monitorStudy} from "../../../gui/src/automaticDecisions/adequacyMonitor.js";
test("Parity copula preserves pairwise binary marginals but forces third-order interaction",()=>{
 const r=random(12345),cnt=Array(8).fill(0);
 for(let i=0;i<20000;i++){const u=parityUniforms(r,3),b=u.map(v=>+(v>=.5));assert.equal(b[0]^b[1]^b[2],0);cnt[4*b[0]+2*b[1]+b[2]]++;}
 for(const j of [0,3,5,6])assert.ok(Math.abs(cnt[j]/20000-.25)<.02);
 assert.deepEqual(fullCellFeatures([1,1,1],[1,0,1]).filter(v=>v[1]),[["cell5",1]]);
});
test("Higher-order stress generates parity in full audit counts, with stable marginal law",()=>{
 const c={...EXTRA_DEFAULTS,groups:[1,1,1],drop:0,prior:.5},q=Array.from({length:2},()=>Array.from({length:3},()=>[.5,.5])),next=higherOrderSampler(c,q,random(17),1);
 for(let i=0;i<200;i++){const a=next();assert.equal(a.full.reduce((s,v)=>s^v,0),0);}
});
test("Joint monitoring consumes full cells only after label reveal and detects a strong parity alternative",()=>{
 const c={...EXTRA_DEFAULTS,groups:[1,1,1],u:[[.5,.5,.5],[.5,.5,.5]],rho:[0,0,0],prior:.5,drop:0,m:1000,monitorStress:"higherOrder",monitorDependence:"joint",monitorRef:12000,steps:12000,window:500,shortWindow:100,monitorMin:100,delay:5,changeAt:.2,updateEvery:50,monitorReps:1};
 const r=monitorStudy(c,{kind:"monitor",rep:0,shift:1});
 assert.ok(r.referenceStats.some(v=>v.feature==="x0:cell0"));
 assert.ok(r.eAlarm!==null&&r.eAlarm>=r.switchAt);
 for(const v of r.events)assert.equal(v.released,Math.max(0,v.t-c.delay+1));
});

test("Predetermined triple contrast aggregates parity mass without changing marginal cells",()=>{
 for(let z=0;z<8;z++){const b=[z>>2&1,z>>1&1,z&1];assert.deepEqual(tripleParityFeatures([1,1,1],b),[["parity0_1_2",+(b.reduce((a,v)=>a^v,0)===0)]]);}
 assert.equal(tripleParityFeatures([2,2,2,2],[0,2,1,2]).length,4);
});
test("Triple features are fed only on labelled complete audits and preserve test stream",()=>{
 const c={...EXTRA_DEFAULTS,groups:[1,1,1],u:[[.5,.5,.5],[.5,.5,.5]],rho:[0,0,0],prior:.5,drop:0,m:1000,monitorStress:"higherOrder",monitorDependence:"contrast",monitorRef:4000,steps:4000,window:500,shortWindow:100,monitorMin:100,delay:5,changeAt:.2,updateEvery:50,monitorReps:1};
 const r=monitorStudy(c,{kind:"monitor",rep:0,shift:1}),old=monitorStudy({...c,monitorDependence:"joint"},{kind:"monitor",rep:0,shift:1});
 assert.ok(r.referenceStats.some(v=>v.feature==="x0:parity0_1_2"));
 assert.deepEqual(r.events.map(v=>[v.x,v.ix]),old.events.map(v=>[v.x,v.ix]));
 assert.ok(r.eAlarm!==null&&r.eAlarm>=r.switchAt);
 for(const v of r.events)assert.equal(v.released,Math.max(0,v.t-c.delay+1));
});

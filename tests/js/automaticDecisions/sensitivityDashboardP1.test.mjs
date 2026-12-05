import test from "node:test";
import assert from "node:assert/strict";
import {CORE,localDashboard,lossParts,transitions,responseProfiles,pairMatrix,switchDiagnostics,aggregateInteractions,p2Domain,patternRegistry,gridInteractionEvidence} from "../../../gui/src/automaticDecisions/sensitivityDashboard.js";
const c={b:6,f:2,d:.6,c:1.25,alpha:.05},limits={coverage:.5,loss:3,fn:.2,fp:.2},methods=[3,4,6,7,8,9,10,11];
const row=(method,fn=.1)=>({method,coverage:.8,fn,fp:.05,miss:.04,false:.03,true_positive:.36,loss:6*.04+2*.03+.6*.36+1.25*.2,tight:.7,upperRisk:2,certificateScope:method===6?"conditional_pointwise":"not_claimed"});
const unit=(x,rep)=>({x,rep});
const rec=(x,rep,fn=.1)=>({unit:unit(x,rep),modelConfig:c,comparison:methods.map(m=>row(m,fn))});
test("A2 P1 loss decomposition uses per-point costs, rejects inconsistent ledger",()=>{
 const a=lossParts(row(6),c);assert.ok(Math.abs(a.total-row(6).loss)<1e-10);assert.equal(lossParts({...row(6),loss:99},c),null);assert.equal(lossParts({...row(6),true_positive:null},c),null);
});
test("A2 P1 finite maps exclude oracle, check all repetitions, expose conditional margins separately",()=>{
 const p=[unit(0,0),unit(0,1),unit(1,0),unit(1,1)],r=[rec(0,0),rec(0,1),rec(1,0),rec(1,1,.3)],d=localDashboard(c,r,p,limits);
 assert.equal(d[0].status,"empirical_all_repeats");assert.ok(!d[0].methods.includes(10));assert.equal(d[1].status,"no_candidate");assert.ok(d[1].candidates.find(x=>x.method===6).worst.fn<0);
 assert.equal(d[0].candidates.find(x=>x.method===6).conditional.fn,undefined);assert.equal(d[0].candidates.find(x=>x.method===3).conditional.loss,null);
 assert.equal(localDashboard(c,[r[0],r[0]],p,limits)[0].status,"incomplete");
});
test("A2 P1 transitions detect reentry, never bridge missing points",()=>{
 const p=[0,1,2,3].map(x=>unit(x,0)),r=[rec(0,0),rec(1,0,.4),rec(2,0),rec(3,0,.4)],d=localDashboard(c,r,p,limits);
 assert.deepEqual(transitions(d,6,"fn").map(x=>x.direction),["violation","reentry","violation"]);assert.equal(transitions(localDashboard(c,r.filter(x=>x.unit.x!==1),p,limits),6,"fn").length,1);
});
test("A2 P1 profiles preserve undefined points and separate metric completeness",()=>{
 const r=responseProfiles([{x:1},{x:2}],[{x:1,method:6,complete:true,plannedReps:2,loss:.4,lossN:2,fn:.2,fnN:1}],6);
 assert.equal(r[0].loss,.4);assert.equal(r[0].fn,null);assert.equal(r[1].loss,null);
});
test("A2 P1 pair matrix is symmetric, diagonal and missing pair undefined",()=>{
 const a=pairMatrix(["a","b","c"],[{factor1:"b",factor2:"a",second:-.2,secondLow:-.3,secondHigh:.1,complete:true}]);assert.equal(a[0].cells[1].value,-.2);assert.equal(a[1].cells[0].value,-.2);assert.equal(a[0].cells[0].value,null);assert.equal(a[2].cells[0].value,null);
});
test("A2 P1 switching conservation and missingness",()=>{
 const matrix=[[.2,.1,.1],[.05,.2,.05],[.1,.1,.1]],r={matrix,complete:true,mass:.5},v=switchDiagnostics(r);assert.ok(v);assert.ok(Math.abs(v.fromOperator-.2)<1e-10);assert.equal(switchDiagnostics({...r,mass:.1}),null);assert.equal(switchDiagnostics({...r,complete:false}),null);
});
test("A2 P1 interaction aggregation preserves signed components, M strata and counterexamples",()=>{
 const r=[{policy:"M6",metric:"loss",m:500,rep:0,contrast:-.1,structural:-.2,switching:.1},{policy:"M6",metric:"loss",m:500,rep:1,contrast:.2,structural:.3,switching:-.1},{policy:"M6",metric:"loss",m:2000,rep:0,contrast:.1,structural:.2,switching:-.1}],a=aggregateInteractions(r,.05,2);
 assert.equal(a.length,2);assert.equal(a[0].complete,true);assert.ok(Math.abs(a[0].stats.contrast.effect-.05)<1e-10);assert.equal(a[0].counterexamples.length,1);assert.equal(a[1].stats.contrast.effect,null);
});
test("A2 P1 planned P2 map does not conceal missing cells",()=>{
 const p=[{profile:"base",i:0,points:[{values:{m:1}}]},{profile:"base",i:1,points:[{values:{m:2}}]}],d=p2Domain(p,[{profile:"base",point:0,values:'{"m":1}',status:"empirical_mean_only",methods:[6],loss:.2}]);assert.equal(d[0].values.m,1);assert.equal(d[1].status,"not_evaluated");
});
test("A2 P1 registry keeps discovery, fresh and targeted evidence distinct",()=>{
 const r={rules:[{id:1,conditions:[],discovery:{n:8},confirmation:{n:5},status:"not_reproduced",exceptions:[{kind:"opposite"}]}]},p={fresh:{rules:[{id:1,conditions:[{factor:"m",cut:2,side:"low"}],discovery:{n:12},confirmation:{n:8},significant:true,pHolm:.01,exceptions:[]}]},targeted:{rules:[{id:1,exceptions:[{kind:"below_margin"}]}]}},a=patternRegistry(r,p);assert.equal(a.length,2);assert.equal(a[0].status,"not_reproduced");assert.equal(a[0].opposite,1);assert.equal(a[1].status,"prospective_support");assert.deepEqual(a[1].exceptions.map(x=>x.source),["targeted"]);assert.notDeepEqual(a[0].conditions,a[1].conditions);
});

test("A2 P1 grid interaction evidence preserves undefined cells and signs",()=>{
 const pts=[{x:0,y:0},{x:1,y:0},{x:1,y:1}],base={kind:"interaction",method:6,metric:"loss",complete:true,n:2,plannedN:2},a=gridInteractionEvidence(pts,[{...base,x:0,y:0,effect:0},{...base,x:1,y:1,effect:.2,low:.1,high:.3}],6,"loss");assert.deepEqual(a.counts,{negative:0,zero:1,positive:1,undefined:1});assert.equal(a.counterexamples.length,1);
});

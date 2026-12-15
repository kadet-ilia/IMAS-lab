import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {batchPlan,batchDesign,sobolPoints,batchSummary} from "../../../gui/src/automaticDecisions/batchStudy.js";
const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],m:300,reps:2,batchTarget:"exact",factor:"prior",from:.1,to:.6,factor2:"drop",from2:0,to2:.9,levels:3,levels2:4,batchN:128};
test("Full grid has distinct input configurations and unique repeat seeds",()=>{const p=studyPlan("batch",c);assert.equal(p.length,24);assert.equal(new Set(p.map(v=>JSON.stringify(v.values))).size,12);assert.equal(new Set(p.map(v=>v.seed)).size,24);assert.deepEqual(p,batchPlan(c));});
test("LHS covers each one-dimensional stratum exactly once",()=>{const z={...c,batchDesign:"lhs"},p=batchDesign(z);assert.equal(p.length,128);for(const [k,l,h] of [["prior",.1,.6],["drop",0,.9]])assert.equal(new Set(p.map(v=>Math.floor(128*(v[k]-l)/(h-l)))).size,128);assert.deepEqual(p,batchDesign(z));});
test("Batch exact uses existing model and aggregates only completed repeats",()=>{const p=studyPlan("batch",c),r=p.slice(0,3).map(u=>evaluateUnit("batch",c,u,p.length)),s=summarizeStudy("batch",c,r);assert.equal(s.rows.length,3);assert.equal(s.aux.length,2);assert.equal(s.aux[0].reps,2);assert.equal(s.aux[1].lossSD,null);assert.ok(r.every(v=>v.summary[0].coverage>=0&&v.primary.counts.length===2));assert.throws(()=>batchPlan({...c,factor2:"prior"}));});
test("Cross stress does not claim nominal assumptions",()=>{const z={...c,batchTarget:"cross",batchStress:.5},p=studyPlan("batch",z),r=evaluateUnit("batch",z,p[0],p.length);assert.equal(r.summary[0].assumptionsValid,false);assert.equal(r.primary.eta,.5);});

test("Reject invalid simulation dimensions before creating workers",()=>{
 assert.throws(()=>batchPlan({...c,batchTarget:"optimal",steps:0}));
 assert.throws(()=>batchPlan({...c,batchTarget:"queue",operators:0}));
 assert.throws(()=>batchPlan({...c,batchTarget:"queue",service:0}));
});

test("Multifactor full grid, LHS and Sobol cover reproducible axes",()=>{
 const axes=[{factor:"prior",lo:.1,hi:.6,levels:3},{factor:"drop",lo:0,hi:.8,levels:4},{factor:"rhoScale",lo:0,hi:1,levels:2}];
 const z={...c,batchAxes:axes};assert.equal(batchPlan({...z,batchDesign:"grid"}).length,48);
 for(const design of ["lhs","sobol"]){const q={...z,batchDesign:design,batchN:128},a=batchDesign(q);assert.deepEqual(a,batchDesign(q));for(const v of axes)assert.equal(new Set(a.map(p=>Math.floor(128*(p[v.factor]-v.lo)/(v.hi-v.lo)))).size,128);}
 const a=sobolPoints(16,3,17);assert.equal(new Set(a.map(v=>JSON.stringify(v))).size,16);
});
test("Extended target executes actual rare, joint and POMDP kernels; incompatible factors rejected",()=>{
 const z={...c,reps:1,levels:2,levels2:2,batchTarget:"rare",batchOptions:{mcN:1000,mcExact:true}};
 const u=batchPlan(z)[0],r=evaluateUnit("batch",z,u);assert.equal(r.summary.length,3);assert.ok(r.primary.seeds.length===3);
 const q={...z,batchTarget:"dependence",batchOptions:{depCalibration:"joint",depN:1000}};assert.equal(evaluateUnit("batch",q,batchPlan(q)[0]).summary.length,3);
 assert.throws(()=>batchPlan({...z,batchOptions:{unrecognized:1}}));
 assert.throws(()=>batchPlan({...z,batchTarget:"pomdp",batchOptions:{}}));
 const v={...z,batchTarget:"pomdp",factor2:"c",from2:.5,to2:1.5,batchOptions:{pomdpHorizon:1}};
 assert.equal(evaluateUnit("batch",v,batchPlan(v)[0]).summary.length,6);
});

test("Batch summary preserves authoritative run metadata and export column order",()=>{
 const records=[{unit:{case:7,rep:2,seed:123,values:{case:90,rep:91,seed:92,prior:.3}},summary:[{case:80,rep:81,seed:82,policy:"M6",loss:.1,coverage:1,ms:99}],ms:12}];
 const {rows,aux}=batchSummary(records);
 assert.deepEqual(rows,[{case:7,rep:2,seed:123,prior:.3,policy:"M6",loss:.1,coverage:1,ms:12}]);
 assert.deepEqual(Object.keys(rows[0]).slice(0,3),["case","rep","seed"]);
 assert.equal(aux[0].case,7);
 assert.equal(aux[0].reps,1);
});

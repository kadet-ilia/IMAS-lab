import test from "node:test";
import assert from "node:assert/strict";
import {individualGeometry,individualIndex,individualCompletionMaximum,individualMARMaximum,identifyIndividualMAR,individualMARPoint} from "../../../gui/src/automaticDecisions/individualMAR.js";
import {latentGlobalMaximum,identifyLatent} from "../../../gui/src/automaticDecisions/latentIdentification.js";
import {validateObservations} from "../../../gui/src/automaticDecisions/dataValidation.js";
import {EXTRA_DEFAULTS,validateStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const tol=1e-7;
const contains=(a,v)=>a[0]<=v+tol&&v<=a[1]+tol;
test("Individual pattern alphabet preserves identities",()=>{
 const G=individualGeometry(3);
 assert.equal(G.full.length,8);assert.equal(G.patterns.length,27);
 assert.ok(G.patterns.every((o,i)=>individualIndex(o)===i));
 assert.ok(G.byFull.every(a=>a.length===8));
 assert.notEqual(individualIndex([0,null]),individualIndex([null,0]));
 assert.throws(()=>individualGeometry(4));
});
test("Arbitrary completion exact extrema and independent single-agent MAR value",()=>{
 const hist=[400,150,450],a=identifyIndividualMAR(1,hist,0,{arbitrary:true});
 assert.ok(a.compatible);assert.ok(Math.abs(a.components[1][0]-.45)<tol&&Math.abs(a.components[1][1]-.85)<tol);
 const b=identifyIndividualMAR(1,hist,0,{maxNodes:31});
 assert.ok(contains(b.components[1],.75));
 assert.ok(b.components[1][0]>=a.components[1][0]-tol&&b.components[1][1]<=a.components[1][1]+tol);
 assert.ok(b.compatible);assert.ok(b.runs.some(v=>v.witness&&Math.abs(v.witness.q[1]-.75)<tol));
});
test("MAR with pattern dependence on observed coordinate and asymmetric full law",()=>{
 const q=[.12,.18,.28,.42],hist=[0,0,0,180,48,72,280,168,252],G=individualGeometry(2),fit=identifyIndividualMAR(2,hist,.002,{maxNodes:7});
 for(let o=0;o<G.patterns.length;o++)assert.ok(contains(fit.likelihood[o],G.matches[o].reduce((s,y)=>s+q[y],0)));
 assert.ok(contains(fit.components[1],.46));
 const base=identifyIndividualMAR(2,hist,.002,{arbitrary:true});
 if(fit.compatible)for(let o=0;o<G.patterns.length;o++)assert.ok(fit.likelihood[o][0]>=base.likelihood[o][0]-tol&&fit.likelihood[o][1]<=base.likelihood[o][1]+tol);
});
test("Bounded individual MNAR with hidden-state dependent delivery",()=>{
 const hist=[320,320,360],a=identifyIndividualMAR(1,hist,.001,{calibrationRatio:2,maxNodes:15});
 assert.ok(contains(a.components[1],.6));
 const b=identifyIndividualMAR(1,hist,.001,{arbitrary:true});
 if(a.compatible)assert.ok(a.components[1][0]>=b.components[1][0]-tol&&a.components[1][1]<=b.components[1][1]+tol);
 assert.ok(a.runs.every(r=>!r.witness||r.witness.residual<=tol));
 assert.throws(()=>individualMARMaximum(1,hist,.01,[0,1],{calibrationRatio:.9}));
});
test("Operational probability ratio and prior shift enlarge posterior bounds",()=>{
 const F={compatible:true,ratio:1,priorBounds:[.3,.3],T:{low:[[[1,.8,.2]],[[1,.2,.8]]],high:[[[1,.8,.2]],[[1,.2,.8]]]}};
 const a=individualMARPoint(EXTRA_DEFAULTS,F,[[1]]),b=individualMARPoint(EXTRA_DEFAULTS,{...F,ratio:3,priorBounds:[.2,.4]},[[1]]);
 const p=.3*.8/(.3*.8+.7*.2);
 assert.ok(contains(a,p));assert.ok(b[0]<=a[0]&&b[1]>=a[1]);
 assert.deepEqual(individualMARPoint(EXTRA_DEFAULTS,{...F,compatible:false},[[1]]),[0,1]);
});
test("Prior nonlinear count solver includes known feasible law and preserves outer bounds",()=>{
 // J and M independent with uniform delivery conditional on J,M.
 const hist=[200,150,150,120,160,220],q=[.24,.32,.44]; // m=1 must match E[J]/2=.60 -> [120,180]
 hist[1]=120;hist[2]=180;
 const v=latentGlobalMaximum(2,hist,0,"uniform",1,[0,1,0],{maxNodes:7});
 assert.ok(v.upper>=q[1]-tol);
 const a=identifyLatent(2,hist,0,"uniformGlobal",1,{maxNodes:7});
 assert.ok(a.components.every((r,i)=>contains(r,q[i])));
});
const dataset={schema:"imas-e2-observations-v1",groups:[1],synthetic:true,source:"E2.22 deterministic control",rows:Array.from({length:300},(_,i)=>({time:i,x:i%2,agents:[[i%5===0?null:i%2]]}))};
test("Three individual modes integrate into Data; test labels never influence fits or actions",()=>{
 for(const mode of ["marIndividual","mnarIndividual","completionIndividual"]){
  const c={...EXTRA_DEFAULTS,calibrationMode:"latentLP",latentMask:mode,latentGlobalNodes:3,marCalibrationRatio:2,marLatentTV:.02,marDeliveryRatio:1.5};
  validateStudy("data",c);
  const a=validateObservations(dataset,c),b=validateObservations({...dataset,rows:dataset.rows.map((r,i)=>i<a.split.cut?r:{...r,x:1-r.x})},c);
  assert.equal(a.version,"E2-data-individual-pattern-v1");assert.equal(a.partial.latent.mode,mode);assert.equal(a.summary.length,4);assert.equal(a.certified,false);
  assert.deepEqual(a.partial.latent,b.partial.latent);assert.deepEqual(a.trace.map(r=>r.action),b.trace.map(r=>r.action));
  assert.ok(a.trace.every(r=>r.lo>=0&&r.hi<=1&&r.lo<=r.hi));
 }
});
test("All missing individual observations do not identify the latent vector",()=>{
 const a=identifyIndividualMAR(2,[1000,0,0,0,0,0,0,0,0],0,{maxNodes:3});
 assert.ok(a.components.every(r=>contains(r,0)&&contains(r,1)));
});

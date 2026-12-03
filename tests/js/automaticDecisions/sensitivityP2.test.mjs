import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {P2_DEFAULTS,correctedHalf,estimateIndices,bootstrapIndices,conditionalFGM,drawConditional,p2Plan,evaluateP2,summarizeP2,validateP2} from "../../../gui/src/automaticDecisions/sensitivityP2.js";
const c={...BASE,...P2_DEFAULTS,groups:[2,2,2],m:30,seed:42,p2N:8,p2R:2,p2Bootstrap:99,p2Factors:JSON.stringify([{id:"prior",min:.1,max:.6},{id:"drop",min:.1,max:.7}]),requiredCoverage:0,riskLimit:100,safeFN:1,safeFP:1,experiment:"globalP2"};
const near=(x,y,t=1e-9)=>assert.ok(Math.abs(x-y)<=t,JSON.stringify([x,y,t]));
test("P2 noise correction, known additive and interaction indices",()=>{
 near(correctedHalf([2,4],[1,1]),1.5);
 const a={v:2,noise:.3,h:{1:1,2:1},all:3};const x=estimateIndices([a,a],2,false);near(x.factors[0].first,.5);near(x.factors[0].total,.5);near(x.pairs[0].second,0);
 const b={...a,h:{1:2,2:2}};const y=estimateIndices([b,b],2,false);near(y.pairs[0].second,1);near(y.factors[0].total,1);
 assert.equal(estimateIndices([{...a,v:0}],2,false).factors[0].first,null);
 const z=bootstrapIndices([a,a],2,false,99,.05,12);near(z.factors[0].firstLow,.5);near(z.factors[0].firstHigh,.5);
});
test("P2 conditional FGM inverse and Shapley allocation",()=>{
 for(const u of [.1,.5,.9])for(const w of [.05,.6,.95]){const v=conditionalFGM(u,w,.8);near(v+.8*(1-2*u)*v*(1-v),w);}
 const h=drawConditional([.3,.7,.5],1,()=>.4,.8);near(h[0],.3);
 const a={v:2,noise:0,h:{1:.8,2:1.6},all:3},s=estimateIndices([a,a],2,true);near(s.factors[0].shapley,.7);near(s.factors[1].shapley,.3);near(s.factors.reduce((z,v)=>z+v.shapley,0),1);
});
test("P2 independent design, repeatability, uncertainty and dependent plan",()=>{
 for(const experiment of ["globalP2","dependentP2"]){const z={...c,experiment},p=p2Plan(z);assert.equal(p.length,8);assert.deepEqual(p,p2Plan(z));const r=p.map(u=>evaluateP2(z,u)),s=summarizeP2(z,r);
 assert.ok(s.p2.complete&&s.rows.length);assert.ok(s.rows.some(v=>v.method===6&&v.metric==="loss"));assert.ok(s.rows.every(v=>v.R===2));assert.ok(s.rows.every(v=>v.diagnostic!=="diagnostic_pass"));assert.notEqual(r[0].points[0].seed,r[1].points[0].seed);assert.equal(r[0].points[0].seed,r[0].points[2].seed);
 assert.equal(summarizeP2(z,r.slice(0,4)).p2.complete,false);}
});
test("P2 factor constraints, finite plan, all eight frozen article scenarios",()=>{
 assert.throws(()=>validateP2({...c,p2Factors:JSON.stringify([{id:"b",min:.1,max:1},{id:"d",min:.2,max:2}])}));
 assert.throws(()=>validateP2({...c,experiment:"dependentP2",p2Factors:JSON.stringify([{id:"m",min:10,max:20},{id:"drop",min:.1,max:.3}])}));
 const f={...c,experiment:"factorialP2"},p=p2Plan(f),s=summarizeP2(f,p.map(u=>evaluateP2(f,u)));assert.equal(p.length,4);assert.equal(s.p2.domains.length,4);assert.ok(s.p2.domains.every(v=>!v.methods.includes(10)));
 const z={...c,experiment:"scenarioP2",p2ScenarioM:"30"},q=p2Plan(z),r=q.map(u=>evaluateP2(z,u)),a=summarizeP2(z,r);assert.equal(q.length,8);assert.equal(a.rows.length,64);assert.ok(a.rows.filter(v=>v.method===6&&[4,7,8].includes(v.scenario)).every(v=>v.tight===null));
});

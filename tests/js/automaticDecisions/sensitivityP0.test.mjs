import test from "node:test";
import assert from "node:assert/strict";
import {BASE,exactExt} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {METHODS,compute} from "../../../gui/src/automaticDecisions/kernel.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {pairedContrast,sensitivityMetrics,sensitivityStats} from "../../../gui/src/automaticDecisions/sensitivityResults.js";
const c={...EXTRA_DEFAULTS,...BASE,groups:[2,2,2],m:100,reps:2,seed:42,experiment:"two",levels:2,levels2:2,from:0,to:1,from2:0,to2:.5};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,JSON.stringify([a,b]));
test("P0: additive exact comparison retains frozen M6 and M7 and normalizes all actions",()=>{
 const a=exactExt(c,null,true),b=exactExt(c,a.counts,true,true);
 assert.deepEqual(b.comparison.map(v=>v.method),METHODS);
 for(const k of ["coverage","loss","miss","false"]){close(a[k],b.comparison.find(v=>v.method===6)[k]);close(a.m7[k],b.comparison.find(v=>v.method===7)[k]);}
 for(const v of b.comparison){close(v.coverage,v.miss+v.false+v.true_positive+v.true_negative);close(v.loss,c.b*v.miss+c.f*v.false+c.d*v.true_positive+c.c*(1-v.coverage));}
});
test("P0: conditional error denominators, missing values and paired intervals",()=>{
 const r=sensitivityMetrics({coverage:.5,miss:.1,false:.2},.25);close(r.fn,.4);close(r.fp,.2/.75);close(r.correctAuto,.2);close(r.autoError,.6);
 assert.equal(sensitivityMetrics({coverage:0,miss:0,false:0},.25).autoError,null);
 assert.equal(sensitivityStats([null,undefined,NaN],.05).mean,null);
 assert.equal(pairedContrast([null,2],.05).low,null);
 assert.equal(pairedContrast([1,1],.05).low,1);
});
test("P0: comparisons, matched four-corner contrasts, incomplete records, scope",()=>{
 const p=studyPlan("sensitivity",c),r=p.map(u=>evaluateUnit("sensitivity",c,u,p.length)),s=summarizeStudy("sensitivity",c,r);
 assert.equal(s.rows.length,4);assert.equal(s.comparison.length,4*METHODS.length);
 assert.ok(s.comparison.every(v=>v.complete&&v.reps===2));
 assert.ok(s.comparison.filter(v=>v.method!==6).every(v=>v.tight===null&&v.certificateScope==="not_claimed"));
 const x=s.contrasts.find(v=>v.kind==="interaction"&&v.method===6&&v.metric==="loss"&&v.x===1&&v.y===.5);assert.equal(x.n,2);close(x.effect,s.rows.find(v=>v.x===1&&v.y===.5).interaction);
 const partial=summarizeStudy("sensitivity",c,r.slice(1));assert.ok(partial.contrasts.some(v=>!v.complete));assert.ok(partial.comparison.some(v=>!v.complete));
 assert.throws(()=>studyPlan("sensitivity",{...c,from:0,to:0}));assert.throws(()=>studyPlan("sensitivity",{...c,rho:[0,0,0]}));
});
test("P0: global estimates are explicitly conditional on fixed calibration seed",()=>{
 for(const experiment of ["sobol","morris"]){const z={...c,experiment,sobolN:4},p=studyPlan("sensitivity",z),s=summarizeStudy("sensitivity",z,p.map(u=>evaluateUnit("sensitivity",z,u,p.length)));
 assert.ok(s.globalComparison.some(v=>v.method===10&&v.metric==="fn"));assert.ok(s.globalComparison.every(v=>v.scope==="fixed_calibration_seed"));
 assert.ok(s.globalComparison.filter(v=>v.method!==6).every(v=>v.metric!=="tight"));}
});

test("P0: all eight generalized decisions agree with article kernel for common S3 law and identical counts",()=>{
 const z={...c,mode:"custom",series:"fixed",scenario:3,scenarioParameters:{delivery:1-c.drop},rhoScale:1,family:"l1"};
 const a=compute(z,{s:3,rep:0,m:z.m,series:"fixed"}),b=exactExt(z,a.counts,false,true);
 for(const v of b.comparison){const q=a.rows.fixed.find(r=>r.method===v.method);for(const k of ["coverage","loss","miss","false","true_positive","true_negative"])close(v[k],q[k]);}
});
test("P0: generalized beta-binomial estimates remain finite at extreme margins",()=>{
 const z={...BASE,groups:[50],u:[[0],[1]],rho:[1],m:100,drop:.4};
 const a=exactExt(z,[[[100,...Array(50).fill(0)]],[[...Array(50).fill(0),100]]],false,true);
 assert.ok(a.comparison.every(v=>Number.isFinite(v.loss)&&Number.isFinite(v.coverage)));
});

import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {conditionalRisk,bernsteinValue,classifyBernstein} from "../../../gui/src/automaticDecisions/interactionRegions.js";
import {interactionPoint,symmetricThreeRisk} from "../../../gui/src/automaticDecisions/interactionStudy.js";
const c={...EXTRA_DEFAULTS,experiment:"interactionRegions",interactionRegionMode:"fixed",interactionDepth:5,interactionCross:0,interactionCases:16,groups:[3],u:[[.2],[.8]],rho:[.4],prior:.5,b:1,f:1,d:0,c:.5,m:200,reps:1,interactionLaw:"shock",interactionLevels:2,rhoFrom:.1,rhoTo:.8,dropFrom:.1,dropTo:.8};
const close=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
const refpath=fileURLToPath(new URL("../../../research/automatic-decisions/interaction_exact.py",import.meta.url));
function reference(points){
 const v=spawnSync("python",[refpath,"--points"],{input:JSON.stringify(points),encoding:"utf8",maxBuffer:10e6});
 assert.equal(v.status,0,v.stderr);return JSON.parse(v.stdout);
}
test("Conditional coefficients agree with independent exact rational enumeration, including coupling, negative correlation and beta",()=>{
 const mixed={...c,groups:[2,3],u:[[.2,.3],[.8,.7]],rho:[.2,.2],prior:.35,b:3,f:2,d:.3,c:.9};
 const points=[{config:c,rho:.4},...[-.1,0,.4,.9].flatMap(rho=>[0,.4].map(eta=>({config:{...mixed,interactionCross:eta},rho}))),{config:{...mixed,interactionCross:.3,interactionLaw:"beta"},rho:.5}];
 const expected=reference(points);
 points.forEach(({config,rho},i)=>{
  const a=conditionalRisk(config,rho,123,config.interactionCross);
  a.risk.lossOracle.forEach((v,j)=>close(v,expected[i].coefficients[j]));
  a.risk.mass.forEach(v=>close(v,1));
  assert.ok(a.risk.lossOracle.every((v,k)=>v<=a.risk.lossM6[k]+1e-9));
  if(!config.interactionCross)for(const delta of [0,.3,1]){
   const b=interactionPoint(config,{kind:"interaction",rep:0,i:0,j:0,rho,drop:delta});
   close(bernsteinValue(a.risk.lossOracle,delta),b.lossOracle);
  }
 });
});
test("Bernstein subdivision preserves sign regions, unresolved parts and total length",()=>{
 const a=classifyBernstein([-1,1],.1,.9,6);
 close(a.reduce((s,v)=>s+v.to-v.from,0),.8);
 assert.ok(a.some(v=>v.sign==="positive")&&a.some(v=>v.sign==="negative")&&a.some(v=>v.sign==="unresolved"));
 assert.ok(a.every(v=>v.sign!=="positive"||v.lower>0));
 assert.ok(a.every(v=>v.sign!=="negative"||v.upper<0));
});
test("Symmetric continuous Bayes surface has the analytical negative mixed derivative",()=>{
 const d={...c,interactionRegionMode:"surface",reps:3},p=studyPlan("sensitivity",d);
 assert.equal(p.length,1);
 const r=evaluateUnit("sensitivity",d,p[0]),a=r.summary[0];
 close(a.negative,1);close(a.positive,0);close(a.unresolved,0);
 close(a.loss,symmetricThreeRisk(.2,.8,.8));
 assert.ok(r.regions.every(v=>v.sign==="negative"&&v.upper<0));
});
test("Dependent heterogeneous surface agrees with independent rational corner contrasts",()=>{
 const d={...c,interactionRegionMode:"surface",groups:[2,3],u:[[.2,.3],[.8,.7]],rho:[.2,.2],prior:.35,b:3,f:2,d:.3,c:.9,interactionCross:.4,interactionDepth:4};
 const u=studyPlan("sensitivity",d)[0],r=evaluateUnit("sensitivity",d,u),a=r.summary[0];
 close(a.positive+a.negative+a.nearZero+a.unresolved,1);
 assert.ok(a.stableNodes>0);
 const regions=r.regions.filter(v=>["positive","negative"].includes(v.sign)).slice(0,6);
 assert.ok(regions.length>0);
 const points=regions.flatMap(v=>[{config:d,rho:v.rhoLo},{config:d,rho:v.rhoHi}]),expected=reference(points);
 regions.forEach((v,i)=>{
  const a=expected[2*i].coefficients,b=expected[2*i+1].coefficients,D=b.map((q,j)=>q-a[j]);
  const I=bernsteinValue(D,v.to)-bernsteinValue(D,v.from);
  assert.ok(v.sign==="positive"?I>0:I<0,JSON.stringify(v));
 });
});
test("Asymmetric positive counterexample and reproducible search plan",()=>{
 const d={...c,groups:[9],u:[[.18],[.50]],rho:[.4],prior:.6,b:2.3,f:6.9,d:1.83,c:1.01,rhoFrom:.56,rhoTo:.67,dropFrom:.25,dropTo:.39},p=studyPlan("sensitivity",d),r=evaluateUnit("sensitivity",d,p[0]),a=r.summary.find(v=>v.policy==="Байес");
 close(a.contrast,.00016039577971938002);
 assert.ok(a.witnessContrast>0);
 const ref=reference([{config:d,rho:.56},{config:d,rho:.67}]),D=ref[1].coefficients.map((v,j)=>v-ref[0].coefficients[j]);close(bernsteinValue(D,.39)-bernsteinValue(D,.25),a.contrast);
 const s={...c,interactionRegionMode:"search",interactionCross:.4},plan=studyPlan("sensitivity",s);
 assert.equal(plan.length,16);assert.deepEqual(plan,studyPlan("sensitivity",s));
 assert.equal(new Set(plan.map(v=>JSON.stringify(v.values))).size,16);
 const rows=summarizeStudy("sensitivity",s,[evaluateUnit("sensitivity",s,plan[0])]);assert.equal(rows.rows.length,2);
 assert.throws(()=>studyPlan("sensitivity",{...s,rhoFrom:-.01}));
});

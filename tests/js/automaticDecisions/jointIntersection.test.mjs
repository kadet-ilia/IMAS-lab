import test from "node:test";
import assert from "node:assert/strict";
import {intersectionLaw,intersectionLikelihood,tvSupport} from "../../../gui/src/automaticDecisions/jointIntersection.js";
import {jointLikelihood} from "../../../gui/src/automaticDecisions/jointCalibration.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,String(a)+" != "+String(b));
test("TV transport agrees with existing support and preserves constants",()=>{
 const L=intersectionLaw([2,2],[[12,21,32,35],[35,32,21,12]],.05)[0],h=[.2,.9,0,.4];
 close(tvSupport(h,L.hat,L.radius).value,jointLikelihood(h,L)[1]);
 close(tvSupport(h.map(x=>-x),L.hat,L.radius).value,-jointLikelihood(h,L)[0]);
 assert.deepEqual(intersectionLikelihood([1,1,1,1],L).bounds,[1,1]);
});
test("Marginal objective admits exact feasible analytic bound and dual tightening",()=>{
 const L=intersectionLaw([2,2],[[2500,2500,2500,2500],[2500,2500,2500,2500]],.05)[0];
 // Artificial radii isolate the binding marginal constraint.
 L.radius=.3;L.marginalRadii=[.05,.1];
 const v=intersectionLikelihood([0,0,1,1],L);
 assert.ok(v.bounds[0]<=.45+1e-9&&v.bounds[1]>=.55-1e-9);
 assert.ok(v.bounds[0]>.448&&v.bounds[1]<.552);
 assert.ok(v.gap<.002);
});
test("Every feasible grid point lies inside the certified outer interval",()=>{
 const L=intersectionLaw([2,2],[[25,25,25,25],[25,25,25,25]],.05)[0];
 L.radius=.3;L.marginalRadii=[.1,.15];
 for(const h of [[0,.5,.75,1],[1,0,0,1],[0,1,0,1],[.5,.9,.1,.4]]){
  const v=intersectionLikelihood(h,L),outer=jointLikelihood(h,L);
  assert.ok(v.bounds[0]>=outer[0]-1e-8&&v.bounds[1]<=outer[1]+1e-8);
  for(let i=0;i<=20;i++)for(let j=0;j<=20-i;j++)for(let k=0;k<=20-i-j;k++){
   const q=[i,j,k,20-i-j-k].map(v=>v/20);
   if(q.reduce((s,v)=>s+Math.abs(v-.25),0)/2>.3+1e-12||Math.abs(q[0]+q[1]-.5)>.1+1e-12||Math.abs(q[0]+q[2]-.5)>.15+1e-12)continue;
   const a=q.reduce((s,v,j)=>s+v*h[j],0);assert.ok(a>=v.bounds[0]-1e-9&&a<=v.bounds[1]+1e-9);
  }
 }
});
test("New policy retains original policies and exports dual gap",()=>{
 const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],m:2000,reps:1,depBound:.4,stress:"dependenceRobust",levels:3,depCalibration:"intersection"};
 const u=studyPlan("robustness",c)[2],a=evaluateUnit("robustness",c,u,3),b=evaluateUnit("robustness",{...c,depCalibration:"joint"},u,3);
 assert.deepEqual(a.summary.slice(0,3).map(v=>v.loss),b.summary.map(v=>v.loss));
 assert.equal(a.summary.length,4);assert.ok(a.scope.maxDualGap>=0&&a.scope.weightedDualGap>=0);
 assert.ok(a.summary[3].posteriorMass>.999999);
});

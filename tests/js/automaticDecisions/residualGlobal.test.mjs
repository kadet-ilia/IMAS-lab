import test from "node:test";
import assert from "node:assert/strict";
import {residualModel,residualUpper,residualLikelihood} from "../../../gui/src/automaticDecisions/residualGlobal.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const close=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
const tv=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/2;
test("Exact fixed-marginal binary case: analytic equality-event extrema",()=>{
 const L=residualModel([[.5,.5],[.5,.5]],[0,0],.2),v=residualLikelihood([1,0,0,1],L,{maxNodes:7,tolerance:1e-6});
 close(v.bounds[0],.3);close(v.bounds[1],.7);assert.ok(v.gap<1e-6);
 assert.deepEqual(residualLikelihood([1,1,1,1],L).bounds,[1,1]);
});
test("Nonlinear own-marginal region: exhaustive feasible rational grid and monotone outer bounds",()=>{
 const L=residualModel([[.5,.5],[.4,.6]],[.15,.2],.15);
 for(const h of [[1,0,0,1],[.1,.8,.5,.4],[0,0,1,1]]){
  const v=residualLikelihood(h,L,{maxNodes:7}),w=residualLikelihood(h,L,{maxNodes:1});
  assert.ok(v.bounds[0]>=w.bounds[0]-1e-8&&v.bounds[1]<=w.bounds[1]+1e-8);
  assert.ok(v.gap>=0);
  for(let a=0;a<=20;a++)for(let b=0;b<=20-a;b++)for(let d=0;d<=20-a-b;d++){
   const q=[a,b,d,20-a-b-d].map(v=>v/20),p=q[0]+q[1],r=q[0]+q[2],P=[p*r,p*(1-r),(1-p)*r,(1-p)*(1-r)];
   if(Math.abs(p-.5)>.15+1e-12||Math.abs(r-.4)>.2+1e-12||tv(q,P)>.15+1e-12)continue;
   const obj=q.reduce((s,v,i)=>s+v*h[i],0);assert.ok(obj>=v.bounds[0]-1e-8&&obj<=v.bounds[1]+1e-8,JSON.stringify([q,obj,v.bounds]));
  }
 }
 const v=residualLikelihood([0,0,1,1],L);close(v.bounds[0],.35);close(v.bounds[1],.65);
});
test("Residual optimizer preserves baseline policies and reports bounded work",()=>{
 const c={...EXTRA_DEFAULTS,groups:[1,1],u:[[.2,.3],[.8,.7]],rho:[0,0],m:300,reps:1,levels:2,stress:"dependenceRobust",depCalibration:"residualGlobal",depGlobalNodes:3,depBound:.2},p=studyPlan("robustness",c);
 const r=evaluateUnit("robustness",c,p[1],p.length),b=evaluateUnit("robustness",{...c,depCalibration:"fixed"},p[1],p.length);
 assert.deepEqual(r.summary.slice(0,2).map(v=>v.loss),b.summary.map(v=>v.loss));
 assert.equal(r.summary.length,3);assert.equal(r.summary[2].assumptionsValid,false);
 assert.ok(r.scope.globalCalls>0&&r.scope.globalGap>=0&&r.scope.globalNodes<=r.scope.globalCalls*2*c.depGlobalNodes);
 assert.ok(r.summary[2].width<=r.summary[1].width+1e-9);
});

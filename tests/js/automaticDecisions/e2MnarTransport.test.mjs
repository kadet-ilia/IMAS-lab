import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {MNAR_DEFAULTS,deliveryKernel,deliveryEnvelope,mnarInputs,transportFit,mnarTransportStudy} from "../../../gui/src/automaticDecisions/mnarTransport.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...BASE,...MNAR_DEFAULTS,groups:[2,2,2],m:3000,reps:1,seed:20261240};
const close=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
test("Delivery kernels are normalized, with correct physical support and interval enclosure",()=>{
 for(const n of [1,2,4])for(const d of [0,.5,1]){
  const T=deliveryKernel(n,.35,.75,d),E=deliveryEnvelope(n,[.3,.4],[.7,.8]);
  for(let j=0;j<=n;j++){close(T.reduce((s,v)=>s+v[j],0),1);if(d===0)T.forEach((v,i)=>assert.ok(v[j]>=E[i][j][0]-1e-12&&v[j]<=E[i][j][1]+1e-12));}
 }
 const T=deliveryKernel(1,.3,.7);
 close(T[0][0],.3);close(T[0][1],.7);close(T[1][0],.7);close(T[2][1],.3);
});
test("Exact stationary transfer, no full audit, and incompatible declaration",()=>{
 const I=mnarInputs(1,[50,25,25],[0,0],0,1,[.5,.5],[.5,.5],0),F=transportFit(I);
 assert.equal(F.compatible,true);for(let i=0;i<3;i++){close(F.lp[i][0],[.5,.25,.25][i]);close(F.lp[i][1],[.5,.25,.25][i]);}
 const bad=transportFit(mnarInputs(1,[0,100,0],[0,0],0,1,[0,0],[0,0],0));
 assert.equal(bad.compatible,false);assert.deepEqual(bad.lp,[[0,1],[0,1],[0,1]]);
});
test("Simultaneous finite-sample bounds and no false certificate under stress",()=>{
 const r=mnarTransportStudy(c);assert.equal(r.scope,true);assert.equal(r.compatible,true);assert.equal(r.calibrationIncluded,true);
 const [,a,b,i,l,o]=r.summary;for(const z of [a,b,i,l]){close(z.posteriorMass,1);close(z.violation,0);close(z.unsafePreference,0);}
 assert.ok(l.coverage+1e-8>=Math.max(a.coverage,b.coverage,i.coverage));assert.ok(l.loss<=Math.min(a.loss,b.loss,i.loss)+1e-8);assert.ok(o.loss<=l.loss+1e-8);
 const bad=mnarTransportStudy({...c,mnarDependence:.5});assert.equal(bad.scope,false);assert.equal(bad.summary[4].certificateApplicable,"not_claimed");
});
test("Dispatcher and export",()=>{
 const raw={...EXTRA_DEFAULTS,...c,experiment:"mnarTransport"},plan=studyPlan("sensitivity",raw);
 assert.equal(plan.length,1);assert.equal(plan[0].kind,"mnarTransport");
 const r=evaluateUnit("sensitivity",raw,plan[0],1),o=summarizeStudy("sensitivity",raw,[r]);assert.equal(o.rows.length,6);assert.equal(o.aux.length,6);
});

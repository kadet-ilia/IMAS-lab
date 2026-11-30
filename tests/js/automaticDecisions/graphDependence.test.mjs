import test from "node:test";
import assert from "node:assert/strict";
import {discoverTree,fitGraph,treeMass,treeLikelihood,trueGraphModel,auditGraph,graphBounds} from "../../../gui/src/automaticDecisions/graphDependence.js";
import {jointState} from "../../../gui/src/automaticDecisions/jointCalibration.js";
import {random} from "../../../gui/src/automaticDecisions/kernel.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),close=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
const q=[[[.3,.7],[.2,.3,.5],[.6,.4]],[[.8,.2],[.4,.4,.2],[.1,.9]]],shape=[2,3,2],states=Array.from({length:12},(_,i)=>jointState(shape,i));
test("Chain and quantile laws preserve heterogeneous marginals and agree with independent full enumeration",()=>{
 const H=[[.3,.7],[.8,.1,.4],[.4,.9]];
 for(const kind of ["chain","quantile"])for(const eta of [0,.3,1]){
  const T=trueGraphModel(q,eta,kind);
  for(let x=0;x<2;x++){
   const p=states.map(js=>T.mass(x,js));close(sum(p),1);
   for(let g=0;g<shape.length;g++)for(let j=0;j<shape[g];j++)close(sum(p.filter((_,i)=>states[i][g]===j)),q[x][g][j]);
   close(T.likelihood(x,H),sum(p.map((v,i)=>v*prod(states[i].map((j,g)=>H[g][j])))));
   if(kind==="chain")close(treeLikelihood(T.tree,T.L[x],H),sum(p.map((v,i)=>v*prod(states[i].map((j,g)=>H[g][j])))));
  }
 }
});
test("Independent structure, conditional intervals and exact audit residual",()=>{
 const truth=trueGraphModel(q,.5,"chain"),r=random(20261130),sample=n=>[0,1].map(x=>Array.from({length:n},()=>truth.sample(x,r)));
 const discover=sample(500),fit=sample(3000),audit=sample(2000),tree=discoverTree(shape,discover,"chain"),laws=fitGraph(shape,tree,fit,.025),A=auditGraph(shape,tree,laws,audit,.025,truth,q);
 assert.deepEqual(tree.parent,[-1,0,1]);
 assert.ok(A.every(v=>v.residualExact<1e-12&&v.directUpper>=0));
 const learned=discoverTree(shape,discover,"learned");assert.equal(learned.order.length,3);assert.equal(new Set(learned.order).size,3);
 for(let x=0;x<2;x++){
  const p=states.map(js=>treeMass(tree,laws[x],js));close(sum(p),1);
  const H=[[.2,.9],[.1,.5,.7],[.3,.8]],a=truth.likelihood(x,H),b=graphBounds(tree,laws[x],H,0),d=graphBounds(tree,laws[x],H,A[x].residualUpper,A[x]);
  assert.ok(b[0]<=a&&a<=b[1]);assert.ok(d[0]<=a&&a<=d[1]);
  assert.deepEqual(graphBounds(tree,laws[x],shape.map(n=>Array(n).fill(1)),1,A[x]),[1,1]);
 }
 const q2=[0,1].map(()=>Array.from({length:3},()=>[.5,.5])),Q=trueGraphModel(q2,.5,"quantile"),D=[0,1].map(x=>Array.from({length:100},()=>Q.sample(x,r))),S=discoverTree([2,2,2],D,"chain"),L=fitGraph([2,2,2],S,D,.025);
 assert.ok(auditGraph([2,2,2],S,L,D,.025,Q,q2).every(v=>v.residualExact>.01));
});
const c={...EXTRA_DEFAULTS,groups:[1,1,1],u:[[.15,.2,.3],[.85,.8,.7]],rho:[0,0,0],m:400,reps:1,levels:2,stress:"dependenceRobust",depCalibration:"graph",depGraphStress:"chain",depGraphTopology:"chain",depGraphResidual:0,depBound:.2,depN:1000};
test("Graph experiment preserves budget, exact and scalable modes, scope diagnostics",()=>{
 const p=studyPlan("robustness",c),r=evaluateUnit("robustness",c,p[1],p.length);
 assert.equal(r.summary.length,4);assert.equal(r.graph.discoveryN+r.graph.fitN+r.graph.auditN,c.m);
 assert.ok(r.counts.every(row=>row.every(a=>sum(a)===c.m)));
 assert.ok(r.scope.graphResidualTrueUpper<1e-12);assert.equal(r.summary[2].assumptionsValid,true);
 assert.equal(r.summary[0].assumptionsValid,false);assert.equal(r.summary[3].assumptionsValid,true);
 assert.ok(r.summary.every(v=>v.evaluation==="exact"&&v.loss>=0&&v.coverage>=0&&v.coverage<=1+1e-9));
 const B=13,z={...c,groups:Array(B).fill(1),u:[Array(B).fill(.2),Array(B).fill(.8)],rho:Array(B).fill(0),m:60},v=evaluateUnit("robustness",z,studyPlan("robustness",z)[1]);
 assert.equal(v.summary.length,3);assert.equal(v.scope.graphAuditAvailable,false);assert.equal(v.scope.graphResidualTrueUpper,0);
 assert.equal(v.summary[2].assumptionsValid,true);assert.equal(v.summary[2].evaluation,"mc");
});

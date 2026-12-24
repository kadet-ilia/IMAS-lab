// Reproducible scientific acceptance campaign, distinct from production acceptance.
import fs from "node:fs";
import assert from "node:assert/strict";
import {BASE} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random,DEFAULTS} from "../../gui/src/automaticDecisions/kernel.js";
import {P2_DEFAULTS,drawJoint,drawConditional,correctedHalf,estimateIndices,p2Plan,evaluateP2,summarizeP2} from "../../gui/src/automaticDecisions/sensitivityP2.js";
const near=(x,y,t)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=t,JSON.stringify({x,y,t}));
const N=32768,R=4,baseSeed=20261203;
function benchmark(kind){
 const dep=kind==="fgm",k=dep?.8:0,r=random(baseSeed+(dep?19:kind==="interaction"?11:0)),blocks=[];
 const g=u=>dep?u[0]:kind==="interaction"?(u[0]-.5)*(u[1]-.5):u[0]+2*u[1];
 for(let i=0;i<N;i++){const a=drawJoint(2,r,k),b=drawJoint(2,r,k),h1=dep?drawConditional(a,1,r,k):[a[0],b[1]],h2=dep?drawConditional(a,2,r,k):[b[0],a[1]],noise=Array.from({length:R},()=>2*r()-1),evalAt=u=>noise.map(e=>g(u)+u[0]*e),A=evalAt(a),B=evalAt(b);
  const variance=v=>v.reduce((s,x)=>s+(x-v.reduce((z,y)=>z+y,0)/R)**2,0)/(R-1);
  blocks.push({v:correctedHalf(A,B),noise:(variance(A)+variance(B))/2,h:{1:correctedHalf(A,evalAt(h1)),2:correctedHalf(A,evalAt(h2))}});
 }
 const e=estimateIndices(blocks,2,dep),target=dep?{v:1/12,shapley:[1-k*k/18,k*k/18]}:kind==="interaction"?{v:1/144,first:[0,0],total:[1,1],second:1}:{v:5/12,first:[.2,.8],total:[.2,.8],second:0};
 near(e.v,target.v,kind==="interaction"?.002:.012);near(e.noise,1/9,.008);
 if(dep)e.factors.forEach((v,i)=>near(v.shapley,target.shapley[i],.05));
 else{e.factors.forEach((v,i)=>{near(v.first,target.first[i],kind==="interaction"?.16:.06);near(v.total,target.total[i],kind==="interaction"?.16:.06);});near(e.pairs[0].second,target.second,kind==="interaction"?.22:.09);}
 return {kind,N,R,estimate:e,target,tolerances:"prespecified; deterministic seeds; not coverage test"};
}
const benchmarks=["additive","interaction","fgm"].map(benchmark);
const small={...BASE,...P2_DEFAULTS,groups:[2,2,2],m:200,seed:baseSeed,p2N:32,p2R:3,p2Bootstrap:199,requiredCoverage:.5,riskLimit:1.25,safeFN:.05,safeFP:.05,p2Factors:JSON.stringify([{id:"prior",min:.1,max:.6},{id:"drop",min:.1,max:.7},{id:"c",min:.5,max:2}]),p2Alternative:JSON.stringify([{id:"prior",min:.15,max:.55,law:"triangular"},{id:"drop",min:.1,max:.7},{id:"c",min:.6,max:1.8,law:"triangular"}])};
const campaigns=[];
for(const experiment of ["globalP2","dependentP2","factorialP2","scenarioP2"]){
 const config=experiment==="scenarioP2"?{...small,experiment,groups:DEFAULTS.groups,u:DEFAULTS.u,rho:DEFAULTS.rho,p2R:6,p2ScenarioM:"500,2000,100000",p2Alternative:""}:{...small,experiment};
 const plan=p2Plan(config),records=plan.map(u=>evaluateP2(config,u)),summary=summarizeP2(config,records);
 assert.equal(summary.p2.complete,true);
 if(experiment==="scenarioP2")assert.equal(summary.rows.length,8*3*8);
 campaigns.push({experiment,config,records,summary});console.log(experiment+" blocks="+records.length+" rows="+summary.rows.length);
}
fs.writeFileSync(process.argv[2]??"e2-sensitivity-p2.json",JSON.stringify({schema:"e2-sensitivity-p2-acceptance-1",benchmarks,campaigns}));
console.log("E2 sensitivity P2 JavaScript campaign complete");

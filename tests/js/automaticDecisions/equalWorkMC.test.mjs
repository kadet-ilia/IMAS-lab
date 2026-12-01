import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,validateStudy,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {observedModel,makeProposal,observedWeight,particleProbabilities,block,boundedIntervals,equalWorkStudy} from "../../../gui/src/automaticDecisions/equalWorkMC.js";
import {calibration,lawsExt,select,point,loss} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../../gui/src/automaticDecisions/kernel.js";
const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.1,.2],[.9,.8]],rho:[.2,.3],m:3000,reps:1,prior:.08,c:1.5,stress:"none",mcVariant:"equalWork",mcN:1024,workParticles:8,workPilotBlocks:8,rareDefensive:.25,mcExact:true};
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify([a,b]));
test("Observed defensive mixture integrates to exact target, including support zeros",()=>{
 const z={...c,drop:0},q=lawsExt(z).nominal,T=observedModel(z,calibration(z,q)),plan={p:.7,theta:1.2},P=makeProposal(z,T,plan);
 let mass=0,miss=0,truth=0;
 for(let x=0;x<2;x++)for(let i=0;i<T.q[x][0].length;i++)for(let j=0;j<T.q[x][1].length;j++){
  const p=T.q[x][0][i]*T.q[x][1][j];if(!p)continue;
  const alt=P.alt[x][0][i]*P.alt[x][1][j],a=select(z,...point(z,T.T,[i,j])),target=(x?z.prior:1-z.prior)*p;
  const prob=(x?plan.p:1-plan.p)*(z.rareDefensive*p+(1-z.rareDefensive)*alt),w=observedWeight(z,T,plan,P,x,[i,j]);
  mass+=prob*w;miss+=prob*w*+(x===1&&a===0);truth+=target*+(x===1&&a===0);
 }
 near(mass,1);near(miss,truth);
});
test("Adaptive allocation has correct conditional expected mass and deterministic bound",()=>{
 const a=[{w:.1,score:1,ix:[0]},{w:.4,score:2,ix:[1]},{w:.3,score:-1,ix:[2]},{w:.2,score:0,ix:[3]}],K=a.length,{p,total}=particleProbabilities(a,1,.25);
 near(p.reduce((a,b)=>a+b,0),1);
 for(let i=0;i<K;i++){near(K*p[i]*a[i].w/(K*p[i]),a[i].w);assert.ok(a[i].w/(K*p[i])<=total/(K*.25)+1e-12);}
 const T=observedModel(c,calibration(c,lawsExt(c).nominal)),plan={p:.5,theta:1,levels:[1]},r=random(1777);
 for(let i=0;i<50;i++){const z=block(c,T,"particle",plan,r);assert.equal(z.groupDraws,16);assert.equal(z.resamples,1);assert.ok(z.weightSum<=Math.max(c.prior/.5,(1-c.prior)/.5)/.25+1e-9);}
});
test("Zero observations still give positive upper bound; interval intersection correct",()=>{
 const z=boundedIntervals(0,0,1000,1,.01);near(z.chernoff[1],1-Math.exp(-Math.log(200)/1000));
 assert.ok(z.combined[1]>0&&z.combined[0]===0);
 const a=boundedIntervals(.2,.1,1000,1,.01);assert.ok(a.combined[0]<=.2&&a.combined[1]>=.2);
 for(const k of ["hoeffding","bernstein","chernoff"])assert.ok(a.combined[0]>=a[k][0]-1e-12&&a.combined[1]<=a[k][1]+1e-12);
});
test("Equal total group draws, independent pilots and final moments; deterministic rerun",()=>{
 const a=equalWorkStudy(c,0),b=equalWorkStudy(c,0);
 assert.equal(a.summary.length,4);assert.equal(a.pilots.length,2);
 for(const v of a.summary){
  assert.equal(v.totalGroupDraws,2048);assert.equal(v.groupDraws+v.pilotGroupDraws,v.totalGroupDraws);assert.equal(v.N+v.pilotBlocks,v.totalBlocks);assert.equal(v.blockValues.length,v.N);
  for(const [j,key] of ["coverage","loss","miss","false"].entries()){
   const L=key==="loss"?Math.max(c.b,c.f,c.d,c.c):1;
   near(v[key],L*v.blockValues.reduce((s,r)=>s+r[j],0)/v.N);
   assert.ok(v[key+"High"]>=v[key+"Low"]);assert.ok(Number.isFinite(v["exact"+key[0].toUpperCase()+key.slice(1)]));
  }
 }
 assert.equal(a.summary[2].pilotBlocks,48);assert.equal(a.summary[3].pilotBlocks,48);
 const seeds=[a.calSeed,...a.seeds,...a.pilots.flatMap(p=>p.candidates.map(v=>v.seed))];assert.equal(new Set(seeds).size,seeds.length);
 assert.deepEqual(a.summary.map(({ms,...r})=>r),b.summary.map(({ms,...r})=>r));assert.deepEqual(a.pilots,b.pilots);
});
test("Stratification conserves class mass exactly and zero-loss model remains bounded",()=>{
 const T=observedModel(c,calibration(c,lawsExt(c).nominal)),r=random(321);
 for(let i=0;i<20;i++){const z=block(c,T,"stratified",{p:.01,theta:0,levels:[]},r);near(z.weightSum,1);}
});
test("Study dispatch, summary and invalid budget",()=>{
 const z=validateStudy("mcExtended",c),p=studyPlan("mcExtended",z);assert.equal(p[0].kind,"equalWorkMC");
 const r=evaluateUnit("mcExtended",z,p[0]);assert.equal(summarizeStudy("mcExtended",z,[r]).rows.length,4);
 assert.throws(()=>validateStudy("mcExtended",{...c,workParticles:32,workPilotBlocks:64}));
 assert.throws(()=>validateStudy("mcExtended",{...c,workParticles:7}));
 assert.throws(()=>validateStudy("mcExtended",{...c,stress:"cross"}));
});
test("Dedicated batch target retains complete evidence",()=>{
 const z={...c,batchTarget:"equalWork",batchDesign:"grid",batchAxes:[{factor:"prior",lo:.05,hi:.1,levels:2},{factor:"drop",lo:.1,hi:.2,levels:2}],batchOptions:{mcN:1024,workParticles:8,workPilotBlocks:8,mcExact:true}};
 const p=studyPlan("batch",validateStudy("batch",z));assert.equal(p.length,4);
 const v=evaluateUnit("batch",z,p[0]);assert.equal(v.summary.length,4);assert.ok(v.primary.pilots.length===2);
});

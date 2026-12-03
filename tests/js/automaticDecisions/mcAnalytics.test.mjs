import test from "node:test";
import assert from "node:assert/strict";
import {makePairHist,pairMatches,pairedStats,requestSE,decisionMatrix,lossParts,classicTrace,boxStats,intervalRow,traceSeries,precisionRequirement} from "../../../gui/src/automaticDecisions/mcAnalytics.js";
import {createMC,MC_DEFAULTS} from "../../../gui/src/automaticDecisions/monteCarlo.js";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {advancedMC} from "../../../gui/src/automaticDecisions/advancedMC.js";
import {rareStudy} from "../../../gui/src/automaticDecisions/rareEvents.js";
import {splittingStudy} from "../../../gui/src/automaticDecisions/splittingMC.js";
import {equalWorkStudy} from "../../../gui/src/automaticDecisions/equalWorkMC.js";
import {multiRareStudy} from "../../../gui/src/automaticDecisions/multiRareMC.js";
import {normalizeMCRow} from "../../../gui/src/automaticDecisions/mcResults.js";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,JSON.stringify([a,b]));
const c={...BASE,groups:[2,2],u:[[.1,.2],[.8,.9]],rho:[.2,.3],family:"l1",stress:"none",eta:0,reps:1,m:100,mcN:1000,mcBatch:1000,mcAlpha:.05,mcTolerance:0,mcProposal:.5,mcImportance:true,mcExact:true,rareTilt:1,rareOptimize:false,rareDefensive:.25,splitFactor:2,splitLevels:1,splitThreshold:0,workParticles:4,workPilotBlocks:8,workTarget:"joint",mrPilot:200,mrGrid:2,mrTilt:1,mrDefensive:.2,mrAudit:false};
test("paired histogram gives actual variance, not independence approximation",()=>{
 const h=makePairHist();h[1][0][2]=2;h[0][1][1]=2;
 const a=pairedStats({...c,b:4,c:1,prior:.25},h,4),p=a.find(v=>v.metric==="loss");
 near(p.estimate,1.5);near(p.SE,Math.sqrt(.75));near(a.find(v=>v.metric==="fn").estimate,2);
 assert.ok(p.lower<=p.estimate&&p.upper>=p.estimate);
 assert.equal(p.alpha,.05/4);
});
test("classic pause/resume preserves joint histogram and exact marginal projections",()=>{
 const config={...MC_DEFAULTS,groups:[2,2,2],m:100,samples:3000};
 const full=createMC(config);full.advance(3000);const a=full.result();
 const first=createMC(config);first.advance(1300);const restored=createMC(config,null,first.checkpoint());restored.advance(1700);const b=restored.result();
 assert.deepEqual(a.pairHist,b.pairHist);assert.deepEqual(a.paired,b.paired);
 assert.ok(pairMatches(a.pairHist,a.hist[6],a.hist[7]));
 const tr=classicTrace(a);assert.equal(tr.length,4);assert.ok(tr.every(r=>Number.isFinite(r.fnSE)));
 const bad=first.checkpoint();bad.pairHist[0][0][0]++;
 assert.throws(()=>createMC(config,null,bad));
});
test("adaptive pairs and weighted matrices agree with original estimators",()=>{
 const r=advancedMC(c,0);
 assert.ok(pairMatches(r.pairHist,r.hist[0],r.hist[1]));
 for(let i=0;i<2;i++){
  const m=decisionMatrix(r.hist[i],r.n,r.weights),s=r.summary[i];
  near(m[1][0],s.miss);near(m[0][1],s.false);near(lossParts(c,m).reduce((a,p)=>a+p.value,0),s.loss);
  near(requestSE(c,r.hist[i],r.n,r.weights).lossSE,s.lossSE);
 }
 for(const p of r.paired.filter(v=>["coverage","loss","miss","false"].includes(v.metric)))near(p.estimate,r.summary[0][p.metric]-r.summary[1][p.metric]);
});
test("specialized algorithms preserve all six decision cells and loss contributions",()=>{
 for(const [variant,run] of [["rare",rareStudy],["splitting",splittingStudy],["equalWork",equalWorkStudy],["multiRare",multiRareStudy]]){
  const res=run(c,0);
  for(const raw of res.summary){
   const r=normalizeMCRow(raw,c.prior,variant),m=r.matrix;
   assert.equal(m.length,2);assert.ok(m.every(a=>a.length===3&&a.every(v=>Number.isFinite(v)&&v>=0)));
   near(m[1][0],r.miss);near(m[0][1],r.false);near(lossParts(c,m).reduce((a,p)=>a+p.value,0),r.loss);
   if(variant==="multiRare")near(1-m[0][2]-m[1][2],r.coverage);
   else near(m[0][0]+m[0][1]+m[1][0]+m[1][1],r.coverage);
  }
 }
});
test("analytic data do not substitute missing values or pool unrelated contexts",()=>{
 assert.equal(boxStats([1,2,3,4]),null);
 assert.deepEqual(boxStats([5,1,4,2,3]),{n:5,min:1,q1:2,median:3,q3:4,max:5});
 assert.equal(intervalRow({loss:1},"loss").error,null);
 assert.equal(intervalRow({loss:0,lossLow:0,lossHigh:.1,exactLoss:0},"loss").radius,.1);
 assert.deepEqual(traceSeries([{n:1000,method:6,loss:.5},{n:1000,method:7,loss:.2}],"loss",r=>"M"+r.method).map(r=>[r.M6_estimate,r.M7_estimate]),[[.5,.2]]);
 assert.ok(precisionRequirement({...c,mcTolerance:.01},5,1)>0);
 assert.equal(precisionRequirement(c,5,1),null);
});

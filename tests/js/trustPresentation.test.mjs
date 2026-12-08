import test from "node:test";
import assert from "node:assert/strict";
import {decisionDomain,relativeDecisionRow,decisionTicks,nearestSnapshotIndex,nextSnapshot,stateAxisLabels} from "../../gui/src/trustPresentation.js";
const methods=["m1","m2"];
test("E1 adaptive Y-axis contains outliers and ignores absent decisions",()=>{
 const rows=[{truth:.5,m1:-7,m2:null},{truth:.5,m1:.6,m2:3}];
 const d=decisionDomain(rows,methods);
 assert.ok(d[0]<-7&&d[1]>3);
 assert.deepEqual(decisionDomain([],methods),[-1,1]);
 assert.deepEqual(decisionDomain([{truth:2,m1:null,m2:NaN}],methods),[1.9,2.1]);
});
test("E1 adaptive Y-axis tracks visible interval and enabled bands only",()=>{
 const rows=[{truth:.5,m1:.4,m2:.6,tolerance_band:[.2,.8],m1_band1:[.1,1],m1_band2:[-2,3],m1_band50:[.3,.7],m1_band90:[-.4,1.5],m2_band2:[-20,20]}];
 const plain=decisionDomain(rows,methods,{hasBands:true,bandMode:"none"});
 assert.ok(plain[0]>.3&&plain[1]<.7);
 const tolerance=decisionDomain(rows,methods,{showTolerance:true});
 assert.ok(tolerance[0]<.2&&tolerance[1]>.8);
 const sigma=decisionDomain(rows,methods,{hasBands:true,bandMode:"sigma",bandMethod:"m1"});
 assert.ok(sigma[0]<-2&&sigma[1]>3&&sigma[0]>-20&&sigma[1]<20);
 const quantile=decisionDomain(rows,methods,{hasBands:true,bandMode:"quantile",bandMethod:"m1"});
 assert.ok(quantile[0]<-.4&&quantile[1]>1.5&&quantile[0]>-2);
 const hidden=decisionDomain(rows,methods,{hasBands:false,bandMode:"both",bandMethod:"m1"});
 assert.deepEqual(hidden,plain);
 assert.ok(decisionDomain([...rows,{truth:.5,m1:-100}],methods)[0]<-100);
});
test("E1 matrix playback navigates recorded snapshots without interpolation",()=>{
 const steps=[1,4,10,20];
 assert.equal(nearestSnapshotIndex(steps,8),2);
 assert.equal(nearestSnapshotIndex(steps,7),1);
 assert.equal(nearestSnapshotIndex([],8),-1);
 assert.equal(nextSnapshot(steps,4),10);
 assert.equal(nextSnapshot(steps,5),10);
 assert.equal(nextSnapshot(steps,20),null);
 assert.equal(nextSnapshot([],0),null);
});
test("E1 heatmap axis labels refer to actual plotted columns",()=>{
 const steps=[1,4,10,20,21,32,49,80,100,101].map(step=>({step}));
 const labels=stateAxisLabels(steps,4);
 assert.deepEqual(labels,[{index:0,step:1},{index:3,step:20},{index:6,step:49},{index:9,step:101}]);
 assert.deepEqual(stateAxisLabels([{step:17}]),[{index:0,step:17}]);
 assert.deepEqual(stateAxisLabels([]),[]);
 assert.deepEqual(stateAxisLabels(steps,1),[{index:0,step:1}]);
});

test("E1 relative decision scale preserves exact signed ratios, original trace and absent estimates",()=>{
 const row={step:3,truth:.5,m1:.6,m2:null,tolerance_band:[.4,.6],m1_mean:.55,m1_band1:[.4,.7],attack_intensity:.8};
 const result=relativeDecisionRow(row,methods);
 assert.equal(result.truth,1);
 assert.equal(result.m1,1.2);
 assert.equal(result.m2,null);
 assert.deepEqual(result.tolerance_band,[.8,1.2]);
 assert.equal(result.m1_mean,1.1);
 assert.deepEqual(result.m1_band1,[.8,1.4]);
 assert.equal(result.attack_intensity,.8);
 assert.equal(row.truth,.5);
 assert.equal(row.m1,.6);
});
test("E1 relative scale orders transformed bounds with negative reference and rejects zero",()=>{
 const row={truth:-2,m1:1,m2:-4,tolerance_band:[-2.5,-1.5],m1_band90:[-4,2],m1_band1:null,m2_band2:[null,2]};
 const r=relativeDecisionRow(row,methods);
 assert.equal(r.truth,1);
 assert.equal(r.m1,-.5);
 assert.equal(r.m2,2);
 assert.deepEqual(r.tolerance_band,[.75,1.25]);
 assert.deepEqual(r.m1_band90,[-1,2]);
 assert.equal(r.m1_band1,null);
 assert.equal(r.m2_band2,null);
 assert.equal(relativeDecisionRow({truth:0,m1:4},methods),null);
 assert.equal(relativeDecisionRow({truth:null,m1:4},methods),null);
});
test("E1 adaptive Y-domain includes displayed mean but excludes hidden mean",()=>{
 const row={truth:1,m1:1,m2:.9,m1_mean:3};
 assert.ok(decisionDomain([row],methods,{hasBands:true,bandMode:"sigma",bandMethod:"m1"})[1]>3);
 assert.ok(decisionDomain([row],methods,{hasBands:true,bandMode:"none",bandMethod:"m1"})[1]<2);
});


test("E1 relative decision axis always shows the exact unit reference",()=>{
 for(const domain of [[-.5,3.8],[.97,1.04],[.95,1.05],[.83,1.17],[.8,1],[1,1.2],[1,1],[-100,1.1],[1,500]]){
  const ticks=decisionTicks(domain);
  assert.ok(ticks.includes(1));
  assert.ok(ticks.length<=7);
  assert.ok(ticks.every((v,i)=>Number.isFinite(v)&&v>=domain[0]&&v<=domain[1]&&(i===0||v>ticks[i-1])));
  if(ticks.length>2){
   const step=ticks[1]-ticks[0];
   assert.ok(ticks.slice(2).every((v,i)=>Math.abs(v-ticks[i+1]-step)<1e-10*Math.max(1,step)));
  }
 }
 assert.deepEqual(decisionTicks([1,1]),[1]);
 assert.deepEqual(decisionTicks([0,.5]),[]);
 assert.deepEqual(decisionTicks([NaN,2]),[]);
});
test("E1 relative tick spacing adapts to visible data and enabled bands",()=>{
 const rows=[{truth:1,m1:.97,m2:1.04,m1_band2:[-2,4]}];
 const narrow=decisionTicks(decisionDomain(rows,methods));
 const wide=decisionTicks(decisionDomain(rows,methods,{hasBands:true,bandMode:"sigma",bandMethod:"m1"}));
 assert.ok(narrow.includes(1)&&wide.includes(1));
 assert.ok(wide[1]-wide[0]>narrow[1]-narrow[0]);
});

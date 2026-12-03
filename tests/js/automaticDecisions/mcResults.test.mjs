import test from "node:test";
import assert from "node:assert/strict";
import {normalizeMCRow,classicMCRow,mcKey,selectMCRows,summarizeMCRows,mcStatus,calibrationDiagnostic} from "../../../gui/src/automaticDecisions/mcResults.js";
import {BASE,exactExt,calibration,lawsExt,tables,point,select,loss,transform,marginal} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {advancedMC} from "../../../gui/src/automaticDecisions/advancedMC.js";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
test("joint and conditional errors use target prior, not proposal or raw hit counts",()=>{
 const r=normalizeMCRow({method:7,rep:0,miss:.01,false:.09,missLow:0,missHigh:.2,falseLow:.02,falseHigh:.15,exactMiss:.02,missSE:.002,missEvents:100},.1,"standard");
 near(r.fn,.1);near(r.fp,.1);near(r.fnHigh,1);near(r.exactFn,.2);near(r.fnSE,.02);assert.equal(r.decisionMethod,7);
 const q=normalizeMCRow({fn:.1,fp:.2,fnLow:0,fnHigh:.3,exactFp:.25},.1,"multiRare");
 near(q.miss,.01);near(q.false,.18);near(q.missHigh,.03);near(q.exactFalse,.225);assert.equal(q.decisionMethod,6);
});
test("zero counts, missing values and raw weighted estimates are not confused",()=>{
 const r=normalizeMCRow({miss:0,missHigh:.001,false:null},.01,"rare");
 assert.equal(r.fn,0);near(r.fnHigh,.1);assert.equal(r.fp,null);assert.equal(r.exactFn,null);
 near(normalizeMCRow({miss:.02},.01,"rare").fn,2);
 assert.equal(normalizeMCRow({miss:0},0,"standard").fn,null);
 assert.equal(normalizeMCRow({false:0},1,"standard").fp,null);
});
test("explicit context excludes unrelated algorithms and repeats; mean has no pooled CI",()=>{
 const rows=[{method:6,rep:0,policy:"A",coverage:.2,loss:1,miss:.02,coverageLow:.1},{method:6,rep:1,policy:"A",coverage:.8,loss:2,miss:.04},{method:7,rep:0,policy:"A",coverage:.9},{method:6,rep:0,policy:"B",coverage:.99}].map(r=>normalizeMCRow(r,.1,"rare"));
 const key=mcKey(rows[0]),chosen=selectMCRows(rows,key,"all");
 assert.equal(chosen.length,2);near(summarizeMCRows(chosen).coverage,.5);near(summarizeMCRows(chosen).fn,.3);
 assert.equal(summarizeMCRows(chosen).coverageLow,undefined);
 assert.equal(summarizeMCRows(selectMCRows(rows,key,"1")).loss,2);
 assert.throws(()=>summarizeMCRows(rows));assert.equal(summarizeMCRows([]),null);
});
test("classic context resolves only final checkpoints of selected policy",()=>{
 const result={n:1000,config:{prior:.1},checkpoints:[{n:1000,method:6,metric:"miss",estimate:.01,lower:0,upper:.03,exact:.01},{n:1000,method:7,metric:"miss",estimate:.02,lower:0,upper:.05,exact:.02}]};
 near(classicMCRow(result,7).fn,.2);near(classicMCRow(result,6).fn,.1);
 assert.equal(classicMCRow(result,7).coverage,undefined);
 assert.equal(mcStatus(result.config,{assumptionsValid:false,calibrationIncluded:true},classicMCRow(result,6),"classic").assumptions,false);
 assert.equal(mcStatus(result.config,{assumptionsValid:true,calibrationIncluded:true},classicMCRow(result,7),"classic").certificate,"Не заявляется для M7");
});
const c={...BASE,groups:[2,2],u:[[.1,.2],[.8,.9]],rho:[.2,.3],family:"l1",stress:"none",eta:0,reps:1,m:100,mcN:1000,mcBatch:1000,mcAlpha:.05,mcTolerance:0,mcProposal:.5,mcImportance:false,mcExact:true};
test("M7 exact reference independently sums observed law without altering M6",()=>{
 const q=lawsExt(c),counts=calibration(c,q.cal),reference=exactExt(c,counts,true),old=exactExt(c,counts),T=tables(c,counts),f=marginal(transform(c,T.G,true),q.test);
 const check={coverage:0,loss:0,miss:0,false:0};
 for(let i=0;i<f[0][0].length;i++)for(let j=0;j<f[0][1].length;j++){
  const a=select(c,...point(c,T,[i,j]),7);
  for(let x=0;x<2;x++){const z=(x?c.prior:1-c.prior)*f[x][0][i]*f[x][1][j];check.coverage+=z*+(a!==2);check.loss+=z*loss(c,a,x);check.miss+=z*+(a===0&&x===1);check.false+=z*+(a===1&&x===0);}
 }
 for(const k of Object.keys(check)){near(reference.m7[k],check[k]);near(reference[k],old[k]);}
 const run=advancedMC(c,0),m7=run.summary.find(r=>r.method===7),truth=exactExt(c,run.counts,true).m7;
 near(m7.exactCoverage,truth.coverage);near(m7.exactLoss,truth.loss);near(m7.exactMiss,truth.miss);near(m7.exactFalse,truth.false);
 assert.equal(typeof calibrationDiagnostic(c,counts),"boolean");assert.equal(calibrationDiagnostic(c,null),null);
});

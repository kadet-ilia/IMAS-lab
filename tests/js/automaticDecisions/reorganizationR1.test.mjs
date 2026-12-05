import test from "node:test";
import assert from "node:assert/strict";
import {METHODS} from "../../../gui/src/automaticDecisions/kernel.js";
import {METHOD_CATALOG,comparisonMethods} from "../../../gui/src/automaticDecisions/methodCatalog.js";
import {deriveMetrics} from "../../../gui/src/automaticDecisions/statistics.js";
import {sensitivityMetrics} from "../../../gui/src/automaticDecisions/sensitivityResults.js";
import {metricsFor} from "../../../gui/src/automaticDecisions/robustnessResults.js";
import {conditionalRatio,correctAutomation,checkBinaryMasses} from "../../../gui/src/automaticDecisions/metricCatalog.js";
import {createResearchResult,metricEvidence,RESEARCH_AREAS} from "../../../gui/src/automaticDecisions/resultContract.js";
test("persistent methods, oracle, and local ordinal",()=>{
 assert.deepEqual(METHOD_CATALOG.filter(m=>m.scope!=="extended").map(m=>m.id),METHODS);
 assert.deepEqual(METHOD_CATALOG.filter(m=>m.scope==="extended").map(m=>m.id),[12,13,14,15]);
 assert.equal(METHOD_CATALOG.find(m=>m.id===10).scope,"oracle");
 assert.deepEqual(comparisonMethods([6,3,12]).map(x=>[x.id,x.rowNumber]),[[6,1],[3,2],[12,3]]);
 assert.throws(()=>comparisonMethods([6,6]));assert.throws(()=>comparisonMethods([99]));
});
test("shared metrics match legacy arithmetic across deterministic sample grid",()=>{
 for(const prior of [0,.25,.5,1])for(const fraction of [0,.1,.7,1])for(const error of [0,.25,1]){
  const miss=prior*fraction*error,fp=(1-prior)*fraction*error,tp=prior*fraction*(1-error),tn=(1-prior)*fraction*(1-error);
  const r={method:6,coverage:fraction,miss,false:fp,true_positive:tp,true_negative:tn,threat_prior:prior};
  const ratio=(n,d)=>d>0?n/d:null;
  const expected={...r,escalation:Math.max(0,1-fraction),correct_auto:tp+tn,error_given_auto:ratio(miss+fp,fraction),miss_given_threat:ratio(miss,prior),false_given_no_threat:ratio(fp,1-prior)};
  assert.deepEqual(deriveMetrics(r),expected);
  const s=sensitivityMetrics(r,prior),b=metricsFor(r,{prior});
  assert.equal(s.fn,expected.miss_given_threat);assert.equal(s.fp,expected.false_given_no_threat);assert.equal(s.autoError,expected.error_given_auto);assert.equal(s.correctAuto,tp+tn);
  assert.equal(b.fn,s.fn);assert.equal(b.fp,s.fp);assert.equal(b.autoError,s.autoError);assert.equal(b.correctAuto,fraction-miss-fp);
  assert.equal(checkBinaryMasses(r).status,"pass");
 }
});
test("undefined and legacy residual semantics are explicit",()=>{
 assert.equal(conditionalRatio(0,0),null);assert.equal(conditionalRatio(null,1),null);
 const row={coverage:.3,miss:.2,false:.2};
 assert.equal(correctAutomation(row,"clippedResidual"),0);assert.equal(correctAutomation(row,"rawResidual"),.3-.2-.2);
 assert.equal(checkBinaryMasses(row).status,"unknown");
 assert.equal(checkBinaryMasses({...row,true_positive:0,true_negative:0,threat_prior:.5}).status,"fail");
});
test("all six areas preserve native payload and incomplete state",()=>{
 for(const area of RESEARCH_AREAS){
  const cfg={area,experimentId:"test",nativeSchema:"native-v1",modelVersion:"v1",configuration:{prior:.25},methods:[6],seeds:{seed:42},provenance:{commit:"test-commit"},completeness:{planned:2,completed:1},metrics:[{id:"fn",kind:"estimate",value:.1,scope:"synthetic"}],native:{records:[{loss:1}]}};
  const r=createResearchResult(cfg);assert.equal(r.completeness.status,"partial");assert.equal(r.metrics[0].id,"miss_given_threat");assert.equal(r.metrics[0].denominator,"threat");assert.equal(r.scientificAcceptance,false);assert.deepEqual(r.native,cfg.native);assert.notEqual(r.native,cfg.native);
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
  assert.throws(()=>createResearchResult({...cfg,completeness:{planned:2,completed:3}}));assert.throws(()=>createResearchResult({...cfg,native:{bad:NaN}}));assert.throws(()=>createResearchResult({...cfg,provenance:{}}));
 }
});
test("evidence classes cannot masquerade as bounds or point estimates",()=>{
 assert.equal(metricEvidence({id:"loss",kind:"undefined",scope:"no observations"}).value,null);
 assert.throws(()=>metricEvidence({id:"loss",kind:"analytical_bound",upper:.2,scope:"model"}));
 assert.throws(()=>metricEvidence({id:"loss",kind:"confidence_interval",lower:.2,upper:.1,alpha:.05,scope:"model"}));
 assert.throws(()=>metricEvidence({id:"loss",kind:"not_applicable",value:0,scope:"model"}));
 assert.throws(()=>metricEvidence({id:"loss",kind:"estimate",value:NaN,scope:"model"}));
 assert.equal(metricEvidence({id:"loss",kind:"analytical_bound",upper:.2,assumptions:["finite TV family"],scope:"conditional"}).upper,.2);
});

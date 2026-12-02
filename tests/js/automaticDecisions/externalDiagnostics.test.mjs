import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {externalExample,evaluateExternal} from "../../../gui/src/automaticDecisions/externalValidation.js";
import {conditionalError,forecastScores} from "../../../gui/src/automaticDecisions/externalDiagnostics.js";
import {freezeExternal,runExternal} from "../../../gui/scripts/e2-external.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,JSON.stringify([a,b]));
const c={...EXTRA_DEFAULTS,calibrationMode:"complete",discoverGroups:false,iidTest:false};
function completions(rows){
 const n=rows.filter(v=>v.x===null).length;
 return Array.from({length:2**n},(_,mask)=>{let j=0;return rows.map(r=>({...r,x:r.x===null?mask>>j++&1:r.x}));});
}
test("Conditional error bounds are sharp including absent classes and zero denominators",()=>{
 for(let z=0;z<81;z++){
  let h=z;const rows=Array.from({length:4},(_,i)=>{const x=[0,1,null][h%3];h=Math.floor(h/3);return {x,action:i%3};});
  for(const [x,a] of [[1,0],[0,1]]){
   const b=conditionalError(rows,x,a),all=completions(rows).map(r=>r.filter(v=>v.x===x)),v=all.filter(r=>r.length).map(r=>r.filter(v=>v.action===a).length/r.length);
   assert.equal(b.undefinedPossible,all.some(r=>!r.length));
   if(!v.length){assert.equal(b.low,null);assert.equal(b.high,null);}else{near(b.low,Math.min(...v));near(b.high,Math.max(...v));}
  }
 }
});
test("Brier, clipped LogLoss and discrete ECE bounds match exhaustive label completions",()=>{
 const rows=[{p:.12,x:null},{p:.14,x:0},{p:.18,x:null},{p:.95,x:1},{p:.96,x:null},{p:1,x:null}];
 const b=forecastScores(rows),v=completions(rows).map(forecastScores);
 for(const key of ["brier","logLoss"]){near(b[key].low,Math.min(...v.map(r=>r[key].low)));near(b[key].high,Math.max(...v.map(r=>r[key].high)));}
 near(b.eceLow,Math.min(...v.map(r=>r.eceLow)));near(b.eceHigh,Math.max(...v.map(r=>r.eceHigh)));
});
test("Incident macro and paired summaries preserve unequal sizes and label masking",()=>{
 const a=externalExample(100),d={...a,rows:a.rows.map((r,i)=>({...r,incident:i<60?"train":i<61?"single":"large"}))},v=evaluateExternal(d,c),g=v.externalDiagnostics;
 assert.equal(g.testIncidents,2);assert.equal(g.trainIncidents,1);assert.equal(g.forecasts.length,4);assert.equal(g.agentResults.length,d.agentIds.flat().length);
 for(const r of g.macro){const rows=g.incidents.filter(v=>v.policy===r.policy);near(r.lossLow,(rows[0].lossLow+rows[1].lossLow)/2);near(r.lossHigh,(rows[0].lossHigh+rows[1].lossHigh)/2);}
 const k=g.pairedMacro.at(-1),m=g.macro[0];near(k.gainLow,c.c-m.lossHigh);near(k.gainHigh,c.c-m.lossLow);
 assert.ok(g.prior.testHigh>=g.prior.testLow);assert.equal(v.certified,false);
});
test("Frozen protocol fixes primary, parameters, hashes; no false scientific acceptance",()=>{
 const plan={protocolId:"test-fixture",datasetId:"synthetic",purpose:"fixture",configs:[{family:"l1"},{family:"moments",c:.5}]},p=freezeExternal(plan),raw=JSON.stringify(externalExample(100));
 const r=runExternal(p,raw);assert.equal(r.rows.length,2);assert.equal(r.primaryIndex,0);assert.equal(r.kind,"synthetic");assert.equal(r.scientificAcceptance,false);assert.equal(r.externalAuthentication,false);assert.equal(r.dataHash.length,64);
 const q=structuredClone(p);q.manifest.configs[0].c+=1;assert.throws(()=>runExternal(q,raw),/mismatch/);
 assert.throws(()=>freezeExternal({...plan,configs:[{family:"moment"}]}));assert.throws(()=>freezeExternal({...plan,configs:[{},{}]}));assert.throws(()=>freezeExternal({...plan,configs:[{prior:.5}]}));
});

// Repeatable local control of the actual frozen JS publication series. The
// independently regenerated Python CSV comparison remains a separate gate.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {DEFAULTS,units,compute,geometry,laws,joint} from "../../gui/src/automaticDecisions/kernel.js";
import {deriveArticleMetrics,checkBinaryMasses} from "../../gui/src/automaticDecisions/metricCatalog.js";
import {ARTICLE_FIXTURE_SHA256} from "../../gui/src/automaticDecisions/fixtureTrust.js";
import {summarize} from "../../gui/src/automaticDecisions/statistics.js";
const bytes=readFileSync(new URL("../../gui/public/e2-fixtures.json",import.meta.url));
assert.equal(createHash("sha256").update(bytes).digest("hex"),ARTICLE_FIXTURE_SHA256);
const fixture=JSON.parse(bytes),c={...DEFAULTS,series:"all"},G=geometry(c),cache=new Map(),records=[],controls=[],counts={};
const mode=process.argv[2]??"all",start=Number(process.argv[3]??0),end=Number(process.argv[4]??377);
assert.ok(["all","controls","range"].includes(mode));
assert.ok(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>=start&&end<=377);
const plan=units(c),selected=mode==="all"?plan:mode==="controls"?plan.filter(u=>u.rep===0):plan.filter(u=>u.rep!==0).slice(start,end);
let maxBalance=0,maxLoss=0,maxMatchedDelta=0,nRows=0;
for(const u of selected){
 if(!cache.has(u.s))cache.set(u.s,joint(c,G,laws(c,u.s).test,u.s));
 const r=compute(c,u,fixture,{G,P:cache.get(u.s)});records.push(r);
 for(const [table,rows] of Object.entries(r.rows)){
  counts[table]=(counts[table]??0)+rows.length;
  for(const a of rows){
   if(table==="certificate_checks"){controls.push(a);continue;}
   if(table==="monte_carlo")continue;
   const v=deriveArticleMetrics(a);
   assert.equal(checkBinaryMasses(v,1e-8).status,"pass");
   const balance=Math.abs(v.coverage-v.miss-v.false-v.true_positive-v.true_negative);
   const loss=Math.abs(v.loss-(c.b*v.miss+c.f*v.false+c.d*v.true_positive+(a.cost??c.c)*v.escalation));
   assert.ok(Number.isFinite(balance)&&balance<1e-8);assert.ok(Number.isFinite(loss)&&loss<1e-8);
   maxBalance=Math.max(maxBalance,balance);maxLoss=Math.max(maxLoss,loss);nRows++;
  }
  if(table==="matched"){
   const target=rows.find(a=>a.method===6).coverage;
   for(const a of rows){const d=Math.abs(a.coverage-target);assert.ok(d<1e-8);maxMatchedDelta=Math.max(maxMatchedDelta,d);}
  }
 }
 if(records.length%10===0)console.log("Replay",records.length,"/",selected.length);
}
let paired=null;
if(mode==="all"){
 assert.equal(records.length,390);
 assert.deepEqual(counts,{sensitivity:150,fixed:1920,matched:1440,validity:240,cost:480,validation:600,monte_carlo:4,certificate_checks:8});
 assert.equal(nRows,4830);assert.equal(controls.length,8);
 paired=summarize(records,c.alpha).tables.paired;
 assert.equal(paired.length,32);assert.ok(paired.every(v=>Number.isFinite(v.lower)&&Number.isFinite(v.upper)&&v.lower<=v.difference&&v.difference<=v.upper&&v.reps===30));
}
const evidence={mode,range:mode==="range"?[start,end]:null,fixtureSha256:ARTICLE_FIXTURE_SHA256,planned:selected.length,completed:records.length,counts,nRows,maxBalance,maxLoss,maxMatchedDelta,controls,paired,scientificAcceptance:false,operationalApproval:false};
const out=process.argv[5]??"r5-publication-replay.json";writeFileSync(out,JSON.stringify(evidence,null,2));
console.log(JSON.stringify({planned:evidence.planned,completed:evidence.completed,counts,nRows,maxBalance,maxLoss,maxMatchedDelta,controls:controls.length,paired:paired?.length??null}));

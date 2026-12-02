import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS,geometry,laws,joint,compute,validate,units,resolveScenario} from "../../../gui/src/automaticDecisions/kernel.js";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {SAFE_DEFAULTS,validateSafe,safeDecisionStudy,oneSidedBinomial,technicalAllowed,candidateAction} from "../../../gui/src/automaticDecisions/safeDecision.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const close=(a,b,t=1e-9)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
const custom={...DEFAULTS,mode:"custom",groups:[2,2,2],m:100,reps:1};
const base={...BASE,...SAFE_DEFAULTS,groups:[2,2,2],m:2000,reps:1,seed:20261202,safeLevels:5,safeValidationN:5000,safeFN:.05,safeFP:.05,safeCoverage:.5};
test("Explicit scenario parameters, normalized finite observation laws, actual export",()=>{
 for(let s=1;s<=8;s++){
  const c={...custom,scenario:s,scenarioParameters:{delivery:.25,...(s===4?{shiftU:.3,shiftRho:.2}:s===7?{crossWeight:.7}:s===8?{positiveDelivery:.1,negativeDelivery:.9}:{})}};
  const G=geometry(c),L=laws(c,s),P=joint(c,G,L.test,s);
  for(const a of P){assert.ok(a.every(Number.isFinite));close(a.reduce((z,x)=>z+x,0),1);}
  const r=compute(c,{s,rep:0,m:100,series:"fixed"});
  assert.deepEqual(r.appliedModel.parameters,resolveScenario(c,s));
  assert.ok(r.rows.fixed.every(v=>Number.isFinite(v.loss)&&Number.isFinite(v.coverage)));
  assert.equal(units({...c,series:"cost"})[0].s,s);
  assert.equal(units({...c,series:"sensitivity"})[0].s,s);
  if(s===4)close(L.test[1][0].reduce((z,p,j)=>z+p*j,0)/2,.3);
  if(s!==8)close(P[0][0],.75**6);
 }
 assert.throws(()=>validate({...custom,b:.5,d:.6}));
 assert.throws(()=>validate({...DEFAULTS,scenarioParameters:{delivery:.25}}));
 assert.throws(()=>validate({...custom,scenario:3,scenarioParameters:{shiftU:.4}}));
});
test("Binomial bounds and structural technical prohibition",()=>{
 const a=.0001,n=5000;
 close(oneSidedBinomial(0,n,a)[1],1-a**(1/n),2e-9);
 close(oneSidedBinomial(n,n,a)[0],a**(1/n),2e-9);
 assert.equal(technicalAllowed({...base,safeAction1:false},1,6),false);
 assert.equal(candidateAction({...base,safeAction1:false},{safe:1,lo:1,hi:1,delivered:6},{t0:1,t1:0}),2);
 assert.throws(()=>validateSafe({...base,safeMinDelivered:7}));
});
test("Finite candidate family, common class validation, bounds and fail closed",()=>{
 const r=safeDecisionStudy(base),m=r.summary.find(v=>v.policy.startsWith("M14"));
 assert.equal(r.candidates.length,26);assert.equal(r.validationHist[0].reduce((s,a)=>s+a[1],0),5000);
 assert.equal(r.validationHist[1].reduce((s,a)=>s+a[1],0),5000);
 assert.ok(r.selected!==null);assert.ok(m.fnUpper<=base.safeFN&&m.fpUpper<=base.safeFP&&m.coverageLower>=base.safeCoverage);
 assert.ok(m.fn<=m.fnUpper+1e-9&&m.fp<=m.fpUpper+1e-9&&m.coverage>=m.coverageLower-1e-9&&m.loss<=m.lossUpper+1e-9);
 close(m.technicalViolation,0);close(m.violation,0);
 const forbidden=safeDecisionStudy({...base,safeAction0:false,safeAction1:false});
 assert.equal(forbidden.selected,null);assert.equal(forbidden.summary.at(-1).status,"no_certified_candidate");
 assert.equal(forbidden.summary.find(v=>v.policy.startsWith("M12")).coverage,0);
 close(forbidden.summary.find(v=>v.policy.startsWith("M13")).endToEndFNWorst,1);
 const zero=safeDecisionStudy({...base,safeFN:0,safeFP:0,safeCoverage:0});
 assert.equal(zero.selected,25);assert.equal(zero.summary.at(-1).fnUpper,0);
});
test("Extension dispatcher and exports use the new study",()=>{
 const c={...EXTRA_DEFAULTS,...base,experiment:"safeDecision"};
 const plan=studyPlan("sensitivity",c);assert.equal(plan.length,1);assert.equal(plan[0].kind,"safeDecision");
 const r=evaluateUnit("sensitivity",c,plan[0],1),out=summarizeStudy("sensitivity",c,[r]);
 assert.equal(out.rows.length,5);assert.equal(out.aux.length,26);
});

test("Original fixture hash is pinned independently of the uploaded file",async()=>{
 const {readFile}=await import("node:fs/promises");
 const {parseTrustedFixture}=await import("../../../gui/src/automaticDecisions/storage.js");
 const {ARTICLE_FIXTURE_SHA256}=await import("../../../gui/src/automaticDecisions/fixtureTrust.js");
 const raw=await readFile(new URL("../../../gui/public/e2-fixtures.json",import.meta.url),"utf8");
 assert.equal((await parseTrustedFixture(raw)).hash,ARTICLE_FIXTURE_SHA256);
 await assert.rejects(parseTrustedFixture(raw+" "),/SHA-256/);
});

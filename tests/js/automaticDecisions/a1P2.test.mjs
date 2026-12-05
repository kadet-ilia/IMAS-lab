import test from "node:test";
import assert from "node:assert/strict";
import {validWork,equalBudgetAudit,plannedPairs,reportData,csvTable,reportMarkdown,publicationSvg} from "../../../gui/src/automaticDecisions/a1P2.js";
const c={groups:[2,2],mcN:1000,workParticles:4,prior:.25,b:6,f:2,d:.2,c:1};
const base={rep:0,decisionMethod:6,kind:"direct",algorithm:"MC",N:250,particles:4,totalBlocks:250,pilotBlocks:0,groupDraws:2000,pilotGroupDraws:0,totalGroupDraws:2000,missWorkVariance:2,exactMiss:.01};
const alt={...base,kind:"tilt",algorithm:"IS",N:200,pilotBlocks:50,groupDraws:1600,pilotGroupDraws:400,missWorkVariance:1};
test("P2 audited equal-work ratio includes pilot and rejects forged or incomplete budgets",()=>{
 assert.equal(validWork(c,"equalWork",alt).pilot,400);
 assert.equal(equalBudgetAudit(c,"equalWork",[base,alt],"fn",true)[1].ratio,.5);
 for(const rows of [[base,{...alt,pilotGroupDraws:0}],[base,{...alt,totalGroupDraws:1900}],[base,{...alt,exactMiss:.02}],[base,base,alt]])assert.equal(equalBudgetAudit(c,"equalWork",rows,"miss",true).at(-1).ratio,null);
 assert.equal(equalBudgetAudit(c,"equalWork",[base,alt],"miss",false)[1].ratio,null);
 assert.equal(equalBudgetAudit(c,"equalWork",[{...base,missWorkVariance:0},alt],"miss",true)[1].status,"zero_reference");
});
test("P2 multicriterion conditional MSE is separate from work variance",()=>{
 const a={rep:0,decisionMethod:6,kind:0,algorithm:"MC",N:1000,pilotN:0,totalN:1000,totalGroupDraws:2000,fnMSE:.02,exactFn:.1,exactMiss:.025},b={...a,kind:2,N:800,pilotN:200,fnMSE:.005};
 const r=equalBudgetAudit(c,"multiRare",[a,b],"miss",true)[1];assert.equal(r.ratio,.25);assert.equal(r.measure,"conditional_exact_mse");assert.equal(r.pilot,400);
 assert.equal(equalBudgetAudit(c,"multiRare",[a,{...b,exactMiss:null}],"miss",true)[1].ratio,null);
});
test("P2 prospective conservative design is monotone and achieves stated lower bound",()=>{
 const opts={alpha:.05,family:32,power:.8,effect:.1,lossMax:6,precision:.05};
 const r=plannedPairs(opts);assert.ok(r.required>0);assert.ok(plannedPairs({...opts,effect:.05}).required>r.required);
 assert.ok(plannedPairs({...opts,actual:r.required}).powerLower>=.8-1e-12);
 assert.ok(plannedPairs({...opts,family:64}).required>=r.required);
 assert.equal(plannedPairs({...opts,effect:0}),null);assert.equal(plannedPairs({...opts,power:1}),null);
});
test("P2 reports preserve missingness, scope, preliminary restrictions and CSV/XML escaping",()=>{
 const r=reportData({kind:"mc",config:c,complete:false,scope:{rep:0},rows:[{rep:0,algorithm:"=evil<&",loss:-.1,lossLow:1,lossHigh:0,exactLoss:null}],findings:[{status:"conditional",statement:"no"},{status:"descriptive",statement:"yes"}],source:{counts:[1,2]},design:{n:2}});
 assert.equal(r.status,"preliminary");assert.equal(r.findings.length,1);assert.equal(r.design,null);assert.equal(r.rows[0].lower,null);assert.equal(r.rows[0].exact,null);assert.equal(r.scientificAcceptance,false);
 assert.ok(csvTable(r.rows).includes("'=evil"));assert.ok(publicationSvg(r).includes("&lt;&amp;"));assert.ok(!publicationSvg(r).includes("NaN"));assert.ok(reportMarkdown(r).includes("preliminary"));
 const bad=reportData({kind:"mc",config:c,complete:true,integrity:false,rows:r.rows,source:r.source});assert.equal(bad.rows.length,0);assert.equal(bad.source,null);
});

test("P2 policy report keeps actual and conditional margins separate",()=>{const row={policy:"M14",rep:0,fn:.004,fp:.03,coverage:.9,fnUpper:.02,fpUpper:.04,coverageLower:.87};const opts={kind:"policy",config:{...c,experiment:"safeDecision",safeFN:.01,safeFP:.05,safeCoverage:.85},scope:{policy:"M14",rep:0},rows:[row],complete:true};const r=reportData({...opts,findings:[{status:"conditional"}]});assert.ok(r.requirements[0].actualMargin>0);assert.ok(r.requirements[0].conditionalMargin<0);assert.equal(reportData({...opts,complete:false,findings:[{status:"conditional"}]}).requirements[0].conditionalMargin,null);});

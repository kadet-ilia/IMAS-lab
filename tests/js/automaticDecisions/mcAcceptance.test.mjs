import test from "node:test";
import assert from "node:assert/strict";
import {MC_DEFAULTS,checkpointPlan,createMC} from "../../../gui/src/automaticDecisions/monteCarlo.js";
import {acceptancePlan,runAcceptanceUnit,summarizeAcceptance,sufficientN,acceptanceProtocol,allSuccessAuditRequirement} from "../../../gui/src/automaticDecisions/mcAcceptance.js";
import {policyStudy,timedPolicyStudy,timedEstimatorStudy} from "../../../gui/src/automaticDecisions/mcPolicyBenchmark.js";
import {heatmapSVG,csvRows} from "../../../gui/src/automaticDecisions/mcAcceptanceExport.js";
const c={...MC_DEFAULTS,groups:[2,2,2],m:500,samples:1000,mcTolerance:.05};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,JSON.stringify([a,b]));
test("P2 fixed plan, seeds, all eight scenarios and independent enumeration",()=>{
 const p=acceptancePlan(c,{reps:2});assert.equal(p.units.length,16);
 assert.equal(new Set(p.units.flatMap(v=>[v.seed,v.mcSeed])).size,32);
 assert.deepEqual(p,acceptancePlan(c,{reps:2}));
 assert.throws(()=>acceptancePlan(c,{scenarios:[1,1]}));assert.throws(()=>acceptancePlan(c,{alphaAudit:0}));
 const records=p.units.map(u=>runAcceptanceUnit(p,u)),s=summarizeAcceptance(p,records);
 assert.equal(s.complete,true);assert.equal(s.rows.length,96);assert.equal(s.coverage.length,8);assert.equal(s.structuralPass,true);
 assert.ok(records.every(r=>r.audit.maxGap<1e-9));
 for(const a of s.coverage){assert.equal(a.marginalFamily.n,2);assert.ok(a.marginalFamily.interval[0]<=a.marginalFamily.rate);}
 const partial=summarizeAcceptance(p,records.slice(0,1));assert.equal(partial.complete,false);assert.equal(partial.coverage[0].marginalFamily.interval,null);
 assert.throws(()=>summarizeAcceptance(p,[records[1]]));
 assert.equal(acceptanceProtocol(p,records).records.length,16);
});
test("P2 sufficient N respects look plan and family budget",()=>{
 const r=sufficientN(c,.01);assert.ok(r.feasible);assert.equal(r.looks,checkpointPlan(r.N).length);
 assert.ok(Math.sqrt(Math.log(16*r.looks/c.mcAlpha)/(2*r.N))<=.01);
 assert.equal(sufficientN(c,.00001).feasible,false);assert.throws(()=>sufficientN(c,0));
});
test("P2 M12 gate preserves true loss and never increases M6 automation",()=>{
 const r=policyStudy(c,{gate:{allow0:false,allow1:false}}),m=r.rows.find(v=>v.method===12);
 near(m.coverage,0);near(m.loss,c.c);near(m.exact.coverage,0);near(m.exact.loss,c.c);
 const a=policyStudy(c,{gate:{minDelivered:3,riskCap:.5}}),base=a.rows.find(v=>v.method===6),g=a.rows.find(v=>v.method===12);
 assert.ok(g.coverage<=base.coverage+1e-12);assert.ok(g.exact.coverage<=base.exact.coverage+1e-12);
 const run=createMC(c);run.advance(c.samples);const e=run.result();near(base.loss,e.checkpoints.find(v=>v.method===6&&v.metric==="loss").estimate);
});
test("P2 time stopping control flow with simulated clock, not a performance result",()=>{
 let t=0;const clock=()=>t+=10;
 const r=timedPolicyStudy(c,{budgetMs:20,maxN:1024},clock);assert.equal(r.rows.length,3);assert.ok(r.rows.every(v=>v.n===256&&v.reachedBudget&&v.ms===20));
 const a=timedEstimatorStudy(c,{budgetMs:20,maxN:1024,reps:2},clock);assert.equal(a.rows.length,4);assert.deepEqual(a.rows.map(v=>v.kind),["direct","importance","importance","direct"]);assert.ok(a.rows.every(v=>v.n===256));
});
test("P2 exports missing cells as unavailable, XML escaped and CSV quoted",()=>{
 const svg=heatmapSVG([{scenario:1,method:6,metric:"loss",RMSE:.1},{scenario:2,method:7,metric:"loss",RMSE:.2}],"loss");
 assert.ok(svg.includes("—")&&svg.includes("M6")&&svg.includes("S2"));assert.ok(csvRows([{a:'a"b',b:null}]).includes('"a""b";""'));
});

test("P2 no-failure coverage planning and contrasting policies control",()=>{
 assert.equal(allSuccessAuditRequirement(.95,.05,16),126);
 const p=acceptancePlan({...c,m:50,c:6,samples:3000},{reps:1,scenarios:[3]}),r=runAcceptanceUnit(p,p.units[0]);
 assert.ok(r.result.exact[7].coverage>r.result.exact[6].coverage);
 assert.ok(r.result.pairHist.some(a=>a.some((row,i)=>row.some((v,j)=>i!==j&&v>0))));
 assert.ok(r.audit.structural);
});

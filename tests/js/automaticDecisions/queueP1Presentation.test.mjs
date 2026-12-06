import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evidenceStatus,gateDisplay,policyDomainSummary,scenarioGrid,projectEvidence,synchronizedQueueRows,cohortDecisionCurves,classOutcomeBalance,queueConclusion} from "../../../gui/src/automaticDecisions/queueP1Presentation.js";
import {QUEUE_P1_ARCHIVE} from "../../../gui/src/automaticDecisions/queueP1Archive.js";
import {outcomeCounts,OUTCOMES} from "../../../gui/src/automaticDecisions/queueAnalytics.js";
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-10,JSON.stringify([a,b]));
const g={phase:"confirm",policy:"P",cell:"0.7|normal|strong|0.25",n:2,complete:true,empiricalStatus:"empirical_pass",certified:false,stats:{coverage:{n:2,mean:.8},slaSuccess:{n:2,mean:.9},timelyCorrect:{n:2,mean:.7},timelyCorrectThreat:{n:1,mean:.9}},gates:[{metric:"coverage",direction:"min",observed:.8,limit:.7,bound:.6,empiricalStatus:"pass"}]};
test("P1 status and margin preserve unknown and statistical scope",()=>{
 assert.equal(evidenceStatus(g),"empirical_pass");assert.equal(evidenceStatus({...g,certified:true}),"simulation_bound");
 assert.equal(evidenceStatus({...g,complete:false,certified:true}),"incomplete");assert.equal(evidenceStatus({...g,empiricalStatus:"unresolved"}),"unresolved");
 near(gateDisplay(g,"coverage").margin,.1);assert.equal(gateDisplay(g,"endFN").margin,null);
 assert.equal(gateDisplay({...g,gates:[{metric:"coverage",observed:.9,limit:.7,direction:"min",empiricalStatus:"unknown"}]},"coverage").margin,null);
 assert.equal(scenarioGrid([g],"confirm","P","coverage")[0].load,.7);
 const q=projectEvidence([{key:"k",operators:1,coverage:.8}], [{...g,key:"k"}],"coverage");
 assert.equal(q[0].status,"empirical_pass");assert.equal(q[0].gateStatus,"pass");
 assert.equal(queueConclusion({...g,empiricalStatus:"unresolved"},false,"acquisitionQueue").status,"unresolved");
});
test("P1 worst-case indicators withheld for incomplete scenario or class denominators",()=>{
 const a=policyDomainSummary([g],"P","confirm",1,2);
 near(a.worst.timelyCorrect,.7);assert.equal(a.worst.timelyCorrectThreat,null);assert.equal(a.empiricalCells,1);assert.equal(a.certifiedCells,0);
 assert.equal(policyDomainSummary([g],"P","confirm",2,2).worst.coverage,null);
 assert.equal(policyDomainSummary([g,g],"P","confirm",2,2).complete,false);
});
test("P1 synchronized rows retain fixed time and missing series",()=>{
 const a=synchronizedQueueRows([{t:.5,from:0,to:1,stats:{queue:{mean:0,low:0,high:0},capacity:{mean:4},cohortAutomation:{mean:null}}}]);
 assert.equal(a[0].queue,0);assert.equal(a[0].capacity,4);assert.equal(a[0].cohortAutomation,null);assert.equal(a[0].reserveActive,null);
});
const es=[{x:1,action:1,outcome:"automatic",t:0,finish:0,slaDeadline:1},{x:0,action:1,outcome:"served",t:0,finish:1,slaDeadline:1},{x:1,action:0,outcome:"timeout",t:0,finish:1,slaDeadline:1}];
test("P1 unconditional decision and correct curves include failure in denominator",()=>{
 const a=cohortDecisionCurves([es],[0,1,2]);
 near(a[0].decision.mean,1/3);near(a[1].decision.mean,2/3);near(a[1].correct.mean,1/3);near(a[2].decision.mean,2/3);
 const unknown=cohortDecisionCurves([[{...es[1],action:2}]],[1])[0];assert.equal(unknown.correct.mean,null);near(unknown.decision.mean,1);
 assert.deepEqual(cohortDecisionCurves([[{...es[0],slaDeadline:null}]],[0]),[]);
});
test("P1 class-filtered balances use per-run nonempty denominators",()=>{
 const a=classOutcomeBalance([es,[{x:0,action:0,outcome:"automatic"}]],outcomeCounts,OUTCOMES);
 assert.equal(a.threat.runs,1);assert.equal(a.threat.N,2);near(a.threat.rows.find(v=>v.kind==="timeout").share,.5);
 assert.equal(a.benign.runs,2);near(a.benign.rows.find(v=>v.kind==="automaticCorrect").share,.5);
 const missing=classOutcomeBalance([[es[0]]],outcomeCounts,OUTCOMES);assert.equal(missing.benign.rows[0].share,null);
});
test("P1 archive chart points exactly match committed E2 reports",()=>{
 const root=new URL("../../../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8");
 const d=read(QUEUE_P1_ARCHIVE.deadline.source).split("\n").filter(l=>/^\| (0,10|0,25|0,50|1,00) /.test(l)).map(l=>{const [sla,n,better,deltaLoss,deltaFailure,serviceTimeout,queries]=l.split("|").slice(1,-1).map(s=>Number(s.trim().replace("−","-").replace(",",".")));return {sla,n,better,deltaLoss,deltaFailure,serviceTimeout,queries};});
 assert.deepEqual(QUEUE_P1_ARCHIVE.deadline.rows,d);assert.equal(d.reduce((s,v)=>s+v.n,0),128);
 const h=read(QUEUE_P1_ARCHIVE.reserve.source),p=JSON.parse(h.match(/^Pilot: (\[.*\])\.$/m)[1]),c=JSON.parse(h.match(/^Confirmation: (\[.*\])\.$/m)[1]);
 assert.deepEqual(QUEUE_P1_ARCHIVE.reserve.pilot.map(({on,off,...v})=>v),p);assert.deepEqual(QUEUE_P1_ARCHIVE.reserve.confirm,c);
 assert.equal(p.length,10);assert.equal(c.length,2);assert.ok(QUEUE_P1_ARCHIVE.reserve.pilot.every(v=>v.off<v.on));
});

import test from "node:test";
import assert from "node:assert/strict";
import {runAdaptiveRosterStudy} from "../../research/E7/t3-adaptive-roster.mjs";
test("paired fresh topologies and single adaptive risk process in E1",()=>{
 const r=runAdaptiveRosterStudy({runs:1,losses:[.1]});assert.equal(r.rows.length,5);
 const g=r.rows[0];for(const x of r.rows){assert.deepEqual(x.passport.freshTopology,g.passport.freshTopology);assert.equal(x.metrics.decision_coverage,x.trace.filter(t=>t.accepted).length/160);}
 for(const x of r.rows.filter(x=>x.arm.startsWith("adaptive"))){assert.equal(x.passport.version,"t3-e1-adaptive-0.15.0");assert.equal(x.passport.adaptiveRoster.totalRisk,.05);assert.equal(x.passport.qualification.risk,.025);assert.equal(x.trace[0].admitted,0);assert.ok(x.trace.every(t=>t.adaptive.selectedObserved<=t.adaptive.telemetryObserved));assert.ok(x.trace.some(t=>t.adaptive.replacements>0));}
});

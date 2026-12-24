import test from "node:test";
import assert from "node:assert/strict";
import {runDynamicRosterStudy} from "../../research/E7/t3-dynamic-roster.mjs";
test("E1 dynamic bank uses shared topology and next-tick selection with distinct risk passports",()=>{
 const a=runDynamicRosterStudy({runs:1,losses:[.1]});assert.equal(a.rows.length,4);
 const global=a.rows[0],bank=a.rows[3];assert.deepEqual(a.rows.map(x=>x.trace.map(t=>t.regime)),Array.from({length:4},()=>global.trace.map(t=>t.regime)));
 assert.equal(bank.passport.version,"t3-e1-bank-0.14.0");assert.equal(bank.passport.rosterBank.members.length,3);assert.ok(Math.abs(bank.passport.rosterBank.members.reduce((s,x)=>s+x.risk,0)-.05)<1e-14);
 assert.equal(bank.trace[0].admitted,0);assert.ok(bank.trace.every(t=>t.bank&&Object.values(t.bank.selected).reduce((s,x)=>s+x,0)+t.bank.vetoed+t.bank.unqualified===21));
 assert.ok(bank.trace.every((t,i)=>i===0||t.admitted<=Object.values(bank.trace[i-1].bank.selected).reduce((s,x)=>s+x,0)));
 assert.equal(bank.metrics.decision_coverage,bank.trace.filter(t=>t.accepted).length/160);assert.equal(bank.metrics.probability_correct,bank.trace.filter(t=>t.correct).length/160);
});

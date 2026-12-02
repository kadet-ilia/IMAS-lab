import test from "node:test";
import assert from "node:assert/strict";
import {SCHEDULES,chooseAdmissionSchedule} from "../../../gui/src/automaticDecisions/admissionSchedule.js";
test("Prospective schedule selection rejects confirmation rows and incomplete pairing",()=>{
 const rows=["a","b"].flatMap(key=>SCHEDULES.map(s=>({phase:"pilot",key,schedule:s.id,loss:s.id==="early"?.2:.5,fn:0,fp:0,safeFN:.01,safeFP:.05,coverage:.6})));
 assert.equal(chooseAdmissionSchedule(rows).selected.id,"early");
 assert.throws(()=>chooseAdmissionSchedule(rows.slice(1)));
 assert.throws(()=>chooseAdmissionSchedule(rows.map((r,i)=>i? r:{...r,phase:"confirm"})));
 assert.throws(()=>chooseAdmissionSchedule([...rows,rows[0]]));
 const unsafe=rows.map(r=>r.schedule==="early"?{...r,fn:.2}:r);
 assert.notEqual(chooseAdmissionSchedule(unsafe).selected.id,"early");
});

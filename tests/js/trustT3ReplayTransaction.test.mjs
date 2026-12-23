import test from "node:test";
import assert from "node:assert/strict";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
const agents=["a","b","c","d","e"],event=(tick,id)=>({eventId:id,tick,observer:"b",target:"a",context:"x",q:.92,weight:1});
function make(verifyEvidence){return createT3Policy({agents,contexts:["x"],model:{horizon:100},verifyEvidence,verifyRecovery:()=>false});}
test("reentrant verifier cannot mutate policy tick or consume event IDs",()=>{let p,reenter=true;p=make(e=>{if(reenter)p.advance();return {verified:true,group:e.observer};});assert.throws(()=>p.advance([event(1,"a1")]),/reentrant/);assert.equal(p.tick,0);reenter=false;assert.equal(p.advance([event(1,"a1")]).rejected.replay,0);assert.equal(p.tick,1);assert.equal(p.advance([event(2,"a1")]).rejected.replay,1);});
test("failed batch does not consume accepted IDs staged before exception",()=>{let fail=true;const p=make(e=>{if(fail&&e.eventId==="x2")throw Error("verifier failure");return {verified:true,group:e.observer};});assert.throws(()=>p.advance([event(1,"x1"),{...event(1,"x2"),observer:"c"}]));assert.equal(p.tick,0);fail=false;assert.equal(p.advance([event(1,"x1")]).rejected.replay,0);});
test("duplicates and rejected ambiguous pairs remain replay protected",()=>{const p=make(e=>({verified:true,group:e.observer}));const r=p.advance([event(1,"same"),event(1,"same"),event(1,"p1"),event(1,"p2")]);assert.equal(r.rejected.replay,2);assert.equal(r.rejected.duplicatePair,2);assert.equal(p.advance([event(2,"same"),event(2,"p1"),event(2,"p2")]).rejected.replay,3);});

import test from "node:test";
import assert from "node:assert/strict";
import {simulateRun} from "../../gui/src/trustEngine.js";
const c={n_agents:7,n_byzantine:1,n_steps:80,n_runs:1,trim_each_side:1,attack_start_step:11,seed:1234,trust_model:"T2",paired_exogenous_events:true};
test("T2 decision-only research keeps full transport and records isolation scope",()=>{const r=simulateRun(c,"collusion",0,0,false,null,false,false,false,{isolationScope:"decision_only"});assert.equal(r.researchPassport.isolationScope,"decision_only");assert.ok(r.trajectory.every(x=>x.proposal_delivery_count===7&&x.evidence_delivered===49));assert.equal(Object.hasOwn(simulateRun(c,"collusion"),"researchPassport"),false);});
test("matched research mode cannot be used for incompatible legacy detail or unpaired RNG",()=>{assert.throws(()=>simulateRun(c,"collusion",0,0,true,null,false,false,false,{isolationScope:"decision_only"}));assert.throws(()=>simulateRun({...c,paired_exogenous_events:false},"collusion",0,0,false,null,false,false,false,{isolationScope:"decision_only"}));});

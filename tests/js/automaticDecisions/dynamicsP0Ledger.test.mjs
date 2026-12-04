import test from "node:test";
import assert from "node:assert/strict";
import {buildDynamics,normalizeDynamicRow} from "../../../gui/src/automaticDecisions/dynamicsResults.js";
const c={"experiment":"adaptive","steps":4,"delay":1,"shift":1,"dynBlockSize":2,"dynRecoveryWindow":2,"dynRiskMax":1,"dynCoverageMin":1,"dynFNMax":0,"dynFPMax":0};
const r={"unit":{"kind":"adaptive","rep":0},"switchAt":2,"summary":[{"policy":"A","coverage":1,"loss":0.5,"miss":0,"false":0}],"events":[{"t":0,"x":0,"actions":[0],"totalLosses":[0.5],"reveal":1,"released":0},{"t":1,"x":1,"actions":[1],"totalLosses":[0.5],"reveal":2,"released":1},{"t":2,"x":0,"actions":[0],"totalLosses":[0.5],"reveal":3,"released":2},{"t":3,"x":1,"actions":[1],"totalLosses":[0.5],"reveal":4,"released":3}],"trace":[]};
test("event ledger and four-criterion recovery",()=>{const a=buildDynamics(c,[r],[r.unit]);assert.equal(a.ledgerChecks[0].status,"reconciled");assert.equal(a.recoveries[0].status,"observed");assert.equal(a.recoveries[0].time,0);assert.equal(a.policySeries[0].points[1].cumulativeLoss,2);});
test("inconsistent ledger cannot establish recovery",()=>{const a=buildDynamics(c,[{...r,summary:[{...r.summary[0],loss:.2}]}],[r.unit]);assert.equal(a.ledgerChecks[0].status,"mismatch");assert.equal(a.recoveries[0].status,"unavailable");});
test("terminal class is not initial prior",()=>{const p=normalizeDynamicRow({unit:{}},{policy:"P",terminalThreat:.4,miss:.1,false:.06,coverage:.9,loss:.2},{experiment:"pomdp",prior:.1});assert.ok(Math.abs(p.fn-.25)<1e-9);assert.ok(Math.abs(p.fp-.1)<1e-9);});

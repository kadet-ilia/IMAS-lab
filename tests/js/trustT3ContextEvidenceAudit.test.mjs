import test from "node:test";
import assert from "node:assert/strict";
import {auditContextValidation} from "../../gui/src/trustT3/evidenceAudit.js";
import {runContextValidation} from "../../research/E7/t3-context-validation.mjs";
const sample=()=>runContextValidation({runs:100,trainingUnits:4096,holdoutUnits:8192});
test("context evidence audit preserves conditional calibration limitation",()=>{const r=auditContextValidation(sample());assert.equal(r.detectorExecutions,2100);assert.equal(r.conditionalCalibration,false);});
test("context audit rejects tampered calibration or rates",()=>{let x=sample();x.calibration.rows[0].candidate=.1;assert.throws(()=>auditContextValidation(x));x=sample();x.summary[0].alarmUpper95=.8;assert.throws(()=>auditContextValidation(x));x=sample();x.summary.pop();assert.throws(()=>auditContextValidation(x));});

import test from "node:test";
import assert from "node:assert/strict";
import {config,runConfig} from "../../../gui/scripts/e2-joint-interaction-campaign.mjs";
import {jointInteractionStudy,validateJointInteraction} from "../../../gui/src/automaticDecisions/jointInteraction.js";
test("Four analytic joint-law controls",()=>{for(let i=0;i<4;i++)runConfig(i,true);});
test("Exact reproducibility and areas",()=>{const c=config(0);assert.deepEqual(jointInteractionStudy(c),jointInteractionStudy(c));});
test("Reject invalid weights and budget",()=>{for(const d of [{jiDepth:11},{jiCorners:"invalid"},{jiCorners:[]}])assert.throws(()=>validateJointInteraction({...config(0),...d}));});

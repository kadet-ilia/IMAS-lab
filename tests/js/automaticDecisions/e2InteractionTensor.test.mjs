import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {exactInteractionStudy} from "../../../gui/src/automaticDecisions/interactionExact.js";
import {tensorStudy} from "../../../gui/src/automaticDecisions/interactionTensor.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...BASE,groups:[2,2],u:[[.2,.25],[.8,.75]],rho:[.4,.4],rhoFrom:.1,rhoTo:.8,dropFrom:.1,dropTo:.7,m:500,reps:1,tensorDepth:4};
test("Independent MCAR corners equal previous exact oracle",()=>{
 const a=tensorStudy(c),b=exactInteractionStudy(c).exact.filter(v=>v.policy==="Байес");
 assert.deepEqual(a.contrasts,b.map(v=>v.total));
 for(const row of a.summary)assert.ok(Math.abs(row.positive+row.negative+row.zero+row.nonnegative+row.nonpositive+row.unresolved-1)<1e-12);
 assert.ok(a.regions.every(v=>v.status!=="stable_policy"||v.actions.length===a.size));
});
test("Single agent no rho effect; informative delivery and shared switch normalize",()=>{
 const a=tensorStudy({...c,groups:[1],u:[[.2],[.8]],rho:[.4],tensorPositive:1,tensorNegative:.4,tensorCross:1});
 assert.ok(a.contrasts.every(v=>v.sign==="zero"));
 for(const v of a.regions.filter(v=>v.status==="stable_policy"))assert.equal(v.loss.sign,"zero");
 const b=tensorStudy({...c,tensorPositive:1,tensorNegative:.4,tensorCross:.65});
 assert.ok(b.regions.length>0&&b.regions.every(v=>v.ambiguous===0||v.loss.sign==="unresolved"&&v.coverage.sign==="unresolved"));
 assert.throws(()=>tensorStudy({...c,tensorCross:1.1}));
});
test("Deterministic dispatcher uses one unit",()=>{const raw={...EXTRA_DEFAULTS,...c,reps:3,experiment:"tensorInteraction"};const p=studyPlan("sensitivity",raw);assert.equal(p.length,1);const r=evaluateUnit("sensitivity",raw,p[0],1),o=summarizeStudy("sensitivity",raw,[r]);assert.equal(o.rows.length,2);assert.equal(o.aux.length,r.regions.length);});

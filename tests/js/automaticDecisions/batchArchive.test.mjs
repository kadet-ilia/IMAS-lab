import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {batchDesign,batchSummary} from "../../../gui/src/automaticDecisions/batchStudy.js";
import {makeBatchArchive,openBatchArchive} from "../../../gui/src/automaticDecisions/batchArchive.js";
const c={...EXTRA_DEFAULTS,groups:[1,1],u:[[.15,.2],[.85,.8]],rho:[0,0],m:300,reps:1,batchDesign:"grid",batchN:4,batchTarget:"study",batchAxes:[{factor:"prior",lo:.2,hi:.4,levels:2}],batchOptions:{mode:"sensitivity",config:{experiment:"grid",factor:"drop",from:0,to:.1,levels:2}}};
test("Nested study preserves all original calculation units and tables",()=>{
 const plan=studyPlan("batch",c),r=evaluateUnit("batch",c,plan[0]);
 assert.equal(plan.length,2);assert.equal(r.primary.mode,"sensitivity");assert.equal(r.primary.records.length,2);
 assert.equal(r.primary.config.prior,.2);assert.equal(r.summary.length,2);
 assert.equal(new Set(r.summary.map(v=>v.policy)).size,2);
 assert.equal(batchSummary([r]).rows.every(v=>v.rep===plan[0].rep),true);
});
test("Explicit numeric and categorical levels, one-dimensional Sobol, recursive plan rejection",()=>{
 const z={...c,batchAxes:[{factor:"family",values:["l1","box"]},{factor:"prior",values:[.2,.3]}],batchOptions:{mode:"sensitivity",config:{...c.batchOptions.config,family:"l1"}}};
 assert.equal(studyPlan("batch",z).length,4);assert.deepEqual(batchDesign(z).map(v=>v.family),["l1","l1","box","box"]);
 const q={...c,batchDesign:"sobol",batchN:16};assert.equal(new Set(batchDesign(q).map(v=>v.prior)).size,16);
 assert.throws(()=>studyPlan("batch",{...c,batchOptions:{mode:"batch",config:{}}}));
 assert.throws(()=>studyPlan("batch",{...c,batchAxes:[{factor:"seed",lo:1,hi:2,levels:2}]}));
});
test("Archive round trip and fail-closed corruption checks",async()=>{
 const plan=studyPlan("batch",c),records=[evaluateUnit("batch",c,plan[0])],a=await makeBatchArchive(c,records,{testDraft:true});
 const z=await openBatchArchive(JSON.stringify(a));assert.deepEqual(z.records,JSON.parse(JSON.stringify(records)));assert.equal(z.complete,false);
 const broken=structuredClone(a);broken.items[0].payload+=" ";await assert.rejects(openBatchArchive(broken));
 const wrong=structuredClone(a);wrong.manifest.version="other";await assert.rejects(openBatchArchive(wrong));
 await assert.rejects(makeBatchArchive(c,[{...records[0],unit:plan[1]}],{}));
 const all=[...records,evaluateUnit("batch",c,plan[1])];assert.equal((await openBatchArchive(await makeBatchArchive(c,all,{}))).complete,true);
});

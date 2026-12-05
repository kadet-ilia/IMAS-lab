import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {generateSyntheticDataset,runSyntheticData,loadBundledFixture} from "../../../gui/src/automaticDecisions/autonomousData.js";
import {runAutonomousVerification} from "../../../gui/src/automaticDecisions/autonomousVerification.js";
import {EXTRA_DEFAULTS,validateStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...EXTRA_DEFAULTS,seed:20261126,trainFraction:.7,calibrationMode:"complete",discoverGroups:false,iidTest:false};
test("R2 deterministic internal data, chosen split, independent replay seeds",()=>{
 const a=generateSyntheticDataset(c,{N:500}),b=generateSyntheticDataset(c,{N:500});
 assert.deepEqual(a,b);assert.equal(a.synthetic,true);assert.equal(a.rows.length,500);
 assert.ok(a.rows.slice(0,350).every(r=>!r.agents.flat().includes(null)));
 assert.ok(a.rows.slice(350).some(r=>r.agents.flat().includes(null)));
 assert.notDeepEqual(a,generateSyntheticDataset({...c,seed:c.seed+1},{N:500}));
 const partial=generateSyntheticDataset({...c,calibrationMode:"partial"},{N:500});
 assert.ok(partial.rows.slice(0,350).some(r=>r.agents.flat().includes(null)));
 assert.throws(()=>generateSyntheticDataset(c,{kind:"external"}));assert.throws(()=>generateSyntheticDataset(c,{N:19}));
});
test("R2 generated observations run without files and report provenance",async()=>{
 const cfg=validateStudy("data",{...c,trainFraction:.6});
 const a=await runSyntheticData(cfg),b=await runSyntheticData(cfg);
 assert.equal(a.dataHash,b.dataHash);assert.equal(a.result.synthetic,true);assert.equal(a.result.split.testN,400);
 assert.equal(a.result.sourceScope,"internal-synthetic");assert.equal(a.result.scientificAcceptance,false);assert.equal(a.result.certified,false);
 assert.notEqual(a.result.generator.streams.calibration,a.result.generator.streams.test);
 const fixed=generateSyntheticDataset(cfg,{kind:"selective"});assert.equal(fixed.synthetic,true);assert.equal(fixed.rows.length,1000);
 assert.equal(generateSyntheticDataset(cfg,{kind:"individual"}).rows.length,300);
});
test("R2 fixed publication fixture is verified, bad build fails closed",async()=>{
 const root=new URL("../../../gui/public/",import.meta.url);
 const fetcher=async url=>new Response(readFileSync(new URL(url.replace(/^\//,""),root)));
 const a=await loadBundledFixture(fetcher,"/");assert.equal(a.fixture.records.length,390);
 await assert.rejects(loadBundledFixture(async()=>new Response("{}",{status:404}),"/"));
 await assert.rejects(loadBundledFixture(async()=>new Response("<html>",{headers:{"content-type":"text/html"}}),"/"));
 await assert.rejects(loadBundledFixture(async url=>url.endsWith(".sha256")?new Response("0".repeat(64)):fetcher(url),"/"));
});
test("R2 verification never infers scientific or CI acceptance",async()=>{
 const a=await runAutonomousVerification({fixture:async()=>({hash:"fixture"}),list:async()=>[]});
 assert.deepEqual(a.checks.map(x=>x.status),["passed","passed","passed","not_run"]);assert.equal(a.scientificAcceptance,false);
 const b=await runAutonomousVerification({fixture:async()=>{throw Error("bad fixture")},list:async()=>[{key:"bad"}],read:async()=>{throw Error("bad checkpoint")}});
 assert.deepEqual(b.checks.map(x=>x.status),["failed","passed","passed","failed"]);
});
test("R2 no file chooser in automatic decisions JSX; exports remain",()=>{
 const dir=new URL("../../../gui/src/automaticDecisions/",import.meta.url);
 for(const name of readdirSync(dir).filter(v=>v.endsWith(".jsx"))){const s=readFileSync(new URL(name,dir),"utf8");assert.doesNotMatch(s,/type\s*=\s*["']file["']|FileReader|\.files\?\.\[/,name);}
});

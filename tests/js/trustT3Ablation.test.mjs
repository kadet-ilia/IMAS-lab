import test from "node:test";
import assert from "node:assert/strict";
import {createT3SimulationController,createT3ResearchController} from "../../gui/src/trustT3/simulation.js";
const cfg={n:5,horizon:100,badBound:1,policy:{qualificationMode:"sequential"}};
const frame=q=>({values:Array(5).fill(.6),available:Array(5).fill(true),evidence:Array.from({length:5},()=>Array(5).fill(q))});
test("baseline research controller matches ordinary controller",()=>{const a=createT3SimulationController(cfg),b=createT3ResearchController(cfg,"baseline");for(let t=1;t<=50;t++){const x=a.advance(frame(.92)),y=b.advance(frame(.92));assert.deepEqual(x,y);}});
test("certificate ablation is explicit and not ordinary default",()=>{const a=createT3SimulationController(cfg),b=createT3ResearchController(cfg,"without_certificate");a.advance(frame(.92));b.advance(frame(.92));assert.equal(a.advance(frame(.92)).full.available,false);const r=b.advance(frame(.92));assert.equal(r.full.available,true);assert.ok(r.post.every(x=>x.authorizationGuarantee==="none"));});
test("CUSUM ablation preserves recorded alarms but not quarantine action",()=>{const a=createT3ResearchController(cfg,"without_cusum"),b=createT3SimulationController(cfg);let x,y;for(let t=1;t<=40;t++){x=a.advance(frame(.1));y=b.advance(frame(.1));}assert.ok(x.post.every(r=>r.detector.latched&&r.status!=="QUARANTINED"));assert.ok(y.post.every(r=>r.status==="QUARANTINED"));});
test("unknown ablation fails closed",()=>{assert.throws(()=>createT3ResearchController(cfg,"invalid"));});

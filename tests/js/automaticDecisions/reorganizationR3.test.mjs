import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {E2_AREAS,E2_SERVICES,DEFAULT_AREA,resolveNavigation,SENSITIVITY_OWNERS,stageArea,E2_STAGE_AREAS} from "../../../gui/src/automaticDecisions/researchNavigation.js";
import {RESEARCH_AREAS} from "../../../gui/src/automaticDecisions/resultContract.js";
const baseline=JSON.parse(readFileSync(new URL("../../../research/automatic-decisions/reorganization/baseline.json",import.meta.url),"utf8"));
test("R3 exactly six scientific areas, unique routes, native runner reachability",()=>{
 assert.deepEqual(E2_AREAS.map(a=>a.id),RESEARCH_AREAS);
 assert.deepEqual(E2_AREAS.map(a=>a.title),["Эффективность решений","Чувствительность","Робастность","Динамика и устойчивость","Оптимизация","Оперативность и СМО"]);
 assert.equal(DEFAULT_AREA,"A1");
 const all=E2_AREAS.flatMap(a=>a.routes);
 assert.equal(all.length,26);assert.equal(new Set(all.map(r=>r.id)).size,all.length);
 assert.deepEqual([...new Set([...all,...E2_SERVICES].map(r=>r.runner))].sort(),["batch","data","dynamics","general","mc","mcExtended","optimization","patterns","queue","robustness","sensitivity","stability","verification"].sort());
 for(const area of E2_AREAS)for(const r of area.routes){assert.ok(r.id.startsWith(area.id+"."));assert.equal(resolveNavigation(area.id,r.id).active,r);}
});
test("R3 historical ownership equals frozen R0; external field studies remain archive",()=>{
 const all=Object.values(E2_STAGE_AREAS).flat();
 assert.equal(all.length,50);assert.equal(new Set(all).size,50);
 assert.deepEqual(all.slice().sort((a,b)=>a-b),Array.from({length:50},(_,i)=>i+1));
 for(const r of baseline.researchCatalog)assert.equal(stageArea(Number(r.id.split(".")[1])),r.target,r.id);
 assert.equal(stageArea(8),"archive");assert.equal(stageArea(34),"archive");assert.equal(stageArea(50),"mixed");
});
test("R3 sensitivity modes have one scientific owner, no deleted native mode",()=>{
 const expected=["grid","tornado","two","factorialP2","sobol","morris","globalP2","dependentP2","interaction","interactionRegions","exactInteraction","pairedInteraction","tensorInteraction","jointInteraction","families","alternatives","riskBounds","safeDecision","eventCertificates","jointSafe","priorShift","hierarchy","mnarTransport","robustSources","scale","scenarioP2"];
 const modes=Object.values(SENSITIVITY_OWNERS).flat();
 assert.equal(new Set(modes).size,modes.length);assert.deepEqual(modes.slice().sort(),expected.sort());
 for(const a of E2_AREAS)for(const r of a.routes.filter(r=>r.runner==="sensitivity")){
  assert.deepEqual(r.allowedExperiments,SENSITIVITY_OWNERS[a.id]);
  assert.ok(r.allowedExperiments.includes(r.preset.experiment??"grid"));
 }
});
test("R3 services are not scientific areas; invalid ownership fails closed",()=>{
 assert.deepEqual(E2_SERVICES.map(r=>r.id),["batch","verification"]);
 for(const a of E2_AREAS)for(const service of E2_SERVICES){
  const n=resolveNavigation(a.id,a.routes[0].id,service.id);
  assert.equal(n.area,a);assert.equal(n.selected,a.routes[0]);assert.equal(n.active,service);assert.equal(n.service,true);
 }
 assert.throws(()=>resolveNavigation("A1","A2.1"));
 assert.throws(()=>resolveNavigation("archive","E2.8"));
 assert.throws(()=>resolveNavigation("A1","A1.1","external"));
});
test("R3 primary presets preserve native identity and distinct scientific objectives",()=>{
 assert.equal(resolveNavigation("A1","A1.2").active.preset.series,"matched");
 assert.equal(resolveNavigation("A1","A1.4").active.preset.mcVariant,"rare");
 assert.equal(resolveNavigation("A4","A4.1").active.runner,"stability");
 assert.equal(resolveNavigation("A4","A4.2").active.runner,"dynamics");
 assert.equal(resolveNavigation("A3","A3.3").active.dataRole,"missing");
 assert.deepEqual(resolveNavigation("A5","A5.3").active.preset,{dataKind:"observations",calibrationMode:"complete",discoverGroups:true});
 assert.equal(resolveNavigation("A6","A6.4").active.preset.queueExperiment,"joint");
});

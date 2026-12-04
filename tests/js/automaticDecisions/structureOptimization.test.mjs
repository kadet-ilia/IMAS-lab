import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {enumeratePartitions,partitionDistance,paretoFlags,structureStudy,constrainedStructureStudy,dynamicStructure,paybackGate,sequentialPayback,partitionNeighbours,structureDiagnostics} from "../../../gui/src/automaticDecisions/structureOptimization.js";
const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.15],[.85,.85]],rho:[.8,.8],prior:.5,structMax:4,structBlock:80,structTest:200,structReps:1,structPeriod:50,structDwell:100,steps:300,delay:5,experiment:"structure",structSearch:"exact"};
test("Bell numbers, no duplicate partitions, size constraint and label invariant distance",()=>{
 assert.equal(enumeratePartitions(4,4).length,15);assert.equal(enumeratePartitions(6,6).length,203);const p=enumeratePartitions(6,2);assert.equal(new Set(p.map(v=>JSON.stringify(v))).size,p.length);assert.ok(p.every(v=>v.every(g=>g.length<=2)));assert.equal(partitionDistance([[0,1],[2,3]],[[3,2],[1,0]]),0);assert.equal(partitionDistance([[0,1],[2,3]],[[0,2],[1,3]]),4/6);
});
test("Pareto dominance uses all criteria",()=>assert.deepEqual(paretoFlags([{a:1,b:2},{a:2,b:1},{a:2,b:2}],["a","b"]),[true,true,false]));
test("All candidate partitions on validation; constrained selection and frozen independent test",()=>{
 const z={...c,requiredCoverage:0,riskLimit:1000,optFNMax:1,optFPMax:1},p=studyPlan("optimization",z),r=evaluateUnit("optimization",z,p[0]);assert.equal(r.candidates.length,15);assert.equal(r.summary.length,3);
 const valid=r.candidates.filter(v=>v.status==="feasible").sort((a,b)=>a.upperRisk-b.upperRisk||a.cost-b.cost||a.objective-b.objective||a.partition.localeCompare(b.partition));assert.equal(r.summary[2].candidate,valid[0].id);
 assert.ok(r.summary.every(v=>v.N===200&&!v.certified));assert.deepEqual(r.chosen,constrainedStructureStudy({...z,structTest:100},p[0]).chosen);assert.equal(summarizeStudy("optimization",z,[r]).rows.length,3);
 const blocked=constrainedStructureStudy({...z,optRequireTechnical:true},p[0]);assert.equal(blocked.chosen[2],null);assert.equal(blocked.summary[2].loss,null);assert.ok(blocked.candidates.every(v=>!v.pareto));assert.equal(blocked.optimization.objectiveGap,null);
});
test("Dynamic partitions use only released labels and respect dwell time",()=>{const z={...c,experiment:"regroup"},p=studyPlan("dynamics",z);assert.equal(p.length,2);const a=p.map(u=>evaluateUnit("dynamics",z,u)),r=a[1];assert.equal(r.events.length,z.steps);for(const v of r.events){assert.equal(v.released,Math.max(0,v.t-z.delay+1));assert.ok(v.fitLast<v.t);}for(const u of r.updates)assert.ok(u.validationLast<=u.t-z.delay&&u.discoveryLast<u.calibrationLast&&u.calibrationLast<u.validationLast);const ch=r.updates.filter(u=>u.changed);if(ch.length)assert.ok(ch[0].t>=z.structDwell);for(let i=1;i<ch.length;i++)assert.ok(ch[i].t-ch[i-1].t>=z.structDwell);assert.ok(Math.abs(r.summary[2].loss-r.summary[2].decisionLoss-r.summary[2].reconfCost/z.steps)<1e-10);assert.equal(summarizeStudy("dynamics",z,a).rows.length,6);assert.deepEqual(r.summary,dynamicStructure(z,p[1]).summary);});

test("Fresh holdout payback rejects insignificant and expensive changes",()=>{
 assert.equal(paybackGate(Array(1000).fill(0),6,.05,10,0,1000).accepted,false);
 assert.equal(paybackGate(Array(1000).fill(4),6,.05,10,100,1000).accepted,true);
 assert.equal(paybackGate(Array(1000).fill(4),6,.05,10,4000,1000).accepted,false);
 const z={...c,experiment:"regroup",structGate:"holdout",structPeriod:100,steps:600};
 const r=dynamicStructure(z,{kind:"regroup",rep:0,shift:1});
 let last=-Infinity;for(const u of r.updates){if(u.gate){assert.ok(u.gate.first>u.validationLast&&u.gate.last<=u.t-z.delay&&u.gate.first>last);last=u.gate.last;}if(u.changed)assert.ok(u.gate.accepted);}
 assert.throws(()=>dynamicStructure({...z,structPeriod:50},{kind:"regroup",rep:0,shift:1}));
});

test("Sequential gate uses all planned looks and cost; rejects off-grid evaluations",()=>{
 assert.throws(()=>sequentialPayback(Array(101).fill(1),2,.05,10,100,1000,0,1000));
 const a=sequentialPayback(Array(1000).fill(1),2,.05,10,100,1000,0,1000);
 assert.equal(a.looks,100);assert.ok(a.accepted);
 assert.equal(sequentialPayback(Array(1000).fill(1),2,.05,10,100,1000,1000,1000).accepted,false);
});
test("Sequential candidates are frozen; audits follow proposal and precede decision",()=>{
 const z={...c,experiment:"regroup",structGate:"sequential",steps:1200,structPeriod:100,structCheck:20,structEvidenceMax:200,structPaybackHorizon:500};
 const r=dynamicStructure(z,{kind:"regroup",rep:0,shift:1});
 for(const p of r.proposals){assert.ok(p.validationLast<p.at);for(const g of p.checks){assert.ok(g.first>=p.at&&g.last<=g.t-z.delay);assert.ok(g.N%z.structCheck===0||g.N===z.structEvidenceMax);}if(p.status==="accepted")assert.ok(p.checks.at(-1).accepted);}
 assert.ok(Math.abs(r.summary[2].loss-r.summary[2].decisionLoss-r.summary[2].reconfCost/z.steps)<1e-10);
});

test("Local candidates preserve identities, size constraints and old graph candidates",()=>{
 const a=partitionNeighbours([[0,1],[2,3]],3);assert.ok(a.length>0&&a.every(p=>p.every(g=>g.length<=3)&&p.flat().sort().join(",")==="0,1,2,3"));
 const z={...c,structSearch:"local"},r=structureStudy(z,{kind:"structure",rep:0}),g=structureStudy({...z,structSearch:"graph"},{kind:"structure",rep:0});
 assert.ok(r.candidates.length<=64&&r.candidates.length>=g.candidates.length);
 assert.ok(g.candidates.every(x=>r.candidates.some(y=>x.partition===y.partition)));
});

test("Exact reference uses a common validation radius and does not tune the test",()=>{
 const z={...c,groups:[2,2,2],u:[[.15,.18,.2],[.85,.82,.8]],rho:[.8,.6,.4],structSearch:"nsga2",structPopulation:12,structGenerations:2,structEvolutionBudget:24,structReconfWeight:.1};
 const r=structureStudy(z,{kind:"structure",rep:0}),q=structureStudy({...z,structTest:300},{kind:"structure",rep:0}),b=r.benchmark;
 assert.equal(b.universe,196);assert.equal(b.dimensions,5);assert.equal(b.found,r.candidates.length);assert.equal(b.objectiveRows.length,b.universe);
 assert.ok(b.found<=24&&b.epsilon>=0&&b.regret>=0&&b.exactFrontFound<=b.exactFront);
 assert.deepEqual(b.sensitivity,q.benchmark.sensitivity);assert.deepEqual(r.chosen,q.chosen);
 assert.ok(b.sensitivity.every(a=>a.exactObjective<=a.foundObjective+1e-10));
 assert.ok(r.diagnostics.every(a=>a.jointTV===null||a.jointTV>=0&&a.jointTV<=1&&a.exchangeability.every(g=>g.tv>=0&&g.tv<=1)));
 const exact=structureStudy({...z,structSearch:"exact"},{kind:"structure",rep:0});assert.equal(exact.candidates.length,b.universe);
});
test("Empirical independence and exchangeability TV distinguish perfect and asymmetric dependence",()=>{
 const uniform=[0,1].flatMap(x=>[0,1].flatMap(a=>[0,1].map(b=>({x,full:[a,b]}))));
 assert.ok(structureDiagnostics([[0],[1]],uniform).every(r=>r.jointTV<1e-12));
 const identical=[0,1].flatMap(x=>[0,1].map(a=>({x,full:[a,a]})));
 assert.ok(structureDiagnostics([[0],[1]],identical).every(r=>Math.abs(r.jointTV-.5)<1e-12));
 const asymmetric=[{x:0,full:[1,0]},{x:1,full:[1,0]}];
 assert.ok(structureDiagnostics([[0,1]],asymmetric).every(r=>Math.abs(r.exchangeability[0].tv-.5)<1e-12));
});

test("P1 search comparison: shared blocks, finite reference and unchanged P0 choice",()=>{const z={...c,optCompareSearch:true,requiredCoverage:0,riskLimit:1000,optFNMax:1,optFPMax:1,structPopulation:12,structGenerations:2,structEvolutionBudget:24},p=studyPlan("optimization",z),r=evaluateUnit("optimization",z,p[0]),q=evaluateUnit("optimization",{...z,optCompareSearch:false},p[0]);assert.deepEqual(r.chosen,q.chosen);assert.equal(r.searchComparison.length,4);assert.ok(r.searchComparison.every(v=>v.seed===r.seed&&v.testSeed===r.testSeed&&v.universe===15&&v.gap>=0));assert.equal(r.searchComparison[0].gap,0);assert.ok(r.searchComparison.every(v=>v.objective>=r.searchComparison[0].objective-1e-10));});

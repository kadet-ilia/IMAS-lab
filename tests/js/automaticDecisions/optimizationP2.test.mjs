import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {jointOptimization,evaluateJoint,compareJoint,p2Front,compoundTV,queueWait,queueCoverage,plannedBounds,physicalSource,certificateCeilings,optimizationPreflight,summarizeJoint,P2_METHODS,OPT_P2_DEFAULTS} from "../../../gui/src/automaticDecisions/optimizationP2.js";
import {finiteObjectiveGap} from "../../../gui/src/automaticDecisions/optimizationP0.js";
const c={...EXTRA_DEFAULTS,...OPT_P2_DEFAULTS,experiment:"jointP2",groups:[2,2],u:[[.15,.22],[.85,.78]],rho:[.4,.4],prior:.35,structMax:4,structSearch:"exact",structPopulation:12,structGenerations:2,structMutation:.5,structBlock:200,structTest:300,structReps:2,optMethods:P2_METHODS,requiredCoverage:0,riskLimit:3,optFNMax:.5,optFPMax:.5,optTV:.05,optCostMax:100,agentCost:1,groupCost:2,optP2Queue:true,optP2Radii:3};
const unit={kind:"jointP2",rep:0},close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
test("joint exact universe, seven methods, independent blocks and budget",()=>{
 const plan=studyPlan("optimization",c);assert.equal(plan.length,2);
 const r=evaluateUnit("optimization",c,plan[0]);assert.equal(r.rules.length,22*7);assert.equal(r.rows.length,22*7*3);assert.equal(r.fullUniverse,true);assert.equal(r.gap,0);assert.ok(r.selected&&r.selected.method!==10);
 assert.equal(new Set(r.seeds).size,5);assert.equal(r.test.N,300);assert.equal(r.stress.N,300);assert.equal(r.planned.rules,154);assert.ok(r.front.every(v=>v.status==="feasible"));
 assert.equal(summarizeStudy("optimization",c,[r]).complete,false);
 const q=jointOptimization({...c,structTest:400},unit);assert.equal(q.selected.id,r.selected.id);close(q.selected.upperRisk,r.selected.upperRisk);
});
test("risk and radius profile nested; price never invented for absent candidate",()=>{
 const r=jointOptimization(c,unit);for(let i=1;i<r.profile.length;i++){const a=r.profile[i-1],b=r.profile[i];assert.ok(b.feasible<=a.feasible);if(b.selected){assert.ok(b.price>=-1e-10);assert.ok(b.upperRisk>=a.upperRisk-1e-10);}else assert.equal(b.price,null);}
 assert.equal(r.utility.length,3);for(let i=1;i<r.utility.length;i++)if(r.utility[i].marginalGain!==null)close(r.utility[i].marginalGain,r.utility[i-1].upperRisk-r.utility[i].upperRisk);
});
test("fail closed for technical, full SLA and pointwise requirements",()=>{
 for(const key of ["optRequireTechnical","optRequireStability","optRequirePointwise","optRequireDeadline"]){const r=jointOptimization({...c,[key]:true,optMethods:[6]},unit);assert.equal(r.selected,null);assert.equal(r.front.length,0);assert.equal(r.gain,null);}
});
test("queue M/M/1 closed form and monotone waiting envelope",()=>{
 close(queueWait(2,5,1,.25).waitTail,.4*Math.exp(-3*.25));assert.equal(queueWait(5,5,1,.25).stable,false);
 const a={...c,optP2Arrival:8,optP2Service:5,optP2WaitMax:.15},g=queueCoverage(a,1);
 assert.ok(g>.375);assert.ok(queueWait(8*(1-g),5,1,.25).waitTail<=.15);
 assert.ok(queueCoverage(a,2)<=g);
});
test("compound coupling accounts for count-law drift and conditional missingness",()=>{
 const z={...c,optP2Drift:0,optP2Cross:0,optP2MNAR:0,optP2Bias:0};assert.deepEqual(compoundTV(z),[0,0]);close(compoundTV({...z,optP2Drift:1})[1],.8);
 const f=physicalSource(z,123,false),g=physicalSource(z,123,true);for(let i=0;i<20;i++)assert.deepEqual(f(i),g(i));
 const a=jointOptimization({...c,optMethods:[6],optP2Drift:0,optP2Cross:0,optP2MNAR:0,optP2Bias:0},unit),b=jointOptimization({...c,optMethods:[6]},unit);assert.deepEqual(a.selected,b.selected);assert.equal(a.stressWithinRadius,true);
});
test("paired archive comparison, reference gap and confidence allocation",()=>{
 const z={...c,optP2Compare:true,optMethods:[3,6,9]},r=evaluateJoint(z,unit),B=plannedBounds(z);
 assert.equal(r.comparison.length,4);assert.equal(r.comparison[0].gap,0);assert.ok(r.comparison.every(v=>v.gap===null||v.gap>=0));close(B.alphaValidation+4*B.alphaTest,z.alpha/z.structReps);assert.equal(r.comparison[0].exactFrontRecall,1);
 const q=jointOptimization({...z,optP2Compare:false},unit);assert.equal(r.selected?.id,q.selected?.id);
});
test("large archive cap, no false global gap",()=>{
 const z={...c,groups:[2,2,2,2],u:[[.15,.15,.15,.15],[.85,.85,.85,.85]],rho:[.2,.2,.2,.2],structSearch:"graph",structMax:3,optP2MinAgents:7,optP2Budget:12,optMethods:[3,6],structBlock:100,structTest:100,optP2Queue:false};
 const r=jointOptimization(z,unit);assert.ok(r.archives.every(v=>v.count<=12));assert.equal(r.fullUniverse,false);assert.equal(r.gap,null);assert.equal(r.trueRiskGap,null);
 assert.throws(()=>jointOptimization({...z,structSearch:"exact"},unit));assert.throws(()=>jointOptimization({...c,optMethods:[6,10]},unit));assert.throws(()=>jointOptimization(c,{rep:99}));
});
test("Pareto keeps equal objective ties; strictly dominated not included",()=>{
 const a={id:"a",status:"feasible",upperRisk:1,tight:.5,cost:2,robustRadius:.1},b={...a,id:"b",robustRadius:.2},d={...b,id:"d"},f={...b,id:"f",status:"not_certified",upperRisk:0};
 assert.deepEqual(p2Front([a,b,d,f]).map(v=>v.id),["b","d"]);
});

test("attainability diagnostic is a necessary certificate condition, not actual infeasibility",()=>{const z={...c,requiredCoverage:.85,optFNMax:.05,optFPMax:.05,optTV:.05},q=certificateCeilings(z,154,.0125,139,61);assert.ok(q.maxCoverage<.85);assert.equal(q.necessaryClassN1,null);assert.ok(q.impossible.includes("FN")&&q.impossible.includes("coverage"));const r=jointOptimization({...c,optMethods:[6]},unit),s=summarizeStudy("optimization",{...c,optMethods:[6]},[r]);assert.equal(s.repeatability.admitted,Number(r.selected!==null));assert.equal(s.repeatability.designAgreement,null);});

test("preflight separates impossibility of certificate, sample budget and missing requirements",()=>{
 const strict=optimizationPreflight({...c,optFNMax:.05,optFPMax:.05,optTV:.05});
 assert.equal(strict.necessaryClassN1,null);assert.equal(strict.necessaryTotal,null);assert.ok(strict.impossible.includes("FN"));
 const q=optimizationPreflight({...c,optFNMax:.25,optFPMax:.25,optTV:.05,optRequireDeadline:true});
 assert.ok(q.necessaryClassN0>0&&q.necessaryTotal>=q.necessaryClassN0+q.necessaryClassN1);
 assert.ok(q.missingRequirements.includes("full_response_SLA_not_modelled"));
 const empty=certificateCeilings(c,154,.0125,200,0);assert.equal(empty.minFN,null);assert.deepEqual(empty.missingClasses,["X=1"]);
});
test("invalid repeat identities do not inflate admitted counts; missing gaps remain null",()=>{
 const r={unit:{rep:0},selected:{id:"a",method:6},front:[],status:"best_found"};
 const q=summarizeJoint(c,[r,r,{...r,unit:{rep:99}}]);
 assert.equal(q.complete,false);assert.equal(q.status,"invalid_records");assert.equal(q.duplicateUnits,1);assert.equal(q.invalidRecords,1);assert.equal(q.repeatability.admitted,0);
 assert.equal(finiteObjectiveGap(null,1),null);assert.equal(finiteObjectiveGap(1,1),0);
 assert.throws(()=>finiteObjectiveGap(.5,1));assert.throws(()=>finiteObjectiveGap(1,null));
 assert.throws(()=>p2Front([{status:"feasible",upperRisk:1,tight:.5,cost:2,robustRadius:null}]));
});

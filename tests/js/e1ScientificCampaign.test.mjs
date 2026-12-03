import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS,makePlan,runTask,assembleResult,runActionSync} from "../../gui/src/trustEngine.js";
import {E1_ARMS,E1_OPERATOR_ARMS,kaplanMeier,primaryDecision,verifyPanelArchive,studentCritical95,prospectiveCampaignSize} from "../../gui/src/e1ScientificCampaign.js";
import {cacheKeyForPayload,registerSeedUse} from "../../gui/src/trustBrowserClient.js";
const cfg={...DEFAULTS,n_agents:7,n_byzantine:2,trim_each_side:2,n_steps:15,attack_start_step:4,n_runs:3,bootstrap_samples:100};
const protocol={pilotRuns:2,confirmRuns:3,confirmSeed:771122,margin:.01,minCoverage:.95,hypothesis:"superiority",declaredFresh:false};
const payload={action:"e1_campaign",scenario:"on_off",config:cfg,protocol};

test("E1 P2: fixed eight-cell plan, matched clean controls and seed separation",()=>{
 const p=makePlan(payload);assert.equal(p.total,26);assert.equal(p.arms.length,8);assert.equal(E1_OPERATOR_ARMS.length,8);
 assert.equal(p.tasks.filter(t=>t.stage==="pilot").length,2);
 for(const a of E1_ARMS){const ts=p.tasks.filter(t=>t.stage==="confirm"&&t.arm.id===a.id);assert.equal(ts.length,3);for(const t of ts){assert.equal(t.c.seed,protocol.confirmSeed);assert.equal(t.c.paired_exogenous_events,true);assert.equal(t.c.trust_model,a.model);assert.equal(t.c.isolation_enabled,a.isolation);if(!a.attack)assert.equal(t.c.attack_schedule[0].intensity,0);}}
 assert.throws(()=>makePlan({...payload,protocol:{...protocol,confirmSeed:cfg.seed}}));
 assert.throws(()=>makePlan({...payload,protocol:{...protocol,margin:0}}));
 assert.throws(()=>makePlan({...payload,config:{...cfg,n_steps:50000},protocol:{...protocol,confirmRuns:10000}}));
 assert.notEqual(cacheKeyForPayload(payload),cacheKeyForPayload({...payload,protocol:{...protocol,margin:.02}}));
});
test("E1 P2: exact Kaplan–Meier risk set with ties and censoring",()=>{
 const r=[{attack_opportunity_step:1,detected:true,delay_steps:0,observation_steps:3},{attack_opportunity_step:1,detected:true,delay_steps:2,observation_steps:3},{attack_opportunity_step:1,detected:false,observation_steps:2},{attack_opportunity_step:1,detected:false,observation_steps:3},{attack_opportunity_step:null,detected:false}];
 const k=kaplanMeier(r);assert.equal(k.n,4);assert.equal(k.events,2);assert.equal(k.censored,2);assert.equal(k.curve[0].survival,.75);assert.equal(k.curve[1].at_risk,3);assert.ok(Math.abs(k.curve[1].survival-.5)<1e-12);assert.equal(k.median,2);
 assert.equal(kaplanMeier([{attack_opportunity_step:null}]).median,null);
});
test("E1 P2: superiority and equivalence distinct; missing and degenerate guarded",()=>{
 const p={...protocol,pilotSeed:1,confirmSeed:2,confirmRuns:40,minimumInferencePairs:30,declaredFresh:true};
 const coverage=Array(40).fill(1),strong=Array.from({length:40},(_,i)=>.04+(i%2?.005:-.005)),small=Array.from({length:40},(_,i)=>i%2?.001:-.001);
 assert.equal(primaryDecision(strong,coverage,p,true).status,"criterion_met");
 assert.equal(primaryDecision(small,coverage,{...p,hypothesis:"equivalence"},true).status,"criterion_met");
 assert.equal(primaryDecision(small,coverage,p,true).status,"criterion_not_met");
 assert.equal(primaryDecision(Array(40).fill(0),coverage,{...p,hypothesis:"equivalence"},true).status,"inconclusive");
 assert.equal(primaryDecision(strong,coverage,p,false).status,"inconclusive");
 assert.equal(primaryDecision(strong,coverage.map((v,i)=>i===0?0:v),p,true).status,"inconclusive");
 assert.equal(primaryDecision(strong,coverage,{...p,declaredFresh:false},true).status,"inconclusive");
});
test("E1 P2: end-to-end eight arms, operators, survival, full-tick theorem and mutation rejection",()=>{
 const p=makePlan(payload),tasks=p.tasks.map(t=>runTask(p,t)),r=assembleResult(p,tasks);
 assert.equal(r.partial,false);assert.equal(r.integrity.checked_tasks,26);assert.equal(r.integrity.checked_ticks,390);assert.equal(r.arms.length,8);assert.equal(r.operators.length,64);assert.equal(r.operator_contrasts.length,24);assert.equal(r.operator_interactions.length,32);assert.equal(r.contrasts.length,72);assert.equal(r.primary.status,"inconclusive");
 assert.equal(r.theorem.checked+r.theorem.missing+r.theorem.unavailable,390);assert.equal(r.theorem.violations,0);assert.equal(r.acceptance.overall,"not_established");
 for(const a of r.arms){assert.equal(a.completed,3);assert.equal(a.survival.events+a.survival.censored,a.survival.n);if(!a.attack)assert.equal(a.survival.n,0);if(!a.isolation)assert.equal(a.survival.events,0);}
 const partial=assembleResult(p,[tasks[5]]);assert.equal(partial.partial,true);assert.equal(partial.primary.status,"inconclusive");
 const broken=JSON.parse(JSON.stringify(tasks[0]));broken.columns.proposed_robust[0]+=10;assert.throws(()=>assembleResult(p,[broken]));
 assert.throws(()=>assembleResult(p,[tasks[0],tasks[0]]));
});
test("E1 P2: P1 exported data and chart parity, mutation rejection",()=>{
 const r=runActionSync({action:"monte_carlo",scenario:"static_bias",config:cfg});assert.equal(r.panel_integrity.valid,true);assert.equal(r.panel_integrity.checked_ticks,45);
 const broken=JSON.parse(JSON.stringify(r));broken.analytical_panel.ticks[0].methods.proposed_robust.rmse+=1;assert.throws(()=>verifyPanelArchive(broken));
 const changed=JSON.parse(JSON.stringify(r));changed.analytical_panel.primary_archive.runs[0].columns.proposed_robust[0]+=1;assert.throws(()=>verifyPanelArchive(changed));
});

test("E1 P2: Student critical values and prospective superiority/TOST planning",()=>{
 assert.ok(Math.abs(studentCritical95(1)-6.3137515147)<1e-8);
 assert.ok(Math.abs(studentCritical95(29)-1.6991270265)<1e-8);
 const a=prospectiveCampaignSize(.02,.01,.03,"superiority",.8);
 assert.equal(a.requiredPairsForComparison,7);assert.ok(a.recommendedRuns>=30);
 const b=prospectiveCampaignSize(.02,.01,0,"equivalence",.8);
 assert.equal(b.requiredPairsForComparison,35);
 assert.equal(prospectiveCampaignSize(.02,.01,.005,"superiority").requiredPairsForComparison,null);
});
test("E1 P2: separate pilot reproduces full protocol pilot exactly",()=>{
 const pilot=runActionSync({action:"e1_pilot",scenario:"on_off",config:cfg,pilotRuns:2});
 const p=makePlan(payload),full=assembleResult(p,p.tasks.slice(0,2).map(t=>runTask(p,t)));
 assert.equal(pilot.partial,false);assert.equal(pilot.n,2);assert.deepEqual(pilot.paired_rmse,full.pilot.paired_rmse);assert.equal(full.primary.status,"inconclusive");
});
test("E1 P2: local seed ledger blocks reused seed for changed confirmatory protocol",async()=>{
 const records=new Map(),store=async function(k,v){if(arguments.length===1)return records.get(k);records.set(k,v);};
 const p=makePlan({...payload,protocol:{...protocol,declaredFresh:true}});
 await registerSeedUse(p,"protocol-a",store);await registerSeedUse(p,"protocol-a",store);
 await assert.rejects(()=>registerSeedUse(p,"protocol-b",store));
 const other=makePlan({...payload,protocol:{...protocol,confirmSeed:771123,declaredFresh:true}});
 await registerSeedUse(other,"protocol-c",store);
 const prior=makePlan({action:"monte_carlo",scenario:"static_bias",config:{...cfg,seed:771124}});
 await registerSeedUse(prior,"prior-mc",store);
 await assert.rejects(()=>registerSeedUse(makePlan({...payload,protocol:{...protocol,confirmSeed:771124,declaredFresh:true}}),"new-campaign",store));
});

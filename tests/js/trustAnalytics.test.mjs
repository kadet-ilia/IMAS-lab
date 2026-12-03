import test from "node:test";
import assert from "node:assert/strict";
import {aggregationTrace,snapshotSteps,trustSeparation,phaseMetrics,pairedEffect,detectionTimeline,errorSeries} from "../../gui/src/trustAnalytics.js";
import {simulateRun,aggregateProposals,DEFAULTS,SCENARIOS} from "../../gui/src/trustEngine.js";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} != ${y}`);
test("P1 snapshot budget preserves exact endpoints, no interpolation",()=>{
 assert.deepEqual(snapshotSteps(9,25),Array.from({length:25},(_,i)=>i+1));
 assert.deepEqual(snapshotSteps(160,1),[1]);
 const s=snapshotSteps(160,50000);
 assert.equal(s[0],1);assert.equal(s.at(-1),50000);assert.ok(s.length*160*160<=500000);
 assert.ok(new Set(s).size===s.length);assert.ok(snapshotSteps(3,50000).length<=500);
});
test("P1 aggregate audit uses identical ordering, clipping, projection and normalized weights",()=>{
 const c={...DEFAULTS,trim_each_side:1,clip_radius:1,minimum_weight:0,safe_action_min:-.1,safe_action_max:.1};
 const values=[-10,0,.2,1,100],rep=[.5,.9,.4,.1,.2],available=values.map(()=>true),bad=[true,false,false,true,true];
 const a=aggregationTrace(values,rep,available,bad,c,true),actual=aggregateProposals(values,rep,available,c);
 assert.equal(a.retained,3);assert.equal(a.bad_before,3);assert.equal(a.bad_after,1);assert.equal(a.bad_removed,2);assert.equal(a.honest_removed,0);
 near(a.m3,actual.trimmed_unweighted);near(a.m4,actual.proposed_robust);
 near(a.points.reduce((s,p)=>s+p.normalized_weight,0),1);
 near(a.points.reduce((s,p)=>s+p.contribution,0),a.m4_before_projection);
 const zero=aggregationTrace(values,rep.map(()=>0),available,bad,c,true);
 assert.equal(zero.weight_fallback,true);near(zero.m3,zero.m4);assert.equal(zero.weight_bad_before,null);
 const empty=aggregationTrace(values,rep,available.map(()=>false),bad,c,true);
 assert.equal(empty.m4,null);assert.deepEqual(empty.points,[]);
});
test("P1 AUC counts ties as half and refuses undefined class comparisons",()=>{
 const rows=[{byzantine:false,v:.4},{byzantine:false,v:.8},{byzantine:true,v:.4},{byzantine:true,v:.9}];
 const a=trustSeparation(rows,"v");near(a.auc,.375);near(a.misrank,.625);near(a.strict_gap,-.5);
 assert.equal(trustSeparation(rows.filter(r=>!r.byzantine),"v").auc,null);
 assert.equal(trustSeparation([],"v").strict_gap,null);
});
test("P1 phases are contiguous and pairwise benefit uses common accepted steps",()=>{
 const series=[{step:1,attack_intensity:0,truth:0,trimmed_unweighted:1,proposed_robust:0},
  {step:2,attack_intensity:1,truth:0,trimmed_unweighted:null,proposed_robust:5},
  {step:3,attack_intensity:0,truth:0,trimmed_unweighted:0,proposed_robust:1}];
 assert.deepEqual(phaseMetrics(series,.1).map(p=>[p.start,p.end,p.intensity]),[[1,1,0],[2,2,1],[3,3,0]]);
 const e=pairedEffect(series,.1);assert.equal(e.paired_steps,2);assert.equal(e.improved,1);assert.equal(e.worsened,1);near(e.delta,0);
 assert.equal(errorSeries(series)[0].proposed_robust_relative,null);
});
test("P1 cumulative confusion counts use time-varying opportunity denominator and unique false positives",()=>{
 const series=[1,2,3,4].map(step=>({step}));
 const agents=[{agent:1,byzantine:false},{agent:2,byzantine:true},{agent:3,byzantine:true}];
 const audit={honest_count:1,records:[{agent:2,attack_opportunity_step:2,detected:true,delay_steps:1},{agent:3,attack_opportunity_step:4,detected:false,delay_steps:null}]};
 const rows=detectionTimeline(series,audit,[{step:2,agent:1},{step:4,agent:1}],agents);
 assert.equal(rows[0].tpr,null);assert.equal(rows[1].fn,1);assert.equal(rows[2].tpr,1);
 assert.equal(rows[3].tpr,.5);assert.equal(rows[3].fp,1);assert.equal(rows[3].tn,0);
});
test("P1 full traces agree with audited estimators and detection across 48 controlled runs",()=>{
 for(const scenario of SCENARIOS)for(const mode of ["normal","zero","sybil","partition"])for(const seed of [71,72,73]){
  const c={n_agents:9,n_byzantine:3,n_steps:25,attack_start_step:5,trim_each_side:2,seed,sybil_activation_step:7,partition_start_step:8,partition_end_step:15};
  if(mode==="zero")Object.assign(c,{network_enabled:true,bandwidth_messages_per_step:0});
  if(mode==="sybil")Object.assign(c,{n_sybil_agents:3});
  if(mode==="partition")Object.assign(c,{network_enabled:true,partition_enabled:true,network_topology:"ring",message_loss_probability:.2});
  const v=simulateRun(c,scenario,0,0,true).result,a=v.analytics;
  assert.equal(v.trace_integrity.valid,true);assert.equal(a.aggregation_series.length,25);
  for(const s of a.snapshots){assert.equal(s.direct.length,s.n*s.n);assert.equal(s.evidence_counts.length,s.direct.length);
   const p=s.aggregation.points;assert.equal(p.filter(x=>x.retained).length,s.aggregation.retained);
   if(s.aggregation.retained){near(p.reduce((z,x)=>z+x.normalized_weight,0),1);near(p.reduce((z,x)=>z+x.contribution,0),s.aggregation.m4_before_projection);}
  }
  const last=a.detection_timeline.at(-1),d=v.isolation_audit;
  assert.equal(last.tp,d.detected_count);assert.equal(last.fp,d.false_honest_count);assert.equal(last.fn,d.undetected_count);
  assert.equal(a.phase_metrics.reduce((z,p)=>z+p.end-p.start+1,0),25);
  if(mode==="zero")assert.ok(v.metrics.every(m=>m.rmse===null&&m.decision_coverage===0));
  const nonDetail=simulateRun(c,scenario,0,0,false);
  for(let i=0;i<25;i++)for(const m of Object.keys(v.metrics.reduce((z,r)=>({...z,[r.method]:1}),{})))assert.equal(v.series[i][m],nonDetail.trajectory[i][m]);
 }
});

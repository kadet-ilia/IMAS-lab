import {simulateRun,SCENARIOS,TRUST_MODEL_VERSION} from "./trustEngine.js";
import {OPERATOR_ARMS} from "./trustScientific.js";
const finite=Number.isFinite,mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
export const P2_ARMS=[
 {id:"T1",trust_model:"T1",isolation_enabled:true},
 {id:"T1_no_iso",trust_model:"T1",isolation_enabled:false},
 {id:"T2",trust_model:"T2",isolation_enabled:true},
 {id:"T2_no_cusum",trust_model:"T2",isolation_enabled:true,t2_cusum_enabled:false},
 {id:"T2_no_iso",trust_model:"T2",isolation_enabled:false},
 {id:"T2_no_admit",trust_model:"T2",isolation_enabled:true,t2_admission_enabled:false}
];
export const P2_NETWORKS=[
 {id:"complete",network_enabled:false},
 {id:"limited",network_enabled:true,network_topology:"ring",bandwidth_messages_per_step:18,message_loss_probability:.15,message_delay_min_steps:0,message_delay_max_steps:2,max_message_staleness_steps:3},
 {id:"zero",network_enabled:true,bandwidth_messages_per_step:0}
];
export const P2_CONFIG={n_agents:9,n_byzantine:3,n_steps:40,attack_start_step:9,trim_each_side:2,
 correctness_tolerance:.1,seed:20261203,paired_exogenous_events:true,isolation_threshold:.25,
 isolation_patience:3,minimum_evidence_steps:8,isolation_cooldown_steps:8,
 static_bias:1.5,subtle_bias:.25,collusion_bias:1.5,honest_noise_sigma:.2,
 t2_lambda:.85,t2_alpha:.7,t2_admission_threshold:.4,t2_quality_floor:.75,t2_cusum_limit:2};
export function runScientificCampaign({runs=8,scenarios=SCENARIOS,networks=P2_NETWORKS,arms=P2_ARMS,config={}}={}){
 if(!Number.isInteger(runs)||runs<1||runs>1000)throw Error("Invalid number of paired realizations");
 const base={...P2_CONFIG,...config,paired_exogenous_events:true};
 const rows=[];
 for(const scenario of scenarios)for(const {id:network,...settings} of networks)for(let run=0;run<runs;run++)for(const {id:arm,...policy} of arms){
  const c={...base,...settings,...policy,paired_exogenous_events:true};
  const trace=simulateRun(c,scenario,run,0,true).result;
  const m3=trace.metrics.find(m=>m.method==="trimmed_unweighted"),m4=trace.metrics.find(m=>m.method==="proposed_robust"),a=trace.isolation_audit;
  const pair=trace.scientific.hypotheses.find(h=>h.id==="H5");
  rows.push({scenario,network,arm,run,seed:c.seed,rmse3:m3.rmse,rmse4:m4.rmse,paired_delta:pair.value,paired_steps:pair.paired_steps,
   correct4:m4.probability_correct,coverage4:m4.decision_coverage,tpr:a.detection_rate,fpr:a.false_honest_rate,
   delay:a.mean_detection_delay_steps,detected:a.detected_count,eligible:a.attack_eligible_count,
   evidence_delivery:trace.series.reduce((s,r)=>s+r.evidence_delivered,0),evidence_attempted:trace.series.reduce((s,r)=>s+r.evidence_attempted,0),
   availability:trace.scientific.hypotheses.find(h=>h.id==="H6").value,
   operator_rmse:Object.fromEntries(trace.scientific.operator_ablation.metrics.map(m=>[m.method,m.rmse])),
   ablation_complete:trace.scientific.operator_ablation.complete,integrity:trace.trace_integrity.valid});
 }
 const summarize=(rows,key)=>{const a=rows.map(r=>r[key]).filter(finite);return {mean:mean(a),n:a.length};};
 const summary=[];
 for(const scenario of scenarios)for(const {id:network} of networks)for(const {id:arm} of arms){
  const group=rows.filter(r=>r.scenario===scenario&&r.network===network&&r.arm===arm);
  summary.push({scenario,network,arm,n:group.length,...Object.fromEntries(["rmse3","rmse4","paired_delta","correct4","coverage4","tpr","fpr","delay","availability"].map(k=>[k,summarize(group,k)])),
   m4_worse:group.filter(r=>r.paired_delta<0).length,m4_better:group.filter(r=>r.paired_delta>0).length,
   m4_equal:group.filter(r=>r.paired_delta===0).length,m4_undefined:group.filter(r=>r.paired_delta==null).length});
 }
 const contrasts=[];
 const pairs=[["T2","T1"],["T2","T2_no_cusum"],["T2","T2_no_iso"],["T1","T1_no_iso"],["T2","T2_no_admit"]];
 const index=new Map(rows.map(r=>[[r.scenario,r.network,r.arm,r.run].join("/"),r]));
 for(const scenario of scenarios)for(const {id:network} of networks)for(const [a,b] of pairs)for(const metric of ["tpr","fpr","rmse4","coverage4","correct4","availability"]){
  const d=[];for(let run=0;run<runs;run++){const x=index.get([scenario,network,a,run].join("/"))?.[metric],y=index.get([scenario,network,b,run].join("/"))?.[metric];if(finite(x)&&finite(y))d.push(x-y);}
  contrasts.push({scenario,network,a,b,metric,n_pairs:d.length,mean_difference:mean(d),min:d.length?Math.min(...d):null,max:d.length?Math.max(...d):null});
 }
 const operator_contrasts=OPERATOR_ARMS.filter(a=>a.id!=="full").map(a=>{const d=rows.filter(r=>r.ablation_complete&&finite(r.operator_rmse.full)&&finite(r.operator_rmse[a.id])).map(r=>r.operator_rmse[a.id]-r.operator_rmse.full);return {arm:a.id,n_pairs:d.length,mean_difference:mean(d),negative:d.filter(x=>x<0).length,positive:d.filter(x=>x>0).length};});
 return {schemaVersion:1,modelVersion:TRUST_MODEL_VERSION,design:{runs,scenarios,networks,arms,base,scope:"exploratory synthetic paired campaign; no population inference; differences A-B, RMSE lower better; keyed exogenous events for common addresses"},rows,summary,contrasts,operator_contrasts};
}

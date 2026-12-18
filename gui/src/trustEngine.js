import {plannedRosterT3} from "./trustT3/localRoster.js";
import {robustnessStep,isolationAudit,traceMetric,auditTrace} from "./trustTraceDiagnostics.js";
import {monteCarloAudit,E1_SHARED_METRICS} from "./e1MonteCarlo.js";
import {groupTelemetry,absoluteTail,buildE1Panel} from "./e1MonteCarloPanelData.js";
import {makeCampaignPlan,makePilotPlan,campaignTask,assembleCampaign,assemblePilot,operatorTick,verifyPanelArchive} from "./e1ScientificCampaign.js";
import {T2_DEFAULTS,createT2,updateT2,t2Admission} from "./trustArticleModel.js";
import {scientificChecks,traceAblation} from "./trustScientific.js";
import {ANALYTICS_SCHEMA,snapshotSteps,aggregationTrace,phaseMetrics,detectionTimeline} from "./trustAnalytics.js";
import {attackIntensityAt,validateAttackPhases} from "./attackProfiles.js";
import {TRUST_METHOD_IDS,TRUST_METHOD_DEFINITIONS} from "./trustMethods.js";
import {MAX_STABILITY_STEPS} from "./phaseScheduling.js";
import {pairedDifference95,pairedSignFlipP,holmAdjusted} from "./statistics2027.js";
import {auditFactorialDesign,estimateFactorialContrasts,FACTORIAL_AUDIT_VERSION} from "./factorialAudit.js";
import {METRIC_PASSPORT_VERSION,passportForStudy,auditResultMetrics} from "./metricPassport.js";
import {CONTROLLER,PAIR,AGGREGATOR_METRICS,CONTROLLER_METRICS,PAIR_METRICS,sensitivityRunDiagnostics,scopedSensitivityRows,sensitivityPointSummaries,sensitivityContrasts,sensitivityPassport} from "./e1SensitivityP0.js";
import {P2_MODES,makeP2Plan,assembleP2} from "./e1SensitivityP2.js";
import {createT3SimulationController,T3_INTEGRATION_VERSION} from "./trustT3/simulation.js";
import {validateT3ContextSchedule,t3ContextAt} from "./trustT3/contextSchedule.js";
/**
 * IMAS_LaB_test — browser-only JavaScript port of experiment.py.
 *
 * The definitions of agents, network transport, discounted Beta evidence,
 * regularized EigenTrust, coordinate-wise trimmed aggregation and statistics
 * follow the source Python implementation. Random generators differ:
 * NumPy SeedSequence/PCG64 is replaced with deterministic xorshift32+Box-Muller.
 * Hence statistical and structural equivalence is tested, not bitwise parity.
 *
 * No network calls and no server resources are used by this module.
 */
export const METHODS=TRUST_METHOD_IDS;
export const STABILITY_METHODS=METHODS; // Backward-compatible alias; all five E1 tabs use exactly these four.
export const SCENARIOS=["static_bias","subtle_bias","on_off","collusion"];
export const DEFAULTS={
 ...T2_DEFAULTS,
 seed:20260716,n_agents:50,n_byzantine:10,n_sybil_agents:0,sybil_activation_step:20,
 n_steps:200,n_runs:100,n_sensitivity_runs:20,factorial_runs_per_point:6,
 factorial_max_points:64,bootstrap_samples:1000,parallel_workers:0,
 desired_action:.6,attack_start_step:20,attack_direction:-1,
 honest_quality:.92,byzantine_quality:.1,honest_noise_sigma:.2,observer_noise_sigma:.02,
 static_bias:4,subtle_bias:.65,collusion_bias:1.5,on_off_period:10,on_off_attack_steps:4,
 trust_window_steps:20,forgetting_factor:.95,initial_trust:.5,trust_prior_strength:2,
 minimum_weight:.05,reputation_damping:.85,isolation_enabled:true,isolation_threshold:.25,isolation_patience:3,
 minimum_evidence_steps:8,isolation_cooldown_steps:30,trim_each_side:10,
 clip_radius:1.25,safe_action_min:-2,safe_action_max:2,correctness_tolerance:.5,
 paired_exogenous_events:false,network_enabled:false,network_topology:"complete",network_edge_probability:.25,
 small_world_neighbors:4,small_world_rewire_probability:.1,
 message_loss_probability:0,message_delay_min_steps:0,message_delay_max_steps:0,
 max_message_staleness_steps:5,bandwidth_messages_per_step:100000,
 partition_enabled:false,partition_start_step:70,partition_end_step:110,partition_fraction:.5,
  record_source_events:false,source_event_limit:50000
};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const sum=a=>a.reduce((p,x)=>p+x,0);
const mean=a=>a.length?sum(a)/a.length:NaN;
const variance=a=>{if(a.length<2)return 0;const m=mean(a);return a.reduce((v,x)=>v+(x-m)**2,0)/(a.length-1);};
const stdev=a=>Math.sqrt(variance(a));
const good=x=>Number.isFinite(x);
const valid=a=>a.filter(good);
const sorted=a=>a.filter(good).sort((a,b)=>a-b);
const median=a=>quantile(a,.5);
export function quantile(a,q){const v=sorted(a);if(!v.length)return NaN;const p=(v.length-1)*q,i=Math.floor(p);return v[i]+(v[Math.min(i+1,v.length-1)]-v[i])*(p-i);}
const rngSeed=(...parts)=>{let h=0x9e3779b9;for(const part of parts){let v=Number(part)|0;h=Math.imul(h^(v+0x9e3779b9),0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;}return h||1;};
export function createRng(...parts){let s=rngSeed(...parts),spare=null;const random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296;};
const normal=()=>{if(spare!==null){const v=spare;spare=null;return v;}const r=Math.sqrt(-2*Math.log(Math.max(random(),1e-12))),t=2*Math.PI*random();spare=r*Math.sin(t);return r*Math.cos(t);};
const integer=(a,b)=>a+Math.floor(random()*(b-a+1));const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=integer(0,i);[b[i],b[j]]=[b[j],b[i]];}return b;};
return{random,normal,integer,shuffle,choice:(a,n)=>shuffle(a).slice(0,n)};}
const EXOGENOUS_STAGES=Object.freeze({proposal:1101,transport:2202,observation:3303,evidenceLoss:4404,evidencePriority:5505});
/**
 * Counter-keyed reproducible exogenous events (not a mutable shared RNG).
 * Identical (seed, run, stage, step, observer, target) addresses yield identical
 * independent random streams irrespective of agent activity or isolation.
 * The stochastic graph/initial Byzantine identity is seeded separately but
 * identically for all ablation arms with the same run index.
 */
export function exogenousEventRng(seed,run,stage,step,source=0,target=0){
 if(!Object.hasOwn(EXOGENOUS_STAGES,stage))throw Error("Неизвестная стадия экзогенного события");
 return createRng(seed,run,EXOGENOUS_STAGES[stage],step,source,target);
}
export const EXOGENOUS_EVENT_STAGES=Object.keys(EXOGENOUS_STAGES);
export const TRUST_MODEL_VERSION="trust-js-2.22.0-e1-sensitivity-p2";
const integerRanges={
 seed:[-2147483648,2147483647],n_agents:[3,160],n_byzantine:[0,159],n_sybil_agents:[0,160],
 sybil_activation_step:[1,MAX_STABILITY_STEPS],n_steps:[1,MAX_STABILITY_STEPS],n_runs:[1,10000],n_sensitivity_runs:[1,100],
 factorial_runs_per_point:[1,50],factorial_max_points:[32,64],bootstrap_samples:[100,10000],parallel_workers:[0,32],
 attack_start_step:[1,MAX_STABILITY_STEPS],on_off_period:[1,500],on_off_attack_steps:[1,500],trust_window_steps:[2,100],
 isolation_patience:[1,100],minimum_evidence_steps:[1,500],isolation_cooldown_steps:[0,500],trim_each_side:[0,159],
 small_world_neighbors:[2,160],message_delay_min_steps:[0,500],message_delay_max_steps:[0,500],
 max_message_staleness_steps:[0,500],bandwidth_messages_per_step:[0,1000000],partition_start_step:[1,MAX_STABILITY_STEPS],partition_end_step:[1,MAX_STABILITY_STEPS],source_event_limit:[1,250000]
};
const numericRanges={
 t2_lambda:[0,1],t2_alpha:[0,1],t2_epsilon:[1e-12,1],t2_admission_threshold:[0,1],t2_quality_floor:[0,1],t2_cusum_limit:[0,100000],
 desired_action:[-2,2],honest_quality:[0,1],byzantine_quality:[0,1],honest_noise_sigma:[0,10],
 observer_noise_sigma:[0,10],static_bias:[0,100],subtle_bias:[0,100],collusion_bias:[0,100],
 forgetting_factor:[0,1],initial_trust:[0,1],trust_prior_strength:[0,1000000],minimum_weight:[0,1],
 reputation_damping:[0,1],isolation_threshold:[0,1],clip_radius:[0,100],
 safe_action_min:[-100,100],safe_action_max:[-100,100],correctness_tolerance:[0,100],
 network_edge_probability:[0,1],small_world_rewire_probability:[0,1],message_loss_probability:[0,1],
 partition_fraction:[0,1],attack_direction:[-1,1]
};
const requireField=(ok,k,message)=>{if(!ok)throw Error("Параметр "+k+": "+message);};
export function validateConfig(value={}){
 requireField(value!==null&&typeof value==="object"&&!Array.isArray(value),"config","ожидается объект");
 const c={...DEFAULTS,...value};
 for(const [k,defaultValue] of Object.entries(DEFAULTS)){
  const v=c[k];
  const ok=typeof defaultValue==="number"?typeof v==="number"&&Number.isFinite(v):typeof v===typeof defaultValue;
  requireField(ok,k,"недопустимый тип или нечисловое значение");
 }
 for(const [k,[lo,hi]] of Object.entries(integerRanges)){
  requireField(Number.isInteger(c[k]),k,"требуется целое число");
  requireField(c[k]>=lo&&c[k]<=hi,k,"допустимо ["+lo+"; "+hi+"]");
 }
 for(const [k,[lo,hi]] of Object.entries(numericRanges))
  requireField(c[k]>=lo&&c[k]<=hi,k,"допустимо ["+lo+"; "+hi+"]");
 requireField(["T1","T2"].includes(c.trust_model),"trust_model","неизвестный профиль");
 requireField(c.trust_model!=="T2"||c.t2_lambda<1,"t2_lambda","для модели статьи требуется 0≤λ<1");
 requireField(c.trust_model!=="T2"||c.t2_admission_threshold>=c.isolation_threshold,"t2_admission_threshold","порог допуска не ниже порога изоляции");
 requireField(c.n_byzantine<c.n_agents/2,"n_byzantine","необходимо N>2f");
 requireField(c.n_agents+c.n_sybil_agents<=160,"n_sybil_agents","число агентов не более 160");
 requireField(c.attack_start_step<=c.n_steps,"attack_start_step","превышает горизонт T");
 if(c.n_sybil_agents)requireField(c.sybil_activation_step<=c.n_steps,"sybil_activation_step","превышает горизонт T");
 requireField(c.safe_action_min<c.safe_action_max,"safe_action_min","минимум должен быть ниже максимума");
 requireField(c.initial_trust>0&&c.initial_trust<1,"initial_trust","необходимо 0<w0<1");
 requireField(c.forgetting_factor>0,"forgetting_factor","необходимо 0<λ≤1");
 requireField(c.reputation_damping<1,"reputation_damping","коэффициент должен быть меньше 1");
 requireField(c.trust_prior_strength>0,"trust_prior_strength","сила prior должна быть положительной");
 requireField(c.clip_radius>0,"clip_radius","радиус должен быть положительным");
 requireField(c.on_off_attack_steps<=c.on_off_period,"on_off_attack_steps","не превышать период");
 requireField(c.factorial_max_points===32||c.factorial_max_points===64,"factorial_max_points","допустим только полный план 64 или регулярный полуплан 32");
 requireField(c.trim_each_side<=Math.floor((c.n_agents-1)/2),"trim_each_side","нельзя удалить все наблюдения");
 requireField(c.message_delay_max_steps>=c.message_delay_min_steps,"message_delay_max_steps","меньше минимальной задержки");
 requireField(c.attack_direction===-1||c.attack_direction===1,"attack_direction","допустимы -1 или 1");
 if(c.attack_schedule!==undefined)c.attack_schedule=validateAttackPhases(c.attack_schedule,c.n_steps);
 requireField(["complete","ring","random","small_world"].includes(c.network_topology),"network_topology","неизвестная топология");
 if(c.network_enabled&&c.network_topology==="small_world")
  requireField(c.small_world_neighbors<c.n_agents+c.n_sybil_agents,"small_world_neighbors","недопустимое число соседей");
 if(c.partition_enabled){
  requireField(c.partition_start_step<=c.partition_end_step,"partition_start_step","начало позже конца");
  requireField(c.partition_end_step<=c.n_steps,"partition_end_step","превышает горизонт T");
  requireField(c.partition_fraction>0&&c.partition_fraction<1,"partition_fraction","необходимо 0<доля<1");
 }
 return c;
}
const all=(n)=>Array.from({length:n},(_,i)=>i);
const makeMat=(n,value=0)=>Array.from({length:n},()=>Array(n).fill(value));
export function buildAdjacency(c,r,byzantine){
 const n=c.n_agents+c.n_sybil_agents,a=makeMat(n,false);
 if(!c.network_enabled||c.network_topology==="complete"){for(let i=0;i<n;i++)for(let j=0;j<n;j++)a[i][j]=i!==j;return a;}
 const link=(i,j)=>{if(i!==j){a[i][j]=true;a[j][i]=true;}};
 if(c.network_topology==="ring")for(let i=0;i<n;i++)link(i,(i+1)%n);
 if(c.network_topology==="random"){for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(r.random()<c.network_edge_probability)link(i,j);}
 if(c.network_topology==="small_world"){
  const half=Math.max(1,Math.floor(Math.min(c.small_world_neighbors,n-1)/2));
  for(let i=0;i<n;i++)for(let k=1;k<=half;k++)link(i,(i+k)%n);
  for(let i=0;i<n;i++)for(let k=1;k<=half;k++){const j=(i+k)%n;if(r.random()>=c.small_world_rewire_probability)continue;
    const choices=all(n).filter(x=>x!==i&&x!==j&&!a[i][x]);if(!choices.length)continue;const target=choices[r.integer(0,choices.length-1)];
    a[i][j]=a[j][i]=false;link(i,target);
  }
 }
 if(c.n_sybil_agents)for(let i=c.n_agents;i<n;i++){
   for(let j=c.n_agents;j<n;j++)if(i!==j)link(i,j);
   for(let j=0;j<Math.min(c.n_agents,c.n_byzantine+2);j++)link(i,j);
 }
 return a;
}
function components(adj,active,groups,partition){
 const n=active.length,labels=Array(n).fill(-1),comps=[];
 const connected=(i,j)=>adj[i][j]&&(!partition||groups[i]===groups[j])&&active[i]&&active[j];
 for(let i=0;i<n;i++)if(active[i]&&labels[i]<0){
   const q=[i],members=[];labels[i]=comps.length;
   for(let qi=0;qi<q.length;qi++){const x=q[qi];members.push(x);
     for(let j=0;j<n;j++)if(connected(x,j)&&labels[j]<0){labels[j]=labels[i];q.push(j);}
   }
   comps.push(members);
 }
 return {comps,labels};
}
export function betaTrust(history,c,n){
 const p=c.initial_trust*c.trust_prior_strength,q=(1-c.initial_trust)*c.trust_prior_strength,alpha=makeMat(n,p),beta=makeMat(n,q);
 for(let age=0;age<history.length;age++){const e=history[history.length-1-age],w=c.forgetting_factor**age;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(good(e[i][j])){alpha[i][j]+=w*e[i][j];beta[i][j]+=w*(1-e[i][j]);}}
 return alpha.map((row,i)=>row.map((x,j)=>x/(x+beta[i][j])));
}
export function eigenTrust(direct,active,damping){
 const n=active.length,idx=all(n).filter(i=>active[i]),scores=Array(n).fill(0);
 if(!idx.length)return scores;
 const size=idx.length,c=idx.map(i=>idx.map(j=>Math.max(0,direct[i][j]-.5)));
 for(const row of c){const total=sum(row);for(let j=0;j<size;j++)row[j]=total>1e-15?row[j]/total:1/size;}
 let v=Array(size).fill(1/size),converged=false;
 // Since C is row-stochastic, the iteration is an L1 contraction with
 // coefficient damping < 1; residual /(1-damping) bounds the remaining error.
 const threshold=1e-9*(1-damping);
 for(let it=0;it<5000;it++){
  const next=Array(size).fill((1-damping)/size);
  for(let i=0;i<size;i++)for(let j=0;j<size;j++)next[j]+=damping*c[i][j]*v[i];
  const err=sum(next.map((x,i)=>Math.abs(x-v[i])));
  v=next;
  if(err<=threshold){converged=true;break;}
 }
 if(!converged)throw Error("EigenTrust: степенной метод не достиг заданной точности; уменьшите коэффициент затухания репутации");
 const scale=Math.max(...v,1e-15);idx.forEach((i,j)=>scores[i]=v[j]/scale);return scores;
}
export function trimmedWeightedMean(values,weights,k){
 if(!Array.isArray(values)||!Array.isArray(weights)||values.length!==weights.length||!values.length)
  throw Error("Значения и веса должны быть непустыми массивами одинаковой длины");
 if(values.some(x=>!Number.isFinite(x))||weights.some(w=>!Number.isFinite(w)||w<0))
  throw Error("Агрегирование требует конечных значений и неотрицательных конечных весов");
 if(!Number.isInteger(k)||k<0)throw Error("Число отбрасываемых элементов должно быть неотрицательным целым");
 const order=all(values.length).sort((i,j)=>values[i]-values[j]||i-j);k=Math.min(k,Math.floor((order.length-1)/2));
 const keep=order.slice(k,order.length-k),w=keep.map(i=>Math.max(weights[i],0)),total=sum(w);
 return total<=1e-15?mean(keep.map(i=>values[i])):sum(keep.map((i,j)=>values[i]*w[j]))/total;
}
export function aggregateProposals(proposals,reputation,available,c){
 const idx=all(proposals.length).filter(i=>available[i]&&good(proposals[i]));
 if(!idx.length)return Object.fromEntries(STABILITY_METHODS.map(method=>[method,null]));
 const v=idx.map(i=>proposals[i]),w=idx.map(i=>Math.max(reputation[i],c.minimum_weight)),arithmetic=mean(v);
 const totalWeight=sum(w),weighted=totalWeight>0?sum(v.map((x,i)=>x*w[i]))/totalWeight:null,center=median(v),cv=v.map(x=>clamp(x,center-c.clip_radius,center+c.clip_radius));
 return {arithmetic_mean:arithmetic,trust_weighted_mean:weighted,
  trimmed_unweighted:clamp(trimmedWeightedMean(cv,cv.map(()=>1),c.trim_each_side),c.safe_action_min,c.safe_action_max),
  proposed_robust:clamp(trimmedWeightedMean(cv,w,c.trim_each_side),c.safe_action_min,c.safe_action_max)};
}
export function attackIntensity(t,scenario,c){
 if(scenario==="dynamic"){
  if(!c.attack_schedule)throw Error("Для динамического сценария требуется attack_schedule");
  return attackIntensityAt(t+1,c.attack_schedule,c.n_steps);
 }
 return t+1>=c.attack_start_step&&(scenario!=="on_off"||((t+1-c.attack_start_step)%Math.max(1,c.on_off_period))<c.on_off_attack_steps)?1:0;
}
const activeAttack=(t,scenario,c)=>attackIntensity(t,scenario,c)>0;
function samples(t,scenario,c,bad,sybil,r){
 const n=bad.length,x=all(n).map(()=>c.desired_action+c.honest_noise_sigma*r.normal()),scale=attackIntensity(t,scenario,c);if(scale<=0)return x;
 const b=all(n).filter(i=>bad[i]),v=c.desired_action;
 if(scenario==="collusion"){const common=v+c.attack_direction*c.collusion_bias*scale+.02*r.normal();for(const i of b)x[i]=common+.01*r.normal();}
 else {const bias=scenario==="subtle_bias"?c.subtle_bias:c.static_bias;for(const i of b)x[i]=v+c.attack_direction*bias*scale+.05*r.normal();}
 if(c.n_sybil_agents){const common=v+c.attack_direction*c.collusion_bias*scale+.005*r.normal();for(let i=c.n_agents;i<n;i++)x[i]=common+.002*r.normal();}
 return x;
}
export function observations(t,scenario,c,bad,active,labels,r,budget,runIndex=0,record=null){
 const n=bad.length,intensity=attackIntensity(t,scenario,c),attack=intensity>0,e=makeMat(n,NaN);
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){
  // Exclude inactive, isolated and not-yet-activated identities, even offline.
  if(!active[i]||!active[j])continue;
  const quality=attack&&bad[j]?c.honest_quality+(c.byzantine_quality-c.honest_quality)*Math.min(1,intensity):c.honest_quality;
  const eventRng=c.paired_exogenous_events?exogenousEventRng(c.seed,runIndex,"observation",t,i,j):r;
  let v=attack&&bad[i]?(bad[j]?.98:.02):clamp((eventRng.random()<quality?1:0)+eventRng.normal()*c.observer_noise_sigma,0,1);
  if(i===j)v=c.honest_quality;
  e[i][j]=v;
 }
 const generatedEvidence=record?e.map(row=>[...row]):null;
 if(!c.network_enabled){
  if(record)for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(active[i]&&active[j])
   record({kind:"evidence",step:t+1,observer:i+1,target:j+1,status:"delivered",generated:e[i][j],value:e[i][j]});
  return{matrix:e,stats:{attempted:active.filter(Boolean).length**2,delivered:active.filter(Boolean).length**2,lost:0,bandwidth_dropped:0}};
 }
 let attempted=0,lost=0,dropped=0,delivered=0;
 const candidates=[],lostPairs=new Set();
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){
  if(!(active[i]&&active[j]&&labels[i]>=0&&labels[i]===labels[j])){e[i][j]=NaN;continue;}
  attempted++;
  const lossRng=c.paired_exogenous_events?exogenousEventRng(c.seed,runIndex,"evidenceLoss",t,i,j):r;
  if(i!==j&&lossRng.random()<c.message_loss_probability){e[i][j]=NaN;lost++;lostPairs.add(i*n+j);}else candidates.push([i,j]);
 }
 let keep=candidates;
 if(candidates.length>budget){
  if(c.paired_exogenous_events){
   // Per-edge priorities are fixed even if other candidates vanish after isolation.
   const ranked=candidates.map(([i,j])=>({id:i*n+j,rank:exogenousEventRng(c.seed,runIndex,"evidencePriority",t,i,j).random()}))
    .sort((a,b)=>a.rank-b.rank||a.id-b.id);
   const selected=new Set(ranked.slice(0,Math.max(0,budget)).map(x=>x.id));
   keep=candidates.filter(([i,j])=>selected.has(i*n+j));
  }else{
   const selected=new Set(r.choice(all(candidates.length),Math.max(0,budget)));
   keep=candidates.filter((x,i)=>selected.has(i));
  }
  dropped=candidates.length-keep.length;
 }
 const allowed=new Set(keep.map(([i,j])=>i*n+j));
 if(record)for(let i=0;i<n;i++)for(let j=0;j<n;j++){
  if(!active[i]||!active[j])continue;
  const id=i*n+j,connected=labels[i]>=0&&labels[i]===labels[j];
  const status=!connected?"not_attempted":lostPairs.has(id)?"lost":allowed.has(id)?"delivered":"dropped";
  record({kind:"evidence",step:t+1,observer:i+1,target:j+1,status,
   generated:generatedEvidence[i][j],value:status==="delivered"?generatedEvidence[i][j]:null});
 }
 for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(!allowed.has(i*n+j))e[i][j]=NaN;
 delivered=keep.length;
 return{matrix:e,stats:{attempted,delivered,lost,bandwidth_dropped:dropped}};
}
export function transport(t,proposals,active,comps,queue,lastValues,lastSteps,c,r,runIndex=0,record=null){
 const n=active.length;if(!c.network_enabled){
  if(record)for(let i=0;i<n;i++)if(active[i]){
   record({kind:"proposal_attempt",step:t+1,source:i+1,status:"queued",sent:t+1,due:t+1,value:proposals[i]});
   record({kind:"proposal_final",step:t+1,source:i+1,status:"delivered",sent:t+1,due:t+1,value:proposals[i]});
  }
  return{values:[...proposals],available:[...active],budget:c.bandwidth_messages_per_step,stats:{attempted:active.filter(Boolean).length,delivered:active.filter(Boolean).length,lost:0,bandwidth_dropped:0,expired:0,backlogged:0,component_size:active.filter(Boolean).length,queued:0,mean_delay:0}};
 }
 const largest=[...comps].sort((a,b)=>b.length-a.length||a[0]-b[0])[0]||[],set=new Set(largest);
 let lost=0;
 for(const i of largest){
  const eventRng=c.paired_exogenous_events?exogenousEventRng(c.seed,runIndex,"transport",t,i):r;
  if(eventRng.random()<c.message_loss_probability){
   lost++;
   if(record)record({kind:"proposal_attempt",step:t+1,source:i+1,status:"lost",sent:t+1,value:proposals[i]});
   continue;
  }
  const delay=eventRng.integer(c.message_delay_min_steps,c.message_delay_max_steps);
  queue.push({due:t+delay,sent:t,source:i,value:proposals[i],delay});
  if(record)record({kind:"proposal_attempt",step:t+1,source:i+1,status:"queued",sent:t+1,due:t+delay+1,value:proposals[i]});
 }
 queue.sort((a,b)=>a.due-b.due);
 let budget=c.bandwidth_messages_per_step,delivered=0,expired=0;const delayList=[],retain=[];
 for(const q of queue){
  // A queued message is not dropped simply because bandwidth is exhausted.
  // Expiration is measured from its original production tick, not delivery tick.
  if(t-q.sent>c.max_message_staleness_steps){
   expired++;
   if(record)record({kind:"proposal_final",step:t+1,source:q.source+1,status:"expired",sent:q.sent+1,due:q.due+1,value:q.value});
   continue;
  }
  if(q.due<=t&&budget>0){
   lastValues[q.source]=q.value;lastSteps[q.source]=q.sent;budget--;delivered++;delayList.push(t-q.sent);
   if(record)record({kind:"proposal_final",step:t+1,source:q.source+1,status:"delivered",sent:q.sent+1,due:q.due+1,value:q.value});
  }else retain.push(q);
 }
 queue.splice(0,queue.length,...retain);
 const backlogged=queue.filter(q=>q.due<=t).length;
 return{values:[...lastValues],available:all(n).map(i=>set.has(i)&&good(lastValues[i])&&t-lastSteps[i]<=c.max_message_staleness_steps),
 budget,stats:{attempted:largest.length,delivered,lost,expired,backlogged,
 bandwidth_dropped:0,component_size:largest.length,queued:queue.length,mean_delay:delayList.length?mean(delayList):0}};
}
/** Optional complete, deterministic, single-trace source-event journal. */
export function makeSourceEventRecorder(limit){
 if(!Number.isInteger(limit)||limit<1||limit>250000)throw Error("Invalid source-event record limit");
 const events=[];
 const record=event=>{
  if(events.length>=limit)throw Error("Лимит журнала исходных событий ("+limit+") исчерпан; результат не публикуется и не усекaется");
  events.push(event);
 };
 return {events,record,limit};
}
/** Reconstruct communications independently from recorded attempts and outcomes. */
export function auditSourceEventJournal(events,ledger){
 if(!Array.isArray(events)||!Array.isArray(ledger)||!ledger.length)throw Error("Source-event journal or ledger missing");
 const count=(kind,status)=>events.filter(e=>e.kind===kind&&(!status||e.status===status)).length;
 const pLost=count("proposal_attempt","lost"),pAccepted=count("proposal_attempt","queued"),
  pDelivered=count("proposal_final","delivered"),pExpired=count("proposal_final","expired");
 const eDelivered=count("evidence","delivered"),eLost=count("evidence","lost"),
  eDropped=count("evidence","dropped");
 const final=ledger.at(-1),p=final.proposal,e=final.evidence;
 const issues=[];
 const expect=(ok,k)=>{if(!ok)issues.push(k);};
 expect(p.attempted===pLost+pAccepted,"proposal_attempts");
 expect(p.delivered===pDelivered&&p.lost===pLost&&p.expired===pExpired,"proposal_outcomes");
 expect(p.pending===pAccepted-pDelivered-pExpired,"proposal_pending");
 expect(e.attempted===eDelivered+eLost+eDropped,"evidence_attempts");
 expect(e.delivered===eDelivered&&e.lost===eLost&&e.bandwidth_dropped===eDropped,"evidence_outcomes");
 const topologyEvents=events.filter(e=>e.kind==="topology");
 expect(topologyEvents.length===1&&topologyEvents[0].step===0&&
  Array.isArray(topologyEvents[0].edges)&&Array.isArray(topologyEvents[0].partitionGroups),
  "topology_provenance");
 expect(final.total.balance===0,"total_balance");
 return {valid:issues.length===0,issues,counts:{proposalLost:pLost,proposalAccepted:pAccepted,
  proposalDelivered:pDelivered,proposalExpired:pExpired,evidenceDelivered:eDelivered,
  evidenceLost:eLost,evidenceDropped:eDropped}};
}
const COMMUNICATION_COUNT_FIELDS=["attempted","delivered","lost","bandwidth_dropped","expired"];
/**
 * Verify independent per-channel conservation at each tick. A queued proposal
 * remains in the stock, while evidence has no queue; stale proposals are counted
 * as expired only when actually removed from that stock.
 */
export function accountCommunicationStep(previous,transportStats,evidenceStats,pendingProposals,step){
 const channel=(name,old,stats,pending)=>{
  if(!Number.isInteger(pending)||pending<0)throw Error("Communication "+name+": invalid pending at tick "+step);
  const cumulative={};
  for(const field of COMMUNICATION_COUNT_FIELDS){
   const increment=stats[field]??0,prior=old?.[field]??0;
   if(!Number.isSafeInteger(increment)||increment<0||!Number.isSafeInteger(prior)||prior<0)
    throw Error("Communication "+name+": invalid "+field+" at tick "+step);
   cumulative[field]=prior+increment;
  }
  const balance=cumulative.attempted-cumulative.delivered-cumulative.lost-
   cumulative.bandwidth_dropped-cumulative.expired-pending;
  if(balance!==0)throw Error("Communication "+name+": message conservation failed at tick "+step+" (balance "+balance+")");
  return {...cumulative,pending,balance};
 };
 const proposal=channel("proposal",previous?.proposal,transportStats,pendingProposals);
 const evidence=channel("evidence",previous?.evidence,evidenceStats,0);
 const total=Object.fromEntries([...COMMUNICATION_COUNT_FIELDS,"pending"].map(field=>[field,proposal[field]+evidence[field]]));
 total.balance=proposal.balance+evidence.balance;
 return {step,proposal,evidence,total};
}
const finiteMean=a=>{const numbers=valid(a);return numbers.length?mean(numbers):null;};
function configDetail(c){return {...c,modelVersion:TRUST_MODEL_VERSION,
 effective_agent_count:c.n_agents+c.n_sybil_agents,
 effective_byzantine_count:c.n_byzantine+c.n_sybil_agents,
 methods:TRUST_METHOD_DEFINITIONS,trust_model_id:c.trust_model==="T2"?"T2-article-core":"T1-beta-eigentrust",article_model_implemented:false,article_trust_core_implemented:c.trust_model==="T2",
 topology_semantics:c.network_enabled&&c.n_sybil_agents>0&&c.network_topology!=="complete"?
  "base_"+c.network_topology+"+forced_sybil_clique_and_index_anchors":
  c.network_enabled?c.network_topology:"complete_without_transport_constraints"};}
export function simulateRun(rawConfig={},scenario="collusion",runIndex=0,scenarioIndex=0,detail=false,onStep=null,collectMc=false,collectScience=false,collectSensitivity=false,researchOptions=null){
 const c=validateConfig(rawConfig),startWall=performance.now(),n=c.n_agents+c.n_sybil_agents,r=createRng(c.seed,scenarioIndex,runIndex);
 const decisionOnly=researchOptions?.isolationScope==="decision_only";
 if(researchOptions!==null&&(!decisionOnly||c.trust_model!=="T2"||c.n_sybil_agents!==0||detail||collectMc||collectScience||collectSensitivity||!c.paired_exogenous_events))throw Error("decision-only research requires paired T2 scalar summary without dynamic enrollment");
 const sybil=all(n).map(i=>i>=c.n_agents),bad=sybil.slice(),badIds=r.choice(all(c.n_agents),c.n_byzantine);badIds.forEach(i=>bad[i]=true);
 const a=buildAdjacency(c,r,bad),groups=Array(n).fill(0);
 r.choice(all(n),clamp(Math.round(n*c.partition_fraction),1,n-1)).forEach(i=>groups[i]=1);
 let active=all(n).map(i=>!sybil[i]),low=Array(n).fill(0),isolatedAt=Array(n).fill(null),until=Array(n).fill(-1);
 const firstAttackIsolationAt=Array(n).fill(null);
 // In dynamic profiles the sidebar attack-start parameter controls minimum
 // phase spacing; the actual first attack is the first nonzero-intensity tick.
 const attackTicks=all(c.n_steps).map(i=>i+1).filter(step=>attackIntensity(step-1,scenario,c)>0);
 const firstAttackStep=attackTicks[0]??null,firstSybilAttack=attackTicks.find(step=>step>=c.sybil_activation_step)??null;
 const attackOpportunity=all(n).map(i=>bad[i]?(sybil[i]?firstSybilAttack:firstAttackStep):null);
 const isT2=c.trust_model==="T2";let t2=isT2?createT2(n,c.initial_trust):null;
 const hist=[],queue=[],lastValues=Array(n).fill(NaN),lastSteps=Array(n).fill(-1e9);
 
 const errors=Object.fromEntries(METHODS.map(m=>[m,[]])),signed=Object.fromEntries(METHODS.map(m=>[m,[]])),correct=Object.fromEntries(METHODS.map(m=>[m,[]])),consensus=Object.fromEntries(METHODS.map(m=>[m,[]])),cover=Object.fromEntries(METHODS.map(m=>[m,[]])),availableDecision=Object.fromEntries(METHODS.map(m=>[m,[]]));
 let attempted=0,delivered=0,lost=0,dropped=0,expired=0,queued=0;
 let communicationState=null;const messageLedger=[];
 const series=[],network_series=[],reputationHistory=[],states=[],events=[];
 const sensitivityTrust=collectSensitivity?{honest:Array(10).fill(0),bad:Array(10).fill(0),ticks:0}:null;
 const snapshotPlan=detail?snapshotSteps(n,c.n_steps):[],snapshotSet=new Set(snapshotPlan),snapshots=[],aggregationSeries=[];
 const sourceJournal=detail&&c.record_source_events?makeSourceEventRecorder(c.source_event_limit):null;
 const record=sourceJournal?.record||null;
 if(record)record({kind:"topology",step:0,n,
  edges:all(n).flatMap(i=>all(n).filter(j=>i<j&&a[i][j]).map(j=>[i,j])),
  partitionGroups:[...groups],byzantine:[...bad],sybil:[...sybil]});
 let aggregateBundleWallMs=0,trustWallMs=0,transportWallMs=0;
 for(let t=0;t<c.n_steps;t++){
  const eligible=all(n).map(i=>!sybil[i]||t+1>=c.sybil_activation_step);
  for(let i=0;i<n;i++){if(!active[i]&&eligible[i]&&(sybil[i]&&until[i]<0||until[i]>=0&&until[i]<t)){active[i]=true;low[i]=0;if(isT2)t2.cusum[i]=0;}}
  const running=active.map((x,i)=>(decisionOnly||x)&&eligible[i]),partition=Boolean(c.network_enabled&&c.partition_enabled&&t+1>=c.partition_start_step&&t+1<=c.partition_end_step);
  const {comps,labels}=components(a,running,groups,partition);
  const proposalsRng=c.paired_exogenous_events?exogenousEventRng(c.seed,runIndex,"proposal",t):r;
  const proposed=samples(t,scenario,c,bad,sybil,proposalsRng),trustT0=performance.now(),direct=isT2?t2.direct:betaTrust(hist,c,n),scores=isT2?[...t2.local]:Array(n).fill(c.initial_trust);
   if(record)for(let i=0;i<n;i++)record({kind:"proposal_generated",step:t+1,source:i+1,value:proposed[i],
    active:running[i],byzantine:bad[i],sybil:sybil[i]});
  if(!isT2)for(const comp of comps)for(const j of comp)scores[j]=median(comp.map(i=>direct[i][j]));
  const eigen=isT2?[...t2.reputation]:eigenTrust(direct,running,c.reputation_damping),rep=isT2?[...t2.tau]:scores.map((s,i)=>.7*s+.3*eigen[i]);trustWallMs+=performance.now()-trustT0;
  const transportT0=performance.now();
  const tx=transport(t,proposed,running,comps,queue,lastValues,lastSteps,c,r,runIndex,record);
  transportWallMs+=performance.now()-transportT0;
  const deliveredAvailable=tx.available.filter(Boolean).length;
  if(isT2)tx.available=t2Admission(decisionOnly?tx.available.map((v,i)=>v&&active[i]):tx.available,rep,c);
  const aggregateT0=performance.now();
  const decisions=aggregateProposals(tx.values,rep,tx.available,c);
  const scienceAudit=collectScience?aggregationTrace(tx.values,rep,tx.available,bad,c,true):null;
  aggregateBundleWallMs+=performance.now()-aggregateT0;
  if(detail){
   const capture=snapshotSet.has(t+1),audit=aggregationTrace(tx.values,rep,tx.available,bad,c,capture);
   for(const [key,method] of [["m3","trimmed_unweighted"],["m4","proposed_robust"]]){
    const x=audit[key],y=decisions[method];if(!(x===y||Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-10*Math.max(1,Math.abs(y))))throw Error("E1 aggregation audit mismatch at step "+(t+1)+": "+method);
   }
   const {points,...scalar}=audit;aggregationSeries.push({step:t+1,...scalar});
   if(capture){const counts=Array(n*n).fill(0);for(const h of hist)for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(good(h[i][j]))counts[i*n+j]++;
    snapshots.push({step:t+1,n,direct:direct.flat(),evidence_counts:counts,active_before:[...running],aggregation:{...scalar,points}});}
  }
  const honest=all(n).filter(i=>tx.available[i]&&!bad[i]),reference=honest.length?median(honest.map(i=>tx.values[i])):null;
  const half=honest.length?1.96*c.honest_noise_sigma/Math.sqrt(honest.length):null;
  for(const m of METHODS){
    const accepted=good(decisions[m]);availableDecision[m].push(accepted?1:0);
    if(!accepted){correct[m].push(0);continue;}
    const e=decisions[m]-c.desired_action;
    errors[m].push(Math.abs(e));signed[m].push(e);
    correct[m].push(Math.abs(e)<=c.correctness_tolerance?1:0);
    if(good(reference))consensus[m].push(Math.abs(decisions[m]-reference));
    if(good(half))cover[m].push(Math.abs(e)<=half?1:0);
  }
  const evidenceT0=performance.now();
  const evidence=observations(t,scenario,c,bad,running,labels,r,tx.budget,runIndex,record);
  hist.push(evidence.matrix);if(hist.length>c.trust_window_steps)hist.shift();
  attempted+=tx.stats.attempted+evidence.stats.attempted;delivered+=tx.stats.delivered+evidence.stats.delivered;lost+=tx.stats.lost+evidence.stats.lost;dropped+=tx.stats.bandwidth_dropped+evidence.stats.bandwidth_dropped;expired+=tx.stats.expired;queued=tx.stats.queued;
   communicationState=accountCommunicationStep(communicationState,tx.stats,evidence.stats,queue.length,t+1);
   if(queued!==queue.length||communicationState.total.attempted!==attempted||
     communicationState.total.delivered!==delivered||communicationState.total.lost!==lost||
     communicationState.total.bandwidth_dropped!==dropped||
     communicationState.total.expired!==expired||communicationState.total.pending!==queued)
    throw Error("Communication: disagreement between transport counters and channel ledger at tick "+(t+1));
   if(detail)messageLedger.push(communicationState);
  if(isT2)t2=updateT2(t2,evidence.matrix,comps,c);
  const updated=isT2?t2.direct:betaTrust(hist,c,n),newScores=isT2?t2.tau:Array(n).fill(c.initial_trust);
  if(!isT2)for(const comp of comps)for(const j of comp)newScores[j]=median(comp.map(i=>updated[i][j]));
  trustWallMs+=performance.now()-evidenceT0;
  if(c.isolation_enabled&&t+1>=c.minimum_evidence_steps){
   for(let i=0;i<n;i++){
    low[i]=active[i]&&running[i]&&(!isT2||t2.hasEvidence[i])&&newScores[i]<c.isolation_threshold?low[i]+1:0;
    const cumulative=isT2&&c.t2_cusum_enabled&&t2.hasEvidence[i]&&t2.cusum[i]>c.t2_cusum_limit;
    if(active[i]&&running[i]&&(low[i]>=c.isolation_patience||cumulative)){
     if(isolatedAt[i]===null)isolatedAt[i]=t+1;
     const postAttack=attackOpportunity[i]!==null&&t+1>=attackOpportunity[i];
     if(bad[i]&&postAttack&&firstAttackIsolationAt[i]===null)firstAttackIsolationAt[i]=t+1;
     if(detail)events.push({step:t+1,agent:i+1,type:bad[i]&&postAttack?(sybil[i]?"sybil":"byzantine"):"false_positive",prematureByzantineIsolation:Boolean(bad[i]&&!postAttack),reason:cumulative?"t2_cumulative_deficit":isT2?"t2_integral_below_threshold":"local_post_evidence_below_threshold",cusum:isT2?t2.cusum[i]:null,confirmations:low[i],duration:c.isolation_cooldown_steps,reputation:rep[i],isolationScore:newScores[i],threshold:c.isolation_threshold});
     active[i]=false;until[i]=t+c.isolation_cooldown_steps;
    }
   }
  }
  const row={step:t+1,truth:c.desired_action,delivered_available_agents:deliveredAvailable,admission_excluded:deliveredAvailable-tx.available.filter(Boolean).length,robustness:robustnessStep(tx.values,tx.available,bad,c.trim_each_side),honest_active_after_isolation:all(n).filter(i=>!bad[i]&&active[i]).length,proposal_delivery_count:tx.stats.delivered,evidence_attempted:evidence.stats.attempted,evidence_delivered:evidence.stats.delivered,active_agents:running.filter((x,i)=>x&&active[i]).length,available_agents:tx.available.filter(Boolean).length,isolated_agents:eligible.filter((x,i)=>x&&!active[i]).length,
    largest_component:tx.stats.component_size,messages_delivered:tx.stats.delivered+evidence.stats.delivered,messages_lost:tx.stats.lost+evidence.stats.lost,messages_bandwidth_dropped:tx.stats.bandwidth_dropped+evidence.stats.bandwidth_dropped,messages_expired:tx.stats.expired,messages_backlogged:tx.stats.backlogged,messages_queued:tx.stats.queued,
    partition_active:Number(partition),attack_active:Number(activeAttack(t,scenario,c)),attack_intensity:attackIntensity(t,scenario,c),...decisions};
  if(collectScience)row.science=operatorTick(scienceAudit,row.robustness,decisions,c);
  if(collectMc)row.mc=groupTelemetry({rep,newScores,running,active,eligible,bad,isolatedAt,firstAttackIsolationAt,attackOpportunity,step:t+1,robustness:row.robustness});
  if(sensitivityTrust&&row.attack_active===1&&running.some((v,i)=>v&&!bad[i])&&running.some((v,i)=>v&&bad[i])){
   sensitivityTrust.ticks++;
   for(let i=0;i<n;i++)if(running[i]){const v=newScores[i];if(!good(v)||v< -1e-12||v>1+1e-12)throw Error("E1 sensitivity: invalid isolation score");sensitivityTrust[bad[i]?"bad":"honest"][Math.min(9,Math.floor(clamp(v,0,1)*10))]++;}
  }
  series.push(row);
  if(detail){
   network_series.push({...row,component_count:comps.length,proposal_attempted:tx.stats.attempted,proposal_queue:tx.stats.queued,mean_message_delay:tx.stats.delivered?tx.stats.mean_delay:null,delivery_ratio:attempted?delivered/attempted:null,message_balance:communicationState.total.balance,proposal_message_balance:communicationState.proposal.balance,evidence_message_balance:communicationState.evidence.balance});
   for(let i=0;i<n;i++){
    reputationHistory.push({step:t+1,agent:i+1,reputation:rep[i],localTrust:scores[i],eigenReputation:isT2?null:eigen[i],weightedRecommendation:isT2?eigen[i]:null,cusum:isT2?t2.cusum[i]:null,quality:isT2?t2.quality[i]:null,isolationScore:newScores[i],isolationThreshold:c.isolation_threshold,byzantine:bad[i],sybil:sybil[i],active:active[i],active_before:running[i],eligible:eligible[i]});
    states.push({step:t+1,agent:i+1,byzantine:bad[i],sybil:sybil[i],eligible:eligible[i],active_before:running[i],attack_scheduled:bad[i]&&eligible[i]&&activeAttack(t,scenario,c),state:sybil[i]&&!eligible[i]?"dormant":!active[i]?"isolated":sybil[i]?"sybil":bad[i]?"byzantine":"honest"});
   }
  }
  if(onStep&&((t+1)%Math.max(1,Math.ceil(c.n_steps/100))===0||t+1===c.n_steps))onStep(t+1,c.n_steps);
 }
 // A pre-attack isolation of a latent Byzantine identity is not attack detection.
 const agents=all(n).map(i=>({agent:i+1,byzantine:bad[i],sybil:sybil[i],active:active[i],isolated_at:isolatedAt[i],first_attack_isolation_at:firstAttackIsolationAt[i]}));
 const detection=isolationAudit(agents,series,c),allBad=bad.filter(Boolean).length;
 const detectionRate=detection.detection_rate,meanTime=detection.mean_detection_delay_steps,prematureBad=detection.premature_byzantine_count;
 const fp=detection.false_honest_count+prematureBad; // legacy combined count
 const preserved=all(n).filter(i=>active[i]&&!bad[i]).length/Math.max(1,bad.filter(x=>!x).length),ratio=delivered/Math.max(1,attempted);
 const rows=METHODS.map(method=>{
   const e=errors[method],sgn=signed[method];
   return{scenario,run:runIndex,method,modelVersion:TRUST_MODEL_VERSION,trust_model:c.trust_model,
      probability_correct:mean(correct[method]),decision_coverage:mean(availableDecision[method]),
      abstention_probability:1-mean(availableDecision[method]),
      probability_incorrect:mean(availableDecision[method])-mean(correct[method]),
      accuracy_accepted:e.length?sum(correct[method])/e.length:null,
      mae_to_truth:e.length?mean(e):null,rmse_to_truth:e.length?Math.sqrt(mean(e.map(x=>x*x))):null,
      bias:sgn.length?mean(sgn):null,...(collectMc?absoluteTail(e):{}),nominal_band_rate:cover[method].length?mean(cover[method]):null,
      consensus_error:consensus[method].length?mean(consensus[method]):null,
      isolation_enabled:c.isolation_enabled,first_attack_step:firstAttackStep,attack_eligible_count:detection.attack_eligible_count,detected_count:detection.detected_count,false_honest_count:detection.false_honest_count,false_honest_rate:detection.false_honest_rate,right_censored_count:detection.right_censored_count,detection_rate:detectionRate,mean_detection_time_steps:meanTime,mean_detection_delay_steps:meanTime,premature_byzantine_isolations:prematureBad,false_isolations:fp,preserved_functionality:preserved,
      communication_messages:delivered,communication_attempted:attempted,communication_lost:lost,communication_bandwidth_dropped:dropped,communication_expired:expired,communication_queued:queued,
      delivery_ratio:ratio,simulation_wall_ms:performance.now()-startWall,aggregation_bundle_wall_ms:aggregateBundleWallMs,trust_evidence_wall_ms:trustWallMs,transport_wall_ms:transportWallMs,completed_steps:c.n_steps};
 });
 if(!detail)return{rows,trajectory:series,...(decisionOnly?{researchPassport:{isolationScope:"decision_only",trustModel:"T2",cooldown:c.isolation_cooldown_steps,decisionTiming:"pre_evidence",scope:"research only; T2 admission and cooldown retained"}}:{}),...(collectScience||collectSensitivity?{detection}: {}),...(sensitivityTrust?{sensitivityTrust}: {})};
 const sourceEventLog=sourceJournal?{
    schemaVersion:2,modelVersion:TRUST_MODEL_VERSION,seed:c.seed,runIndex,scenario,
    totalEvents:sourceJournal.events.length,limit:sourceJournal.limit,complete:true,
    rngScheme:c.paired_exogenous_events?"keyed-exogenous-v1":"stateful-xorshift32",
    events:sourceJournal.events,
    audit:auditSourceEventJournal(sourceJournal.events,messageLedger)}:null;
 if(sourceEventLog&&!sourceEventLog.audit.valid)
  throw Error("Сбой проверки журнала исходных событий: "+sourceEventLog.audit.issues.join(", "));
 const result={modelVersion:TRUST_MODEL_VERSION,traceSchemaVersion:2,experiment_passport:{modelVersion:TRUST_MODEL_VERSION,trust_model:isT2?"T2: article trust core; synthetic scalar q":"T1: discounted Beta + regularized EigenTrust",article_model_implemented:false,article_trust_core_implemented:isT2,seed:c.seed,scenario,run_index:runIndex,scenario_index:scenarioIndex,rng_scheme:c.paired_exogenous_events?"keyed-exogenous-v1":"stateful-xorshift32",controller_scope:"shared_by_M1_M2_M3_M4",decision_timing:"pre_evidence",isolation_timing:"post_evidence",robustness_scope:"pre_projection_clipped_values; true labels for offline audit only"},isolation_audit:detection,series,network_series,message_ledger:messageLedger,source_event_log:sourceEventLog,reputation:reputationHistory,states,events,
   metrics:METHODS.map((method,i)=>({...traceMetric(series,method,c.correctness_tolerance),nominal_band_rate:rows[i].nominal_band_rate,consensus_error:rows[i].consensus_error})),
   agents,
   summary:{first_attack_step:firstAttackStep,detection_rate:detectionRate,mean_detection_time:meanTime,mean_detection_delay_steps:meanTime,premature_byzantine_isolations:prematureBad,false_isolations:fp,preserved_functionality:preserved,delivery_ratio:ratio,communication_attempted:attempted,communication_delivered:delivered,communication_lost:lost,communication_bandwidth_dropped:dropped,communication_expired:expired,communication_queued:queued,message_balance:communicationState.total.balance,communication_channel_ledger:communicationState,honest_majority_with_sybils:n>2*allBad,completed_steps:c.n_steps},
   configuration:configDetail(c),scenario,run_index:runIndex,partial:false};
 result.analytics={schemaVersion:ANALYTICS_SCHEMA,snapshot_steps:snapshotPlan,snapshots,aggregation_series:aggregationSeries,phase_metrics:phaseMetrics(series,c.correctness_tolerance),detection_timeline:detectionTimeline(series,detection,events,agents),snapshot_semantics:"pre_evidence; delivered/stale proposals actually available; counts from preceding trust window; true labels offline only"};
 result.trace_integrity=auditTrace(result,METHODS,rows);
 if(!result.trace_integrity.valid)throw Error("E1 trace integrity: "+result.trace_integrity.issues.join(", "));
 result.scientific={schemaVersion:1,operator_ablation:traceAblation(result),hypotheses:scientificChecks(result),criteria:{},scope:"single_trace_descriptive_only"};
 return {rows,trajectory:series,result};
}
const metrics=["p95_abs_error","es95_abs_error","max_abs_error","tail_accepted_n","probability_correct","probability_incorrect","decision_coverage","abstention_probability","accuracy_accepted","false_honest_rate","false_honest_count","attack_eligible_count","detected_count","right_censored_count","mae_to_truth","rmse_to_truth","bias","nominal_band_rate","consensus_error","detection_rate","mean_detection_time_steps","mean_detection_delay_steps","premature_byzantine_isolations","false_isolations","preserved_functionality","communication_messages","communication_attempted","communication_lost","communication_bandwidth_dropped","communication_expired","communication_queued","delivery_ratio","simulation_wall_ms","aggregation_bundle_wall_ms","trust_evidence_wall_ms","transport_wall_ms","completed_steps"];
export function summaryFromRuns(rows){
 const out=[];for(const method of METHODS){const group=rows.filter(x=>x.method===method);if(!group.length)continue;
 const row={scenario:group[0].scenario,method};for(const m of metrics){const v=valid(group.map(x=>x[m]));row[m+"_mean"]=v.length?mean(v):null;row[m+"_std"]=v.length>1?stdev(v):null;row[m+"_ci95"]=v.length>1?1.96*stdev(v)/Math.sqrt(v.length):null;row[m+"_n"]=v.length;}out.push(row);}
 return out;
}
export function trajectoryStats(paths,c){
 if(!paths.length)return [];const length=Math.min(...paths.map(x=>x.length));const out=[];
 for(let t=0;t<length;t++){
  const values=k=>paths.map(x=>x[t][k]),v=values("active_agents");
  const row={step:t+1,truth:c.desired_action,run_count:paths.length,attack_intensity:paths[0][t].attack_intensity,attack_active:paths[0][t].attack_active,active_agents_mean:mean(v),active_agents_std:stdev(v),available_agents_mean:mean(values("available_agents")),largest_component_mean:mean(values("largest_component")),tolerance_band:[c.desired_action-c.correctness_tolerance,c.desired_action+c.correctness_tolerance]};
  for(const method of METHODS){
   const a=valid(values(method)),mu=a.length?mean(a):null,sd=a.length>1?stdev(a):null;
   const q=p=>a.length?quantile(a,p):null;
   const band=k=>a.length>1?[mu-k*sd,mu+k*sd]:null;
   Object.assign(row,{[method+"_mean"]:mu,[method+"_std"]:sd,[method+"_available_runs"]:a.length,
     [method+"_band1"]:band(1),[method+"_band2"]:band(2),[method+"_mean_ci95"]:a.length>1?[mu-1.959963984540054*sd/Math.sqrt(a.length),mu+1.959963984540054*sd/Math.sqrt(a.length)]:null,
     [method+"_q05"]:q(.05),[method+"_q25"]:q(.25),[method+"_median"]:q(.5),
     [method+"_q75"]:q(.75),[method+"_q95"]:q(.95),
     [method+"_band50"]:a.length?[q(.25),q(.75)]:null,
     [method+"_band90"]:a.length?[q(.05),q(.95)]:null});
  }
  out.push(row);
 }return out;
}
function pairedUpperTailSignFlip(differences,rng,replicates){
 const n=differences.length,observed=sum(differences);
 const tolerance=1e-12*Math.max(1,Math.abs(observed),sum(differences.map(Math.abs)));
 if(differences.every(v=>Math.abs(v)<=tolerance))return {p:1,method:"degenerate-zero"};
 const exact=n<=14,limit=exact?2**n:replicates;
 let extreme=0;
 for(let b=0;b<limit;b++){
  let v=0;
  for(let i=0;i<n;i++)v+=(exact?(b&(1<<i)?1:-1):(rng.random()<.5?1:-1))*differences[i];
  if(v+tolerance>=observed)extreme++;
 }
 return {p:exact?extreme/limit:(extreme+1)/(limit+1),method:exact?"exact-upper-tail-sign-flip":"monte-carlo-upper-tail-sign-flip"};
}
export function bootstrapComparisons(rows,c,partial=false){
 const r=createRng(c.seed,99173),result=[];
 const primaryMetric="rmse_to_truth",primaryBaseline="trimmed_unweighted";
 const metrics=["rmse_to_truth","mae_to_truth","probability_correct","consensus_error"];
 const byRun=new Map();for(const x of rows){const v=byRun.get(x.run)||{};if(Object.hasOwn(v,x.method))throw Error("E1 MC: duplicate pair");v[x.method]=x;byRun.set(x.run,v);}
 for(const metric of metrics){
  for(const baseline of METHODS.filter(method=>method!=="proposed_robust")){
   const paired=[...byRun.values()].filter(v=>good(v.proposed_robust?.[metric])&&good(v[baseline]?.[metric]));
   const differences=paired.map(v=>v.proposed_robust[metric]-v[baseline][metric]);
   const primary=metric===primaryMetric&&baseline===primaryBaseline;
   const sign=metric==="probability_correct"?1:-1,benefit=differences.map(x=>sign*x),boot=[];
   const n=benefit.length,mu=n?mean(benefit):null,sd=n>1?stdev(benefit):null;
   const baselineMean=n?mean(paired.map(v=>v[baseline][metric])):null;
   if(n>1)for(let b=0;b<c.bootstrap_samples;b++){let total=0;for(let j=0;j<n;j++)total+=benefit[r.integer(0,n-1)];boot.push(total/n);}
   const lo=boot.length?quantile(boot,.025):null,hi=boot.length?quantile(boot,.975):null;
   // Conditional sign-flip reference test; exchangeability is not implied by pairing.
   const test=!partial&&n>1?(primary?pairedUpperTailSignFlip(benefit,createRng(c.seed,99174),999):pairedSignFlipP(benefit,c.seed+result.length+99173,999)):null;
   const p=test?test.p:null;
   result.push({metric,baseline,proposed:"proposed_robust",primary,n_pairs:n,n_completed:byRun.size,n_missing:byRun.size-n,
    raw_difference_mean:n?mean(differences):null,benefit_mean:mu,benefit_std:sd,benefit_relative:baselineMean>0?mu/baselineMean:null,
    benefit_ci_low:lo,benefit_ci_high:hi,probability_better:boot.length?boot.filter(x=>x>0).length/boot.length:null,
    interval_excludes_zero_unadjusted:lo!==null&&(lo>0||hi<0),p_value:p,p_adjusted:null,
    p_method:test?test.method:null,partial,degenerate:sd===0,
    direction:"positive_benefit_means_proposed_is_better",bootstrap_samples:boot.length});
  }
 }
 const secondary=result.filter(x=>!x.primary);
 // Preserve the prespecified family size even for unavailable contrasts.
 const adjusted=holmAdjusted(secondary.map(x=>x.p_value??1));
 secondary.forEach((x,i)=>{x.p_adjusted=x.p_value===null?null:adjusted[i];});
 return result.sort((a,b)=>Number(b.primary)-Number(a.primary));
}
export function distributionPayload(rows){
 const out=[];for(const method of METHODS)for(const metric of ["rmse_to_truth","mae_to_truth","probability_correct","detection_rate","mean_detection_time_steps"]){
  const x=valid(rows.filter(r=>r.method===method).map(r=>r[metric]));if(!x.length)continue;
  const lo=Math.min(...x),hi=Math.max(...x),count=lo===hi?5:clamp(Math.round(Math.sqrt(x.length)),6,24);
  const pad=lo===hi?Math.max(.01,Math.abs(lo)*.05):0,left=lo-pad,right=hi+pad,width=(right-left)/count;
  const bins=Array.from({length:count},(_,i)=>({x0:left+i*width,x1:left+(i+1)*width,center:left+(i+.5)*width,count:0,label:(left+i*width).toFixed(3)+"–"+(left+(i+1)*width).toFixed(3)}));
  for(const v of x){const i=width?clamp(Math.floor((v-left)/width),0,count-1):0;bins[i].count++;}
  out.push({method,metric,count:x.length,min:lo,q05:quantile(x,.05),q25:quantile(x,.25),median:median(x),q75:quantile(x,.75),q95:quantile(x,.95),max:hi,mean:mean(x),std:stdev(x),histogram:bins});
 }return out;
}
export function factorialRanges(c){
 const maxF=Math.floor((c.n_agents-1)/2);
 const lo=Math.max(0,Math.min(maxF-1,Math.round(c.n_byzantine*.5)));
 const hi=Math.min(maxF,Math.max(lo+1,Math.round(c.n_byzantine*1.5)));
 const thresholdMax=c.trust_model==="T2"?c.t2_admission_threshold:1;
 if(thresholdMax<=0)throw Error("Для факторного плана T2 нужен положительный порог допуска");
 const range=(x,lo,hi,h1,h2)=>[Math.max(lo,x-h1),Math.min(hi,x+h2)];
 const memory=c.trust_model==="T2"?
  {t2_lambda:range(c.t2_lambda,0,.999999,.1,.04),t2_alpha:range(c.t2_alpha,0,1,.2,.2)}:
  {trust_window_steps:[Math.max(2,Math.min(99,Math.round(c.trust_window_steps*.6))),Math.min(100,Math.max(3,Math.round(c.trust_window_steps*1.4)))],
   forgetting_factor:range(c.forgetting_factor,1e-6,1,.05,.04)};
 const maxBias=Math.max(c.static_bias,c.subtle_bias,c.collusion_bias);
 return {n_byzantine:[lo,hi],isolation_threshold:range(c.isolation_threshold,0,thresholdMax,.1,.1),...memory,
  attack_intensity_multiplier:[.6,Math.min(1.4,maxBias>0?100/maxBias:1.4)],
  honest_noise_sigma:range(c.honest_noise_sigma,0,10,Math.max(.05,c.honest_noise_sigma*.4),Math.max(.05,c.honest_noise_sigma*.4))};
}
export function sweepDefinitions(c){
 const maxF=Math.floor((c.n_agents-1)/2);
 const int=(lo,hi)=>({lo,hi,integer:true});
 const real=(lo,hi)=>({lo,hi,integer:false});
 const maxBias=Math.max(c.static_bias,c.subtle_bias,c.collusion_bias);
 return {n_byzantine:int(0,maxF),isolation_threshold:real(0,c.trust_model==="T2"?c.t2_admission_threshold:1),
  ...(c.trust_model==="T2"?{t2_lambda:real(0,1-Number.EPSILON),t2_alpha:real(0,1)}:{trust_window_steps:int(2,100),forgetting_factor:real(.000001,1)}),
  attack_intensity_multiplier:real(0,maxBias>0?100/maxBias:4),honest_noise_sigma:real(0,10),
  trim_each_side:int(0,maxF)};
}
export function defaultSweepValues(c,factor){
 const definition=sweepDefinitions(c)[factor];
 if(!definition)throw Error("Неизвестный фактор "+factor);
 if(factor==="n_byzantine")return [...new Set(all(6).map(i=>Math.round(definition.hi*i/5)))];
 const x=factor==="attack_intensity_multiplier"?1:c[factor];
 const span=factor==="trim_each_side"?Math.max(1,Math.ceil(c.trim_each_side*.5)):factor==="trust_window_steps"?Math.max(1,Math.ceil(x*.4)):factor==="attack_intensity_multiplier"?.4:factor==="honest_noise_sigma"?Math.max(.05,x*.4):.1;
 const lo=Math.max(definition.lo,x-span),hi=Math.min(definition.hi,x+span);
 const round=v=>clamp(definition.integer?Math.round(v):Number(v.toPrecision(10)),definition.lo,definition.hi);
 return [...new Set([...all(5).map(i=>round(lo+(hi-lo)*i/4)),x].sort((a,b)=>a-b))];
}
function sweepSettings(c,factor,value){
 if(factor==="attack_intensity_multiplier")return validateConfig({...c,static_bias:c.static_bias*value,subtle_bias:c.subtle_bias*value,collusion_bias:c.collusion_bias*value});
 return validateConfig({...c,[factor]:value});
}
function factorialDesign(c,rawRanges,scenario){
 const ranges={...factorialRanges(c)};
 if(rawRanges!==undefined&&(!rawRanges||typeof rawRanges!=="object"||Array.isArray(rawRanges)))throw Error("factor_ranges: ожидается объект диапазонов");
 for(const [k,v] of Object.entries(rawRanges||{})){
  if(!(k in ranges))throw Error("Неактивный или неизвестный фактор "+k);
  if(!Array.isArray(v)||v.length!==2||!v.every(good)||v[0]>=v[1])throw Error("Фактор "+k+": требуется два строго возрастающих конечных уровня");
  if(["n_byzantine","trust_window_steps"].includes(k)&&!v.every(Number.isInteger))throw Error("Фактор "+k+": уровни должны быть целыми");
  if(k==="attack_intensity_multiplier"&&v[0]<0)throw Error("Множитель амплитуды не может быть отрицательным");
  ranges[k]=v;
 }
 const factors=Object.keys(ranges),full=Array.from({length:2**factors.length},(_,i)=>factors.map((_,j)=>i&(1<<(factors.length-j-1))?1:-1));
 // The regular half-fraction I=ABCDEF (resolution VI) preserves orthogonality
 // of main and two-factor columns. Arbitrary random subsets do not.
 const selected=c.factorial_max_points===64?full:
   full.filter(coded=>coded[5]===coded.slice(0,5).reduce((p,v)=>p*v,1));
 if(selected.length!==c.factorial_max_points)throw Error("Нарушена структура регулярного факторного плана");
 const designs=selected.map((coded,index)=>{
  const settings={...c,seed:c.paired_exogenous_events?rngSeed(c.seed,20271203,index):c.seed},values={};factors.forEach((f,j)=>{const v=ranges[f][coded[j]>0?1:0];values[f]=v;if(f==="attack_intensity_multiplier"){settings.static_bias=c.static_bias*v;settings.subtle_bias=c.subtle_bias*v;settings.collusion_bias=c.collusion_bias*v;}else settings[f]=["n_byzantine","trust_window_steps"].includes(f)?Math.round(v):v;});
  // Keep the aggregation rule fixed when varying f.
  return{index,coded,values,settings:validateConfig(settings)};
 });
 const audit=auditFactorialDesign(factors,ranges,designs);
 return{factors,ranges,designs,designMetadata:{...audit,methodologyVersion:FACTORIAL_AUDIT_VERSION,
  type:c.factorial_max_points===64?"complete-2^6":"regular-2^(6-1)",
  trust_model:c.trust_model,cell_rng:c.paired_exogenous_events?"independent-cell-keyed-seeds":"cell-indexed-stateful",
  inactive_factors:[...(!c.isolation_enabled?["isolation_threshold"]:[]),...((scenario==="collusion"?c.collusion_bias:scenario==="subtle_bias"?c.subtle_bias:c.static_bias)===0?["attack_intensity_multiplier"]:[])],
  amplitude_semantics:"Множитель смещения предложений; не изменяет непосредственно вероятность свидетельств качества",
  points:c.factorial_max_points,designResolution:c.factorial_max_points===64?"full":"VI",
  definingRelation:c.factorial_max_points===64?"none":"I=ABCDEF",
  inferenceLimit:c.factorial_max_points===64?
   "Полный двухуровневый план; эффекты оцениваются как маргинальные контрасты.":
   "Главные эффекты смешаны с пятикратными, двухфакторные — с четырёхфакторными взаимодействиями; интерпретация предполагает пренебрежение эффектами высших порядков."
 }};
}
/**
 * Exploratory 2x2 isolation / attack-schedule design. The same run index and
 * generator seed preserve initial Byzantine identities and starting graph.
 * Dynamic streams can diverge after policy-dependent branches: NOT a strict
 * common-random-numbers experiment.
 */
export const ABLATION_ARMS=[
 {id:"on_off_no_isolation",schedule:"on_off",scenario:"on_off",isolation_enabled:false},
 {id:"on_off_with_isolation",schedule:"on_off",scenario:"on_off",isolation_enabled:true},
 {id:"persistent_no_isolation",schedule:"persistent",scenario:"static_bias",isolation_enabled:false},
 {id:"persistent_with_isolation",schedule:"persistent",scenario:"static_bias",isolation_enabled:true}
];
function summarizeAblation(plan,rows,partial,completed){
 const ablation_rows=[];
 for(const arm of ABLATION_ARMS)for(const method of METHODS){
  const group=rows.filter(x=>x.arm_id===arm.id&&x.method===method);
  if(!group.length)continue;
  const possible=group.map(x=>x.rmse_to_truth).filter(good);
  ablation_rows.push({
   arm_id:arm.id,attack_schedule:arm.schedule,isolation_enabled:arm.isolation_enabled,
   method,runs:group.length,unconditional_correct:finiteMean(group.map(x=>x.probability_correct)),
   decision_coverage:finiteMean(group.map(x=>x.decision_coverage)),
   conditional_rmse:possible.length?mean(possible):null,conditional_rmse_n:possible.length,
   attack_active_steps:finiteMean(group.map(x=>x.attack_active_steps)),
   attack_on_correct:group.some(x=>good(x.attack_on_correct))?finiteMean(group.map(x=>x.attack_on_correct)):null,
   attack_off_correct:group.some(x=>good(x.attack_off_correct))?finiteMean(group.map(x=>x.attack_off_correct)):null,
   attack_off_steps:finiteMean(group.map(x=>x.attack_off_steps))
  });
 }
 const key=(a,m,r)=>a+"/"+m+"/"+r;
 const lookup=new Map(rows.map(x=>[key(x.arm_id,x.method,x.run),x]));
 const contrasts=[];
 const add=(category,armA,methodA,armB,methodB,metric,definition)=>{
  const aa=[],bb=[];
  for(let run=0;run<plan.c.n_sensitivity_runs;run++){
   const first=lookup.get(key(armA,methodA,run)),second=lookup.get(key(armB,methodB,run));
   if(first&&second&&good(first[metric])&&good(second[metric])){aa.push(first[metric]);bb.push(second[metric]);}
  }
  const delta=aa.length?mean(aa.map((v,i)=>v-bb[i])):null;
  const seed=plan.c.seed+category.length+methodA.length+armA.length;
  const confidence=aa.length>=10?pairedDifference95(aa,bb,seed,300):null;
  const signFlip=aa.length>=10?pairedSignFlipP(aa.map((v,i)=>v-bb[i]),seed,4095):null;
  contrasts.push({category,armA,methodA,armB,methodB,metric,definition,n_pairs:aa.length,
    difference_mean:delta,ci95_low:confidence?.lower??null,ci95_high:confidence?.upper??null,
    intervalMethod:confidence?"seed-matched percentile-bootstrap, unadjusted 95%":null,
    pRaw:signFlip?.p??null,pHolm:null,holmReject05:null,
    pMethod:signFlip?.method??null});
 };
 for(const schedule of ["on_off","persistent"]){
  const a=schedule+"_with_isolation",b=schedule+"_no_isolation";
  for(const method of METHODS){
   add("isolation",a,method,b,method,"probability_correct","Изоляция включена минус выключена, при фиксированном агрегаторе");
   add("isolation",a,method,b,method,"decision_coverage","Покрытие: изоляция включена минус выключена");
  }
 }
 for(const schedule of ["on_off","persistent"])for(const iso of ["with_isolation","no_isolation"]){
  const a=schedule+"_"+iso;
  for(const method of METHODS.filter(method=>method!=="proposed_robust"))
   add("aggregation",a,"proposed_robust",a,method,"probability_correct","Комбинированный агрегатор минус базовый при фиксированной политике изоляции");
 }
 for(const iso of ["with_isolation","no_isolation"])for(const method of METHODS)
  add("attack_schedule","on_off_"+iso,method,"persistent_"+iso,method,
   "probability_correct","On–off минус постоянное смещение при равном максимальном сдвиге");
 const validIndices=contrasts.map((row,index)=>row.pRaw===null?null:index).filter(index=>index!==null);
 const adjusted=holmAdjusted(contrasts.map(row=>partial?1:row.pRaw??1));
 if(!partial)validIndices.forEach(index=>{
  contrasts[index].pHolm=adjusted[index];
  contrasts[index].holmReject05=adjusted[index]<=.05;
 });
 if(partial)for(const row of contrasts){row.pRaw=null;row.pMethod=null;}
 const scoped=scopedSensitivityRows(rows,"arm_id",plan.c.network_enabled);
 const ablation_controller_rows=ABLATION_ARMS.flatMap(arm=>sensitivityPointSummaries(scoped.shared,"arm_id",[arm.id],[...CONTROLLER_METRICS,...(plan.c.network_enabled?["delivery_ratio"]:[])],CONTROLLER,plan.c.n_sensitivity_runs));
 return {mode:"ablation",scenario:plan.scenario,ablation_rows,ablation_controller_rows,shared_runs:scoped.shared,paired_runs:scoped.pairs,sensitivityPassport:sensitivityPassport(plan.c),ablation_contrasts:contrasts,raw_runs:rows,
  multipleTesting:{family:"all-planned-ablation-contrasts",tested:partial?0:validIndices.length,
   planned:contrasts.length,correction:"Holm-FWER-0.05",
   pMethod:"two-sided paired sign-flip (exact n≤14, seeded randomisation n>14)",
   unadjustedCI:true,limitation:"Holm относится к p-значениям, а не к показываемым 95%-м percentile-bootstrap интервалам. Требуется допущение попарной обменности знаков при нулевой гипотезе."},
  modelVersion:TRUST_MODEL_VERSION,configuration:configDetail(plan.c),partial,
  completed_tasks:completed,requested_tasks:plan.total,parallel_workers_used:1,
  design:{controller:["isolation_enabled=false","isolation_enabled=true"],
   schedule:["on_off (cyclic)","persistent (static_bias)"],methods:METHODS,
   sameSeed:true,sameInitialBadAgents:true,strictCommonRandomNumbers:true,
   exogenousEventScheme:"keyed-by-seed-run-stage-step-source-target-v1",
   scope:"Внешние шумы, транспортные решения и свидетельства для совпадающих адресов событий; распределения эндогенных состояний могут различаться.",
   disclaimer:"Экзогенные случайные события привязаны к фиксированным адресам (seed, run, стадия, такт, агент, цель) и совпадают между ветвями при одинаковых адресах. При этом активные множества и история изоляции закономерно различаются. Парная оценка условна по модели; для всей запланированной семьи контрастов двусторонние p-значения корректируются по Холму (FWER 0,05), но показанные 95%-е bootstrap-интервалы остаются нескорректированными. Ни проверка обменности знаков при нулевой гипотезе, ни перенос на реальные ИМАС без калибровки не подтверждены."}};
}
export function makePlan(payload){
 const c=validateConfig(payload.config),scenario=payload.scenario||"collusion";
 if(!SCENARIOS.includes(scenario)&&scenario!=="dynamic")throw Error("Неизвестный сценарий "+scenario);
 if(scenario==="dynamic"&&!c.attack_schedule)throw Error("Для динамического сценария требуется явный attack_schedule");
 const action=payload.action||"trace";
 if(action==="trace")return{action,c,scenario,tasks:[{index:0,c,run:payload.run_index||0}],total:1};
 if(action==="monte_carlo")return{action,c,scenario,tasks:all(c.n_runs).map(i=>({index:i,c,run:i})),total:c.n_runs};
 if(action==="e1_pilot")return makePilotPlan(c,scenario,payload.pilotRuns);
 if(action==="e1_campaign"){const p=makeCampaignPlan(c,scenario,payload.protocol);for(const t of p.tasks)validateConfig(t.c);return p;}
 if(action==="sensitivity"){
  const mode=payload.sensitivity_mode||"one_factor";
  if(P2_MODES.includes(mode))return makeP2Plan(c,scenario,payload,sweepDefinitions(c),sweepSettings,validateConfig);
  if(mode==="one_factor"){
   const factor=payload.sweep_factor??"n_byzantine",definition=sweepDefinitions(c)[factor];
   if(!definition)throw Error("Неизвестный или неактивный фактор "+factor);
   const requested=payload.sweep_values??(factor==="n_byzantine"?payload.f_values:undefined)??defaultSweepValues(c,factor);
   if(!Array.isArray(requested)||!requested.length||requested.length>64||requested.some(v=>!good(v)||v<definition.lo||v>definition.hi||definition.integer&&!Number.isInteger(v)))throw Error((factor==="n_byzantine"?"f_values":"sweep_values")+": до 64 допустимых числовых уровней ["+definition.lo+"; "+definition.hi+"]");
   const values=[...new Set(requested)].sort((a,b)=>a-b);
   const tasks=values.flatMap(v=>all(c.n_sensitivity_runs).map(run=>({index:v,c:sweepSettings(c,factor,v),run})));
   return{action,c,scenario,mode,tasks,total:tasks.length,sweep_factor:factor,sweep_key:factor==="n_byzantine"?"n_byzantine":"sweep_value",sweep_values:values,
    sweep_nominal:factor==="attack_intensity_multiplier"?1:c[factor],
    sweep_inactive:factor==="isolation_threshold"&&!c.isolation_enabled||factor==="attack_intensity_multiplier"&&(scenario==="collusion"?c.collusion_bias:scenario==="subtle_bias"?c.subtle_bias:c.static_bias)===0};
  }
  if(mode==="ablation"){
    const tasks=ABLATION_ARMS.flatMap((arm,armIndex)=>all(c.n_sensitivity_runs).map(run=>({
      index:armIndex*c.n_sensitivity_runs+run,c:{...c,isolation_enabled:arm.isolation_enabled,paired_exogenous_events:true},
      scenario:arm.scenario,run,arm
    })));
    return {action,c,scenario,mode,tasks,total:tasks.length};
  }
  if(mode==="factorial"){
    const {factors,ranges,designs,designMetadata}=factorialDesign(c,payload.factor_ranges,scenario);
    const tasks=designs.flatMap(d=>all(c.factorial_runs_per_point).map(run=>({index:d.index,c:d.settings,run,design:d})));
    return{action,c,scenario,mode,tasks,total:tasks.length,factors,ranges,designs,designMetadata};
  }
 }throw Error("Неизвестный режим моделирования "+action);
}
function withMetricPassport(result){
 const integrity=auditResultMetrics("trust",result);
 if(!integrity.valid)throw Error("Контроль показателей доверия: "+integrity.issues.join("; "));
 return {...result,metricPassport:passportForStudy("trust"),metricPassportVersion:METRIC_PASSPORT_VERSION,
  metricIntegrity:integrity};
}
export function assembleResult(plan,completed){
 const {c,scenario,action,mode,tasks,total}=plan;const partial=completed.length<total;
 if(action==="trace")return withMetricPassport(completed[0]?.detail||simulateRun(c,scenario,0,0,true).result);
 if(action==="e1_campaign"||action==="e1_pilot"){const r=action==="e1_campaign"?assembleCampaign(plan,completed):assemblePilot(plan,completed);return {...r,modelVersion:TRUST_MODEL_VERSION,configuration:configDetail(c),metricPassport:passportForStudy("trust"),metricPassportVersion:METRIC_PASSPORT_VERSION};}
 const rows=completed.flatMap(x=>x.rows);
 if(action==="monte_carlo"){
  const paths=completed.map(x=>x.trajectory);
  const mc=monteCarloAudit(rows,paths,c,partial,scenario);
  const result={summary:summaryFromRuns(rows),runs:rows,trajectory_statistics:trajectoryStats(paths,c),
  trajectory_statistics_definition:{center:"sample_mean_and_median",dispersion:"sample_standard_deviation",ddof:1,run_count:completed.length,requested_run_count:c.n_runs,bands:["mean ± 1s","mean ± 2s","P25–P75","P5–P95"],quantiles:[.05,.25,.5,.75,.95]},
  bootstrap_comparisons:bootstrapComparisons(rows,c,partial),monte_carlo_audit:mc,analytical_panel:buildE1Panel(completed,rows,c),distributions:distributionPayload(rows).filter(x=>!E1_SHARED_METRICS.includes(x.metric)&&x.metric!=="mean_detection_time_steps"),configuration:configDetail(c),scenario,partial,completed_runs:completed.length,requested_runs:c.n_runs,resumed_runs:0,parallel_workers_used:1};
  result.panel_integrity=verifyPanelArchive(result);
  return withMetricPassport(result);
 }
 if(mode==="ablation")
  return withMetricPassport(summarizeAblation(plan,rows,partial,completed.length));
 if(P2_MODES.includes(mode)){
  const scoped=scopedSensitivityRows(rows,"design_index",c.network_enabled);
  return withMetricPassport({mode,scenario,configuration:configDetail(c),sensitivityPassport:sensitivityPassport(c),modelVersion:TRUST_MODEL_VERSION,partial,completed_tasks:completed.length,requested_tasks:total,parallel_workers_used:1,raw_runs:rows,shared_runs:scoped.shared,paired_runs:scoped.pairs,p2:assembleP2(plan,scoped,partial)});
 }
 const pointKey=mode==="one_factor"?plan.sweep_key:"design_index";
 const scoped=scopedSensitivityRows(rows,pointKey,c.network_enabled);
 const sharedKeys=[...CONTROLLER_METRICS,...(c.network_enabled?["delivery_ratio"]:[])];
 const scopeSummary=(points,expected)=>({
  aggregate_points:METHODS.flatMap(method=>sensitivityPointSummaries(scoped.aggregators,pointKey,points,AGGREGATOR_METRICS,method,expected)),
  controller_points:sensitivityPointSummaries(scoped.shared,pointKey,points,sharedKeys,CONTROLLER,expected),
  paired_points:sensitivityPointSummaries(scoped.pairs,pointKey,points,PAIR_METRICS,PAIR,expected)
 });
 const base={mode,scenario,raw_runs:rows,shared_runs:scoped.shared,paired_runs:scoped.pairs,sensitivityPassport:sensitivityPassport(c),
  configuration:configDetail(c),partial,completed_tasks:completed.length,requested_tasks:total,parallel_workers_used:1,modelVersion:TRUST_MODEL_VERSION};
 if(mode==="one_factor"){
  const points=[...new Set(tasks.map(x=>x.index))],summary=scopeSummary(points,c.n_sensitivity_runs);
  // rmse alias retained for compatibility; controller/paired results are separate.
  return withMetricPassport({...base,...summary,sensitivity:summary.aggregate_points.map(x=>({...x,rmse:x.rmse_to_truth})),...(plan.sweep_factor==="n_byzantine"?{f_values:points}:{}),sweep_factor:plan.sweep_factor,sweep_key:plan.sweep_key,sweep_values:points,sweep_nominal:plan.sweep_nominal,sweep_inactive:plan.sweep_inactive,scenario});
 }
 const points=plan.designs.map(d=>d.index),summary=scopeSummary(points,c.factorial_runs_per_point);
 const results=[...summary.aggregate_points,...summary.controller_points,...summary.paired_points];
 for(const x of results){
  const d=plan.designs.find(d=>d.index===x.design_index);
  for(let i=0;i<plan.factors.length;i++){x["factor_"+plan.factors[i]]=d.values[plan.factors[i]];x["coded_"+plan.factors[i]]=d.coded[i];}
 }
 const analysed=sensitivityContrasts(plan.designs,scoped,c.network_enabled,partial,c.factorial_runs_per_point,(plan.designMetadata.inactive_factors||[]).map(k=>plan.factors.indexOf(k)));
 const benefitSign=e=>{
  const smaller=["rmse_to_truth","mae_to_truth","attack_rmse","false_honest_rate","mean_detection_delay_steps","right_censored_count"].includes(e.metric);
  const larger=["probability_correct","decision_coverage","attack_coverage","detection_rate","preserved_functionality","trust_separation","trim_guarantee_rate","delivery_ratio"].includes(e.metric);
  return smaller?(e.method===PAIR?1:-1):larger?(e.method===PAIR?-1:1):null;
 };
 const effects=analysed.effects.map(e=>({
  ...e,factor:plan.factors[e.factorIndex],effect_high_minus_low:e.effect,
  benefit_effect:e.effect===null||benefitSign(e)===null?null:benefitSign(e)*e.effect,
  low_value:plan.ranges[plan.factors[e.factorIndex]][0],
  high_value:plan.ranges[plan.factors[e.factorIndex]][1]
 }));
 const interactions=analysed.interactions.map(e=>({...e,factors:e.factorIndices.map(j=>plan.factors[j])}));
 const factorialUncertainty={method:"within-cell-independent-Welch-Satterthwaite-t-95",metrics:[...new Set(effects.map(e=>e.metric))],
  expectedMainEffects:effects.length,estimableMainEffects:effects.filter(e=>e.estimable).length,
  mainEffectsWithCI:effects.filter(e=>e.ci95_low!==null).length,confidenceLevel:.95,
  caveat:"Интервалы 95% Уэлча–Саттертуэйта нескорректированные; p-значения приближённые, поправка Холма на всю запланированную семью. Нулевые дисперсии, неактивные факторы и неполные повторы не тестируются."};
 return withMetricPassport({...base,...summary,factors:plan.factors,factor_ranges:plan.ranges,designMetadata:plan.designMetadata,factorialUncertainty,
  multipleTesting:analysed.multipleTesting,design_points:summary.aggregate_points,main_effects:effects,interaction_effects:interactions.sort((a,b)=>(b.absolute_effect??-1)-(a.absolute_effect??-1))});
}
export function runTask(plan,task){
 const scenarioIndex=plan.action==="sensitivity"&&plan.mode==="factorial"?task.index:0;
 const science=plan.action==="e1_campaign"||plan.action==="e1_pilot";
 const value=simulateRun(task.c,task.scenario||plan.scenario,task.run,scenarioIndex,plan.action==="trace",null,plan.action==="monte_carlo"||plan.action==="sensitivity"||science,science,plan.action==="sensitivity");
 if(science)return campaignTask(value,task);
 if(plan.action==="trace")return{detail:value.result,rows:value.rows,trajectory:value.trajectory};
 const sensitivity=plan.action==="sensitivity"?sensitivityRunDiagnostics(value.trajectory,task.c):null;
 const rows=value.rows.map(raw=>{
  const row=sensitivity?{...raw,...sensitivity.shared,...sensitivity.methods[raw.method],trust_agent_histogram:value.sensitivityTrust,...(task.p2Point?{detection_records:value.detection.records}:{}),delivery_ratio:raw.communication_attempted>0?raw.delivery_ratio:null}:raw;
  if(plan.action==="sensitivity"&&plan.mode==="ablation"){
   const activeSteps=value.trajectory.filter(step=>step.attack_active);
   const pauseSteps=value.trajectory.filter(step=>step.step>=task.c.attack_start_step&&!step.attack_active);
   const pCorrect=steps=>steps.length?steps.filter(step=>good(step[row.method])&&Math.abs(step[row.method]-task.c.desired_action)<=task.c.correctness_tolerance).length/steps.length:null;
   return {...row,arm_id:task.arm.id,attack_schedule:task.arm.schedule,
     isolation_enabled:task.arm.isolation_enabled,
     attack_active_steps:activeSteps.length,attack_off_steps:pauseSteps.length,
     attack_on_correct:pCorrect(activeSteps),attack_off_correct:pCorrect(pauseSteps)};
  }
  if(task.p2Point)return {...row,design_index:task.index,seed:task.c.seed,block:task.p2Point.block,role:task.p2Point.role,...Object.fromEntries(Object.entries(task.p2Point.values).map(([k,v])=>["factor_"+k,v]))};
  if(plan.action==="sensitivity"&&plan.mode==="one_factor")return{...row,n_byzantine:task.c.n_byzantine,sweep_value:task.index};
  if(plan.action==="sensitivity"&&plan.mode==="factorial"){
   const out={...row,design_index:task.index};for(const [f,v]of Object.entries(task.design.values))out["factor_"+f]=v;
   plan.factors.forEach((f,i)=>out["coded_"+f]=task.design.coded[i]);return out;
  }
  return row;
 });
 return task.p2Point?{rows}:{rows,trajectory:value.trajectory};
}
export function runActionSync(payload,progress=()=>{}){
 const plan=makePlan(payload),done=[];
 for(const task of plan.tasks){done.push(runTask(plan,task));progress(done.length,plan.total);}
 return assembleResult(plan,done);
}

// Separate experimental entry point. The legacy E1 methods, schema, planner
// and trust_model validation remain unchanged. No T3 fallback to T1.
export function simulateT3Run(rawConfig={},scenario="collusion",runIndex=0,scenarioIndex=0,options={}){
 const c=validateConfig({...rawConfig,trust_model:"T1",paired_exogenous_events:true});
 if(c.n_sybil_agents!==0)throw Error("T3 integration: dynamic identity enrollment not implemented");
 if(!Number.isSafeInteger(options.badBound)||options.badBound<0||options.badBound>=c.n_agents/2)throw Error("T3 integration: explicit proposal fault bound required");
 const stress=options.evidenceStress??null;
 if(stress!==null&&(!c.network_enabled||Object.getPrototypeOf(stress)!==Object.prototype||Object.keys(stress).some(k=>!["sharedLoss","observerLoss"].includes(k))||![stress.sharedLoss,stress.observerLoss].every(x=>Number.isFinite(x)&&x>=0&&x<=1)))throw Error("invalid additional evidence loss stress");
 const n=c.n_agents,r=createRng(c.seed,scenarioIndex,runIndex),bad=Array(n).fill(false),sybil=Array(n).fill(false);
 r.choice(all(n),c.n_byzantine).forEach(i=>bad[i]=true);
 const a=buildAdjacency(c,r,bad),groups=Array(n).fill(0);
 r.choice(all(n),clamp(Math.round(n*c.partition_fraction),1,n-1)).forEach(i=>groups[i]=1);
 const localSize=options.localRosterSize,localMode=options.localRosterMode??"local",bankSize=options.rosterBankSize;
 const dynamic=options.dynamicTopology??false,freshTopology=options.freshTopology??false;
 if(typeof freshTopology!=="boolean"||freshTopology&&!dynamic)throw Error("fresh topology requires dynamic mode");
 if(options.policy?.contextAdaptiveRoster!==undefined&&(localSize!==undefined||bankSize!==undefined))throw Error("adaptive roster is a separate research arm");
 if(typeof dynamic!=="boolean"||dynamic&&(!c.network_enabled||!c.partition_enabled))throw Error("dynamic topology requires network partition");
 if(bankSize!==undefined&&(!dynamic||localSize!==undefined||options.policy?.contextStatistic!=="sparseMean"||options.policy?.contextObserverRoster!==undefined))throw Error("bank requires dynamic topology and sparse mode");
 const agents=all(n).map(i=>"a"+i),alternate=Array(n).fill(0),novel=Array(n).fill(0);
 if(dynamic){
   const count=groups.filter(Boolean).length,samePartition=(a,b)=>a.every((x,i)=>x===b[i])||a.every((x,i)=>x!==b[i]);
   const chooseDistinct=(out,prior,stage)=>{const rng=createRng(c.seed,runIndex,stage);for(let attempt=0;attempt<128;attempt++){out.fill(0);rng.choice(all(n),count).forEach(i=>out[i]=1);if(prior.every(p=>!samePartition(p,out)))return;}throw Error("distinct dynamic partition library unavailable");};
   chooseDistinct(alternate,[groups],7901);chooseDistinct(novel,[groups,alternate],7902);
 }
 const topologyRng=dynamic?createRng(c.seed,runIndex,7903):null;
 const bank=bankSize===undefined?null:[{id:"global",groups:n-1,roster:Object.fromEntries(agents.map(a=>[a,agents.filter(b=>b!==a)]))},...([groups,alternate].map((d,i)=>({id:"hybrid"+i,groups:bankSize,roster:plannedRosterT3(agents,d,bankSize,options.groupBadBound??options.badBound,"hybrid")})))];
 let regime=0,freshDomains=null;const topologyHistory=[];
 if(options.localRosterMode!==undefined&&localSize===undefined)throw Error("roster mode requires roster size");
 if(localSize!==undefined&&(!c.network_enabled||!c.partition_enabled||options.policy?.contextStatistic!=="sparseMean"||options.policy?.contextObserverRoster!==undefined))throw Error("planned local roster requires declared partition and sparse mode");
 const effectivePolicy=localSize===undefined?options.policy:{...options.policy,contextExpectedGroups:localSize,contextObserverRoster:plannedRosterT3(all(n).map(i=>"a"+i),groups,localSize,options.groupBadBound??options.badBound,localMode)};
 const controller=createT3SimulationController({n,horizon:c.n_steps,badBound:options.badBound,groupBadBound:options.groupBadBound,
   model:options.model,policy:effectivePolicy,rosterBank:bank,advisory:options.advisory??false,aggregation:{radius:c.clip_radius,minWeight:c.minimum_weight||Number.EPSILON,min:c.safe_action_min,max:c.safe_action_max,partialK:c.trim_each_side,...options.aggregation}});
 const contextSchedule=validateT3ContextSchedule(options.contextSchedule,c.n_steps,options.policy?.detectorMode==="contextual"?({...(options.policy.contextProfiles??{nominal:.92,degraded:.25}),...options.policy.contextProfileSets}):null);
 const running=Array(n).fill(true),queue=[],lastValues=Array(n).fill(NaN),lastSteps=Array(n).fill(-1e9),trajectory=[];
 const firstQuarantine=Array(n).fill(null),firstAttack=all(c.n_steps).find(t=>activeAttack(t,scenario,c));
 const startWall=performance.now();
 for(let t=0;t<c.n_steps;t++){
   const partition=Boolean(c.network_enabled&&c.partition_enabled&&t+1>=c.partition_start_step&&t+1<=c.partition_end_step);
   if(dynamic&&partition&&(t+1-c.partition_start_step)%20===0){
     if(freshTopology){freshDomains=Array(n).fill(0);topologyRng.choice(all(n),groups.filter(Boolean).length).forEach(i=>freshDomains[i]=1);regime=topologyHistory.length;topologyHistory.push({tick:t+1,domains:[...freshDomains]});}
     else regime=topologyRng.integer(0,2);
   }
   const {comps,labels}=components(a,running,dynamic&&partition?(freshTopology?freshDomains:[groups,alternate,novel][regime]):groups,partition);
   const proposed=samples(t,scenario,c,bad,sybil,exogenousEventRng(c.seed,runIndex,"proposal",t));
   const tx=transport(t,proposed,running,comps,queue,lastValues,lastSteps,c,r,runIndex);
   const phase=t3ContextAt(contextSchedule,t+1);
   const evidenceConfig=phase?{...c,honest_quality:phase.honestQuality,byzantine_quality:phase.byzantineQuality}:c;
   const evidence=observations(t,scenario,evidenceConfig,bad,running,labels,r,tx.budget,runIndex);
   // Extra evidence-only stress, same keyed draws across arms; proposals unchanged.
   const stressRng=stress?createRng(c.seed,runIndex,6606,t):null,sharedOutage=stress?stressRng.random()<stress.sharedLoss:false;
   if(stress){for(let j=0;j<n;j++){const drop=stressRng.random()<stress.observerLoss&&j%2===0;if(sharedOutage||drop)evidence.matrix[j].fill(NaN);}}
   const step=controller.advance({values:tx.values,available:tx.available,evidence:evidence.matrix,contextProfile:phase?.profile??null});
   const m4=aggregateProposals(tx.values,step.scores,step.admitted,c).proposed_robust;
   // Truth labels are used exclusively below for offline measurement.
   for(let i=0;i<n;i++)if(step.post[i].status==="QUARANTINED"&&firstQuarantine[i]===null)firstQuarantine[i]=t+1;
   trajectory.push({step:t+1,truth:c.desired_action,attack_active:Number(activeAttack(t,scenario,c)),
     proposed_robust:m4,m5_full:step.full.value,m5_partial:step.partial.value,
     ...(options.advisory?{advisory:step.advisory}:{}),m5_full_reason:step.full.reason??null,m5_partial_reason:step.partial.reason??null,
     delivered_available_agents:tx.available.filter(Boolean).length,admitted:step.admitted.filter(Boolean).length,
     honest_admitted:step.admitted.filter((v,i)=>v&&!bad[i]).length,byzantine_admitted:step.admitted.filter((v,i)=>v&&bad[i]).length,
     honest_quarantined:step.post.filter((v,i)=>v.status==="QUARANTINED"&&!bad[i]).length,
     byzantine_quarantined:step.post.filter((v,i)=>v.status==="QUARANTINED"&&bad[i]).length,
     ...(stress?{evidenceStress:{sharedOutage}}:{}),...(dynamic?{topologyRegime:partition?regime:null}:{}),...(controller.adaptivePassport?{adaptiveRoster:{replacements:step.post.reduce((s,x)=>s+x.adaptiveRoster.replacements,0),selected:step.post.map(x=>x.adaptiveRoster.selected),sizeMean:step.post.reduce((s,x)=>s+x.adaptiveRoster.size,0)/n,telemetryObserved:step.post.reduce((s,x)=>s+x.adaptiveRoster.telemetryObserved,0),selectedObserved:step.post.reduce((s,x)=>s+x.groups,0),waitingRestart:step.post.filter(x=>x.qualificationWaitingRestart).length,exhausted:step.post.filter(x=>x.qualificationExhausted).length,suspended:step.post.filter(x=>x.qualificationSuspended).length,episode2Plus:step.post.filter(x=>x.qualificationEpisode>=2).length}}:{}),...(step.bankDiagnostics?{rosterBank:step.bankDiagnostics}:{}),
     ...(step.post[0]?.availability?{availability:{meanDelivery:mean(step.post.map(x=>x.availability.deliveryFraction)),noQuorum:step.post.filter(x=>!x.availability.quorum).length,persistentQuorumLoss:step.post.filter(x=>x.availability.persistentQuorumLoss).length,noContext:step.post.filter(x=>!x.availability.contextVerified).length}}:{}),
     ...(phase?{contextProfile:phase.profile,contextGeneratorQuality:phase.honestQuality,contextDiagnostics:step.contextDiagnostics??null}:{}),
     ...(options.detail||options.detailTick===t+1?{post:step.post}:{} )});
 }
 const attackStep=firstAttack===undefined?null:firstAttack+1;
 const detected=firstQuarantine.filter((v,i)=>bad[i]&&v!==null&&attackStep!==null&&v>=attackStep);
 const rows=["proposed_robust","m5_full","m5_partial"].map(method=>{
   const accepted=trajectory.filter(x=>good(x[method])),correct=accepted.filter(x=>Math.abs(x[method]-x.truth)<=c.correctness_tolerance),attack=trajectory.filter(x=>x.attack_active);
   return {scenario,run:runIndex,method,trust_model:"T3",decision_coverage:accepted.length/c.n_steps,probability_correct:correct.length/c.n_steps,
     accuracy_accepted:accepted.length?correct.length/accepted.length:null,rmse_to_truth:accepted.length?Math.sqrt(mean(accepted.map(x=>(x[method]-x.truth)**2))):null,
     attack_coverage:attack.length?attack.filter(x=>good(x[method])).length/attack.length:null,
     attack_correct:attack.length?attack.filter(x=>good(x[method])&&Math.abs(x[method]-x.truth)<=c.correctness_tolerance).length/attack.length:null,
     detection_rate:attackStep!==null&&c.n_byzantine?detected.length/c.n_byzantine:null,mean_detection_delay_steps:detected.length?mean(detected.map(v=>v-attackStep)):null,
     false_honest_count:firstQuarantine.filter((v,i)=>!bad[i]&&v!==null).length,premature_byzantine_isolations:firstQuarantine.filter((v,i)=>bad[i]&&v!==null&&(attackStep===null||v<attackStep)).length,
     honest_admission_fraction:mean(trajectory.map(x=>x.honest_admitted/(n-c.n_byzantine))),simulation_wall_ms:performance.now()-startWall};
 });
 return {rows,trajectory,...(options.advisory?{advisorySummary:{scope:"operator-only, never included in qualified coverage",offered:trajectory.filter(x=>x.advisory?.available).length,correctOffline:trajectory.filter(x=>x.advisory?.available&&Math.abs(x.advisory.value-x.truth)<=c.correctness_tolerance).length,unavailable:trajectory.filter(x=>x.advisory!==null&&!x.advisory?.available).length,operationalAuthorization:false}}:{}),passport:{version:controller.adaptivePassport?.version==="t3-adaptive-roster-0.16.0"?"t3-e1-adaptive-0.16.0":controller.adaptivePassport?"t3-e1-adaptive-0.15.0":bank?"t3-e1-bank-0.14.0":T3_INTEGRATION_VERSION,seed:c.seed,runIndex,scenario,decision_timing:"pre_evidence",quarantine_scope:"decision_only",evidence:"synthetic_scalar; one group per registered identity",rng:"keyed-exogenous-v1",faultBound:options.badBound,groupFaultBound:controller.policy.badBound,actualFaultCountOffline:c.n_byzantine,qualification:controller.qualification,model:controller.model,policy:controller.policy,statistical_claim:"conditional; not calibrated for synthetic adversarial process",legacySchema:false,...(options.advisory?{advisory:{scope:"operator-only fallback, prior quarantine/recovery excluded, full trim; no autonomous action",operationalAuthorization:false}}:{}),...(stress?{evidenceStress:{...stress,scope:"additional evidence-only common-tick and observer-correlated loss; proposals unchanged"}}:{}),...(dynamic?{dynamicTopology:{version:"switching-domains-v1",block:20,scope:"three balanced synthetic partitions; timing not supplied to policy; third distinct partition not used to construct bank",domains:[groups,alternate,novel]}}:{}),...(bank?{rosterBank:controller.bankPassport}:{}),...(controller.adaptivePassport?{adaptiveRoster:controller.adaptivePassport}:{}),...(freshTopology?{freshTopology:{scope:"new random balanced partition each block; no current partition given to selector",history:topologyHistory}}:{}),...(localSize!==undefined?{localRoster:{size:localSize,mode:localMode,scope:"synthetic predeclared partition domains; fixed throughout run; no fault labels used for selection",domains:[...groups]}}:{}),...(controller.contextConfig?{contextDetector:{statistic:controller.policy.contextStatistic??"median",profiles:controller.contextConfig.profiles,expectedGroups:controller.policy.contextExpectedGroups??null,...(controller.policy.contextStatistic==="sparseMean"?{missingness:"upper completion for detection, lower median for admission; fixed distinct roster and conditional null required"}:{})}}:{}),...(contextSchedule?{contextSchedule,contextScope:"exogenous synthetic generator; profile conditional bound not established"}:{})}};
}

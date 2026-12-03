import {TRUST_METHOD_IDS as METHODS} from "./trustMethods.js";
import {traceMetric} from "./trustTraceDiagnostics.js";
import {operatorAblation} from "./trustScientific.js";
import {absoluteTail,pairedRows,tickAnalytics,empiricalDistributions,convergenceRows,E1_GROUP_FIELDS} from "./e1MonteCarloPanelData.js";
import {summarizeSample} from "./e1MonteCarlo.js";
import {planE1PairedRMSE} from "./monteCarloPlanning.js";
export const E1_P2_SCHEMA=1;
const finite=Number.isFinite,avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const near=(a,b)=>a===b||finite(a)&&finite(b)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));
const check=(v,k)=>{if(!v)throw Error("E1 P2: "+k);};
const projected=(v,c)=>Math.min(c.safe_action_max,Math.max(c.safe_action_min,v));
const key=(model,iso,attack)=>model+"_"+(iso?"on":"off")+"_"+(attack?"attack":"clean");
export const E1_ARMS=Object.freeze(["T1","T2"].flatMap(model=>[false,true].flatMap(isolation=>[false,true].map(attack=>Object.freeze({id:key(model,isolation,attack),model,isolation,attack})))));
export const E1_OPERATOR_ARMS=Object.freeze([false,true].flatMap(clip=>[false,true].flatMap(trim=>[false,true].map(weight=>Object.freeze({id:"C"+Number(clip)+"T"+Number(trim)+"W"+Number(weight),clip,trim,weight,projection:true})))));
export const E1_FULL_OPERATOR="C1T1W1";
export const E1_MAX_CAMPAIGN_TICKS=1000000;
export const E1_MAX_CAMPAIGN_PAIR_TICKS=1000000000;
export function validateCampaignProtocol(c,scenario,raw){
 check(raw&&typeof raw==="object"&&!Array.isArray(raw),"protocol required");
 const {pilotRuns,confirmRuns,confirmSeed,margin,minCoverage,hypothesis,declaredFresh}=raw;
 check(Number.isInteger(pilotRuns)&&pilotRuns>=2&&pilotRuns<=1000,"pilot R: 2..1000");
 check(Number.isInteger(confirmRuns)&&confirmRuns>=2&&confirmRuns<=10000,"confirmation R: 2..10000");
 check(Number.isInteger(confirmSeed)&&confirmSeed>=-2147483648&&confirmSeed<=2147483647&&confirmSeed!==c.seed,"confirmation seed must differ from pilot seed");
 check(finite(margin)&&margin>0,"positive practical margin required");
 check(finite(minCoverage)&&minCoverage>=0&&minCoverage<=1,"minimum coverage must be in [0,1]");
 check(["superiority","equivalence"].includes(hypothesis),"select one primary hypothesis");
 check(typeof declaredFresh==="boolean","fresh seed attestation must be boolean");
 const limits={};
 for(const [k,max] of [["minTPR",1],["maxFPR",1],["maxES95",Infinity]]){
  const v=raw[k]??null;check(v===null||finite(v)&&v>=0&&v<=max,"invalid "+k);limits[k]=v;
 }
 const primaryArm=key(c.trust_model,c.isolation_enabled,true);
 const tasks=pilotRuns+E1_ARMS.length*confirmRuns,ticks=tasks*c.n_steps,n=c.n_agents+c.n_sybil_agents;
 check(ticks<=E1_MAX_CAMPAIGN_TICKS&&ticks*n*n<=E1_MAX_CAMPAIGN_PAIR_TICKS,"campaign budget exceeded; reduce R, T or N (no silent truncation)");
 return {schemaVersion:E1_P2_SCHEMA,scenario,pilotSeed:c.seed,pilotRuns,confirmSeed,confirmRuns,margin,minCoverage,hypothesis,declaredFresh,...limits,primaryArm,taskCount:tasks,stepCount:ticks,alpha:.05,minimumInferencePairs:30,
  scope:"fixed-size prospective protocol; distinct PRNG seeds, independence assumed; user attestation not external preregistration"};
}
export function makeCampaignPlan(c,scenario,raw){
 const protocol=validateCampaignProtocol(c,scenario,raw),primary=E1_ARMS.find(a=>a.id===protocol.primaryArm);
 const tasks=[];
 const add=(stage,arm,count,seed)=>{
  for(let run=0;run<count;run++){
   const settings={...c,seed,trust_model:arm.model,isolation_enabled:arm.isolation,paired_exogenous_events:true};
   // A clean matched control retains latent identities, topology, activation and
   // all exogenous addresses, but disables both malicious proposals and testimony.
   const armScenario=arm.attack?scenario:"dynamic";
   if(!arm.attack)settings.attack_schedule=[{start:1,intensity:0,profile:"constant"}];
   tasks.push({index:tasks.length,c:settings,run,scenario:armScenario,stage,arm});
  }
 };
 add("pilot",primary,protocol.pilotRuns,protocol.pilotSeed);
 for(const arm of E1_ARMS)add("confirm",arm,protocol.confirmRuns,protocol.confirmSeed);
 return {action:"e1_campaign",c,scenario,protocol,tasks,total:tasks.length,arms:E1_ARMS};
}
export function operatorTick(audit,robustness,decisions,c){
 const points=audit.points||[];
 const variants=Object.fromEntries(E1_OPERATOR_ARMS.map(a=>[a.id,operatorAblation(points,c,a)]));
 check(near(variants[E1_FULL_OPERATOR],decisions.proposed_robust),"full operator parity");
 check(near(variants.C1T1W0,decisions.trimmed_unweighted),"unweighted operator parity");
 check(near(audit.m3,decisions.trimmed_unweighted)&&near(audit.m4,decisions.proposed_robust),"aggregation parity");
 const h=points.filter(p=>!p.byzantine),clipped=h.map(p=>p.clipped),raw=h.map(p=>p.raw);
 const lo=clipped.length?Math.min(...clipped):null,hi=clipped.length?Math.max(...clipped):null;
 const rawLo=raw.length?Math.min(...raw):null,rawHi=raw.length?Math.max(...raw):null;
 const n=points.length,f=n-h.length,k=n?Math.min(c.trim_each_side,Math.floor((n-1)/2)):null;
 check(n===robustness.available_count&&f===robustness.byzantine_available&&k===robustness.effective_trim_each_side,"actual trim counts");
 const premise=n? n>2*f&&k>=f&&n>2*k:null;
 check(premise===robustness.conditional_trim_guarantee,"premise parity");
 const inside=(x,a,b)=>finite(x)&&finite(a)&&finite(b)&&x>=a-1e-10*Math.max(1,Math.abs(a))&&x<=b+1e-10*Math.max(1,Math.abs(b));
 const weightsValid=points.every(p=>finite(p.weight)&&p.weight>=0);
 const checked=premise===true&&weightsValid;
 const bounded=checked?[audit.m3_before_projection,audit.m4_before_projection].every(v=>inside(v,lo,hi)&&inside(v,rawLo,rawHi))&&[decisions.trimmed_unweighted,decisions.proposed_robust].every(v=>inside(v,projected(lo,c),projected(hi,c))):null;
 return {variants,theorem:{n,f,k,premise,weights_valid:weightsValid,checked,bounded,lo,hi,raw_lo:rawLo,raw_hi:rawHi,m3:audit.m3_before_projection,m4:audit.m4_before_projection}};
}
// Compact per-task evidence; do not retain all matrices or individual proposals.
export function campaignTask(value,task){
 const c=task.c,path=value.trajectory,records=value.detection?.records||[];
 check(path.length===c.n_steps&&value.detection&&Array.isArray(value.detection.records),"missing campaign trace");
 const fields=["step","truth","attack_intensity",...METHODS,...E1_OPERATOR_ARMS.map(a=>a.id),"n","f","k","premise","weights_valid","checked","bounded","lo","hi","raw_lo","raw_hi","m3","m4"];
 const columns=Object.fromEntries(fields.map(k=>[k,[]]));
 for(const s of path){check(s.science,"missing operator audit");for(const k of fields){const v=Object.hasOwn(s,k)?s[k]:Object.hasOwn(s.science.variants,k)?s.science.variants[k]:s.science.theorem[k];columns[k].push(typeof v==="boolean"||finite(v)?v:null);}}
 const rows=value.rows.map(r=>({...r,stage:task.stage,arm:task.arm.id,task_index:task.index}));
 const detection={...value.detection,records};
 return {index:task.index,stage:task.stage,arm:task.arm.id,run:task.run,rows,fields,columns,detection};
}
const metricMap={rmse:"rmse_to_truth",mae:"mae_to_truth",bias:"bias",probability_correct:"probability_correct",decision_coverage:"decision_coverage",abstention_probability:"abstention_probability",accuracy_accepted:"accuracy_accepted"};
function archiveTrace(task){
 return task.columns.step.map((_,i)=>Object.fromEntries(task.fields.map(k=>[k,task.columns[k][i]])));
}
function auditCampaignTask(task,plan){
 const expected=plan.tasks[task.index];check(expected&&expected.run===task.run&&expected.stage===task.stage&&expected.arm.id===task.arm,"invalid task identity");
 const c=expected.c;
 check(task.fields.every(k=>Array.isArray(task.columns[k])&&task.columns[k].length===c.n_steps),"invalid archive columns");
 const trace=archiveTrace(task);check(trace.every((s,i)=>s.step===i+1&&s.truth===c.desired_action),"invalid tick/truth");
 if(!expected.arm.attack)check(trace.every(s=>s.attack_intensity===0),"clean control contains attack");
 check(task.rows.length===METHODS.length&&new Set(task.rows.map(r=>r.method)).size===METHODS.length,"method rows");
 for(const method of METHODS){
  const r=task.rows.find(v=>v.method===method),m=traceMetric(trace,method,c.correctness_tolerance);
  check(r&&r.run===task.run&&r.arm===task.arm&&r.stage===task.stage,"row identity");
  for(const [k,v] of Object.entries(metricMap))check(near(m[k],r[v]),"raw/metric parity "+method+"/"+v);
  check(near(m.decision_coverage-m.probability_correct,r.probability_incorrect),"wrong rate");
  const tail=absoluteTail(trace.filter(s=>finite(s[method])).map(s=>Math.abs(s[method]-s.truth)));
  for(const k of Object.keys(tail))check(near(tail[k],r[k]),"raw/tail parity "+k);
 }
 const records=task.detection.records,eligible=records.filter(r=>r.attack_opportunity_step!==null),detected=eligible.filter(r=>r.detected);
 check(new Set(records.map(r=>r.agent)).size===records.length,"duplicate survival identity");
 check(eligible.length===task.detection.attack_eligible_count&&detected.length===task.detection.detected_count&&eligible.length-detected.length===task.detection.right_censored_count,"survival count parity");
 for(const r of eligible)check(Number.isInteger(r.observation_steps)&&r.observation_steps>=0&&r.right_censored===!r.detected&&(!r.detected?r.delay_steps===null:Number.isInteger(r.delay_steps)&&r.delay_steps>=0&&r.delay_steps<=r.observation_steps),"survival duration");
 for(const r of task.rows)check(near(r.detection_rate,eligible.length?detected.length/eligible.length:null)&&r.detected_count===detected.length&&r.right_censored_count===eligible.length-detected.length,"isolation row parity");
 let checked=0,violations=0,missing=0,unavailable=0;const witnesses=[];
 for(const s of trace){
  check(near(s[E1_FULL_OPERATOR],s.proposed_robust)&&near(s.C1T1W0,s.trimmed_unweighted),"operator export parity");
  const premise=s.n===0?null:s.n>2*s.f&&s.k>=s.f&&s.n>2*s.k;
  check(s.premise===premise&&s.checked===(premise===true&&s.weights_valid),"theorem premise parity");
  if(s.checked){
   checked++;const inside=(v,a,b)=>finite(v)&&finite(a)&&finite(b)&&v>=a-1e-10*Math.max(1,Math.abs(a))&&v<=b+1e-10*Math.max(1,Math.abs(b));
   const bounded=[s.m3,s.m4].every(v=>inside(v,s.lo,s.hi)&&inside(v,s.raw_lo,s.raw_hi))&&[s.trimmed_unweighted,s.proposed_robust].every(v=>inside(v,projected(s.lo,c),projected(s.hi,c)));
   check(s.bounded===bounded,"theorem verdict parity");
   if(!bounded){violations++;if(witnesses.length<20)witnesses.push({run:task.run,arm:task.arm,step:s.step,n:s.n,f:s.f,k:s.k,lo:s.lo,hi:s.hi,m3:s.m3,m4:s.m4});}
  }else if(premise===null)unavailable++;else missing++;
 }
 const operators=E1_OPERATOR_ARMS.map(a=>{const r=traceMetric(trace,a.id,c.correctness_tolerance);return {...a,rmse:r.rmse,coverage:r.decision_coverage,correct:r.probability_correct};});
 return {task,operators,theorem:{checked,violations,missing,unavailable,witnesses}};
}
// Pooled KM is descriptive: agents within one run are clustered. Event and
// censoring at the same duration use the risk set before both leave.
export function kaplanMeier(records){
 const eligible=records.filter(r=>r.attack_opportunity_step!==null),times=new Map();
 for(const r of eligible){const t=r.detected?r.delay_steps:r.observation_steps;check(Number.isInteger(t)&&t>=0,"invalid KM time");const v=times.get(t)||{events:0,censored:0};v[r.detected?"events":"censored"]++;times.set(t,v);}
 let risk=eligible.length,survival=1,median=null;const curve=[];
 for(const [time,v] of [...times].sort((a,b)=>a[0]-b[0])){
  check(v.events+v.censored<=risk,"KM risk set");
  survival*=1-v.events/risk;curve.push({time,at_risk:risk,events:v.events,censored:v.censored,survival});
  if(median===null&&survival<=.5)median=time;
  risk-=v.events+v.censored;
 }
 return {n:eligible.length,events:eligible.filter(r=>r.detected).length,censored:eligible.filter(r=>!r.detected).length,median,curve,scope:"pooled descriptive KM; no independent-agent CI"};
}
function survivalSummary(tasks){
 const records=tasks.flatMap(t=>t.detection.records.map(r=>({...r,run:t.run}))),km=kaplanMeier(records),eligible=records.filter(r=>r.attack_opportunity_step!==null);
 const horizon=eligible.length?eligible.reduce((m,r)=>Math.min(m,r.observation_steps),Infinity):null;
 // At the minimum common follow-up, all eligible agents have complete endpoint
 // information. Independent observations are runs, not agents.
 const rates=horizon===null?[]:tasks.map(t=>{const e=t.detection.records.filter(r=>r.attack_opportunity_step!==null);return e.length?e.filter(r=>r.detected&&r.delay_steps<=horizon).length/e.length:null;});
 return {...km,common_horizon:horizon,detected_by_horizon:summarizeSample(rates),records};
}
const summaryKeys=["rmse_to_truth","mae_to_truth","bias","probability_correct","probability_incorrect","decision_coverage","abstention_probability","accuracy_accepted","p95_abs_error","es95_abs_error","max_abs_error","tail_accepted_n","detection_rate","false_honest_rate","premature_byzantine_isolations","preserved_functionality","right_censored_count","mean_detection_delay_steps"];
function summarizeArm(tasks){
 const rows=tasks.flatMap(t=>t.rows);
 return METHODS.map(method=>({method,metrics:Object.fromEntries(summaryKeys.map(k=>[k,summarizeSample(rows.filter(r=>r.method===method).map(r=>r[k]))]))}));
}
function pairContrast(a,b,method,metric){
 const byRun=new Map(b.flatMap(t=>t.rows.filter(r=>r.method===method).map(r=>[r.run,r[metric]])));
 const values=a.flatMap(t=>t.rows.filter(r=>r.method===method).map(r=>({run:r.run,a:r[metric],b:byRun.get(r.run)}))).filter(r=>finite(r.a)&&finite(r.b)).map(r=>({run:r.run,difference:r.a-r.b}));
 return {...summarizeSample(values.map(v=>v.difference)),pairs:values,scope:"A−B; descriptive run-level normal CI, no multiplicity correction"};
}
export function primaryDecision(values,coverage,protocol,complete){
 const s=summarizeSample(values),n=s.n,se=n>1?s.std/Math.sqrt(n):null;
 const available=complete&&protocol.declaredFresh&&n===protocol.confirmRuns&&n>=protocol.minimumInferencePairs&&finite(se)&&se>0&&coverage.length===protocol.confirmRuns&&coverage.every(v=>finite(v)&&v>=protocol.minCoverage);
 const lo=finite(se)?s.mean-1.6448536269514722*se:null,hi=finite(se)?s.mean+1.6448536269514722*se:null;
 const superiority=available?lo>protocol.margin:null,equivalence=available?lo> -protocol.margin&&hi<protocol.margin:null;
 const status=!available?"inconclusive":(protocol.hypothesis==="superiority"?superiority:equivalence)?"criterion_met":"criterion_not_met";
 return {...s,lower_one_sided95:lo,ci90_low:lo,ci90_high:hi,margin:protocol.margin,primary_hypothesis:protocol.hypothesis,status,
  exploratory_superiority:superiority,exploratory_equivalence:equivalence,min_observed_coverage:coverage.length?coverage.reduce((a,b)=>Math.min(a,b),Infinity):null,
  method:"asymptotic paired normal; superiority lower one-sided 95% > margin; equivalence TOST 90% CI inside ±margin",
  gate:{complete,distinct_seed:protocol.pilotSeed!==protocol.confirmSeed,declared_fresh:protocol.declaredFresh,all_pairs:n===protocol.confirmRuns,minimum_n:n>=protocol.minimumInferencePairs,nondegenerate:finite(se)&&se>0,coverage:coverage.length===protocol.confirmRuns&&coverage.every(v=>finite(v)&&v>=protocol.minCoverage)}};
}
function theoremTotal(audits){
 return {checked:audits.reduce((s,a)=>s+a.theorem.checked,0),violations:audits.reduce((s,a)=>s+a.theorem.violations,0),missing:audits.reduce((s,a)=>s+a.theorem.missing,0),unavailable:audits.reduce((s,a)=>s+a.theorem.unavailable,0),witnesses:audits.flatMap(a=>a.theorem.witnesses).slice(0,100),scope:"all observed ticks; clipped and raw honest interval before projection, projected endpoints afterward; not global stability"};
}
export function assembleCampaign(plan,completed){
 const protocol=plan.protocol,seen=new Set(),audits=completed.map(t=>{check(!seen.has(t.index),"duplicate campaign task");seen.add(t.index);return auditCampaignTask(t,plan);});
 const partial=completed.length!==plan.total,pilot=completed.filter(t=>t.stage==="pilot"),confirmation=completed.filter(t=>t.stage==="confirm");
 const armData=Object.fromEntries(E1_ARMS.map(a=>[a.id,confirmation.filter(t=>t.arm===a.id)]));
 const primary=armData[protocol.primaryArm],pilotRows=pairedRows(pilot.flatMap(t=>t.rows)),confirmRows=pairedRows(primary.flatMap(t=>t.rows));
 const coverage=primary.map(t=>Math.min(...t.rows.filter(r=>["trimmed_unweighted","proposed_robust"].includes(r.method)).map(r=>r.decision_coverage)));
 const primaryResult=primaryDecision(confirmRows.map(r=>r.delta),coverage,protocol,!partial);
 const pilotSD=summarizeSample(pilotRows.map(r=>r.delta)).std;
 const planning=finite(pilotSD)&&pilotSD>0?planE1PairedRMSE({pilotSD,targetHalfWidth:protocol.margin/2,minimumEffect:protocol.margin}):null;
 const arms=E1_ARMS.map(a=>({ ...a,completed:armData[a.id].length,requested:protocol.confirmRuns,summary:summarizeArm(armData[a.id]),survival:survivalSummary(armData[a.id]),theorem:theoremTotal(audits.filter(t=>t.task.stage==="confirm"&&t.task.arm===a.id))}));
 const contrasts=[];
 const add=(kind,a,b)=>{for(const metric of ["rmse_to_truth","probability_correct","decision_coverage","es95_abs_error","false_honest_rate","preserved_functionality"])contrasts.push({kind,a,b,metric,method:"proposed_robust",...pairContrast(armData[a],armData[b],"proposed_robust",metric)});};
 for(const model of ["T1","T2"])for(const iso of [false,true])add("attack_minus_clean",key(model,iso,true),key(model,iso,false));
 for(const model of ["T1","T2"])for(const attack of [false,true])add("isolation_on_minus_off",key(model,true,attack),key(model,false,attack));
 for(const iso of [false,true])for(const attack of [false,true])add("T2_minus_T1",key("T2",iso,attack),key("T1",iso,attack));
 const operatorRuns=audits.filter(a=>a.task.stage==="confirm").flatMap(a=>a.operators.map(o=>({...o,arm:a.task.arm,run:a.task.run})));
 const operators=E1_ARMS.flatMap(a=>E1_OPERATOR_ARMS.map(o=>({arm:a.id,...o,metrics:Object.fromEntries(["rmse","coverage","correct"].map(k=>[k,summarizeSample(operatorRuns.filter(r=>r.arm===a.id&&r.id===o.id).map(r=>r[k]))]))})));
 const operatorContrasts=E1_ARMS.flatMap(a=>["clip","trim","weight"].map(factor=>{
  const byRun=new Map();
  for(const r of operatorRuns.filter(r=>r.arm===a.id)){const v=byRun.get(r.run)||[];v.push(r);byRun.set(r.run,v);}
  const differences=[...byRun].flatMap(([run,rs])=>{
   const ds=rs.filter(r=>r[factor]===false).map(r=>{const on=rs.find(s=>s[factor]===true&&["clip","trim","weight"].filter(k=>k!==factor).every(k=>s[k]===r[k]));return finite(r.rmse)&&finite(on?.rmse)?r.rmse-on.rmse:null;});
   return ds.length===4&&ds.every(finite)?[{run,delta:avg(ds)}]:[];
  });return {arm:a.id,factor,...summarizeSample(differences.map(r=>r.delta)),pairs:differences,scope:"mean of four paired off−on contrasts within run; positive reduces RMSE"};
 }));
 const theorem=theoremTotal(audits),primaryArm=arms.find(a=>a.id===protocol.primaryArm),primaryMetrics=primaryArm.summary.find(m=>m.method==="proposed_robust").metrics;
 // Engineering gates use conservative one-sided normal bounds, not only point
 // estimates. No bound from a zero-variance sample certifies population safety.
 const engineering=[["minTPR","detection_rate","min"],["maxFPR","false_honest_rate","max"],["maxES95","es95_abs_error","max"]].map(([limit,metric,direction])=>{
  const s=primaryMetrics[metric],bound=s.n>=30&&s.std>0?s.mean+(direction==="min"?-1:1)*1.6448536269514722*s.std/Math.sqrt(s.n):null,v=protocol[limit];
  return {limit,metric,threshold:v,mean:s.mean,n:s.n,bound,status:v===null?"not_declared":partial||s.n!==protocol.confirmRuns||bound===null?"inconclusive":(direction==="min"?bound>=v:bound<=v)?"criterion_met":"criterion_not_met"};
 });
 return {schemaVersion:E1_P2_SCHEMA,configuration:plan.c,scenario:plan.scenario,protocol,partial,completed_tasks:completed.length,requested_tasks:plan.total,
  pilot:{completed:pilot.length,requested:protocol.pilotRuns,paired_rmse:pilotRows,sd:pilotSD,planning,scope:"descriptive pilot; fixed confirmation R not changed by pilot"},primary:{...primaryResult,pairs:confirmRows},arms,contrasts,operators,operator_runs:operatorRuns,operator_contrasts:operatorContrasts,theorem,engineering,
  integrity:{valid:true,checked_tasks:audits.length,checked_ticks:completed.reduce((s,t)=>s+t.columns.step.length,0),complete:!partial,scope:"raw archive/metrics/operators/survival/theorem parity; browser render separately tested"},
  scientific_status:partial?"partial":theorem.violations?"counterexample":primaryResult.status,
  raw_tasks:completed,limitations:["Synthetic model; not real-system validation","T2 admission remains configured in both isolation arms","Clean control retains latent and Sybil identities; no active malicious testimony/proposals","All secondary contrasts descriptive; no causal claims beyond simulated interventions","Pooled KM descriptive; endpoint uncertainty is across runs","Full operator factorial holds projection fixed; independent controller policies require separate simulated arms","Separate seeds do not prove independence or external preregistration"]};
}
// Reconstruct P1 panel inputs from exported scalar archive and independently
// check run metrics and key chart values. This runs before result publication.
export function verifyPanelArchive(result){
 const a=result.analytical_panel,archive=a?.primary_archive,rows=result.runs||[],c=result.configuration;
 check(archive&&archive.runs.length===result.completed_runs,"P1 archive count");
 const paths=archive.runs.map(r=>{
  check(r.columns.step.length===c.n_steps&&archive.fields.every(k=>r.columns[k].length===c.n_steps),"P1 archive shape");
  return r.columns.step.map((step,i)=>({step,truth:r.columns.truth[i],attack_intensity:r.columns.attack_intensity[i],...Object.fromEntries(METHODS.map(m=>[m,r.columns[m][i]])),mc:Object.fromEntries(E1_GROUP_FIELDS.map(k=>[k,r.columns[k][i]]))}));
 });
 for(let i=0;i<paths.length;i++)for(const method of METHODS){
  const row=rows.find(r=>r.run===archive.runs[i].run&&r.method===method),m=traceMetric(paths[i],method,c.correctness_tolerance);
  check(row,"P1 archive run missing");
  for(const [k,v] of Object.entries(metricMap))check(near(m[k],row[v]),"P1 raw/metric "+v);
 }
 const compare=(x,y,k)=>{if(Array.isArray(x)){check(Array.isArray(y)&&x.length===y.length,"P1 array "+k);x.forEach((v,i)=>compare(v,y[i],k+"["+i+"]"));}else if(x&&typeof x==="object"){for(const key of Object.keys(x))compare(x[key],y?.[key],k+"."+key);}else check(near(x,y),"P1 data "+k);};
 compare(tickAnalytics(paths,c),a.ticks,"ticks");compare(empiricalDistributions(rows),a.distributions,"ECDF");compare(pairedRows(rows),a.paired_rmse,"pairs");compare(convergenceRows(rows),a.convergence,"prefix");
 for(const [i,t] of (result.trajectory_statistics||[]).entries())for(const m of METHODS){
  const v=paths.map(p=>p[i][m]).filter(finite);check(near(avg(v),t[m+"_mean"])&&v.length===t[m+"_available_runs"],"P1 trajectory mean/count");
 }
 for(const s of result.summary||[])for(const k of ["rmse_to_truth","mae_to_truth","probability_correct","decision_coverage","abstention_probability","accuracy_accepted","bias","p95_abs_error","es95_abs_error"]){
  const v=rows.filter(r=>r.method===s.method).map(r=>r[k]).filter(finite);
  check(near(avg(v),s[k+"_mean"])&&v.length===s[k+"_n"],"P1 summary "+k);
 }
 const primary=result.bootstrap_comparisons?.find(r=>r.primary);
 check(primary&&primary.n_pairs===a.paired_rmse.length&&near(primary.benefit_mean,avg(a.paired_rmse.map(r=>r.delta))),"P1 primary contrast parity");
 return {valid:true,checked_runs:paths.length,checked_ticks:paths.length*c.n_steps,scope:"archive-to-metric and chart-data parity; visual DOM checked separately"};
}

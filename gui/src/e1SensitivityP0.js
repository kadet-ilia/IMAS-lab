// E1 sensitivity P0: run-level estimands and scope-aware contrasts.
// True labels are used only for offline diagnostics, never for decisions.
import {TRUST_METHOD_IDS as METHODS} from "./trustMethods.js";
import {estimateFactorialContrasts} from "./factorialAudit.js";
import {holmAdjusted} from "./statistics2027.js";
export const SENSITIVITY_VERSION="e1-sensitivity-p0-1";
export const CONTROLLER="shared_controller", PAIR="m3_minus_m4";
export const AGGREGATOR_METRICS=["rmse_to_truth","mae_to_truth","bias","probability_correct","decision_coverage","attack_rmse","attack_coverage"];
export const CONTROLLER_METRICS=["detection_rate","false_honest_rate","mean_detection_delay_steps","preserved_functionality","trust_separation","trust_honest","trust_bad","trim_guarantee_rate","trim_effective_mean","trim_reduced_rate","right_censored_count"];
export const PAIR_METRICS=["rmse_to_truth","mae_to_truth","probability_correct","decision_coverage","attack_rmse","attack_coverage"];
const finite=Number.isFinite;
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const sample=(values,expected)=>{
 const a=values.filter(finite),n=a.length,m=avg(a);
 const sd=n>1?Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(n-1)):null;
 // Degenerate samples do not demonstrate zero population uncertainty.
 const half=sd>0?1.959963984540054*sd/Math.sqrt(n):null;
 return {mean:m,n,missing:expected-n,sd,ci95_low:half===null?null:m-half,ci95_high:half===null?null:m+half,
  status:!n?"undefined":n===1?"single_observation":sd===0?"constant_observed":"estimated"};
};
export function sensitivityRunDiagnostics(trajectory,c){
 const attack=trajectory.filter(x=>x.attack_active===1);
 const comparable=attack.filter(x=>finite(x.mc?.isolation_honest)&&finite(x.mc?.isolation_bad));
 const trim=trajectory.filter(x=>x.robustness?.available_count>0);
 const shared={
  trust_honest:avg(comparable.map(x=>x.mc.isolation_honest)),
  trust_bad:avg(comparable.map(x=>x.mc.isolation_bad)),
  trust_separation:avg(comparable.map(x=>x.mc.isolation_honest-x.mc.isolation_bad)),
  trust_comparable_ticks:comparable.length,
  trim_guarantee_rate:avg(trim.map(x=>Number(x.robustness.conditional_trim_guarantee))),
  trim_effective_mean:avg(trim.map(x=>x.robustness.effective_trim_each_side)),
  trim_reduced_rate:avg(trim.map(x=>Number(x.robustness.effective_trim_each_side<c.trim_each_side))),
  trim_evaluable_ticks:trim.length,
  no_available_ticks:trajectory.length-trim.length,
  attack_ticks:attack.length
 };
 const methods=Object.fromEntries(METHODS.map(m=>{
  const e=attack.filter(x=>finite(x[m])).map(x=>x[m]-c.desired_action);
  return [m,{attack_rmse:e.length?Math.sqrt(avg(e.map(x=>x*x))):null,attack_coverage:attack.length?e.length/attack.length:null}];
 }));
 return {shared,methods};
}
export function scopedSensitivityRows(rows,pointKey,networkEnabled){
 const groups=new Map();
 for(const x of rows){
  const key=JSON.stringify([x[pointKey],x.run]);
  if(!groups.has(key))groups.set(key,new Map());
  const g=groups.get(key);
  if(g.has(x.method))throw Error("E1 sensitivity: duplicate point/run/method");
  g.set(x.method,x);
 }
 const shared=[],pairs=[],aggregators=[];
 for(const g of groups.values()){
  if(METHODS.some(m=>!g.has(m)))throw Error("E1 sensitivity: incomplete method bundle");
  const a=g.get("trimmed_unweighted"),b=g.get("proposed_robust");
  const sharedKeys=[...CONTROLLER_METRICS,...(networkEnabled?["delivery_ratio"]:[]),"trust_comparable_ticks","trim_evaluable_ticks","no_available_ticks","attack_ticks","attack_eligible_count","detected_count"];
  const common={[pointKey]:a[pointKey],run:a.run,method:CONTROLLER};
  for(const k of sharedKeys){
   const v=a[k]??null;
   if([...g.values()].some(x=>(x[k]??null)!==v))throw Error("E1 sensitivity: inconsistent shared metric "+k);
   common[k]=v;
  }
  shared.push(common);
  const pair={[pointKey]:a[pointKey],run:a.run,method:PAIR};
  for(const k of PAIR_METRICS)pair[k]=finite(a[k])&&finite(b[k])?a[k]-b[k]:null;
  pairs.push(pair);
  for(const x of g.values())aggregators.push(x);
 }
 return {shared,pairs,aggregators};
}
export function sensitivityPointSummaries(rows,pointKey,points,metrics,method,expected){
 return points.flatMap(point=>{
  const group=rows.filter(x=>x[pointKey]===point&&x.method===method);
  if(!group.length)return [];
  const x={[pointKey]:point,method,runs:group.length,statistics:{}};
  for(const metric of metrics){
   const stats=sample(group.map(r=>r[metric]),expected);
   x[metric]=stats.mean;x.statistics[metric]=stats;
  }
  return [x];
 });
}
// Normal approximation, explicitly not an exact small-sample test.
function normalTwoSided(z){
 const x=Math.abs(z)/Math.SQRT2,t=1/(1+.3275911*x);
 return Math.max(0,Math.min(1,(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x)));
}
export function sensitivityContrasts(designs,scoped,networkEnabled,partial,expected){
 const controllerMetrics=[...CONTROLLER_METRICS,...(networkEnabled?["delivery_ratio"]:[])];
 const scopes=[...METHODS.map(method=>({method,rows:scoped.aggregators,metrics:AGGREGATOR_METRICS})),
 {method:CONTROLLER,rows:scoped.shared,metrics:controllerMetrics},{method:PAIR,rows:scoped.pairs,metrics:PAIR_METRICS}];
 const effects=[],interactions=[];
 for(const s of scopes){
  const r=estimateFactorialContrasts(designs,s.rows,s.metrics,s.method);
  for(const [target,source] of [[effects,r.effects],[interactions,r.interactions]])for(const e of source){
   const complete=e.estimable&&e.min_replicates_per_cell===expected;
   const se=e.standard_error;
   const testable=!partial&&complete&&finite(se)&&se>0;
   target.push({...e,method:s.method,status:!e.estimable?"undefined":!complete?"incomplete_replicates":se===0?"constant_within_cells":!finite(se)?"no_uncertainty":"estimated",
    ci95_low:se>0?e.ci95_low:null,ci95_high:se>0?e.ci95_high:null,
    pRaw:testable?normalTwoSided(e.effect/se):null,pHolm:null,holmReject05:null});
  }
 }
 const family=[...effects,...interactions],adjusted=holmAdjusted(family.map(e=>e.pRaw??1));
 family.forEach((e,i)=>{if(e.pRaw!==null){e.pHolm=adjusted[i];e.holmReject05=e.pHolm<=.05;}});
 return {effects,interactions, multipleTesting:{family:"all planned scope/metric main and pairwise contrasts",planned:family.length,tested:family.filter(e=>e.pRaw!==null).length,correction:"Holm-FWER-0.05",pMethod:"two-sided normal approximation; independent cells; exploratory, not exact",unadjustedCI:true}};
}
export function sensitivityPassport(c){
 return {version:SENSITIVITY_VERSION,trust_model:c.trust_model,
  trust_model_description:c.trust_model==="T2"?"Рекуррентное ядро статьи T2, синтетическое скалярное качество":"T1: дисконтированная Beta + регуляризованный EigenTrust",
  model_scope:"Не является проверкой полной ИМАС статьи",
  trust_separation:"Среднее по активным тактам атаки, где обе группы активны до обновления; post-evidence isolationScore. Null при отсутствии сопоставимых тактов.",
  delay:"Средняя задержка только выявленных; вместе с полнотой и right_censored_count.",
  trim:"Доля тактов с ненулевым числом допущенных предложений, где выполняются достаточные предпосылки до выходной проекции; не доказательство точности.",
  pair:"М3 − М4 для всех откликов; положительный RMSE/MAE — преимущество М4, положительная правильность/покрытие — преимущество М3. Только совместно определённые прогоны.",
  intervals:"Нормальная 95%-я аппроксимация, нескорректированная; нулевая выборочная дисперсия не доказывает нулевую неопределённость.",
  detection:"Общий контроллер, не результат отдельного агрегатора",
  delivery: c.network_enabled?"Доля доставленных сообщений":"Не применяется: транспорт отключён"};
}

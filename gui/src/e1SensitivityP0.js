// E1 sensitivity P0: run-level estimands and scope-aware contrasts.
// True labels are used only for offline diagnostics, never for decisions.
import {TRUST_METHOD_IDS as METHODS} from "./trustMethods.js";
import {estimateFactorialContrasts} from "./factorialAudit.js";
import {holmAdjusted} from "./statistics2027.js";
export const SENSITIVITY_VERSION="e1-sensitivity-p0-1";
export const CONTROLLER="shared_controller", PAIR="m3_minus_m4";
export const AGGREGATOR_METRICS=["rmse_to_truth","mae_to_truth","bias","probability_correct","decision_coverage","attack_rmse","attack_coverage"];
export const CONTROLLER_METRICS=["detection_rate","false_honest_rate","mean_detection_delay_steps","preserved_functionality","trust_separation","trust_honest","trust_bad","trim_guarantee_rate","trim_effective_mean","trim_reduced_rate","right_censored_count","trust_comparable_ticks","trim_evaluable_ticks","no_available_ticks"];
export const PAIR_METRICS=["rmse_to_truth","mae_to_truth","probability_correct","decision_coverage","attack_rmse","attack_coverage"];
const finite=Number.isFinite;
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const sample=(values,expected)=>{
 const a=values.filter(finite),n=a.length,m=avg(a);
 const sd=n>1?(a.every(x=>x===a[0])?0:Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(n-1))):null;
 // Degenerate samples do not demonstrate zero population uncertainty.
 const half=sd>0?studentCritical95(n-1)*sd/Math.sqrt(n):null;
 return {mean:m,n,missing:expected-n,sd,df:sd>0?n-1:null,ci95_low:half===null?null:m-half,ci95_high:half===null?null:m+half,
  status:!n?"undefined":n===1?"single_observation":sd===0?"constant_observed":"estimated"};
};
export function sensitivityRunDiagnostics(trajectory,c){
 const attack=trajectory.filter(x=>x.attack_active===1);
 const comparable=attack.filter(x=>finite(x.mc?.isolation_honest)&&finite(x.mc?.isolation_bad));
 const trim=trajectory.filter(x=>x.robustness?.available_count>0);
 const sameAcceptance=trajectory.every(x=>finite(x.trimmed_unweighted)===finite(x.proposed_robust));
 if(!sameAcceptance)throw Error("E1 sensitivity: M3/M4 acceptance support differs");
 const shared={
  trust_honest:avg(comparable.map(x=>x.mc.isolation_honest)),
  trust_bad:avg(comparable.map(x=>x.mc.isolation_bad)),
  trust_separation:avg(comparable.map(x=>x.mc.isolation_honest-x.mc.isolation_bad)),
  trust_comparable_ticks:comparable.length,
  trim_guarantee_rate:avg(trim.map(x=>Number(x.robustness.conditional_trim_guarantee))),
  trim_effective_mean:avg(trim.map(x=>x.robustness.effective_trim_each_side)),
  trim_reduced_rate:avg(trim.map(x=>Number(x.robustness.effective_trim_each_side<c.trim_each_side))),
  trim_evaluable_ticks:trim.length,
  trim_pass_ticks:trim.filter(x=>x.robustness.conditional_trim_guarantee===true).length,
  trim_failure_ticks:trim.filter(x=>x.robustness.conditional_trim_guarantee!==true).length,
  trim_reduced_ticks:trim.filter(x=>x.robustness.effective_trim_each_side<c.trim_each_side).length,
  min_retained_count:trim.length?Math.min(...trim.map(x=>x.robustness.retained_count)):null,
  max_available_bad:trim.length?Math.max(...trim.map(x=>x.robustness.byzantine_available)):null,
  m3_m4_common_acceptance_ticks:trajectory.filter(x=>finite(x.trimmed_unweighted)&&finite(x.proposed_robust)).length,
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
  const sharedKeys=[...CONTROLLER_METRICS,...(networkEnabled?["delivery_ratio"]:[]),"attack_ticks","attack_eligible_count","detected_count","trim_pass_ticks","trim_failure_ticks","trim_reduced_ticks","min_retained_count","max_available_bad","m3_m4_common_acceptance_ticks"];
  const common={[pointKey]:a[pointKey],run:a.run,method:CONTROLLER};
  for(const k of sharedKeys){
   const v=a[k]??null;
   if([...g.values()].some(x=>(x[k]??null)!==v))throw Error("E1 sensitivity: inconsistent shared metric "+k);
   common[k]=v;
  }
  const histogram=a.trust_agent_histogram??null;
  if([...g.values()].some(x=>JSON.stringify(x.trust_agent_histogram??null)!==JSON.stringify(histogram)))throw Error("E1 sensitivity: inconsistent agent histogram");
  if(histogram){
   if(!["honest","bad"].every(k=>Array.isArray(histogram[k])&&histogram[k].length===10&&histogram[k].every(v=>Number.isSafeInteger(v)&&v>=0))||histogram.ticks!==common.trust_comparable_ticks)throw Error("E1 sensitivity: malformed agent histogram");
   if(histogram.ticks===0&&["honest","bad"].some(k=>histogram[k].some(v=>v!==0))||histogram.ticks>0&&["honest","bad"].some(k=>histogram[k].reduce((s,v)=>s+v,0)<histogram.ticks))throw Error("E1 sensitivity: inconsistent histogram counts");
   common.trust_agent_histogram=histogram;
  }
  if(a.detection_records!==undefined){
   if([...g.values()].some(x=>JSON.stringify(x.detection_records)!==JSON.stringify(a.detection_records)))throw Error("E1 sensitivity: inconsistent detection records");
   if(!Array.isArray(a.detection_records)||a.detection_records.filter(x=>x.attack_opportunity_step!==null).length!==common.attack_eligible_count||a.detection_records.filter(x=>x.detected).length!==common.detected_count||a.detection_records.filter(x=>x.right_censored).length!==common.right_censored_count)throw Error("E1 sensitivity: invalid survival record counts");
   common.detection_records=a.detection_records;
  }
  shared.push(common);
  const pair={[pointKey]:a[pointKey],run:a.run,method:PAIR};
  for(const k of PAIR_METRICS)pair[k]=finite(a[k])&&finite(b[k])?a[k]-b[k]:null;
  pair.rmse_m3=pair.rmse_to_truth===null?null:a.rmse_to_truth;
  pair.rmse_m4=pair.rmse_to_truth===null?null:b.rmse_to_truth;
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
   const stats={...sample(group.map(r=>r[metric]),expected),completed:group.length};
   stats.invalid=group.length-stats.n;stats.not_completed=expected-group.length;
   x[metric]=stats.mean;x.statistics[metric]=stats;
  }
  return [x];
 });
}
// Student-t two-sided tail using regularized incomplete beta; Welch df
// may be noninteger. Convergence is checked, never silently approximated by z.
function logGamma(z){
 const p=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,12.507343278686905,-.13857109526572012,9.984369578019572e-6,1.5056327351493116e-7];
 if(z<.5)return Math.log(Math.PI)-Math.log(Math.sin(Math.PI*z))-logGamma(1-z);
 z-=1;let a=.9999999999998099;
 for(let i=0;i<p.length;i++)a+=p[i]/(z+i+1);
 const t=z+p.length-.5;
 return .5*Math.log(2*Math.PI)+(z+.5)*Math.log(t)-t+Math.log(a);
}
function betaFraction(a,b,x){
 const tiny=1e-300,eps=3e-14;
 const nz=v=>Math.abs(v)<tiny?(v<0?-tiny:tiny):v;
 const qab=a+b,qap=a+1,qam=a-1;
 let c=1,d=1/nz(1-qab*x/qap),h=d;
 for(let m=1;m<=500;m++){
  const m2=2*m;
  let aa=m*(b-m)*x/((qam+m2)*(a+m2));
  d=1/nz(1+aa*d);c=nz(1+aa/c);h*=d*c;
  aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2));
  d=1/nz(1+aa*d);c=nz(1+aa/c);const delta=d*c;h*=delta;
  if(Math.abs(delta-1)<eps)return h;
 }
 throw Error("Student t: incomplete beta did not converge");
}
function regularizedBeta(x,a,b){
 if(x<=0)return 0;if(x>=1)return 1;
 const front=Math.exp(logGamma(a+b)-logGamma(a)-logGamma(b)+a*Math.log(x)+b*Math.log1p(-x));
 const p=x<(a+1)/(a+b+2)?front*betaFraction(a,b,x)/a:1-front*betaFraction(b,a,1-x)/b;
 return Math.min(1,Math.max(0,p));
}
export function studentTwoSided(t,df){
 if(!finite(df)||df<1||Number.isNaN(t))throw Error("Student t: invalid degrees of freedom or statistic");
 const x=df/(df+t*t);
 return regularizedBeta(x,df/2,.5);
}
const criticalCache=new Map();
export function studentCritical95(df){
 if(criticalCache.has(df))return criticalCache.get(df);
 let lo=0,hi=16;
 while(studentTwoSided(hi,df)>.05)hi*=2;
 for(let i=0;i<60;i++){const mid=(lo+hi)/2;if(studentTwoSided(mid,df)>.05)lo=mid;else hi=mid;}
 const value=(lo+hi)/2;criticalCache.set(df,value);return value;
}
export function sensitivityContrasts(designs,scoped,networkEnabled,partial,expected,inactiveIndices=[]){
 const controllerMetrics=[...CONTROLLER_METRICS,...(networkEnabled?["delivery_ratio"]:[])];
 const scopes=[...METHODS.map(method=>({method,rows:scoped.aggregators,metrics:AGGREGATOR_METRICS})),
 {method:CONTROLLER,rows:scoped.shared,metrics:controllerMetrics},{method:PAIR,rows:scoped.pairs,metrics:PAIR_METRICS}];
 const effects=[],interactions=[];
 for(const s of scopes){
  const r=estimateFactorialContrasts(designs,s.rows,s.metrics,s.method);
  for(const [target,source] of [[effects,r.effects],[interactions,r.interactions]])for(const e of source){
   const complete=e.estimable&&e.min_replicates_per_cell===expected;
   const se=e.standard_error;
   const inactive=(e.factorIndices||[e.factorIndex]).some(i=>inactiveIndices.includes(i));
   const uncertainty=finite(se)&&se>0&&finite(e.welch_df)&&e.welch_df>=1;
   const half=uncertainty?studentCritical95(e.welch_df)*se:null;
   const testable=!partial&&complete&&uncertainty&&!inactive;
   target.push({...e,method:s.method,status:inactive?"inactive_factor":!e.estimable?"undefined":!complete?"incomplete_replicates":se===0?"constant_within_cells":!uncertainty?"no_uncertainty":"estimated",
    ci95_low:half===null?null:e.effect-half,ci95_high:half===null?null:e.effect+half,
    intervalMethod:half===null?null:"Welch-Satterthwaite-t-95",
    pRaw:testable?studentTwoSided(e.effect/se,e.welch_df):null,pHolm:null,holmReject05:null});
  }
 }
 const family=[...effects,...interactions],adjusted=holmAdjusted(family.map(e=>e.pRaw??1));
 family.forEach((e,i)=>{if(e.pRaw!==null){e.pHolm=adjusted[i];e.holmReject05=e.pHolm<=.05;}});
 return {effects,interactions, multipleTesting:{family:"all planned scope/metric main and pairwise contrasts",planned:family.length,tested:family.filter(e=>e.pRaw!==null).length,correction:"Holm-FWER-0.05",pMethod:"two-sided Welch-Satterthwaite t approximation; independent cells; exploratory, not exact",unadjustedCI:true}};
}
export function sensitivityPassport(c){
 return {version:SENSITIVITY_VERSION,trust_model:c.trust_model,
  trust_model_description:c.trust_model==="T2"?"Рекуррентное ядро статьи T2, синтетическое скалярное качество":"T1: дисконтированная Beta + регуляризованный EigenTrust",
  model_scope:"Не является проверкой полной ИМАС статьи",
  trust_separation:"Среднее по активным тактам атаки, где обе группы активны до обновления; post-evidence isolationScore. Null при отсутствии сопоставимых тактов.",
  delay:"Средняя задержка только выявленных; вместе с полнотой и right_censored_count.",
  trim:"Доля тактов с ненулевым числом допущенных предложений, где выполняются достаточные предпосылки до выходной проекции; не доказательство точности.",
  pair:"М3 − М4 для всех откликов; положительный RMSE/MAE — преимущество М4, положительная правильность/покрытие — преимущество М3. Только совместно определённые прогоны; совпадение множества принятых тактов М3/М4 проверяется.",
  intervals:"Нескорректированные 95%-е интервалы Стьюдента для средних и Уэлча–Саттертуэйта для контрастов. При малом R и ненормальных откликах приближённы; нулевая выборочная дисперсия не доказывает нулевую неопределённость.",
  detection:"Общий контроллер, не результат отдельного агрегатора",
  delivery: c.network_enabled?"Доля доставленных сообщений":"Не применяется: транспорт отключён"};
}

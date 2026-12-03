// P1 presentation estimands: deterministic, no inferred/interpolated cells.
import {TRUST_METHOD_IDS as METHODS} from "./trustMethods.js";
import {CONTROLLER,PAIR,studentCritical95} from "./e1SensitivityP0.js";
export const P1_SCHEMA="e1-sensitivity-p1-1";
const finite=Number.isFinite,avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const maxAbs=rows=>Math.max(0,...rows.filter(x=>finite(x.effect)).map(x=>Math.abs(x.effect)));
export const pointKey=d=>d.mode==="factorial"?"design_index":d.mode==="ablation"?"arm_id":d.sweep_key||"n_byzantine";
export const scopePoints=(d,scope)=>scope===CONTROLLER?d.controller_points||d.ablation_controller_rows||[]:scope===PAIR?d.paired_points||[]:(d.aggregate_points||d.design_points||[]).filter(x=>x.method===scope);
export function rankedEffects(d,scope,metric){
 return (d.main_effects||[]).filter(x=>x.method===scope&&x.metric===metric).slice().sort((a,b)=>(finite(b.effect)?Math.abs(b.effect):-1)-(finite(a.effect)?Math.abs(a.effect):-1)||String(a.factor).localeCompare(String(b.factor)));
}
export function interactionMatrix(d,scope,metric){
 const factors=d.factors||[],rows=(d.interaction_effects||[]).filter(x=>x.method===scope&&x.metric===metric);
 const cells=factors.flatMap((a,i)=>factors.slice(i+1).map(b=>({a,b,contrast:rows.find(x=>x.factors.includes(a)&&x.factors.includes(b))||null})));
 return {factors,cells,maxAbs:maxAbs(rows)};
}
// Equal-weight marginal cell means. No inferential interval for incomplete
// groups or missing observations; never pool runs across differently sized cells.
export function marginalPair(d,a,b,scope,metric){
 if(a===b||!d.factors?.includes(a)||!d.factors?.includes(b))return [];
 const levels=d.factor_ranges,points=scopePoints(d,scope),expected=d.designMetadata?.points/4;
 return levels[a].flatMap(x=>levels[b].map(y=>{
  const selected=points.filter(p=>p["factor_"+a]===x&&p["factor_"+b]===y);
  const stats=selected.map(p=>p.statistics?.[metric]);
  const valid=stats.filter(s=>finite(s?.mean));
  const complete=Number.isInteger(expected)&&valid.length===expected&&selected.length===expected;
  const mean=complete?avg(valid.map(s=>s.mean)):null;
  const fullyReplicated=complete&&!d.partial&&valid.every(s=>s.n===d.configuration.factorial_runs_per_point&&s.n>=2&&finite(s.sd));
  const vars=fullyReplicated?valid.map(s=>s.sd*s.sd/s.n):[];
  const v=vars.reduce((s,x)=>s+x,0),den=vars.reduce((s,x,i)=>s+x*x/(valid[i].n-1),0);
  const df=den>0?v*v/den:null,half=df!==null?studentCritical95(Math.max(1,df))*Math.sqrt(v)/expected:null;
  return {x,y,mean,low:half===null?null:mean-half,high:half===null?null:mean+half,
   expectedCells:expected,observedCells:selected.length,validCells:valid.length,
   n:valid.reduce((s,x)=>s+x.n,0),missing:expected*d.configuration.factorial_runs_per_point-valid.reduce((s,x)=>s+x.n,0),
   status:!complete?"missing_cells":!fullyReplicated?"incomplete_replicates":half===null?"constant_within_cells":"estimated"};
 }));
}
export function relativeGain(d,points){
 const key=pointKey(d),groups=points.map(point=>(d.paired_runs||[]).filter(r=>r[key]===point&&finite(r.rmse_to_truth)&&finite(r.rmse_m3)));
 if(!groups.length||groups.some(g=>!g.length))return {baseline:null,relative:null};
 const baseline=avg(groups.map(g=>avg(g.map(r=>r.rmse_m3)))),delta=avg(groups.map(g=>avg(g.map(r=>r.rmse_to_truth))));
 return {baseline,relative:baseline>0?100*delta/baseline:null};
}
export function gainMarginals(d,a,b){
 return marginalPair(d,a,b,PAIR,"rmse_to_truth").map(cell=>{
  const points=scopePoints(d,PAIR).filter(p=>p["factor_"+a]===cell.x&&p["factor_"+b]===cell.y).map(p=>p.design_index);
  return {...cell,...(finite(cell.mean)?relativeGain(d,points):{baseline:null,relative:null})};
 });
}
export function advantagePoints(d){
 const key=pointKey(d);
 if(d.mode==="ablation"){
  const ids=[...new Set((d.paired_runs||[]).map(x=>x.arm_id))];
  return ids.map(id=>({point:id,...pairedRMSE(d.paired_runs.filter(x=>x.arm_id===id),d.configuration.n_sensitivity_runs),...relativeGain(d,[id])}));
 }
 return (d.paired_points||[]).map(p=>({point:p[key],mean:p.rmse_to_truth??null,low:p.statistics?.rmse_to_truth?.ci95_low??null,high:p.statistics?.rmse_to_truth?.ci95_high??null,n:p.statistics?.rmse_to_truth?.n??0,missing:p.statistics?.rmse_to_truth?.missing??0,status:p.statistics?.rmse_to_truth?.status??"undefined",...relativeGain(d,[p[key]])}));
}
function pairedRMSE(rows,expected){
 const a=rows.map(x=>x.rmse_to_truth).filter(finite),n=a.length,m=avg(a);
 const sd=n>1&&!a.every(x=>x===a[0])?Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(n-1)):null;
 const half=sd>0?studentCritical95(n-1)*sd/Math.sqrt(n):null;
 return {mean:m,low:half===null?null:m-half,high:half===null?null:m+half,n,missing:expected-n,status:n===0?"undefined":n===1?"single_observation":half===null?"constant_observed":"estimated"};
}
export function trustHistogram(d,point){
 const rows=(d.shared_runs||[]).filter(x=>x[pointKey(d)]===point);
 const matched=rows.filter(x=>finite(x.trust_honest)&&finite(x.trust_bad));
 const bins=Array.from({length:10},(_,i)=>({label:(i/10).toFixed(1)+"–"+((i+1)/10).toFixed(1),lo:i/10,hi:(i+1)/10,honest:0,bad:0}));
 for(const row of matched)for(const [field,k] of [["trust_honest","honest"],["trust_bad","bad"]]){
  const v=row[field];if(v<0||v>1)throw Error("Trust score outside [0,1]");bins[Math.min(9,Math.floor(v*10))][k]++;
 }
 return {bins,n:matched.length,completed:rows.length,missing:rows.length-matched.length,comparableTicks:matched.reduce((s,x)=>s+(x.trust_comparable_ticks||0),0),unit:"run_mean_post_evidence_on_common_attack_ticks"};
}
export function agentTrustHistogram(d,point){
 const rows=(d.shared_runs||[]).filter(x=>x[pointKey(d)]===point);
 const matched=rows.filter(x=>x.trust_agent_histogram?.ticks>0);
 const total=(a)=>a.reduce((s,v)=>s+v,0);
 const bins=Array.from({length:10},(_,i)=>({label:(i/10).toFixed(1)+"–"+((i+1)/10).toFixed(1),lo:i/10,hi:(i+1)/10,honest:0,bad:0,honest_count:0,bad_count:0}));
 for(const row of matched){
  const h=row.trust_agent_histogram,nh=total(h.honest),nb=total(h.bad);
  for(let i=0;i<10;i++){
   bins[i].honest+=h.honest[i]/nh/matched.length;bins[i].bad+=h.bad[i]/nb/matched.length;
   bins[i].honest_count+=h.honest[i];bins[i].bad_count+=h.bad[i];
  }
 }
 return {bins,n:matched.length,completed:rows.length,missing:rows.length-matched.length,comparableTicks:matched.reduce((s,x)=>s+x.trust_agent_histogram.ticks,0),
  honestAgentTicks:bins.reduce((s,b)=>s+b.honest_count,0),badAgentTicks:bins.reduce((s,b)=>s+b.bad_count,0),
  unit:"mean_of_within_run_agent_tick_score_fractions_on_common_attack_ticks"};
}
export function isolationRows(d){
 const key=pointKey(d);
 return scopePoints(d,CONTROLLER).map(x=>({point:x[key],recall:x.detection_rate??null,fpr:x.false_honest_rate??null,delay:x.mean_detection_delay_steps??null,censored:x.right_censored_count??null,preserved:x.preserved_functionality??null,trim:x.trim_guarantee_rate??null,recall_n:x.statistics?.detection_rate?.n??0,fpr_n:x.statistics?.false_honest_rate?.n??0,delay_n:x.statistics?.mean_detection_delay_steps?.n??0,runs:x.runs}));
}
export function ablationBars(d){
 const ids=["on_off_no_isolation","on_off_with_isolation","persistent_no_isolation","persistent_with_isolation"];
 return ids.map(arm=>({arm,...Object.fromEntries(["conditional_rmse","unconditional_correct","decision_coverage","attack_on_correct","attack_off_correct"].map(metric=>[metric,Object.fromEntries(METHODS.map(m=>[m,(d.ablation_rows||[]).find(x=>x.arm_id===arm&&x.method===m)?.[metric]??null]))]))}));
}
export function panelOverview(d,scope,metric){
 const main=rankedEffects(d,scope,metric),inter=interactionMatrix(d,scope,metric).cells.map(x=>x.contrast).filter(x=>x&&finite(x.effect)&&x.status!=="inactive_factor").sort((a,b)=>Math.abs(b.effect)-Math.abs(a.effect));
 const leader=main.find(x=>finite(x.effect)&&x.status!=="inactive_factor")||null;
 const leaderTies=leader?main.filter(x=>finite(x.effect)&&x.status!=="inactive_factor"&&Math.abs(Math.abs(x.effect)-Math.abs(leader.effect))<=1e-12*Math.max(1,Math.abs(leader.effect))).map(x=>x.factor):[];
 const observed=(d.mode==="ablation"?[]:scopePoints(d,scope)).map(p=>p.statistics?.[metric]?.mean).filter(finite);
 const gain=advantagePoints(d),valid=gain.filter(x=>finite(x.mean)),best=valid.slice().sort((a,b)=>b.mean-a.mean)[0]||null;
 const significant=d.partial?null:main.filter(x=>x.holmReject05===true).length;
 return {leader,leaderTies,interaction:inter[0]||null,observedRange:observed.length?[Math.min(...observed),Math.max(...observed)]:null,
  significant,validGain:valid.length,positiveGain:valid.filter(x=>x.mean>0).length,best,
  completed:d.completed_tasks??0,requested:d.requested_tasks??0,partial:!!d.partial,
  statements:[d.partial?"Частичная серия: выводы предварительные, подтверждающие проверки отключены.":"Серия завершена; выводы относятся только к исследованным условиям.",
   leader?Math.abs(leader.effect)<=1e-12?"Все оцениваемые активные главные контрасты практически нулевые в пределах численной точности; это не доказывает независимость.":"Максимальный наблюдаемый главный контраст: "+leaderTies.join(", ")+". Это не доказательство причинного ранжирования вне выбранных уровней.":d.mode==="factorial"?"Главный фактор не установлен для выбранного отклика.":"Ранжирование главных факторных контрастов доступно в многофакторном плане.",
   valid.length?"Положительный наблюдаемый выигрыш М4 по RMSE: "+valid.filter(x=>x.mean>0).length+" из "+valid.length+" оцениваемых точек. Это не число статистически подтверждённых преимуществ.":"Парный выигрыш М4 по RMSE не определён.",
   inter.length?"Наибольший наблюдаемый двухфакторный контраст: "+inter[0].factors.join(" × ")+"; эффект "+Number(inter[0].effect.toPrecision(6))+". "+(inter[0].holmReject05===true?"p Холма ≤ 0,05 при принятых предпосылках.":inter[0].pHolm===null?"Статистическая проверка недоступна.":"Статистическая значимость после Холма не установлена."):"Двухфакторный контраст не определён или не исследуется в данном режиме.",
   d.mode==="factorial"?"Двухуровневый план: нелинейная поверхность и граница применимости не восстанавливаются.":"Границы применимости и рациональные параметры не устанавливаются автоматически."]};
}
export function panelExport(d,scope,metric,a,b,point,options={}){
 return {schema:P1_SCHEMA,mode:d.mode,configuration:d.configuration,partial:d.partial,completed_tasks:d.completed_tasks,requested_tasks:d.requested_tasks,
  sweep_factor:d.sweep_factor??null,sweep_values:d.sweep_values??null,factors:d.factors??null,factor_ranges:d.factor_ranges??null,
  designMetadata:d.designMetadata??null,multipleTesting:d.multipleTesting??null,sensitivityPassport:d.sensitivityPassport,
  scenario:d.scenario??null,sweep_nominal:d.sweep_nominal??null,selection:{scope,metric,a,b,point,...options},overview:panelOverview(d,scope,metric),main:rankedEffects(d,scope,metric),matrix:interactionMatrix(d,scope,metric),
  interaction:marginalPair(d,a,b,scope,metric),advantage:gainMarginals(d,a,b),paired_points:advantagePoints(d),
  trust:trustHistogram(d,point),agent_trust:agentTrustHistogram(d,point),
  plotted_points:d.mode==="one_factor"?(scope===CONTROLLER||scope===PAIR?scopePoints(d,scope):METHODS.flatMap(m=>scopePoints(d,m))):scopePoints(d,scope),
  isolation:isolationRows(d),ablation:d.mode==="ablation"?ablationBars(d):[],ablation_contrasts:d.ablation_contrasts??[]};
}

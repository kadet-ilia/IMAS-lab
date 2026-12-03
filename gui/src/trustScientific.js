import {pairedEffect,trustSeparation} from "./trustAnalytics.js";
import {traceMetric} from "./trustTraceDiagnostics.js";
const finite=Number.isFinite,avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const status=(value,criterion)=>value==null?"not_evaluable":criterion(value)?"met":"not_met";
export function scientificChecks(trace,criteria={}){
 const c=trace.configuration,a=trace.isolation_audit,series=trace.series;
 // These are predeclared engineering criteria for a trace, not significance
 // tests; no arbitrary default acceptance threshold for TPR/FPR/delay.
 const m3=trace.metrics.find(m=>m.method==="trimmed_unweighted"),m4=trace.metrics.find(m=>m.method==="proposed_robust");
 const pair=pairedEffect(series,c.correctness_tolerance),honest=a.honest_count;
 const availability=honest?avg(series.map(s=>s.honest_active_after_isolation/honest)):null;
 const check=(id,label,value,limit,predicate)=>({id,label,value,limit:limit??null,status:limit==null?"not_evaluable":status(value,v=>predicate(v,limit))});
 const defined=series.filter(s=>s.robustness?.conditional_trim_guarantee!=null);
 const robust=verifyRobustnessSnapshots(trace);
 const byStep=new Map();for(const r of trace.reputation){if(!byStep.has(r.step))byStep.set(r.step,[]);if(r.active_before)byStep.get(r.step).push(r);}
 const lastAuc=trustSeparation(byStep.get(series.at(-1)?.step)||[],"isolationScore").auc;
 const lastAttack=series.findLastIndex(s=>s.attack_active===1),post=lastAttack>=0?series.slice(lastAttack+1):[];
 // Sustained recovery is observed only when a final nonattack tail exists.
 let suffix=post.length;while(suffix>0&&finite(post[suffix-1].proposed_robust)&&Math.abs(post[suffix-1].proposed_robust-post[suffix-1].truth)<=c.correctness_tolerance)suffix--;if(suffix===post.length)suffix=-1;
 const recovery=suffix>=0?post[suffix].step-series[lastAttack].step:null;
 return [
  check("H1","AUC управляющего индекса на последнем такте",lastAuc,criteria.min_auc,(x,y)=>x>=y),
  check("H2","Полнота обнаружения",a.detection_rate,criteria.min_tpr,(x,y)=>x>=y),
  check("H3","Ложная изоляция",a.false_honest_rate,criteria.max_fpr,(x,y)=>x<=y),
  {id:"H4",label:"Условное ограничение диапазоном корректных значений (снимки)",value:robust.checked?1-new Set(robust.violations.map(v=>v.step)).size/robust.checked:null,limit:1,status:robust.violations.length?"counterexample":robust.checked?"met":"not_evaluable",checked:robust.checked,undefined_steps:series.length-defined.length,missing_premises:defined.filter(s=>!s.robustness.conditional_trim_guarantee).length},
  {id:"H5",label:"Парный выигрыш M4 относительно M3",value:pair.delta,limit:0,status:pair.delta==null?"not_evaluable":pair.delta>0?"met":pair.delta<0?"counterexample":"not_met",paired_steps:pair.paired_steps,coverage_m3:m3?.decision_coverage,coverage_m4:m4?.decision_coverage},
  check("H6","Средняя доступность корректных агентов",availability,criteria.min_availability,(x,y)=>x>=y),
  check("H7","Полнота обнаружения On-Off",trace.scenario==="on_off"?a.detection_rate:null,criteria.min_tpr,(x,y)=>x>=y),
  check("H8","Время устойчивого возврата M4 в допуск до конца прогона",recovery,criteria.max_recovery_delay,(x,y)=>x<=y),
  {id:"H9",label:"Согласованность вычислительной трассы",value:trace.trace_integrity?.valid??null,limit:true,status:status(trace.trace_integrity?.valid,x=>x)}
 ];
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const median=a=>{const s=[...a].sort((a,b)=>a-b),i=(s.length-1)/2;return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i%1);};
// Controlled offline operator ablations, identical delivered and admitted
// sample at each tick. No counterfactual controller is inferred from these.
export const OPERATOR_ARMS=Object.freeze([
 {id:"full",weight:true,clip:true,trim:true,projection:true},
 {id:"no_weight",weight:false,clip:true,trim:true,projection:true},
 {id:"no_clip",weight:true,clip:false,trim:true,projection:true},
 {id:"no_trim",weight:true,clip:true,trim:false,projection:true},
 {id:"no_projection",weight:true,clip:true,trim:true,projection:false}
]);
export function operatorAblation(points,c,arm){
 if(!points.length)return null;
 const center=median(points.map(p=>p.raw));
 const order=points.map(p=>({id:p.agent,x:arm.clip?Math.min(center+c.clip_radius,Math.max(center-c.clip_radius,p.raw)):p.raw,w:arm.weight?p.weight:1})).sort((a,b)=>a.x-b.x||a.id-b.id);
 const k=arm.trim?Math.min(c.trim_each_side,Math.floor((order.length-1)/2)):0;
 const kept=order.slice(k,order.length-k),total=kept.reduce((s,p)=>s+p.w,0);
 const value=total<=1e-15?mean(kept.map(p=>p.x)):kept.reduce((s,p)=>s+p.x*p.w,0)/total;
 return arm.projection?Math.min(c.safe_action_max,Math.max(c.safe_action_min,value)):value;
}
export function traceAblation(trace){
 const c=trace.configuration,snapshots=trace.analytics?.snapshots||[];
 // Snapshot-only contrasts are not full-horizon when the memory cap applies.
 const rows=snapshots.map(s=>({step:s.step,truth:c.desired_action,...Object.fromEntries(OPERATOR_ARMS.map(a=>[a.id,operatorAblation(s.aggregation.points,c,a)]))}));
 const metrics=OPERATOR_ARMS.map(a=>traceMetric(rows,a.id,c.correctness_tolerance));
 return {scope:"same_sample_offline_operator_ablation",snapshot_count:rows.length,total_steps:trace.series.length,complete:rows.length===trace.series.length,arms:OPERATOR_ARMS,metrics,rows};
}
export function csvTable(rows,columns){
 const escape=v=>'"'+String(v??"").replaceAll('"','""')+'"';
 return [columns.map(escape).join(","),...rows.map(r=>columns.map(k=>escape(r[k])).join(","))].join("\r\n");
}

export function verifyRobustnessSnapshots(trace){
 const steps=new Map(trace.series.map(r=>[r.step,r.robustness]));
 let checked=0;const violations=[];
 for(const snap of trace.analytics?.snapshots||[]){
  if(steps.get(snap.step)?.conditional_trim_guarantee!==true)continue;
  const a=snap.aggregation,h=a.points.filter(p=>!p.byzantine).map(p=>p.clipped);
  if(!h.length)continue;
  checked++;const lo=Math.min(...h),hi=Math.max(...h);
  const eps=1e-10*Math.max(1,Math.abs(lo),Math.abs(hi));
  for(const key of ["m3_before_projection","m4_before_projection"])if(!finite(a[key])||a[key]<lo-eps||a[key]>hi+eps)violations.push({step:snap.step,key,value:a[key],lo,hi});
 }
 return {checked,violations,scope:"snapshots_with_sufficient_premises; clipped honest range before projection"};
}

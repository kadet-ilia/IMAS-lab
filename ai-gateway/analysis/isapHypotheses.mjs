import {auditTrace} from "../../gui/src/trustTraceDiagnostics.js";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {reportTable} from "./technicalReport.mjs";

const finite=Number.isFinite;
const ratio=(x,n)=>n?x/n:null;
const names={met:"Выполнено",not_met:"Не выполнено",counterexample:"Контрпример",not_applicable:"Неприменимо",missing_limit:"Порог не задан",insufficient:"Нет оценки",conflict:"Расхождение"};
const fmt=v=>v==null||!finite(v)&&typeof v!=="boolean"?"—":typeof v==="boolean"?(v?"да":"нет"):Number(v.toPrecision(10)).toString().replace(".",",");

// Recompute from the trace, never accept model prose as a vote on H1–H9.
export function verifyHypotheses(trace,reference){
 const {series,configuration:c,agents,events}=trace,limits=trace.scientific?.criteria??{};
 const last=series.at(-1).step,rows=[];
 function decide(id,label,value,op,key,source,detail,applicable=true){
  const limit=typeof key==="string"?limits[key]??null:key;
  const valid=id==="H9"?limit===true:finite(limit)&&limit>=0&&(id==="H8"?Number.isInteger(limit):limit<=1);
  let status=limit!==null&&!valid?"conflict":!applicable?"not_applicable":value==null?"insufficient":limit==null?"missing_limit":
   (op==="≥"?value>=limit:op==="≤"?value<=limit:op===">"?value>limit:value===limit)?"met":
   id==="H4"||id==="H5"&&value<0?"counterexample":"not_met";
  const agrees=ref=>ref&&ref.limit===limit&&(ref.value===value||finite(value)&&finite(ref.value)&&Math.abs(value-ref.value)<=1e-10)
    &&ref.status===(["not_applicable","insufficient","missing_limit"].includes(status)?"not_evaluable":status);
  const stored=trace.scientific?.hypotheses;
  for(const records of stored===undefined?[reference]:[reference,stored]){
   const matched=Array.isArray(records)?records.filter(r=>r?.id===id):[];
   if(matched.length!==1||!agrees(matched[0]))status="conflict";
  }
  rows.push({id,label,value,op,limit,status,source,detail,rule:op+" "+(limit==null?key:valid?fmt(limit):"некорректный порог"),decision:names[status]});
 }
 const scores=trace.reputation.filter(x=>x.step===last&&x.active_before&&finite(x.isolationScore));
 const bad=scores.filter(x=>x.byzantine),good=scores.filter(x=>!x.byzantine);
 let wins=0;
 for(const g of good)for(const b of bad)wins+=g.isolationScore>b.isolationScore?1:g.isolationScore===b.isolationScore?0.5:0;
 decide("H1","AUC на последнем такте",ratio(wins,bad.length*good.length),"≥","min_auc","/reputation","Активны "+good.length+" корректных и "+bad.length+" нарушителей. Нужны оба класса.");
 const attacks=series.filter(x=>x.attack_active===1);
 const honest=agents.filter(x=>!x.byzantine);
 const eligible=agents.filter(x=>x.byzantine&&attacks.some(t=>!x.sybil||t.step>=c.sybil_activation_step));
 const detected=eligible.filter(x=>events.some(e=>e.agent===x.agent&&e.step>=attacks.find(t=>!x.sybil||t.step>=c.sybil_activation_step).step));
 const isolated=new Set(events.map(e=>e.agent)),fp=honest.filter(x=>isolated.has(x.agent)).length;
 const tpr=ratio(detected.length,eligible.length);
 decide("H2","Полнота выявления",tpr,"≥","min_tpr","/events /agents /series",detected.length+" из "+eligible.length+" с возможностью атаки");
 decide("H3","Ложная изоляция",ratio(fp,honest.length),"≤","max_fpr","/events /agents",fp+" из "+honest.length+" корректных");
 let checked=0;const violations=[];
 for(const {step,aggregation:a} of trace.analytics.snapshots){
  const points=a.points,n=points.length,f=points.filter(p=>p.byzantine).length,k=Math.min(c.trim_each_side,Math.floor((n-1)/2));
  if(n<=2*f||k<f||n<=2*k)continue;
  const h=points.filter(p=>!p.byzantine).map(p=>p.clipped);
  const lo=Math.min(...h),hi=Math.max(...h),eps=1e-10*Math.max(1,Math.abs(lo),Math.abs(hi));
  checked++;
  if([a.m3_before_projection,a.m4_before_projection].some(v=>!finite(v)||v<lo-eps||v>hi+eps))violations.push(step);
 }
 decide("H4","M3 и M4 в диапазоне до проекции",ratio(checked-violations.length,checked),"=",1,"/analytics/snapshots","Проверено "+checked+" снимков при n > 2f, k ≥ f, n > 2k. Нарушений "+violations.length);
 if(checked!==reference.find(x=>x.id==="H4")?.checked)Object.assign(rows.at(-1),{status:"conflict",decision:names.conflict});
 const common=series.filter(x=>finite(x.trimmed_unweighted)&&finite(x.proposed_robust));
 const rms=k=>Math.sqrt(common.reduce((s,x)=>s+(x[k]-x.truth)**2,0)/common.length);
 decide("H5","RMSE(M3) − RMSE(M4)",common.length?rms("trimmed_unweighted")-rms("proposed_robust"):null,">",0,"/series","Общих тактов "+common.length+". Ноль означает отсутствие выигрыша.");
 decide("H6","Доступность корректных агентов",ratio(series.reduce((a,x)=>a+x.honest_active_after_isolation,0),honest.length*series.length),"≥","min_availability","/series /agents","После изоляции, знаменатель "+honest.length*series.length+" агент-тактов");
 const on=trace.scenario==="on_off";
 decide("H7","Полнота On-Off",on?tpr:null,"≥","min_tpr","/events /series",on?"Та же выборка H2":"Требуется сценарий On-Off",on);
 const end=attacks.at(-1)?.step,tail=series.filter(t=>t.step>end);
 const missed=tail.findLastIndex(t=>!finite(t.proposed_robust)||Math.abs(t.proposed_robust-t.truth)>c.correctness_tolerance);
 const delay=tail[missed+1]?.step;
 decide("H8","Устойчивое восстановление",delay==null?null:delay-end,"≤","max_recovery_delay","/series",tail.length?"Тактов после атаки "+tail.length:"Нет наблюдений после атаки",tail.length>0);
 const audit=auditTrace(trace,TRUST_METHOD_IDS);
 decide("H9","Целостность трассы",audit.valid,"=",true,"/series /metrics /isolation_audit","Повторный аудит. Расхождений "+audit.issues.length);
 return rows;
}
export function hypothesisReport(rows){
 return ["### Независимая проверка H1–H9",
 "Инженерные критерии одной реализации. Пороги берутся из исходных условий. Без заданного порога измерение не подтверждает гипотезу. Результат с расхождением требует ручной проверки.",
 reportTable(["Критерий","Правило","Значение","Решение","Основание"],rows.map(r=>[r.id+" · "+r.label,r.rule,fmt(r.value),r.decision,r.detail]))];
}

// Guard explicit decisions in prose. The table remains authoritative even if a
// model omits a hypothesis or the text has no recognizable verdict.
export function hypothesisConflict(text,rows){
 const statuses=new Map(rows.map(r=>[r.id,r.status]));
 const measured=new Set(rows.filter(r=>r.value!=null).map(r=>r.id));
 for(const part of text.toLowerCase().split(/[;!?\n]|(?<!\d)\.|\.(?!\d)|,\s+(?:но|а|тогда как|однако|при этом)\s+/u)){
  const ids=[...part.matchAll(/(?<![\p{L}\d])[hн]([1-9])(?!\d)/gu)].map(m=>"H"+m[1]);
  if(!ids.length)continue;
  const states=ids.map(id=>statuses.get(id));
  if(states.includes("conflict"))return true;
  if(/(?:отсутстви[ея]|нет) (?:оценки |измерений )?(?:ключевых |исходных )?(?:метрик|показателей|измерений)/.test(part)&&ids.some(id=>measured.has(id)))return true;
  if(/невыполнимост[ьи] (?:оценки|проверки|расчета|расчёта)/.test(part))continue;
  if(/невыполнимост|невыполним[аыо]? |опровергнут|отвергнут|отклонен|отклонён|не выполнен|не соблюден|не соблюдён/.test(part)){
   if(states.some(s=>!["not_met","counterexample"].includes(s)))return true;
  }else if(/нельзя |невозможно |не удалось |недостаточ|не подтверж|не оцен|без порог|нет порог|не задан|неприменим|не применим|отсутств/.test(part)){
   continue;
  }else if(/подтвержден|подтверждён|подтверждает|выполнен|соблюден|соблюдён|удовлетвор[её]н|принят[аыо]?($|\s)/.test(part)){
   if(states.some(s=>s!=="met"))return true;
  }else if(/контрпример/.test(part)&&!states.includes("counterexample"))return true;
 }
 return false;
}
export function hypothesisSummary(rows){
 return Object.entries(names).flatMap(([status,label])=>{
  const ids=rows.filter(r=>r.status===status).map(r=>r.id);
  return ids.length?[label+" — "+ids.join(", ")+"."]:[];
 }).join(" ");
}

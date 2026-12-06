// P1: display model. No optimization or new certificate is inferred from a chart.
import {erlang} from "./extendedStudies.js";
import {runStats,queueQuantile} from "./queueResults.js";
import {delayGrid,survival} from "./queueTelemetry.js";
import {classOutcomeBalance,cohortDecisionCurves} from "./queueP1Presentation.js";
export const QUEUE_ANALYTICS_SCHEMA="queue-p1-1";
const F=Number.isFinite, sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null;
const ratio=(a,b)=>F(a)&&F(b)&&b>0?a/b:null;
const value=(m,k)=>k.split(".").reduce((o,x)=>o?.[x],m);
export const QLABELS={coverage:"Автоматизация",operatorRate:"Эскалации когорты, 1/ч",servedRate:"Обслужено в когорте / ч",calendarOperatorRate:"Календарные эскалации, 1/ч",calendarServedRate:"Календарные завершения, 1/ч",availableCapacity:"Доступная производительность, 1/ч",operatorThroughput:"Обслужено / эскалации",offeredRho:"Предложенная нагрузка ρ",utilizationActive:"Занятость активных",utilizationAvailable:"Занятость доступных",Lq:"Средняя очередь",waitProbabilityServed:"Ожидали / обслуженные",waitProbabilityOperator:"Ожидали / эскалации","exact.Wq":"Эрланг Wq, ч","exact.W":"Эрланг W, ч","exact.Lq":"Эрланг Lq","exact.L":"Эрланг L","exact.P0":"P0","waitServed.mean":"Среднее ожидание, ч","waitServed.p95":"P95 ожидания, ч","waitServed.p99":"P99 ожидания, ч","serviceServed.mean":"Среднее обслуживание, ч","serviceServed.p95":"P95 обслуживания, ч","serviceServed.p99":"P99 обслуживания, ч","sojournServed.mean":"Среднее пребывание обслуженных, ч","sojournServed.p95":"P95 пребывания обслуженных, ч","sojournServed.p99":"P99 пребывания обслуженных, ч","sojournAll.mean":"Среднее до исхода, ч",failureAll:"Отказ или тайм-аут / все",failureOperator:"Отказ или тайм-аут / эскалации",rejectOperator:"Отказ / эскалации",timeoutOperator:"Тайм-аут / эскалации",waitDeadlineTail:"Превышение ожидания (без отказа)",autoFN:"Автоматический FN",autoFP:"Автоматический FP",endFN:"Сквозной FN",endFP:"Сквозной FP",arrivalEndFN:"FN по X при поступлении",arrivalEndFP:"FP по X при поступлении",unhandledThreat:"Необработано / угрозы",slaSuccess:"Сквозной SLA",timelyCorrect:"Своевременно и корректно",timelyCorrectThreat:"Своевременно и корректно / угрозы",timelyCorrectBenign:"Своевременно и корректно / легитимные события",loss:"Полные потери / заявка (фиксированное окно штата)",staffDrainCost:"Дополнительные затраты штата при дренировании / заявка",lossIncludingDrain:"Потери с дополнительным дренированием / заявка",lossResidual:"Остаток баланса потерь",unsafe:"Наблюдаемые нарушения допуска"};
export const RATES=new Set(["coverage","operatorThroughput","utilizationActive","utilizationAvailable","waitProbabilityServed","waitProbabilityOperator","exact.P0","failureAll","failureOperator","rejectOperator","timeoutOperator","waitDeadlineTail","autoFN","autoFP","endFN","endFP","arrivalEndFN","arrivalEndFP","unhandledThreat","slaSuccess","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign"]);
export const OUTCOMES={automaticCorrect:"Авто: корректно",automaticError:"Авто: ошибочно",servedCorrect:"Оператор: корректно",servedError:"Оператор: ошибочно",servedUnknown:"Оператор: решение не моделируется",rejected:"Отказ",timeout:"Тайм-аут"};
export const LOSSES={decision:"Решения",operatorBundle:"Фиксированная цена оператора",processing:"Обработка",waiting:"Ожидание",failure:"Отказ",staff:"Штат",information:"Информационные запросы",informationWaiting:"Ожидание сведений"};
export const QSTATUS={empirical_pass:"Эмпирически допустимо",empirical_violation:"Наблюдается нарушение",simulation_bound:"Модельные границы подтверждают",not_certified:"Границ недостаточно",unresolved:"Недостаточно данных",incomplete:"Неполная серия",incomplete_or_no_bound:"Нет полной серии или предела",stationary_reference_exists:"Стационарный эталон существует",stationary_reference_absent:"Стационарного эталона нет",feasible_library:"Допустимая политика найдена",proven_infeasible:"Недопустимость доказана в конечной задаче",no_feasible_candidate:"Допустимый кандидат не найден",not_evaluated:"Не рассчитано"};
export function queueKey(mode,unit,policy){return mode==="stationary"?"M/M/s":mode==="joint"?JSON.stringify([unit.operators,unit.price,unit.gain]):mode==="heterogeneousDesign"?String(unit.candidate):policy;}
export function analyticProfile(c,lambda){
 const mu=c.service,s=c.operators;
 if(!F(lambda)||lambda<0||!(mu>0)||!Number.isInteger(s)||s<1)return null;
 const curves=Array.from({length:101},(_,i)=>{const rho=i/100;if(i===100)return {rho,wait:null,tail:null,Lq:null};const a=erlang(rho*s*mu,mu,s);return {rho,wait:a.Wq,tail:a.stable?a.waitProb*Math.exp(-(s*mu-rho*s*mu)*c.deadline):null,Lq:a.Lq};});
 const maxArrival=Math.max(c.arrival*1.5,s*mu*1.25,1),map=Array.from({length:21},(_,j)=>Array.from({length:21},(_,i)=>{const arrival=i*maxArrival/20,gamma=j/20,rho=arrival*(1-gamma)/(s*mu);return {arrival,gamma,rho,stable:rho<1};}));
 return {curves,map,maxArrival,selectedRho:lambda/(s*mu),scope:"analytic_stationarity_only"};
}
export function outcomeCounts(events){
 const counts=Object.fromEntries(Object.keys(OUTCOMES).map(k=>[k,0]));
 for(const e of events){
  if(e.outcome==="automatic")counts[e.action===e.x?"automaticCorrect":"automaticError"]++;
  else if(e.outcome==="served")counts[[0,1].includes(e.action)?e.action===e.x?"servedCorrect":"servedError":"servedUnknown"]++;
  else if(e.outcome==="rejected"||e.outcome==="timeout")counts[e.outcome]++;
 }
 return {N:events.length,counts,valid:sum(Object.values(counts))===events.length};
}
export function aggregateTelemetry(series,alpha=.05){
 if(!series.length)return [];
 const first=series[0];if(!series.every(s=>["queue-telemetry-1","queue-telemetry-2"].includes(s.schema)&&s.start===first.start&&s.end===first.end&&s.dt===first.dt&&s.rows.length===first.rows.length&&s.rows.every((r,i)=>r.from===first.rows[i].from&&r.to===first.rows[i].to)))return [];
 return first.rows.map((v,i)=>{
  const rows=series.map(s=>s.rows[i]),stats=Object.fromEntries(["queue","busy","active","available","down","pending","capacity","reserveActive","reserveAvailable","reservePending","reserveBusy"].map(k=>[k,runStats(rows.map(r=>r[k]),alpha)]));
  for(const k of ["arrivals","escalations","completions","automatic"])stats[k]=runStats(rows.map(r=>r[k]/first.dt),alpha);
  return {i,t:(v.from+v.to)/2,from:v.from,to:v.to,stats,operators:v.operators.map(o=>{const values=rows.map(r=>r.operators.find(x=>x.name===o.name));return {name:o.name,...Object.fromEntries(["active","available","busy","down"].map(k=>[k,mean(values.map(x=>x?.[k]).filter(F))]))};})};
 });
}
function commonSurvival(curves,alpha){
 if(!curves.length)return [];
 const grid=curves[0].map(v=>v.t);
 if(!curves.every(a=>a.length===grid.length&&a.every((v,i)=>v.t===grid[i])))return [];
 return grid.map((t,i)=>({t,...runStats(curves.map(a=>a[i].tail),alpha),events:sum(curves.map(a=>a[i].n))}));
}
export function queueRunDistribution(q,metric){
 return q.groups.map(g=>{
  const all=q.runs.filter(r=>r.key===g.key),xs=all.filter(r=>r.planned!==false&&r.metrics.valid&&r.metrics.N!==0&&all.filter(v=>v.rep===r.rep).length===1).map(r=>value(r.metrics,metric)).filter(F);
  return {key:g.key,n:xs.length,min:xs.length?Math.min(...xs):null,q1:queueQuantile(xs,.25),median:queueQuantile(xs,.5),q3:queueQuantile(xs,.75),max:xs.length?Math.max(...xs):null};
 });
}
export function designFront(rows){
 const valid=rows.filter(v=>v.complete&&v.admissibility==="empirical_pass"&&[v.cost,v.loss,v.failed,v.coverage,v.fn,v.fp,v.sla].every(F));
 const weak=(a,b)=>a.cost<=b.cost&&a.loss<=b.loss&&a.failed<=b.failed&&a.coverage>=b.coverage&&a.fn<=b.fn&&a.fp<=b.fp&&a.sla>=b.sla;
 return valid.filter(v=>!valid.some(u=>u!==v&&weak(u,v)&&!weak(v,u))).map(v=>v.key);
}
export function buildQueueAnalytics(c,result,records){
 const q=result.queue,mode=c.queueExperiment;if(!q)return null;
 if(mode==="robustJoint"){
  const r=q.complete?records[0]:null;return {schema:QUEUE_ANALYTICS_SCHEMA,mode,complete:q.complete,status:q.status,selected:q.selected,policies:q.policies??[],designs:q.designs??[],laws:(r?.policies??[]).flatMap(p=>p.vertices.map((v,law)=>({policy:p.name,law,...v}))),pareto:r?.pareto??[],lower:r?.lowerBound??null,upper:r?.upperBound??null,constrainedLower:r?.constrainedLower??null,constrainedUpper:r?.constrainedUpper??null,constrainedGap:r?.constrainedGap??null,scope:q.scope};
 }
 const groups=q.groups.map(g=>({key:g.key,policy:g.policy,reps:g.reps,validReps:g.validReps,complete:g.complete,metrics:g.metrics,admissibility:g.admissibility,simultaneous:g.simultaneous??null,legacyStatus:g.legacyStatus??null}));
 const designs=["joint","heterogeneousDesign"].includes(mode)?groups.map(g=>{const row=result.rows.find(v=>queueKey(mode,v,v.policy)===g.key),m=k=>g.metrics[k]?.mean??null;return {key:g.key,roster:row?.roster??null,operators:row?.operators??null,price:row?.price??null,gain:row?.gainActive===false?null:row?.gain??null,gainActive:row?.gainActive??null,on:row?.on??null,infoMode:row?.infoMode??null,cost:row?.cost??null,loss:m("loss"),failed:m("failureAll"),coverage:m("coverage"),fn:m("endFN"),fp:m("endFP"),sla:m("slaSuccess"),complete:g.complete,admissibility:g.admissibility.status,simultaneous:g.simultaneous?.status??null,legacyStatus:g.legacyStatus,legacyPareto:row?.pareto??false};}):[];
 const front=designFront(designs);designs.forEach(d=>d.pareto=front.includes(d.key));
 groups.forEach(g=>{const d=designs.find(v=>v.key===g.key);g.display=d?mode==="joint"?`s=${d.operators}; c=${d.price}; gain=${d.gain}`:`Кандидат ${d.key}: ${d.roster??""}; gain=${d.gain}; Q_on=${d.on}; ${d.infoMode??""}`:g.key;});
 return {schema:QUEUE_ANALYTICS_SCHEMA,mode,complete:q.complete,analysisComplete:q.analysisComplete??null,expected:q.expected,completed:q.completed,groups,designs,contrasts:q.contrasts,distributions:Object.fromEntries(Object.keys(QLABELS).map(k=>[k,queueRunDistribution(q,k)])),analytic:mode==="stationary"?analyticProfile(c,records[0]?.lambda):null,intervalScope:q.intervalScope,scope:"synthetic_model_not_operational_approval"};
}
export function selectQueue(c,result,records,key,rep="all"){
 const mode=c.queueExperiment,q=result.queue,alpha=c.alpha??.05;
 const matching=q.runs.filter(r=>r.key===key&&(rep==="all"||String(r.rep)===String(rep)));
 const valid=matching.filter(r=>r.planned!==false&&r.metrics.valid&&r.metrics.N!==0&&matching.filter(v=>v.rep===r.rep).length===1);
 const items=valid.flatMap(v=>{const r=records.find(r=>r.unit.rep===v.rep&&(mode==="stationary"||mode==="joint"&&queueKey(mode,r.unit)===key||mode==="heterogeneousDesign"&&queueKey(mode,r.unit)===key||!["stationary","joint","heterogeneousDesign"].includes(mode)&&r.outcomes?.some(o=>o.policy===v.policy)));return r?[{...v,record:r,outcome:r.outcomes?.find(o=>o.policy===v.policy)}]:[];});
 const metrics=Object.fromEntries(Object.keys(QLABELS).map(k=>[k,runStats(items.map(v=>value(v.metrics,k)),alpha)]));
 const eventRuns=items.filter(v=>Array.isArray(v.outcome?.events)).map(v=>v.outcome.events),balancesByClass=classOutcomeBalance(eventRuns,outcomeCounts,OUTCOMES),balance=balancesByClass.all.rows;
 const losses=Object.keys(LOSSES).map(k=>({kind:k,label:LOSSES[k],...runStats(items.map(v=>v.metrics.lossComponents?.[k]),alpha)})).filter(v=>v.n>0);
 const telemetry=aggregateTelemetry(items.map(v=>v.outcome?.telemetry).filter(Boolean),alpha);
 // Automation by arrival cohort, not calendar decision counts divided by arrivals.
 if(telemetry.length){
  const perRun=items.filter(v=>v.outcome?.telemetry&&Array.isArray(v.outcome.events)).map(v=>{
   const t=v.outcome.telemetry,rows=t.rows.map(()=>({n:0,a:0}));
   for(const e of v.outcome.events)if(e.t>=t.start&&e.t<t.end){const i=Math.max(0,Math.min(rows.length-1,Math.floor((e.t-t.start)/t.dt)));rows[i].n++;rows[i].a+=+(e.outcome==="automatic");}
   return rows.map(v=>ratio(v.a,v.n));
  });
  telemetry.forEach((v,i)=>{v.stats.cohortAutomation=runStats(perRun.map(a=>a[i]),alpha);});
 }
 const grid=delayGrid(mode==="stationary"?{service:c.service,deadline:c.deadline}:c);
 const cohortDecisions=cohortDecisionCurves(items.filter(v=>F(v.metrics.slaSuccess)&&Array.isArray(v.outcome?.events)).map(v=>v.outcome.events),grid,alpha);
 const delays={};
 for(const k of ["wait","service","sojourn","allExit"]){
  const curves=items.flatMap(v=>{
   if(mode==="stationary")return v.record.delayCurves?.[k]?[v.record.delayCurves[k]]:[];
   const es=v.outcome?.events;if(!es)return [];
   const served=es.filter(e=>e.outcome==="served"),samples=k==="wait"?served.map(e=>e.wait):k==="service"?served.map(e=>F(e.service)?e.service:e.finish-(e.handoff??e.t)-e.wait):k==="sojourn"?served.map(e=>e.finish-e.t):es.map(e=>e.finish-e.t);
   return [survival(samples,grid)];
  });
  delays[k]=commonSurvival(curves,alpha);
  if(mode==="stationary"&&k==="wait"&&items[0]?.record.stable){const r=items[0].record;delays[k]=delays[k].map(v=>({...v,exact:r.exactWaitProb*Math.exp(-(c.operators*c.service-r.lambda)*v.t)}));}
  if(mode==="stationary"&&k==="service"&&items[0]?.record.stable)delays[k]=delays[k].map(v=>({...v,exact:Math.exp(-c.service*v.t)}));
 }
 const diagnostics=items.map(v=>{const t=v.outcome?.telemetry,m=v.metrics;return {rep:v.rep,valid:v.metrics.valid,telemetryQueueResidual:t&&F(m.Lq)?mean(t.rows.map(r=>r.queue))-m.Lq:null,telemetryCapacityResidual:t&&F(m.availableCapacity)?mean(t.rows.map(r=>r.capacity))-m.availableCapacity:null,telemetryCompletionResidual:t&&F(m.calendarServedRate)?sum(t.rows.map(r=>r.completions))/(t.end-t.start)-m.calendarServedRate:null,waitObserved:m.waitServed?.mean??null,waitExact:m.exact?.Wq??null,LqObserved:m.Lq??null,LqExact:m.exact?.Lq??null,lossResidual:v.metrics.lossResidual??null,windowResidual:v.metrics.windowLedger?.residual??null,systemResidual:v.metrics.systemLedger?.residual??null,waitDelta:F(v.metrics.waitServed?.mean)&&F(v.metrics.exact?.Wq)?v.metrics.waitServed.mean-v.metrics.exact.Wq:null,LqDelta:F(v.metrics.Lq)&&F(v.metrics.exact?.Lq)?v.metrics.Lq-v.metrics.exact.Lq:null,telemetry:v.outcome?.telemetry?.schema??null};});
 const timeline=rep==="all"?[]:items.flatMap(v=>(v.outcome?.events??[]).filter(e=>F(e.t)&&F(e.finish)).map(e=>({id:e.id,from:e.t,handoff:e.handoff??e.t,start:e.outcome==="served"||e.phase==="service"?(e.handoff??e.t)+e.wait:null,finish:e.finish,outcome:e.outcome,operator:e.operator??null,phase:e.phase??null}))).sort((a,b)=>a.from-b.from||a.id-b.id);
 const operatorRows=items.flatMap(v=>(v.record.operatorStats??[]).filter(o=>o.policy===v.policy).map(o=>({...o,rep:v.rep})));
 const operators=[...new Set(operatorRows.map(o=>o.operator))].map(name=>{const a=operatorRows.filter(o=>o.operator===name);return {name,...Object.fromEntries(["availability","utilization","served","errorRate","activations","interruptions","activeHours","downHours"].map(k=>[k,runStats(a.map(o=>o[k]),alpha)]))};});
 return {key,rep,planned:c.queueReps,valid:items.length,available:matching.length,invalid:matching.length-items.length,metrics,balance,balanceN:balancesByClass.all.N,balanceRuns:balancesByClass.all.runs,balancesByClass,cohortDecisions,losses,telemetry,telemetryRuns:items.filter(v=>v.outcome?.telemetry).length,delays,diagnostics,timeline,operators,scope:"equal_weight_run_means_not_pooled_requests"};
}
export function queueCsv(rows){
 const keys=[...new Set(rows.flatMap(Object.keys))],quote=v=>{let s=String(v??"");if(typeof v==="string"&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return "\ufeff"+keys.map(quote).join(";")+"\n"+rows.map(r=>keys.map(k=>quote(r[k])).join(";")).join("\n");
}
export function metricExport(a){return (a.groups??[]).flatMap(g=>Object.entries(g.metrics).map(([metric,v])=>({key:g.key,policy:g.policy,complete:g.complete,metric,...v})));}
export function selectionExport(s){return {metrics:Object.entries(s.metrics).map(([metric,v])=>({key:s.key,rep:s.rep,metric,...v})),balance:s.balance,balancesByClass:Object.entries(s.balancesByClass??{}).flatMap(([classKey,v])=>v.rows.map(r=>({classKey,...r}))),cohortDecisions:(s.cohortDecisions??[]).flatMap(v=>["decision","correct"].map(metric=>({t:v.t,metric,cohortN:v.cohortN,...v[metric]}))),losses:s.losses,telemetry:s.telemetry.flatMap(v=>Object.entries(v.stats).map(([metric,x])=>({key:s.key,rep:s.rep,t:v.t,from:v.from,to:v.to,metric,...x}))),heatmap:s.telemetry.flatMap(v=>v.operators.map(o=>({t:v.t,...o}))),delays:Object.entries(s.delays).flatMap(([metric,rows])=>rows.map(v=>({metric,...v}))),diagnostics:s.diagnostics,timeline:s.timeline};}

// Presentation-only derived quantities. No admission decision is recomputed here.
import {runStats} from "./queueResults.js";
const F=Number.isFinite,mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const known=(v,n)=>Number.isInteger(n)&&n>0&&F(v?.mean)&&v.n===n;
export const P1_STATUS_LABELS={simulation_bound:"Модельные границы",empirical_pass:"Эмпирически допустимо",empirical_violation:"Наблюдаемое нарушение",unresolved:"Недостаточно данных",incomplete:"Неполная серия",proven_infeasible:"Недопустимость доказана в M15",no_feasible_candidate:"Допустимый кандидат не найден",feasible_library:"Допустимая политика найдена",not_evaluated:"Не рассчитано"};
export function evidenceStatus(g){
 if(!g?.complete)return "incomplete";
 const status=g.admissibility?.status??g.empiricalStatus;
 if(status==="empirical_pass"&&(g.simultaneous?.status==="simulation_bound"||g.certified===true))return "simulation_bound";
 if(["empirical_pass","empirical_violation","unresolved","incomplete"].includes(status))return status;
 return "unresolved";
}
export function gateDisplay(g,metric){
 const gate=g?.gates?.find(v=>v.metric===metric)??g?.admissibility?.gates?.find(v=>v.metric===metric);
 const sim=g?.simultaneous?.bounds?.find(v=>v.metric===metric);
 const status=gate?.empiricalStatus??gate?.status??"unknown",observed=F(gate?.observed)?gate.observed:null,limit=F(gate?.limit)?gate.limit:null,bound=F(sim?.bound)?sim.bound:F(gate?.bound)?gate.bound:null;
 const margin=F(observed)&&F(limit)&&status!=="unknown"?(gate.direction==="min"?observed-limit:gate.direction==="max"?limit-observed:null):null;
 return {metric,gateStatus:status,observed,limit,bound,margin,n:g?.stats?.[metric]?.n??g?.metrics?.[metric]?.n??null,direction:gate?.direction??null};
}
export function policyDomainSummary(groups,policy,phase,expectedCells=16,expectedReps=null){
 const a=groups.filter(g=>g.policy===policy&&g.phase===phase),unique=new Set(a.map(g=>g.cell)),complete=a.length===expectedCells&&unique.size===expectedCells&&a.every(g=>g.complete);
 const fields=["coverage","slaSuccess","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign","endFN","endFP","failureAll","lossIncludingDrain"];
 const worst=Object.fromEntries(fields.map(metric=>{const vals=a.map(g=>g.stats?.[metric]);const usable=complete&&vals.every((v,i)=>known(v,expectedReps??a[i].n));return [metric,usable?(["coverage","slaSuccess","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign"].includes(metric)?Math.min:Math.max)(...vals.map(v=>v.mean)):null];}));
 const statuses=a.map(evidenceStatus),counts=Object.fromEntries(["simulation_bound","empirical_pass","empirical_violation","unresolved","incomplete"].map(k=>[k,statuses.filter(v=>v===k).length]));
 return {policy,phase,expectedCells,complete,worst,counts,empiricalCells:counts.empirical_pass+counts.simulation_bound,certifiedCells:counts.simulation_bound,scope:"worst_of_complete_cell_run_means_not_joint_realization"};
}
export function scenarioGrid(groups,phase,policy,metric){
 return groups.filter(g=>g.phase===phase&&g.policy===policy).map(g=>{const [load,outage,quality,sla]=g.cell.split("|");return {cell:g.cell,load:Number(load),outage,quality,sla:Number(sla),status:evidenceStatus(g),...gateDisplay(g,metric)};});
}
export function projectEvidence(designs,groups,metric){
 return designs.map(d=>{const g=groups.find(v=>v.key===d.key);return {key:d.key,operators:d.operators,coverage:d.coverage,cost:d.cost,loss:d.loss,on:d.on,gain:d.gain,gainActive:d.gainActive,infoMode:d.infoMode,roster:d.roster,status:evidenceStatus(g),...gateDisplay(g,metric)};});
}
export function synchronizedQueueRows(telemetry){
 const keys=["arrivals","escalations","completions","automatic","capacity","queue","pending","cohortAutomation","active","available","busy","down","reserveActive","reservePending","reserveBusy"];
 return telemetry.map(v=>({t:v.t,from:v.from,to:v.to,...Object.fromEntries(keys.map(k=>[k,F(v.stats?.[k]?.mean)?v.stats[k].mean:null])),queueLow:F(v.stats?.queue?.low)?v.stats.queue.low:null,queueHigh:F(v.stats?.queue?.high)?v.stats.queue.high:null}));
}
// All incoming measured requests, including unsuccessful outcomes.
export function cohortDecisionCurves(eventRuns,grid,alpha=.05){
 const runs=eventRuns.filter(es=>Array.isArray(es)&&es.length>0&&es.every(e=>F(e.t)&&F(e.finish)&&e.finish>=e.t&&F(e.slaDeadline)));
 const decision=e=>e.outcome==="automatic"||e.outcome==="served";
 const samples=runs.map(es=>({n:es.length,decision:es.filter(decision).map(e=>e.finish-e.t).sort((a,b)=>a-b),correct:es.filter(decision).every(e=>[0,1].includes(e.action)&&[0,1].includes(e.x))?es.filter(e=>decision(e)&&e.action===e.x).map(e=>e.finish-e.t).sort((a,b)=>a-b):null}));
 if(!samples.length)return [];
 const count=(a,t)=>{let l=0,h=a.length;while(l<h){const m=(l+h)>>1;if(a[m]<=t+1e-10)l=m+1;else h=m;}return l;};
 return grid.filter(t=>F(t)&&t>=0).map(t=>({t,decision:runStats(samples.map(v=>count(v.decision,t)/v.n),alpha),correct:runStats(samples.map(v=>v.correct===null?null:count(v.correct,t)/v.n),alpha),cohortN:samples.reduce((s,v)=>s+v.n,0)}));
}
export function classOutcomeBalance(eventRuns,outcomeCounts,labels){
 return Object.fromEntries([["all",null],["threat",1],["benign",0]].map(([key,x])=>{
  const rows=eventRuns.filter(Array.isArray).map(es=>outcomeCounts(x===null?es:es.filter(e=>e.x===x))).filter(r=>r.valid&&r.N>0);
  return [key,{N:rows.reduce((s,v)=>s+v.N,0),runs:rows.length,rows:Object.keys(labels).map(kind=>({kind,label:labels[kind],count:rows.reduce((s,v)=>s+v.counts[kind],0),share:mean(rows.map(v=>v.counts[kind]/v.N)),runs:rows.length}))}];
 }));
}
export function queueConclusion(g,analysisComplete,mode){
 if(mode==="stationary")return {status:g?.admissibility?.status??"unresolved",missing:[],violations:[],text:g?.admissibility?.status==="stationary_reference_exists"?"Стационарный аналитический эталон существует; это не оценка безопасности ИМАС.":g?.admissibility?.status==="stationary_reference_absent"?"Стационарный эталон отсутствует; конечная имитация не доказывает стационарность.":"Недостаточно валидных повторов для сопоставления с эталоном."};
 const s=evidenceStatus(g),gate=g?.admissibility?.gates??g?.gates??[],missing=gate.filter(v=>(v.empiricalStatus??v.status)==="unknown").map(v=>v.metric),violations=gate.filter(v=>(v.empiricalStatus??v.status)==="violation").map(v=>v.metric);
 return {status:s,missing,violations,analysisComplete:analysisComplete===true,text:s==="simulation_bound"?"В исследованной модели выполнены заявленные одновременные границы. Не является разрешением на эксплуатацию.":s==="empirical_pass"?"Наблюдаемые ограничения выполнены; строгие границы не подтверждены.":s==="empirical_violation"?"Наблюдается нарушение хотя бы одного ограничения; это не доказательство отсутствия всех допустимых политик.":s==="unresolved"?"Недостаточно определённых обязательных показателей; допуск не установлен.":"Серия неполна; научный вывод предварительный."};
}

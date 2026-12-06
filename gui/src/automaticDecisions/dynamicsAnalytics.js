import {verifiedLedger} from "./dynamicsP0Audit.js";
// Read-only P1 analytics; no modification of calibrated decision rules.
export const DYNAMICS_ANALYTICS_SCHEMA="dynamics-p1-1";
const finite=Number.isFinite,mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
export const METRICS={loss:"Полные потери",coverage:"Автоматизация",fn:"Условная FN",fp:"Условная FP",cumulativeLoss:"Накопленные потери",miss:"Совместная масса FN",false:"Совместная масса FP",violation:"Масса нарушения риска",delay:"Задержка / запросы",gain:"Парный выигрыш",upperRisk:"Верхняя граница риска",stressLoss:"Потери при стрессе",nominalValue:"Номинальное ожидание",mcLoss:"Имитационная оценка"};
export const RATES=new Set(["coverage","fn","fp","miss","false","violation","falseAlarm","detectionRate","powerLower","falseAlarmUpper","stressCoverage"]);
export const MAIN=["loss","coverage","fn","fp"];
const t95=[null,12.706,4.303,3.182,2.776,2.571,2.447,2.365,2.306,2.262,2.228,2.201,2.179,2.160,2.145,2.131,2.120,2.110,2.101,2.093,2.086,2.080,2.074,2.069,2.064,2.060,2.056,2.052,2.048,2.045];
export function distribution(values,{interval=true}={}){
 const a=values.filter(finite),n=a.length,expected=values.length;
 // No silent available-case averaging: every requested replicate must be defined.
 if(!n||n!==expected)return {n,expected,mean:null,sd:null,min:null,max:null,low:null,high:null};
 const m=mean(a),sd=n>1?Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(n-1)):null,h=interval&&n>1&&n<=30?t95[n-1]*sd/Math.sqrt(n):null;
 return {n,expected,mean:m,sd,min:Math.min(...a),max:Math.max(...a),low:h===null?null:m-h,high:h===null?null:m+h};
}
const same=(a,b)=>a===b;
const scenario=(r,c)=>r.unit?.shift??(c.experiment==="adaptive"?c.shift:null);
const replica=r=>r.unit?.rep??0;
const uniq=a=>[...new Set(a)];
const array=a=>Array.isArray(a)?a:[];
const keyOf=(p,s)=>JSON.stringify([p,s]);
const empirical=c=>!["pomdp","robustVOI"].includes(c.experiment);
const metrics=[...MAIN,"cumulativeLoss","miss","false","violation","delay","upperRisk"];
export function buildDynamicsAnalytics(c,d,records,complete){
 if(!d)return null;
 const checks=d.ledgerChecks??[],series=d.requestSeries??[],rows=d.rows??[],paired=d.paired??[];
 const invalid=r=>{if(!empirical(c))return false;const v=checks.find(x=>x.key===r.key&&x.rep===r.rep);return !verifiedLedger(v,c.experiment==="scenarioP2");};
 const policies=(d.policies??[]).map(p=>{
  const a=rows.filter(r=>r.key===p.key),expected=records.filter(r=>same(scenario(r,c),p.shift)).map(replica),distinct=uniq(a.map(r=>r.rep)).length===a.length,valid=a.length>0&&a.length===expected.length&&distinct&&expected.every(rep=>a.some(r=>r.rep===rep))&&a.every(r=>!invalid(r));
  const stats=Object.fromEntries(metrics.map(k=>[k,distribution(a.map(r=>valid?r[k]:null),{interval:empirical(c)})]));
  const g=paired.filter(r=>r.key===p.key),control=g[0]?.control,controlKey=keyOf(control,p.shift),controlOK=g.every(x=>{const r=rows.find(v=>v.key===controlKey&&v.rep===x.rep);return r&&!invalid(r)&&x.control===control&&a.some(v=>v.rep===x.rep)&&finite(x.gain)&&Math.abs(x.gain-(r.loss-a.find(v=>v.rep===x.rep).loss))<=1e-8*Math.max(1,Math.abs(x.gain));});
  const gain=distribution(g.map(r=>valid&&controlOK&&g.length===a.length&&uniq(g.map(v=>v.rep)).length===g.length?r.gain:null),{interval:empirical(c)});
  return {...p,valid,stats,gain,control:control??null};
 });
 const trajectories=policies.map(p=>{
  const a=series.filter(s=>s.key===p.key),first=a[0]?.points??[],compatible=p.valid&&a.length===p.reps&&uniq(a.map(v=>v.rep)).length===a.length&&a.every(s=>!invalid(s))&&a.every(s=>s.points.length===first.length&&s.points.every((v,i)=>v.start===first[i].start&&v.end===first[i].end));
  return {key:p.key,compatible,points:compatible?first.map((v,i)=>({start:v.start,end:v.end,n:v.n,stats:Object.fromEntries([...MAIN,"cumulativeLoss","violation"].map(k=>[k,distribution(a.map(s=>s.points[i][k]))]))})):[]};
 });
 const contexts=uniq(policies.map(p=>p.shift)).map(shift=>({shift,reps:uniq(records.filter(r=>same(scenario(r,c),shift)).map(replica)).sort((a,b)=>a-b)}));
 return {auditSchema:d.auditSchema??null,parameterManifest:d.parameterManifest??null,schema:DYNAMICS_ANALYTICS_SCHEMA,sourceSchema:d.schema,experiment:c.experiment,complete:!!complete&&d.complete===true,completed:d.completed,planned:d.planned,policies,trajectories,contexts,bounds:d.bounds??[],recovery:d.recoveries??[],checks,paired,scope:"descriptive_synthetic_or_model_expectation",intervalScope:empirical(c)?"approximate_pointwise_student_over_complete_replicates":"none_for_model_expectations",operationalApproval:false};
}
export function selectDynamics(a,c,records,d,shift,policy,rep="all"){
 const ctx=a.contexts.find(v=>same(v.shift,shift))??a.contexts[0],s=ctx?.shift??null,policies=a.policies.filter(v=>same(v.shift,s)),p=policies.find(v=>v.key===policy)??policies[0];
 const selectedRep=rep==="all"?"all":ctx?.reps.includes(Number(rep))?Number(rep):"all";
 const record=selectedRep==="all"?null:records.find(r=>same(scenario(r,c),s)&&replica(r)===selectedRep);
 const row=selectedRep==="all"?null:d.rows.find(v=>v.key===p?.key&&v.rep===selectedRep);
 const raw=record?.summary?.find(v=>v.policy===p?.policy);
 const series=(d.requestSeries??[]).find(v=>v.key===p?.key&&v.rep===selectedRep);
 const check=a.checks.find(v=>v.key===p?.key&&v.rep===selectedRep);
 const valid=selectedRep==="all"?p?.valid:!!row&&d.rows.filter(v=>v.key===p?.key&&v.rep===selectedRep).length===1&&(!empirical(c)||verifiedLedger(check,c.experiment==="scenarioP2"));
 const stats=selectedRep==="all"?p?.stats:Object.fromEntries(metrics.map(k=>[k,distribution([valid?row?.[k]:null],{interval:false})]));
 const points=selectedRep==="all"?a.trajectories.find(v=>v.key===p?.key)?.points??[]:valid?(series?.points??[]).map(v=>({start:v.start,end:v.end,n:v.n,stats:Object.fromEntries([...MAIN,"cumulativeLoss","violation"].map(k=>[k,distribution([v[k]],{interval:false})]))})):[];
 const eligibleRep=x=>x.key===p?.key&&(selectedRep==="all"||x.rep===selectedRep);
 return {shift:s,ctx,policies,p,rep:selectedRep,record,row,raw,stats,points,valid,recovery:a.recovery.filter(eligibleRep).map(v=>valid?v:{...v,sourceStatus:v.status,status:"unavailable",fiveCriteriaStatus:"unavailable",time:null,confirmedAt:null,censorAt:null}),checks:a.checks.filter(eligibleRep),records:records.filter(r=>same(scenario(r,c),s))};
}
export function empiricalFront(policies,criteria=MAIN){
 const a=policies.filter(p=>p.valid&&criteria.every(k=>finite(p.stats[k]?.mean)));
 const v=(p,k)=>p.stats[k].mean;
 return a.filter(p=>!a.some(q=>q!==p&&criteria.every(k=>k==="coverage"?v(q,k)>=v(p,k):v(q,k)<=v(p,k))&&criteria.some(k=>v(q,k)!==v(p,k)))).map(p=>p.key);
}
// Run-length encoding, preserves every transition; no interpolation of states.
export function stateRuns(events,read){
 const out=[];for(const e of events??[]){if(!Number.isInteger(e.t))continue;const state=read(e)??null,last=out.at(-1);if(last&&last.end===e.t&&last.state===state)last.end=e.t+1;else out.push({start:e.t,end:e.t+1,state});}return out;
}
export function recordDiagnostics(c,r){
 if(!r)return null;
 const trace=r.trace??[],keys=uniq(trace.flatMap(v=>Object.keys(v))).filter(k=>trace.some(v=>finite(v[k])));
 const fields=names=>names.filter(k=>keys.includes(k));
 const detector=fields(["scanScore","eScore","score","cusumScore","phScore","adwinScore","bocpdScore","mmdScore","triggerAlarm"]);
 const effective=fields(["effectiveN","uniformN","multiMinN","cusumN","phN","adwinN","bocpdN","mmdN"]);
 const windows=fields(["activeWindow","multiWindow","cal0","cal1","train0","train1","val0","val1"]);
 const audits=fields(["released","auditRequested","auditReleased","auditRandomReleased","audits","auditTraining"]);
 const states=[];
 if(c.experiment==="scenarioP2")states.push({name:"P2: отзыв и контрольный допуск",runs:stateRuns(r.events,e=>e.phase)});
 if(c.experiment==="admission"){states.push({name:"Фаза повторного допуска",runs:stateRuns(r.events,e=>e.phase)},{name:"Статус исходного допуска (журнал)",runs:stateRuns(r.events,e=>e.certificateStatus)});}
 if(c.experiment==="weighted"&&r.detectors)r.detectors.forEach((v,i)=>states.push({name:v.name,runs:stateRuns(r.events,e=>e.phases?.[i])}));
 if(c.experiment==="monitor"){
  array(r.summary).forEach((v,i)=>{if(array(r.events).some(e=>typeof e.revoked?.[i]==="boolean"))states.push({name:v.policy+" (исходный отзыв)",runs:stateRuns(r.events,e=>typeof e.revoked?.[i]==="boolean"?e.revoked[i]?"Исходный допуск отозван":"Нет зарегистрированного отзыва":null)});});
  if(r.events?.some(e=>e.recoveryPhase!==undefined))states.push({name:"Восстановление после e-сигнала",runs:stateRuns(r.events,e=>e.recoveryPhase)});
 }
 const partition=[];
 if(c.experiment==="regroup"){const names=r.summary?.map(v=>v.policy)??[];if(r.events?.some(e=>Array.isArray(e.partitions)))names.forEach((name,i)=>partition.push({name,runs:stateRuns(r.events,e=>e.partitions?.[i])}));else partition.push({name:"Активная перегруппировка",runs:stateRuns(r.events,e=>e.partition)});}
 const economics=(r.economics?.realizations??r.commits?.filter(v=>v.comparison)??[]).map((v,i)=>({index:i+1,start:v.start,end:v.endExclusive,lower:v.forecastLower??v.comparison?.lowerNPV??null,upper:v.forecastUpper??v.comparison?.upperNPV??null,realized:v.realizedNPV??null,complete:v.complete??(finite(v.endExclusive)&&v.endExclusive<=c.steps),from:v.from??null,to:v.to??v.partition??null}));
 const voi=array(r.policies).flatMap(p=>(p.rootOptions??[]).map(o=>({policy:p.mode,source:r.appliedModel?.sources?.[o.query]?.name??String(o.query),queryUpper:o.queryUpper,queryLower:o.queryLower,minimaxVOI:o.minimaxVOI,uniformVOILower:o.uniformVOILower,cost:o.cost,selected:p.root?.query===o.query})));
 const history=r.long?.history??r.resources?.history??r.controlled?.history??[];
 const signals=[["Сигнал базовой адаптации",r.alarm],["Сигнал взвешенной адаптации",r.firstAlarm],["Многомасштабный сигнал",r.multiAlarm],["Оконный сигнал",r.scanAlarm],["e-сигнал",r.eAlarm],["Обучение восстановления",r.recovery?.fitAt],["Проверка восстановления",r.recovery?.gateAt]].filter(([,t])=>Number.isInteger(t)).map(([detail,t])=>({t,type:"signal_or_check",detail}));
 for(const v of array(r.detectors))for(const [type,t] of [["alarm",v.alarm],["fit",v.fitAt],["gate",v.gateAt]])if(Number.isInteger(t))signals.push({t,type,detail:v.name});
 const resourceActions=array(r.resources?.actions).filter(v=>v.kind==="query").map(v=>({agent:v.name,quota:v.quota,capacity:v.capacity,initialTokens:v.initialTokens,refill:v.refill,units:v.units,cooldown:v.cooldown,delay:v.delay,cost:v.cost}));
 return {trace,detector,effective,windows,audits,states,partition,economics,voi,history,agents:r.agentStats??[],eligibility:r.resources?.initialEligibility??r.long?.initialEligibility??[],blocked:(r.resources?.policyStats??[]).flatMap(p=>(p.blocked??[]).map(v=>({policy:p.policy,agent:v.agent,reason:v.reason,expectedBlockedEpochs:v.nominal}))),plans:r.plans??{},resourceActions,queryCounts:array(r.queryCounts).map((count,g)=>({group:g+1,count})),summary:r.summary??[],changes:fields(["groups","changes","searches"]),costs:fields(["searchCost","operatingCost","netRealized"]),events:[...signals,...array(r.transitions).map(v=>({t:v.t,type:"phase",detail:v.phase,reason:v.reason})),...array(r.alarms).map(v=>({t:v.t,type:"alarm",detail:v.feature})),...array(r.updates).filter(v=>finite(v.t)).map(v=>({t:v.t,type:"update",detail:v.selected??v.partition??v.changed})),...array(r.attempts).map(v=>({t:v.at,type:"gate",detail:v.selected}))].filter(v=>finite(v.t)).sort((a,b)=>a.t-b.t)};
}
// Bounded view, including DAG references; branch labels are native when present.
export function policyTree(plan,maxNodes=100,maxDepth=5){
 if(!plan)return {nodes:[],edges:[],truncated:false};const nodes=[],edges=[],seen=new Map();let truncated=false;
 const visit=(value,depth,parent,branch)=>{
  if(value==null)return;
  if(depth>maxDepth||nodes.length>=maxNodes){truncated=true;return;}
  const ref=typeof value==="string"?value:null,v=ref!==null?plan.states?.[ref]:value;if(!v||typeof v!=="object")return;
  if(ref!==null&&seen.has(ref)){edges.push({from:parent,to:seen.get(ref),branch,reference:true});return;}
  const id=nodes.length;if(ref!==null)seen.set(ref,id);
  const label=typeof v.action==="string"?v.action:v.type==="stop"||Number.isInteger(v.a)?["Не реагировать","Реагировать","Эскалация"][v.a]??"Остановка":Number.isInteger(v.i)?"Действие "+v.i:v.type??"Узел";
  nodes.push({id,depth,label,t:finite(v.t)?v.t:finite(v.time)?v.time:null,upper:finite(v.upper)?v.upper:null,nominal:finite(v.nominal)?v.nominal:null});
  if(parent!==null)edges.push({from:parent,to:id,branch,reference:false});
  (v.children??[]).forEach((w,i)=>visit(w,depth+1,id,w?.observation??"Ветвь "+(i+1)));
 };
 visit(plan.states?plan.root:plan,0,null,null);return {nodes,edges,truncated};
}
export function exportRows(selection){
 const s=selection;
 return s.points.flatMap(p=>Object.entries(p.stats).map(([metric,v])=>({policy:s.p?.policy,shift:s.shift,rep:s.rep,start:p.start,end:p.end,metric,...v})));
}
// Spreadsheet formula protection for text fields; numeric values stay numeric.
export function safeCsv(rows){
 const keys=uniq(rows.flatMap(Object.keys)),q=v=>{let s=v==null?"":typeof v==="object"?JSON.stringify(v):String(v);if(typeof v==="string"&&/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return "\ufeff"+keys.map(q).join(";")+"\n"+rows.map(r=>keys.map(k=>q(r[k])).join(";")).join("\n");
}

export function transitionProfile(points,recoveries){
 const extrema=(a,k,minimum=false)=>{const v=a.map(p=>p.stats[k]?.mean);return v.length&&v.every(finite)?v.reduce((s,x)=>minimum?Math.min(s,x):Math.max(s,x)):null;};
 return recoveries.map(r=>{const a=points.filter(p=>p.start>=r.changeAt&&p.end<=r.horizon),pre=points.filter(p=>p.end<=r.changeAt).at(-1),peak=extrema(a,"loss");
 return {rep:r.rep,changeAt:r.changeAt,horizon:r.horizon,peakLoss:peak,minCoverage:extrema(a,"coverage",true),peakFN:extrema(a,"fn"),peakFP:extrema(a,"fp"),preLoss:pre?.stats.loss?.mean??null,overshoot:finite(peak)&&finite(pre?.stats.loss?.mean)?peak-pre.stats.loss.mean:null};});
}

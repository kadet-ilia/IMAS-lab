// ISAP E1 single trace: deterministic scientific views, not an independent replay.
import {GatewayError} from "../core/gateway.mjs";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {traceMetric,auditTrace} from "../../gui/src/trustTraceDiagnostics.js";
import {trustSeparation,pairedEffect,phaseMetrics} from "../../gui/src/trustAnalytics.js";
import {scientificChecks,traceAblation,verifyRobustnessSnapshots} from "../../gui/src/trustScientific.js";
const fail=()=>{throw new GatewayError("ISAP_E1_SOURCE_INCOMPLETE");};
const finite=Number.isFinite, sum=a=>a.reduce((s,x)=>s+x,0), avg=a=>a.length?sum(a)/a.length:null;
const range=a=>a.length?{n:a.length,min:a.reduce((x,y)=>Math.min(x,y),Infinity),max:a.reduce((x,y)=>Math.max(x,y),-Infinity),mean:avg(a)}:{n:0,min:null,max:null,mean:null};
const stats=(rows,k)=>range(rows.map(r=>r[k]).filter(finite));
const pick=(r,keys)=>Object.fromEntries(keys.map(k=>[k,r[k]??null]));
const fields=["isolationScore","localTrust","reputation","eigenReputation","weightedRecommendation"];
const methods=TRUST_METHOD_IDS;
export const E1_BLOCKS=Object.freeze([
 ["decisions","Динамика решений и оценок","Оценки M1–M4, эталон, фазы, покрытие и порядок вычисления."],
 ["trust","Динамика доверия: отдельный показатель","Локальный, глобальный, интегральный и управляющий индексы; активные классы; до/после свидетельств."],
 ["attack","Профиль деструктивного воздействия","Различай заданную интенсивность и доставленные предложения."],
 ["separation","Разделимость доверия","AUC, зазоры, активные классы; отсутствие класса не означает AUC=1."],
 ["detection","Динамика обнаружения и ложных изоляций","Первичные события, накопленное обнаружение, текущая изоляция, цензурирование."],
 ["matrix","Матрица прямого доверия","Направленные блоки H→H, H→B, B→H, B→B; только наблюдаемые активные пары."],
 ["confusion","Матрица ошибок обнаружения","Уникальные агенты и знаменатели, не текущие управляющие состояния."],
 ["states","Состояния агентов","Истинный класс и управляющее состояние, включая агент-такты."],
 ["errors_abs","Погрешность: абсолютные показатели","RMSE, MAE, bias, максимум, покрытие и правильность."],
 ["errors_relative","Погрешность: относительные и парные показатели","Нулевая база, знак эффекта, сравнимые такты M3/M4."],
 ["decomposition","Декомпозиция робастного агрегирования","Размеры выборки, ограничение, усечение, веса, проекция."],
 ["residual","Остаточное влияние нарушителей","Прямой вес и косвенный эффект изменения состава выборки."],
 ["network","Сетевая и функциональная диагностика","Баланс сообщений, ограничения транспорта, сохранение функциональности."],
 ["weights","Концентрация доверительных весов","Эффективный размер и максимальный нормированный вес."],
 ["availability","Доступность свидетельств и корректных агентов","Доставка условна по сформированным сообщениям, память и восстановление."],
 ["robustness","Достаточные условия робастности","Проверка предпосылок и диапазона до проекции, не доказательство сходимости."],
 ["phases","Сравнительная таблица по фазам","Сравнивай одинаковые интервалы, не объединяй несмежные фазы без оговорки."],
 ["ablation","Абляция оператора M4","Одинаковые выборки; отключение оператора не является новым контроллером."],
 ["criteria","Научные критерии H1–H9","Инженерные критерии, незаданные пороги и неприменимость."],
 ["events","События изоляции","Первичные и повторные события, период восстановления и задержки."]
].map(([id,title,focus])=>Object.freeze({id,title,focus,required:true})));
export function e1ScientificViews(r){
 const s=r.series,c=r.configuration,a=r.analytics;
 if(r.partial!==false||!Array.isArray(s)||!s.length||s.length!==c?.n_steps||s.some((x,i)=>x.step!==i+1)||
   !r.trace_integrity?.valid||!Array.isArray(r.agents)||!Array.isArray(r.metrics)||!auditTrace(r,methods).valid||
   !Array.isArray(r.reputation)||!Array.isArray(r.states)||!Array.isArray(r.events)||
   !Array.isArray(a?.snapshots)||!a.snapshots.length||!Array.isArray(a.aggregation_series)||
   a.aggregation_series.length!==s.length||!Array.isArray(a.detection_timeline)||a.detection_timeline.length!==s.length||
   !Array.isArray(r.network_series)||r.network_series.length!==s.length)fail();
 const T=s.length,N=r.agents.length;
 if(!N||r.reputation.length!==T*N||r.states.length!==T*N)fail();
 const agentById=new Map(r.agents.map(x=>[x.agent,x]));
 if(agentById.size!==N||Array.from({length:N},(_,i)=>i+1).some(id=>!agentById.has(id)))fail();
 for(const arr of [r.reputation,r.states]){
  const seen=new Set();
  for(const x of arr){
   const key=x.step+":"+x.agent;
   if(!Number.isInteger(x.step)||x.step<1||x.step>T||!agentById.has(x.agent)||agentById.get(x.agent).byzantine!==x.byzantine||seen.has(key))fail();
   seen.add(key);
  }
 }
 if(a.detection_timeline.some((x,i)=>x.step!==i+1)||r.network_series.some((x,i)=>x.step!==i+1))fail();
 const snapSteps=new Set();
 for(const z of a.snapshots){
  if(!Number.isInteger(z.step)||z.step<1||z.step>T||snapSteps.has(z.step)||z.n!==N||
    !Array.isArray(z.direct)||z.direct.length!==N*N||!Array.isArray(z.evidence_counts)||z.evidence_counts.length!==N*N||
    !Array.isArray(z.active_before)||z.active_before.length!==N||!Array.isArray(z.aggregation?.points))fail();
  snapSteps.add(z.step);
 }
 const attack=s.filter(x=>x.attack_active===1),audit=r.isolation_audit,agg=a.aggregation_series,activeAgg=agg.filter((_,i)=>s[i].attack_active===1);
 const first=audit.first_attack_step,det=a.detection_timeline;
 if(agg.some((x,i)=>!x||x.available!==s[i].available_agents||x.retained!==s[i].robustness.retained_count||x.bad_before!==s[i].robustness.byzantine_available||!Number.isInteger(x.bad_after)||x.bad_after<0||x.bad_after>x.bad_before||x.bad_after>x.retained))fail();
 const eventCount=new Map(),eventTimes=new Map();
 for(const e of r.events){
  if(!agentById.has(e.agent)||!Number.isInteger(e.step)||e.step<1||e.step>T)fail();
  eventCount.set(e.agent,(eventCount.get(e.agent)||0)+1);
  if(!eventTimes.has(e.agent))eventTimes.set(e.agent,[]);
  eventTimes.get(e.agent).push(e.step);
 }
 const uniqueTicks=new Set([1,T]);
 const addTick=t=>{if(Number.isInteger(t)&&t>=1&&t<=T)uniqueTicks.add(t);};
 for(const t of [first-1,first,first+1,r.events[0]?.step,r.events[0]?.step+1,audit.all_detected_delay_steps===null?null:first+audit.all_detected_delay_steps,audit.all_detected_delay_steps===null?null:first+audit.all_detected_delay_steps+1])if(first!==null)addTick(t);
 for(const m of methods){
  const max=s.reduce((b,x)=>finite(x[m])&&(!b||Math.abs(x[m]-x.truth)>Math.abs(b[m]-b.truth))?x:b,null);
  addTick(max?.step);
 }
 for(const q of [.25,.5,.75])addTick(Math.max(1,Math.round(T*q)));
 const ticks=[...uniqueTicks].sort((x,y)=>x-y),tickSet=new Set(ticks);
 const reps=new Map();
 for(const x of r.reputation){if(!reps.has(x.step))reps.set(x.step,[]);if(x.active_before)reps.get(x.step).push(x);}
 const sep=s.map(x=>({step:x.step,...Object.fromEntries(fields.map(k=>[k,trustSeparation(reps.get(x.step)||[],k)]))}));
 const smallSep=sep.filter(x=>tickSet.has(x.step));
 const aucSummary=Object.fromEntries(fields.map(k=>[k,{all:stats(sep.map(x=>x[k]),"auc"),attack:stats(sep.filter(x=>s[x.step-1].attack_active).map(x=>x[k]),"auc")}]));
 const selected=s.filter(x=>tickSet.has(x.step));
 const stateCounts={},attackStates={};
 for(const x of r.states){const k=(x.byzantine?"B":"H")+":"+x.state;stateCounts[k]=(stateCounts[k]||0)+1;if(s[x.step-1].attack_active)attackStates[k]=(attackStates[k]||0)+1;}
 const matrix=a.snapshots.filter(z=>tickSet.has(z.step)||z===a.snapshots[0]||z===a.snapshots.at(-1)).map(z=>{
  const groups={HH:[],HB:[],BH:[],BB:[]};
  for(let i=0;i<N;i++)for(let j=0;j<N;j++){
   const k=i*N+j;if(i===j||!z.active_before[i]||!z.active_before[j]||!(z.evidence_counts[k]>0)||!finite(z.direct[k]))continue;
   const g=(agentById.get(i+1)?.byzantine?"B":"H")+(agentById.get(j+1)?.byzantine?"B":"H");
   groups[g].push(z.direct[k]);
  }
  return {step:z.step,groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,range(v)]))};
 });
 const compactPhase=phaseMetrics(s,c.correctness_tolerance);
 const phaseByIntensity=new Map();
 for(const x of s){if(!phaseByIntensity.has(x.attack_intensity))phaseByIntensity.set(x.attack_intensity,[]);phaseByIntensity.get(x.attack_intensity).push(x);}
 const phaseGroups=[...phaseByIntensity].map(([intensity,rows])=>({intensity,ticks:rows.length,methods:methods.map(m=>traceMetric(rows,m,c.correctness_tolerance))}));
 // Keep whole-run statistics and document sample selection. Detailed raw source is separate.
 const phaseRows=compactPhase.length<=8?compactPhase:[...compactPhase.slice(0,4),...compactPhase.slice(-4)];
 const ab=traceAblation(r), robust=verifyRobustnessSnapshots(r);
 const evidence=(label,value,sources,denominator,kind="derived")=>({label,value,sources,denominator,kind});
 const out={};
 const block=(id,...values)=>{out[id]=values;};
 const statMethods=rows=>Object.fromEntries(methods.map(m=>[m,traceMetric(rows,m,c.correctness_tolerance)]));
 block("decisions",evidence("Метрики на всём горизонте",statMethods(s),["/series"],"Все такты; RMSE/MAE по определённым решениям"),
  evidence("Контрольные такты",selected.map(x=>pick(x,["step","truth",...methods])),["/series"],"Начало, конец, границы атаки/изоляции, максимальные ошибки методов и квартильные такты","selected_rows"));
 block("trust",evidence("Средние и диапазоны групп на контрольных тактах",smallSep.map(x=>({step:x.step,...Object.fromEntries(fields.map(k=>[k,pick(x[k],["honest_mean","bad_mean","honest_n","bad_n"])]))})),["/reputation"],"Только active_before; null при отсутствии группы","selected_rows"));
 block("attack",evidence("Расписание и фактическая экспозиция",{first,attackTicks:attack.length,intensity:stats(s,"attack_intensity"),availableBad:stats(attack.map(x=>x.robustness),"byzantine_available")},["/series","/isolation_audit"],"Весь горизонт; доступные нарушители только во время атаки"));
 block("separation",evidence("AUC на полном горизонте",aucSummary,["/reputation","/series"],"Только такты с обоими активными классами"),
  evidence("Разделимость на контрольных тактах",smallSep.map(x=>({step:x.step,...Object.fromEntries(fields.map(k=>[k,pick(x[k],["auc","strict_gap","mean_gap","honest_n","bad_n"])]))})),["/reputation"],"Только active_before","selected_rows"));
 block("detection",evidence("Первичная изоляция и ошибки",pick(audit,["first_attack_step","attack_eligible_count","detected_count","undetected_count","unexposed_count","detection_rate","mean_detection_delay_steps","all_detected_delay_steps","right_censored_count","premature_byzantine_count","honest_count","false_honest_count","false_honest_rate"]),["/isolation_audit"],"Уникальные агенты"),
  evidence("Контрольные такты",det.filter(x=>tickSet.has(x.step)).map(x=>({...pick(x,["step","tp","fn","fp","tn","tpr","fpr"]),isolated:s[x.step-1].isolated_agents})),["/analytics/detection_timeline","/series"],"Накопленные и текущие показатели","selected_rows"));
 block("matrix",evidence("Срезы блочных матриц",matrix,["/analytics/snapshots","/agents"],"Активные недиагональные пары с положительным числом свидетельств; снимки до текущего свидетельства","selected_rows"),
  evidence("Покрытие снимков",{saved:a.snapshots.length,total:T,shown:matrix.length},["/analytics/snapshots","/series"],"Такты"));
 block("confusion",evidence("Итоговая накопленная матрица",pick(det.at(-1),["tp","fp","tn","fn","eligible","tpr","fpr"]),["/analytics/detection_timeline"],"Агенты, имевшие возможность атаки; все корректные агенты"));
 block("states",evidence("Агент-такты",{all:stateCounts,attack:attackStates},["/states","/series"],"Истинный класс и состояние, как записаны ядром"));
 block("errors_abs",evidence("Ошибки по методам",methods.map(m=>({...traceMetric(s,m,c.correctness_tolerance),maxAbs:range(s.filter(x=>finite(x[m])).map(x=>Math.abs(x[m]-x.truth))).max})),["/series"],"Определённые решения, правильность на всём горизонте"));
 block("errors_relative",evidence("Относительная абсолютная ошибка",Object.fromEntries(methods.map(m=>[m,range(s.filter(x=>finite(x[m])&&x.truth!==0).map(x=>Math.abs((x[m]-x.truth)/x.truth)))])),["/series"],"Определённые решения и ненулевой эталон"),
  evidence("Парный выигрыш M4 над M3",pairedEffect(s,c.correctness_tolerance),["/series"],"Общие определённые такты; знак RMSE M3−M4"));
 block("decomposition",evidence("Состав остаточной выборки",Object.fromEntries(["available","retained","bad_removed","honest_removed","k","center","clip_low","clip_high"].map(k=>[k,stats(agg,k)])),["/analytics/aggregation_series"],"Все такты"),
  evidence("Контрольные срезы оператора",ticks.map(t=>({step:t,...pick(agg[t-1],["available","retained","bad_removed","honest_removed","m3_before_projection","m4_before_projection","m3","m4"])})),["/analytics/aggregation_series"],"Выбранные такты","selected_rows"));
 block("residual",evidence("Остаточное прямое влияние",{attackTicks:attack.length,badBefore:sum(activeAgg.map(x=>x.bad_before)),badAfter:sum(activeAgg.map(x=>x.bad_after)),weightBefore:stats(activeAgg,"weight_bad_before"),weightAfter:stats(activeAgg,"weight_bad_after")},["/analytics/aggregation_series","/series"],"Предложения-агент-такты в период заданной атаки"));
 block("network",evidence("Транспорт и функциональность",pick(r.summary,["delivery_ratio","preserved_functionality","communication_attempted","communication_delivered","communication_lost","communication_bandwidth_dropped","communication_expired","communication_queued","message_balance","communication_channel_ledger"]),["/summary"],"Все сформированные сообщения; режим сети см. конфигурацию","reported_value"),
  evidence("Компоненты сети",stats(r.network_series,"component_count"),["/network_series"],"Такты"));
 block("weights",evidence("Концентрация",{effectiveN:stats(agg,"effective_n"),retained:stats(agg,"retained"),fallback:agg.filter(x=>x.weight_fallback===true).length,maxNormalizedWeight:range(a.snapshots.flatMap(z=>z.aggregation.points.map(p=>p.normalized_weight)).filter(finite)).max,snapshotCount:a.snapshots.length},["/analytics/aggregation_series","/analytics/snapshots"],"N_eff по тактам, максимум по сохранённым снимкам"));
 block("availability",evidence("Доступность",{honestAfter:stats(s,"honest_active_after_isolation"),available:stats(s,"available_agents"),evidenceAttempted:sum(s.map(x=>x.evidence_attempted)),evidenceDelivered:sum(s.map(x=>x.evidence_delivered)),proposalDelivered:sum(s.map(x=>x.proposal_delivery_count))},["/series"],"Все такты, только сформированные свидетельства"));
 block("robustness",evidence("Достаточные условия",Object.fromEntries(["honest_majority","sufficient_trim","nonempty_remainder","conditional_trim_guarantee"].map(k=>[k,{met:s.filter(x=>x.robustness[k]===true).length,unmet:s.filter(x=>x.robustness[k]===false).length,undefined:s.filter(x=>x.robustness[k]==null).length}])),["/series"],"Все такты"),
  evidence("Проверка диапазона на снимках",{checked:robust.checked,violations:robust.violations.length,firstViolations:robust.violations.slice(0,8),scope:robust.scope},["/analytics/snapshots","/series"],"Снимки с выполненными предпосылками"));
 block("phases",evidence("Последовательные фазы",{total:compactPhase.length,shown:phaseRows.length,rows:phaseRows},["/series"],"Смежные фазы равной интенсивности; при числе >8 показаны первые и последние 4","selected_rows"),
  evidence("Сводка по интенсивности",{total:phaseGroups.length,shown:Math.min(phaseGroups.length,8),rows:phaseGroups.slice(0,8)},["/series"],"Объединённые, возможно несмежные такты равной интенсивности","selected_rows"));
 block("ablation",evidence("Абляция M4",{scope:ab.scope,snapshot_count:ab.snapshot_count,total_steps:ab.total_steps,complete:ab.complete,metrics:ab.metrics},["/analytics/snapshots","/configuration"],"Одинаковые сохранённые выборки; не альтернативная динамика контроллера"));
 block("criteria",evidence("Штатные инженерные критерии",scientificChecks(r,r.scientific?.criteria??{}),["/series","/metrics","/reputation","/isolation_audit","/analytics/snapshots","/scientific"],"Исходные пороги; один прогон; не статистические тесты"));
 const ordered=[...eventTimes].sort((x,y)=>x[0]-y[0]);
 block("events",evidence("Сводка событий",{total:r.events.length,unique:eventCount.size,repeated:r.events.length-eventCount.size,byClass:{H:r.events.filter(x=>!agentById.get(x.agent).byzantine).length,B:r.events.filter(x=>agentById.get(x.agent).byzantine).length},perAgent:range([...eventCount.values()]),first:r.events[0]?.step??null,last:r.events.at(-1)?.step??null},["/events","/agents"],"Все события изоляции"),
  evidence("Срез журнала по агентам",{agents:ordered.length,shown:Math.min(ordered.length,20),rows:ordered.slice(0,20).map(([agent,ts])=>({agent,count:ts.length,first:ts[0],last:ts.at(-1),steps:ts.slice(0,10),shown:Math.min(ts.length,10)}))},["/events"],"Первые 20 идентификаторов, первые 10 событий каждого; полный журнал в источнике","selected_rows"));
 return E1_BLOCKS.map(b=>({...b,evidence:out[b.id].map((e,i)=>({id:b.id+"-"+String(i+1),...e}))}));
}

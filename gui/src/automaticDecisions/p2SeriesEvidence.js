// R5.1 P2: evidence about executed plan identity, not numerical certification.
export const PROTOCOL_VERSION="imas-r5-p2-series-v1";
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const sameUnit=(a,b)=>record(a)&&record(b)&&JSON.stringify(a)===JSON.stringify(b);
export function verifySeriesSlice(plan,records,offset=0){
 if(!Array.isArray(plan)||!plan.length||!Array.isArray(records)||!integer(offset)||offset+records.length>plan.length)throw Error("Некорректный диапазон расчётного плана");
 for(let i=0;i<records.length;i++)if(!sameUnit(records[i]?.unit,plan[offset+i]))throw Error("Несовпадение расчётной единицы "+(offset+i));
 return offset+records.length;
}
export function requireSeriesCompletion(plan,records){
 if(verifySeriesSlice(plan,records)!==plan.length)throw Error("Неполная экспериментальная серия");
 return true;
}
export function requireDataCompletion(result,hash){
 if(!record(result)||result.sourceScope!=="internal-synthetic"||result.scientificAcceptance!==false||result.operationalApproval!==false||!Array.isArray(result.summary)||!result.summary.length||typeof hash!=="string"||!/^[a-f0-9]{64}$/.test(hash))throw Error("Неполный внутренний синтетический результат");
 return true;
}
export function seriesProtocol({mode,planned=null,completed=0,running=false,complete=false,error=false}){
 const valid=(planned===null?completed===0:integer(planned)&&planned>0&&integer(completed)&&completed<=planned)&&(!complete||planned!==null&&completed===planned&&!running&&!error);
 const phase=!valid?"invalid":complete?"complete":running?"running":error?"interrupted":planned===null?"idle":"partial";
 return {schema:PROTOCOL_VERSION,mode,planned,completed,phase,complete:phase==="complete",unit:mode==="data"?"synthetic_dataset":"planned_record",scientificAcceptance:false,operationalApproval:false,
 findings:[
 {id:"completeness",status:phase==="complete"?"descriptive":phase==="invalid"?"invalid":phase==="idle"?"unknown":"preliminary",statement:phase==="complete"?"Предзаданный расчётный план выполнен":phase==="invalid"?"Несогласованность состояния серии":"Итоговая полнота не подтверждена",detail:"Завершено "+completed+" / "+(planned??"—")+" единиц. Полнота не доказывает статистическую мощность."},
 {id:"interpretation",status:"conditional",statement:"Область интерпретации ограничена постановкой",detail:({mcExtended:"Условные по калибровке и пилоту интервалы не заменяют сертификат безопасности.",sensitivity:"Индексы и контрасты относятся к заданному плану факторов и закону входов.",robustness:"Экстремумы на рассчитанных точках не являются глобальной границей вне исследованного семейства.",dynamics:"Конечный горизонт и выбранная модель; отсутствие восстановления не доказывает невозможность.",optimization:"Допустимость и разрыв относятся к заданным критериям и конечной библиотеке; наблюдаемая точка не доказывает глобальный оптимум.",queue:"Результаты относятся к заданному потоку, ресурсам и горизонту, не к реальной SLA.",data:"Синтетические наблюдения не заменяют независимую предметную выборку.",batch:"Конфигурации и повторности не объединяются без установленного общего статистического критерия."})[mode]??"Оценка относится только к заданной модели."},
 {id:"external",status:"unknown",statement:"Научная и эксплуатационная приёмка не установлены",detail:"Требуются независимая предметная валидация, экспертиза и испытания на целевой аппаратуре."}
 ]};
}

// Fixed-work classic MC: display only a planned look actually saved to storage.
// No interval is recomputed or extrapolated from an incomplete sample.
export function mcCheckpointPreview(checkpoint,plannedLooks,total){
 const n=checkpoint?.n,looks=plannedLooks;
 if(!integer(total)||total===0||!integer(n)||n>total||!Array.isArray(looks)||!looks.length||looks.at(-1)!==total||looks.some((v,i)=>!integer(v)||v===0||i>0&&v<=looks[i-1]))throw Error("Некорректный план MC");
 const done=looks.filter(v=>v<=n),rows=checkpoint.checkpoints;
 if(!Array.isArray(rows)||rows.length!==done.length*8)throw Error("Неполный набор контрольных оценок MC");
 const keys=new Set(done.flatMap(k=>[6,7].flatMap(m=>["coverage","loss","miss","false"].map(metric=>k+":"+m+":"+metric))));
 for(const r of rows){
  if(!record(r)||!keys.delete(r.n+":"+r.method+":"+r.metric)||!Number.isFinite(r.estimate)||!Number.isFinite(r.lower)||!Number.isFinite(r.upper)||r.lower>r.upper||r.estimate<r.lower-1e-10||r.estimate>r.upper+1e-10)throw Error("Некорректная контрольная оценка MC");
 }
 if(keys.size)throw Error("Пропуск контрольной оценки MC");
 const look=done.at(-1)??null;
 return {completed:n,planned:total,look,rows:look===null?[]:rows.filter(r=>r.n===look).map(r=>({method:r.method,metric:r.metric,estimate:r.estimate})),complete:false};
}
export function requireMCCompletion(result,plannedLooks,total){
 const preview=mcCheckpointPreview(result,plannedLooks,total);
 if(preview.completed!==total||preview.look!==total||JSON.stringify(result.plannedLooks)!==JSON.stringify(plannedLooks))throw Error("Неполная имитационная серия");
 return true;
}

// Descriptive conclusions use only explicit fields of the selected native output.
// A row is not assumed to be an independent trial; unavailable is not zero.
export function observedFindings({mode,config={},rows=[],records=[],mcStates=[],dataResult=null,complete=false}){
 const out=[],status=complete?"descriptive":"preliminary";
 const add=(id,statement,detail,evidence)=>out.push({id,status,statement,detail,evidence});
 const missing=(id,detail)=>out.push({id,status:"unknown",statement:"Не установлено",detail,evidence:{n:0}});
 const observed=(id,field,label,domain=()=>true)=>{
  const v=rows.map(r=>r[field]).filter(x=>Number.isFinite(x)&&domain(x));
  if(!v.length){missing(id,"Нет определённых значений: "+label);return;}
  const lo=v.reduce((a,b)=>Math.min(a,b),Infinity),hi=v.reduce((a,b)=>Math.max(a,b),-Infinity);
  add(id,label+": ["+lo+"; "+hi+"]","По "+v.length+" из "+rows.length+" строк результата; не доверительный интервал и не глобальная граница.",{field,n:v.length,rows:rows.length,min:lo,max:hi});
 };
 if(mode==="mcExtended"){
  const v=mcStates.map(r=>r.exactAgreement).filter(x=>typeof x==="boolean");
  if(v.length)add("mc-exact-agreement","Согласованность доступных точных эталонов: "+v.filter(Boolean).length+" / "+v.length,"Контексты выбранного алгоритма и политики; не эмпирическое доказательство уровня покрытия.",{n:v.length,consistent:v.filter(Boolean).length,unavailable:mcStates.length-v.length});
  else missing("mc-exact-agreement","Точный эталон или проверяемые интервалы недоступны.");
 }else if(mode==="robustness"){
  observed("observed-violation","violation","Наблюдаемая масса нарушения ограничения риска",x=>x>=0&&x<=1+1e-10);
 }else if(mode==="sensitivity"&&config.experiment==="interaction"){
  observed("observed-interaction","interactionM6","Контраст взаимодействия M6");
 }else if(mode==="sensitivity"&&["grid","two","tornado","families"].includes(config.experiment)){
  observed("observed-loss","loss","Потери в исследованных точках",x=>x>=0);
 }else if(mode==="dynamics"&&config.experiment==="pomdp"){
  const v=records.filter(r=>Number.isFinite(r.lowerBound)&&Number.isFinite(r.upperBound)&&r.lowerBound<=r.upperBound+1e-10);
  if(v.length){const gaps=v.map(r=>r.upperBound-r.lowerBound);add("pomdp-gap","Разрыв вычислительных границ: ["+Math.min(...gaps)+"; "+Math.max(...gaps)+"]","Границы конечной задачи, а не статистический интервал.",{n:v.length,min:Math.min(...gaps),max:Math.max(...gaps)});}
  else missing("pomdp-gap","Сопоставимые вычислительные границы отсутствуют.");
 }else if(mode==="optimization"&&["grid","heterogeneous","structure","jointP2"].includes(config.experiment)){
  const v=rows.filter(r=>["feasible","not_certified","not_evaluated","incomplete","oracle"].includes(r.status));
  if(v.length){const feasible=v.filter(r=>r.status==="feasible").length;add("model-feasibility","Строки с модельной допустимостью: "+feasible+" / "+v.length,"Только явно присвоенные статусы; не оценка доли допустимых решений в генеральной совокупности.",{n:v.length,feasible,unavailable:rows.length-v.length});}
  else missing("model-feasibility","В этой постановке нет сопоставимых статусов модельной допустимости.");
 }else if(mode==="queue"&&["joint","heterogeneousDesign"].includes(config.queueExperiment)){
  const v=rows.filter(r=>["simulation_bound","empirical","not_certified","not_evaluated","incomplete"].includes(r.status));
  if(v.length)add("queue-model-bound","Подтверждённые имитационными границами строки: "+v.filter(r=>r.status==="simulation_bound").length+" / "+v.length,"По конечной сетке и заданной модели; не эксплуатационное SLA.",{n:v.length,confirmed:v.filter(r=>r.status==="simulation_bound").length});
  else missing("queue-model-bound","Нет сопоставимых статусов имитационных границ.");
 }else if(mode==="queue"&&config.queueExperiment==="stationary"){
  observed("queue-deadline","deadlineMiss","Наблюдаемая доля превышения времени ожидания",x=>x>=0&&x<=1);
 }else if(mode==="data"){
  const n=dataResult?.generator?.rows;
  if(integer(n)&&n>0)add("synthetic-n","Сформировано синтетических наблюдений: "+n,"Не независимая предметная выборка.",{n});
  else missing("synthetic-n","Внутренний набор ещё не сформирован.");
 }
 return out;
}

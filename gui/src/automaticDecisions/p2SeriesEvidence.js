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

// A1-P0: presentation and pairing contracts. Preserve native metrics and uncertainty semantics.
export function sameRepeatIds(a,b){
 if(!Array.isArray(a)||!Array.isArray(b)||!a.length||a.length!==b.length)return false;
 const valid=x=>x.every(v=>Number.isSafeInteger(v)&&v>=0)&&new Set(x).size===x.length;
 return valid(a)&&valid(b)&&a.every(v=>b.includes(v));
}

export function coverageEvidence(active,evidence){
 const c=active?.certificate,finite=Number.isFinite;
 if(!evidence?.integrity)return {status:"invalid",value:null,note:"Целостность не подтверждена"};
 if(!evidence.complete)return {status:"preliminary",value:null,note:"Итоговая граница после завершения плана"};
 if(!c||c.status!=="conditional_on_calibration_event")return {status:"not_applicable",value:null,note:"Сертификат для политики и тестового закона не заявлен"};
 if(active.rep===null)return {status:"descriptive",value:null,note:"Средние границы по калибровкам не являются совместным сертификатом"};
 if(c.count!==1||c.calibrationIncluded!==1)return {status:"event_not_verified",value:null,note:"Доверительное событие не подтверждено"};
 if(!finite(c.lower_tight)||c.lower_tight<0||c.lower_tight>1)return {status:"invalid",value:null,note:"Некорректная или отсутствующая граница"};
 return {status:"conditional",value:c.lower_tight,note:"Одна политика и калибровка; условно на доверительном событии"};
}

export function matchedPair(rows,scenario,baseline,tolerance=1e-8){
 if(!Number.isFinite(tolerance)||tolerance<0||baseline===6)return null;
 const a=rows.filter(r=>r.scenario===scenario&&r.method===6),b=rows.filter(r=>r.scenario===scenario&&r.method===baseline);
 if(!sameRepeatIds(a.map(r=>r.rep),b.map(r=>r.rep)))return null;
 const valid=r=>Number.isFinite(r.loss)&&r.loss>=0&&Number.isFinite(r.coverage)&&r.coverage>=-tolerance&&r.coverage<=1+tolerance;
 if(![...a,...b].every(valid))return null;
 const base=new Map(a.map(r=>[r.rep,r]));
 const gaps=b.map(r=>Math.abs(r.coverage-base.get(r.rep).coverage)),maxCoverageGap=Math.max(...gaps);
 if(maxCoverageGap>tolerance)return null;
 return {differences:b.map(r=>r.loss-base.get(r.rep).loss),n:b.length,maxCoverageGap};
}

export function orderedInterval(lower,upper){
 return Number.isFinite(lower)&&Number.isFinite(upper)&&lower<=upper;
}

export function orientMCContrast(r){
 if(!r||!["coverage","loss","miss","false","fn","fp"].includes(r.metric))return null;
 const direction=r.metric==="coverage"?1:-1,scale=v=>Number.isFinite(v)?(v===0?0:direction*v):null;
 const interval=orderedInterval(r.lower,r.upper);
 return {...r,estimate:scale(r.estimate),exact:scale(r.exact),
  lower:interval?scale(direction===1?r.lower:r.upper):null,
  upper:interval?scale(direction===1?r.upper:r.lower):null,
  SE:Number.isFinite(r.SE)&&r.SE>=0?r.SE:null,
  direction:r.metric==="coverage"?"M6 − M7":"M7 − M6"};
}

export function policyEvidence(row,record,complete,integrity=true){
 if(!integrity)return {status:"invalid",label:"Ошибка целостности"};
 if(!row)return {status:"unknown",label:"Нет оценки"};
 if(!complete)return {status:"preliminary",label:"Предварительный результат"};
 if(row.status==="no_certified_candidate")return {status:"unknown",label:"В исследованном семействе кандидат не подтверждён"};
 if(row.scope===false||record?.scope===false||row.compatible===false||["candidate_unvalidated_stress","candidate_outside_scope"].includes(row.status))return {status:"not_applicable",label:"Предпосылки сертификата не выполнены"};
 if(row.covered===false||record?.calibrationIncluded===false)return {status:"event_not_verified",label:"Синтетическое доверительное событие не подтверждено"};
 if(["certified_candidate","certified_candidate_conditional","candidate_conditional"].includes(row.status)){
  const valid=["fnUpper","fpUpper","coverageLower"].every(k=>Number.isFinite(row[k])&&row[k]>=0&&row[k]<=1)&&Number.isFinite(row.lossUpper)&&row.lossUpper>=0;
  return valid?{status:"conditional",label:"Условный статус выбранного кандидата; не эксплуатационная гарантия"}:{status:"invalid",label:"Отсутствуют корректные границы кандидата"};
 }
 return {status:"descriptive",label:"Описательный результат; отдельный сертификат не установлен"};
}

export function policyRowKey(row){
 return JSON.stringify([row.policy??null,row.rep??null,row.epoch??null]);
}

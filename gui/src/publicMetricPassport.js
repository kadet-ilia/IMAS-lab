/**
 * UP-04: machine-readable scientific metric passports for the published IMAS-lab
 * experiments. These definitions describe the implemented estimators, not
 * theoretical guarantees or empirically calibrated reliability.
 */
export const METRIC_PASSPORT_VERSION="metric-passport-1.1";
const metric=(code,title,unit,formula,denominator,missing,source,scope="result")=>Object.freeze({
 code,title,unit,formula,denominator,missing,source,scope
});
export const METRIC_PASSPORTS=Object.freeze({
 trust:[
  metric("probability_correct","Доля правильных автоматических решений","fraction","sum_t 1(решение принято и |x_t−x*|≤δ) / T","T — все шаги, включая отказы","0 при отсутствии правильных решений","rows","method/run"),
  metric("decision_coverage","Доля принятых решений","fraction","sum_t 1(x_t определено)/T","T — все шаги","0 при всех отказах","rows","method/run"),
  metric("accuracy_accepted","Условная точность при выдаче решения","fraction","sum_t 1(правильное решение)/N_accepted","N_accepted — число выданных решений","null, если N_accepted=0","rows","method/run"),
  metric("probability_incorrect","Безусловная доля ошибочных оценок","fraction","(N_accepted−N_correct)/T","T — все шаги","0 при отсутствии ошибок","runs","method/run"),
  metric("p95_abs_error","P95 абсолютной ошибки","native_action","Q_.95(|x_t−x*|)","принятые оценки одного прогона","null при отсутствии оценок","runs","method/run"),
  metric("es95_abs_error","Среднее верхних 5% абсолютных ошибок","native_action","дробно-взвешенная верхняя 5%-я масса / (0.05 N_accepted)","принятые оценки одного прогона","null при отсутствии оценок; малый хвост ненадёжен","runs","method/run"),
  metric("rmse_to_truth","RMSE среди принятых решений","native_action","sqrt(sum_{accepted}(x_t−x*)²/N_accepted)","N_accepted","null при отсутствии решений","rows","method/run"),
  metric("detection_rate","Доля выявленных нарушителей","fraction","N_detected/N_eligible","Нарушители с хотя бы одним атакующим тактом после активации идентичности, независимо от управляющей изоляции","null при N_eligible=0; 0 при отсутствии выявлений в оцениваемой группе","rows;isolation_audit","run"),
   metric("mean_detection_delay_steps","Средняя задержка выявления","ticks","mean_{detected}(firstAttackIsolationAt−attack_opportunity_step)","только выявленные; начало отсчёта индивидуально для Sybil","null при отсутствии обнаруженных нарушителей","rows;isolation_audit","run"),
  metric("false_honest_rate","Доля ошибочно изолированных корректных","fraction","N_honest_ever_isolated/N_honest","уникальные корректные агенты за весь прогон","null при N_honest=0","rows;isolation_audit","run"),
  metric("right_censored_count","Число невыявленных атакующих идентичностей","count","N_eligible−N_detected","только идентичности с возможностью атаки в горизонте","0 при отсутствии цензурированных","rows;isolation_audit","run"),
  metric("all_detected_delay_steps","Время полного обнаружения","ticks","max_i(firstAttackIsolationAt_i)−first_attack_step","все идентичности с возможностью атаки","null при неполном обнаружении или отсутствии оцениваемых нарушителей","isolation_audit","run"),
   metric("premature_byzantine_isolations","Преждевременные изоляции латентных нарушителей","count","число латентных нарушителей с первой изоляцией до индивидуальной возможности атаки (или без возможности атаки)","уникальные идентичности за прогон; не смешивать с FPR корректных","0 при отсутствии преждевременных изоляций","rows;isolation_audit","run"),
  metric("delivery_ratio","Накопленная доля доставленных сообщений","fraction","N_delivered/N_attempted","все попытки формирования сообщений","0 при отсутствии попыток","rows;network_series","run"),
  metric("message_balance","Баланс транспорта и свидетельств","messages","attempted−delivered−lost−dropped−expired−queued","все попытки","0 должен выполняться как инвариант","summary;network_series","run"),
  metric("nominal_band_rate","Попадание в условную номинальную полосу","fraction","sum_t 1(|x_t−x*|≤1.96σ/√n)/N_evaluable","шаги, где принято решение и есть честное эталонное наблюдение","null при отсутствии оцениваемых шагов","rows","method/run"),
  metric("effective_trim_each_side","Фактическое симметричное усечение","count","min(k,floor((n_available−1)/2))","фактически доступные конечные предложения на такте","null при n_available=0","series.robustness","step"),
  metric("simulation_wall_ms","Время полной симуляции","ms","performance.now()_end−performance.now()_start","один прогон","не определяется вне браузера","rows","run")
 ],
 uncertainty:[
  metric("coverage","Частота выданных решений","fraction","N_accepted/R","R — прогоны сценария","0 при всех отказах","rows","scenario/method"),
  metric("correctUnconditional","Безусловная доля правильных решений","fraction","N_correct/R","R — прогоны сценария","0 при отсутствии правильных решений","rows","scenario/method"),
  metric("accuracy","Точность среди принятых","fraction","N_correct/N_accepted","N_accepted","null при N_accepted=0","rows","scenario/method"),
  metric("errorRate","Безусловная частота ошибок","fraction","N_wrong/R","R — прогоны","0 при отсутствии ошибок","rows","scenario/method"),
  metric("meanObservationAge","Условный возраст сообщений","ticks","sum_age_for_accepted/N_accepted","принятые решения; возраст сообщения 1 либо 3 такта","null при N_accepted=0","rows","scenario/method")
 ],
});
export const passportForStudy=id=>{
 const passport=METRIC_PASSPORTS[id];
 if(!passport)throw Error("Неизвестная модель для паспорта метрик: "+id);
 return passport;
};
const approx=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9;
const inUnit=x=>Number.isFinite(x)&&x>=-1e-10&&x<=1+1e-10;
export function auditResultMetrics(id,result){
 const issues=[],rows=result?.rows||[];
 const assert=(test,description)=>{if(!test)issues.push(description);};
 if(id==="trust"){
  const runRows=Array.isArray(result?.runs)?result.runs:Array.isArray(result?.raw_runs)?result.raw_runs:[];
  for(const r of runRows){
   assert(inUnit(r.probability_correct)&&inUnit(r.decision_coverage),"trust: invalid decision probability");
   assert(approx(r.decision_coverage+r.abstention_probability,1),"trust: coverage+refusals != 1");
   assert(r.probability_correct<=r.decision_coverage+1e-9,"trust: correct > accepted");
   assert(r.accuracy_accepted===null||inUnit(r.accuracy_accepted),"trust: invalid conditional accuracy");
  }
  if(result?.summary?.message_balance!==undefined)assert(result.summary.message_balance===0,"trust: message conservation");
  for(const state of result?.network_series||[])if(state.message_balance!==undefined)
   assert(state.message_balance===0,"trust: message conservation at tick "+state.step);
  if(Array.isArray(result?.message_ledger)){
   const fields=["attempted","delivered","lost","bandwidth_dropped","expired","pending"];
   for(const entry of result.message_ledger){
    for(const key of ["proposal","evidence","total"]){
     const x=entry[key];
     assert(x&&fields.every(k=>Number.isSafeInteger(x[k])&&x[k]>=0),
      "trust: invalid "+key+" message counts at tick "+entry.step);
     if(!x||!fields.every(k=>Number.isSafeInteger(x[k])&&x[k]>=0))continue;
     assert(x.attempted===x.delivered+x.lost+x.bandwidth_dropped+x.expired+x.pending,
      "trust: "+key+" conservation at tick "+entry.step);
    }
    if(entry.proposal&&entry.evidence&&entry.total)
     for(const field of fields)assert(entry.total[field]===entry.proposal[field]+entry.evidence[field],
      "trust: channel sum "+field+" at tick "+entry.step);
   }
   if(result?.summary?.communication_attempted!==undefined){
    const last=result.message_ledger.at(-1)?.total;
    assert(last&&last.attempted===result.summary.communication_attempted,
     "trust: final attempted messages differ from ledger");
   }
  }
  if(result?.source_event_log)
   assert(result.source_event_log.complete===true&&result.source_event_log.audit?.valid===true,
    "trust: invalid source-event journal audit");
 }else if(id==="uncertainty"){
  for(const r of rows){
   assert(inUnit(r.coverage)&&inUnit(r.correctUnconditional)&&inUnit(r.errorRate),"uncertainty: outside [0,1]");
   assert(approx(r.correctUnconditional+r.errorRate,r.coverage),"uncertainty: outcome accounting");
   assert(r.accuracy===null||approx(r.accuracy,r.correctUnconditional/r.coverage),"uncertainty: conditional accuracy");
  }
 }else throw Error("Неизвестная модель: "+id);
 if(result?.sourceRunJournal){
  assert(id==="uncertainty","source journal: unsupported model");
  const j=result.sourceRunJournal,R=j.runsPerScenario,N=j.agents;
  assert(j.complete===true&&j.schemaVersion===1&&j.studyId===id&&j.scenarios===4,
   "source journal: incompatible or incomplete manifest");
  assert(Number.isInteger(R)&&R>0&&Number.isInteger(N)&&N>=3&&
   Array.isArray(j.entries)&&j.entries.length===4*R,
   "source journal: missing or truncated runs");
  if(Array.isArray(j.entries)&&j.entries.length===4*R&&R>0&&N>0){
   const ids=new Set(),counts=Array.from({length:4},()=>Array.from({length:3},()=>({right:0,wrong:0,refuse:0,deviation:0})));
   for(const e of j.entries){
    const index=e.scenarioIndex;
    const key=index+":"+e.run;
    assert(Number.isInteger(index)&&index>=0&&index<4&&
     Number.isInteger(e.run)&&e.run>=0&&e.run<R&&!ids.has(key),"source journal: missing or repeated run ID");
    ids.add(key);
    if(!Number.isInteger(index)||index<0||index>=4)continue;
    assert([1,-1].includes(e.truth)&&Array.isArray(e.methodEstimates)&&
     e.methodEstimates.length===3&&e.methodEstimates.every(Number.isFinite),"source journal: invalid truth or estimators");
    if(!Array.isArray(e.methodEstimates)||e.methodEstimates.length!==3)continue;
    if(id==="uncertainty"){
     assert(Array.isArray(e.messages)&&e.messages.length===N&&
      e.messages.every((m,i)=>m.agent===i+1&&(m.missing===true||
       m.missing===false&&Number.isFinite(m.x)&&[1,3].includes(m.age))),
      "E2 source journal: missing per-agent observation");
    }
    const available=e.messages?.filter(m=>m.missing===false).length||0;
    assert(available===e.observedCount,
     "E2 source journal: incorrect observed count");
    e.methodEstimates.forEach((estimate,k)=>{
     const c=counts[index][k],accepted=available>=Math.ceil(N*.3)&&Math.abs(estimate)>=j.threshold;
     if(!accepted)c.refuse++;
     else if(Math.sign(estimate)===e.truth)c.right++;else c.wrong++;
    });
   }
   assert(ids.size===4*R,"source journal: missing pair identifiers");
   for(let si=0;si<4;si++)for(let k=0;k<3;k++){
    const row=rows[3*si+k],count=counts[si][k];
    assert(Boolean(row),"source journal: missing aggregated row");
    if(!row)continue;
    if(id==="uncertainty")assert(approx(row.coverage,(count.right+count.wrong)/R)&&
     approx(row.correctUnconditional,count.right/R)&&approx(row.errorRate,count.wrong/R),
     "E2 source journal: aggregate counts disagree");
   }
  }
 }
 if(result?.markingJournal)assert(false,"Unsupported journal in published model");
 return {version:METRIC_PASSPORT_VERSION,valid:issues.length===0,checkedRows:rows.length,issues};
}

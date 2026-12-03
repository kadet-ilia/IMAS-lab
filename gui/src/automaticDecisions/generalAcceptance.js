import {METHODS,units,validate,theta} from "./kernel.js";
import {summarize} from "./statistics.js";
const finite=Number.isFinite,near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const probability=v=>finite(v)&&v>=-1e-8&&v<=1+1e-8;
const key=u=>JSON.stringify([u?.s,u?.rep,u?.m,u?.series]);
const probs=["coverage","miss","false","true_positive","true_negative","threat_prior"];
// Expected table identities mirror the frozen experiment plan, not actual output.
export function expectedTables(c,u){
 const {s,rep,m,series}=u,out={};
 if(["fixed","all","control"].includes(series))out.fixed=METHODS.map(method=>({method}));
 if(["matched","all"].includes(series))out.matched=[3,4,6,8,10,11].map(method=>({method}));
 if(["validity","fixed","all","control"].includes(series))out.validity=[{method:6}];
 if(series==="sensitivity")out.sensitivity=[{method:6,n:m}];
 if((series==="cost"||series==="all")&&(c.mode==="custom"||s===3))out.cost=[...new Set([.75,1,1.25,1.5,c.b*theta(c),1.75,2,2.5])].flatMap(cost=>[6,7].map(method=>({method,cost})));
 if((series==="validation"||series==="all")&&[2,3,4,5].includes(s))out.validation=[3,4,6,8,11].map(method=>({method}));
 if(series==="control"||(series==="all"&&rep===0)){
  if(s<=4)out.monte_carlo=[{}];
  out.certificate_checks=[{}];
 }
 return out;
}
export function auditRecord(config,record,unit){
 const c=validate(config),errors=[];
 const fail=(s)=>errors.push(s);
 if(!record||key(record.unit)!==key(unit))return {valid:false,errors:["Нарушена идентичность расчётной единицы"]};
 if(!Array.isArray(record.counts)||record.counts.length!==2||record.counts.some(row=>!Array.isArray(row)||row.length!==3||row.some((a,g)=>!Array.isArray(a)||a.length!==c.groups[g]+1||a.some(v=>!Number.isSafeInteger(v)||v<0)||a.reduce((s,v)=>s+v,0)!==unit.m)))fail("Первичные частоты: размер или нормировка");
 const expected=expectedTables(c,unit),rows=record.rows||{};
 if(Object.keys(rows).sort().join()!==Object.keys(expected).sort().join())fail("Неполный или посторонний набор таблиц");
 for(const [table,ids] of Object.entries(expected)){
  const actual=rows[table];
  if(!Array.isArray(actual)||actual.length!==ids.length){fail(table+": число строк");continue;}
  for(const id of ids){
   const candidates=actual.filter(r=>r?.scenario===unit.s&&Object.entries(id).every(([k,v])=>r[k]===v)&&(id.method===undefined||r.rep===unit.rep));
   if(candidates.length!==1){fail(table+": отсутствует/дублируется строка "+JSON.stringify(id));continue;}
   const r=candidates[0];
   if(id.method===undefined){
    if(table==="monte_carlo"&&(!probability(r.exact_coverage)||!probability(r.mc_coverage)||![r.exact_loss,r.mc_loss,r.se].every(v=>finite(v)&&v>=0)||r.size!==100000))fail(table+": некорректная контрольная метрика");
    if(table==="certificate_checks"&&(![r.lower,r.lower_tight,r.sampled_min_coverage].every(probability)||r.lower>r.lower_tight+1e-8||r.lower_tight>r.sampled_min_coverage+1e-8||[r.box_lp_error,r.l1_lp_error].some(v=>v!==null&&(!finite(v)||v<0||v>1e-8))))fail(table+": нарушены границы или LP");
    continue;
   }
   const cost=id.cost??c.c;
   if(!probs.every(k=>probability(r[k]))||!near(r.threat_prior,c.prior)||!near(r.coverage,r.miss+r.false+r.true_positive+r.true_negative)||r.miss+r.true_positive>c.prior+1e-8||r.false+r.true_negative>1-c.prior+1e-8||!near(r.loss,c.b*r.miss+c.f*r.false+c.d*r.true_positive+cost*(1-r.coverage)))fail(table+": баланс решений/потерь M"+id.method);
  }
 }
 const cert=record.certificateContext;
 if(!cert||![cert.lower,cert.lower_tight,cert.nominal,cert.posterior_mass,cert.width,cert.risk_violation_mass].every(probability)||cert.lower>cert.lower_tight+1e-8||cert.lower_tight>cert.nominal+1e-8||![0,1].includes(cert.calibration_included)||cert.assumptionsByDesign!==![4,7,8].includes(unit.s)||cert.certificateApplicable!==(cert.assumptionsByDesign?"conditional_on_calibration_event":"not_claimed")||!near(cert.alpha,c.alpha))fail("Контекст сертификата");
 // Check that policies copied across series retain identical metrics and that
 // the matched experiment actually has equal automation mass.
 const m6=Object.entries(rows).filter(([table])=>["fixed","matched","validation","validity","sensitivity"].includes(table)).flatMap(([,a])=>Array.isArray(a)?a.filter(r=>r?.method===6):[]);
 if(m6.some(r=>[...probs,"loss"].some(k=>!near(r[k],m6[0][k]))))fail("Метрики M6 между сериями не совпадают");
 if(Array.isArray(rows.matched)&&rows.matched.some(r=>!near(r?.coverage,rows.matched.find(x=>x?.method===6)?.coverage)))fail("Нарушена равная автоматизация");
 if(cert?.assumptionsByDesign&&cert.calibration_included===1){
  if(m6.some(r=>r.coverage+1e-8<cert.lower_tight))fail("Истинная автоматизация ниже условной нижней границы");
  if(cert.risk_violation_mass>1e-8)fail("Нарушено поточечное ограничение риска при выполненных предпосылках");
 }
 return {valid:errors.length===0,errors};
}
export function scopeEvidence(config,records,active){
 const c=validate(config),series=active.series==="paired"?"matched":active.series;
 const matches=u=>(active.scenario==null||u.s===active.scenario)&&(active.rep==null||u.rep===active.rep)&&
 (expectedTables(c,u)[series]||[]).some(id=>(active.method==null||id.method===active.method)&&(!active.pointKey||id[active.pointKey]===active.point));
 const total=units(c).filter(matches).length,completed=(records||[]).filter(r=>matches(r.unit)).length;
 return {completed,total};
}
export function runEvidence(config,records,phase){
 let plan=[];try{plan=units(validate(config));}catch(e){return {status:"invalid",complete:false,completed:0,total:0,integrity:false,errors:[String(e.message)],scientificAcceptance:false,operationalApproval:false};}
 const data=Array.isArray(records)?records:[],errors=[];if(records!=null&&!Array.isArray(records))errors.push("Некорректный массив записей");
 if(data.length>plan.length)errors.push("Превышен размер плана");
 for(let i=0;i<Math.min(data.length,plan.length);i++){const a=auditRecord(config,data[i],plan[i]);if(!a.valid)errors.push("Единица "+(i+1)+": "+a.errors.join("; "));}
 const complete=phase==="complete"&&plan.length>0&&data.length===plan.length&&errors.length===0;
 if(phase==="complete"&&!complete)errors.push("Полнота плана не подтверждена");
 return {status:errors.length?"invalid":complete?"complete":phase==="failed"?"failed":phase==="stopped"?"stopped":phase==="idle"?"idle":"running",complete,completed:data.length,total:plan.length,integrity:errors.length===0,errors,scientificAcceptance:false,operationalApproval:false};
}
export function presentationResults(records,alpha,evidence){
 if(!records?.length||!evidence.integrity)return null;
 // No sequential inference, no partial Bonferroni family or interim CI.
 return summarize(records,alpha,{includePaired:evidence.complete});
}
const fmt=v=>finite(v)?v.toLocaleString("ru-RU",{maximumFractionDigits:6}):"—";
const pct=v=>finite(v)?(100*v).toLocaleString("ru-RU",{maximumFractionDigits:4})+"%":"—";
export function scientificConclusions({result,active,config,evidence}){
 const scope={series:active.series,scenario:active.scenario,method:active.method,rep:active.rep,pointKey:active.pointKey,point:active.point};
 const findings=[],add=(id,status,statement,detail)=>findings.push({id,status,statement,detail});
 if(!evidence.integrity){add("integrity","invalid","Нарушена целостность результатов.","Интерпретация заблокирована: "+evidence.errors.join("; "));return {scope,findings};}
 if(!evidence.complete){add("completeness","preliminary","Предварительные результаты: "+evidence.completed+" / "+evidence.total+" единиц.","Окончательные статистические выводы и подтверждение требований заблокированы до завершения полного предзаданного плана.");}
 const addContrasts=()=>{ if(evidence.complete&&["matched","paired"].includes(active.series)&&active.rep===null){
  const contrasts=(result?.tables?.paired||[]).filter(r=>r.scenario===active.scenario&&(active.series==="paired"||active.method===6||r.baseline===active.method));
  for(const r of contrasts){
   const valid=finite(r.lower)&&finite(r.upper),sign=valid&&r.lower>0?1:valid&&r.upper<0?-1:0;
   add("contrast-"+r.baseline,sign?"statistical":"unknown",sign===1?"M6 имеет меньшие потери, чем M"+r.baseline+" в данной серии.":sign===-1?"M6 уступает M"+r.baseline+" по потерям в данной серии.":"Преимущество M6 относительно M"+r.baseline+" по потерям не установлено.","Парный контраст R(M"+r.baseline+") − R(M6): "+fmt(r.difference)+"; ДИ ["+fmt(r.lower)+"; "+fmt(r.upper)+"]; n="+r.reps+"; семейство "+r.family+"; приближённый критерий Стьюдента с Бонферрони, при предпосылках независимых повторностей.");
  }
 }
 };
 const addField=()=>{ add("field","unknown","Научно-эксплуатационная приёмка не подтверждена.","Нужны независимые нативные наблюдения, предметная матрица потерь, регламент оператора и внешняя экспертиза. Ни расчёт, ни CI не заменяют эти данные.");};
 const k=active.kpi,c=active.certificate;
 if(!k){
  add("metrics","unknown","В выбранном контексте нет показателей политики.","Контрольные таблицы и парные контрасты не подменяются результатами другой серии.");
  addContrasts();addField();
  return {scope,findings};
 }
 add("coverage","descriptive",(k.coverage>=config.target?"Фактическая автоматизация достигает":"Фактическая автоматизация ниже")+" цели: "+pct(k.coverage)+" при цели "+pct(config.target)+".","Это "+(active.rep===null?"среднее по доступным калибровкам":"значение отдельной калибровки")+" на синтетическом тестовом законе, не гарантированная автоматизация.");
 if(c?.status==="conditional_on_calibration_event"&&finite(c.lower_tight)){
  if(evidence.complete&&active.rep!==null&&c.count===1&&c.calibrationIncluded===1&&c.lower_tight>=config.target)add("certificate","conditional","Цель подтверждена условной нижней границей "+pct(c.lower_tight)+".","Только эта политика и калибровка, при принятых предпосылках и событии включения; не эксплуатационная гарантия.");
  else if(active.rep===null)add("certificate","unknown","Граница достигает цели в "+(c.targetCount??"—")+" / "+c.count+" калибровках; совместно с включением закона — "+(c.verifiedTargetCount??"—")+" / "+c.count+".","Средняя граница "+pct(c.lower_tight)+" не является одновременной гарантией; доли относятся к доступным повторностям.");
  else add("certificate","unknown","Выполнение цели сертификатом не подтверждено.","Условная нижняя граница "+pct(c.lower_tight)+"; событие включения "+(c.calibrationIncluded===1?"выполнено":"не подтверждено")+". Недостаточная нижняя оценка не доказывает невыполнимость.");
 }else add("certificate","unknown","Действующий сертификат для выбранной политики не заявлен.","Отсутствие сертификата не доказывает невозможность автоматизации.");
 add("errors","descriptive","Условная ошибка среди автоматических решений: "+pct(k.error_given_auto)+".","Пропуск при X=1: "+pct(k.miss_given_threat)+"; ложное реагирование при X=0: "+pct(k.false_given_no_threat)+". Оператор не моделируется. Независимые предельные FN/FP и верхняя граница совокупного риска в этой постановке не заданы.");
 if(c&&finite(c.risk_violation_mass))add("pointRisk",c.risk_violation_mass>1e-12?"observed_violation":"descriptive",c.risk_violation_mass>1e-12?"Обнаружена масса нарушений поточечного ограничения риска "+pct(c.risk_violation_mass)+".":"В доступных данных масса нарушений поточечного ограничения риска равна нулю в пределах допуска 1e-12.","Синтетический контроль истинного условного риска относительно цены эскалации, не верхняя граница совокупного риска.");
 if(active.effects&&finite(active.effects.loss_reduction_vs_m3))add("baseline","descriptive","Разность потерь M3 − M"+active.method+": "+fmt(active.effects.loss_reduction_vs_m3)+".","Один контекст и одинаковые повторности. Без отдельного интервала эффект не является доказанным преимуществом.");

 if(active.effects&&finite(active.effects.loss_gap_vs_m10))add("oracle","descriptive","Разрыв потерь относительно M10: "+fmt(active.effects.loss_gap_vs_m10)+".","M10 — идеализированный эталон, а не доступная альтернатива.");
 addContrasts();addField();
 return {scope,findings};
}

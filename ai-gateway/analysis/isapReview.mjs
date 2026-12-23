import {hypothesisConflict,hypothesisSummary} from "./isapHypotheses.mjs";
import {isolationAudit} from "../../gui/src/trustTraceDiagnostics.js";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {traceMetric} from "../../gui/src/trustTraceDiagnostics.js";
import {synthesisItems,peerStages,reviewer,analyst} from "./isapPeer.mjs";

export const reviewVersion="e1-rules-v2.3";
const fmt=(x,n=6)=>Number.isFinite(x)?Number(x.toFixed(n)).toString().replace(".",","):"нет оценки";
const close=(a,b)=>a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-12;
const h5Status=x=>x==null?"not_evaluable":x>0?"met":x<0?"counterexample":"not_met";

// Only source-derived propositions cross the boundary into the synthesis prompt.
export function reconcileE1(r,blocks){
 const facts=new Map(blocks.flatMap(b=>b.evidence).map(e=>[e.id,e.value]));
 const metrics=facts.get("decisions-1"),errors=facts.get("errors_abs-1");
 const [m1,,m3,m4]=TRUST_METHOD_IDS.map(k=>metrics[k]);
 const pair=facts.get("errors_relative-2"),h=facts.get("criteria-1").find(x=>x.id==="H5");
 const detection=facts.get("detection-1"),matrix=facts.get("confusion-1"),events=facts.get("events-1");
 const audit=isolationAudit(r.agents,r.series,r.configuration);
 const attack=facts.get("attack-1"),res=facts.get("residual-1"),ab=facts.get("ablation-1");
 const variants=Object.fromEntries(ab.metrics.map(x=>[x.method,x.rmse]));
 const active=r.series.filter(x=>x.attack_active===1).map(x=>x.step);
 const first=active[0]??null,last=active.at(-1)??null;
 const log=new Map();
 for(const e of r.events){
  if(!log.has(e.agent))log.set(e.agent,[]);
  log.get(e.agent).push(e.step);
 }
 const lastSteps=[...log.values()].map(steps=>Math.max(...steps));
 const found=audit.records.filter(x=>x.detected).map(x=>x.attack_opportunity_step+x.delay_steps);
 const earliest=found.length?Math.min(...found):null,latest=found.length?Math.max(...found):null;
 const checks=[],claims=[];
 function check(id,refs,passed,statement){
  checks.push({id,refs,passed:Boolean(passed)});
  if(passed)claims.push({id,refs,statement});
 }
 const sameCoverage=m1.accepted_steps===r.series.length&&m4.accepted_steps===r.series.length;
 check("accuracy",["decisions-1","errors_abs-1"],TRUST_METHOD_IDS.every(k=>
  [errors,r.metrics].every(rows=>close(rows.find(x=>x.method===k)?.rmse,metrics[k].rmse))),
  "RMSE по определённым решениям составила "+TRUST_METHOD_IDS.map((k,i)=>"M"+(i+1)+" — "+fmt(metrics[k].rmse)).join(", ")+". "+
  (sameCoverage&&m1.rmse>0&&Number.isFinite(m4.rmse)?"Относительно M1 ошибка M4 "+(m4.rmse===m1.rmse?"не изменилась":(m4.rmse<m1.rmse?"снизилась":"выросла")+" на "+fmt(Math.abs(1-m4.rmse/m1.rmse)*100,2)+"%")+".":"Для сравнения нужно учитывать покрытие методов."));
 const common=r.series.filter(x=>Number.isFinite(x[m3.method])&&Number.isFinite(x[m4.method]));
 const rms=k=>Math.sqrt(common.reduce((s,x)=>s+(x[k]-x.truth)**2,0)/common.length);
 const delta=common.length?rms(m3.method)-rms(m4.method):null;
 const differences=common.map(x=>Math.abs(x[m4.method]-x.truth)-Math.abs(x[m3.method]-x.truth));
 check("paired",["errors_relative-2","criteria-1","decisions-1"],pair.paired_steps===common.length&&
  pair.improved===differences.filter(v=>v<0).length&&pair.worsened===differences.filter(v=>v>0).length&&
  close(pair.delta,delta)&&close(h?.value,delta)&&h?.status===h5Status(delta),
  delta==null?"Общих решений для проверки H5 нет.":"На "+common.length+" общих тактах разность RMSE(M3) − RMSE(M4) равна "+fmt(delta,10)+". "+
  (delta<0?"Меньшая ошибка у M3. Результат служит контрпримером к H5 о выигрыше M4.":delta>0?"В этой реализации M4 точнее M3 по RMSE.":"По RMSE выигрыша M4 нет.")+
  " У M4 абсолютная ошибка меньше на "+pair.improved+" тактах и больше на "+pair.worsened+".");
 check("exposure",["attack-1","residual-1"],attack.first===first&&attack.attackTicks===active.length&&res.attackTicks===active.length&&
  ["bad_before","bad_after"].every((key,i)=>active.reduce((a,t)=>a+r.analytics.aggregation_series[t-1][key],0)===[res.badBefore,res.badAfter][i]),
  active.length?"Атака активна "+active.length+" такт(ов) в пределах "+first+"–"+last+(last-first+1===active.length?" без перерывов.":" с перерывами.")+
   " За те же такты число предложений нарушителей до и после фильтрации составило "+res.badBefore+" и "+res.badAfter+". "+(res.badAfter===0?"Прямого вклада в остаточную выборку нет. Косвенное влияние через её состав возможно.":"Остаточный вклад следует оценивать с учётом весов."):"Активных тактов атаки нет. Влияние фильтрации в условиях атаки не оценено.");
 check("detection",["detection-1","confusion-1","events-1","attack-1"],
  Object.keys(detection).every(k=>close(detection[k],audit[k]))&&matrix.tp===audit.detected_count&&matrix.fp===audit.false_honest_count&&matrix.fn===audit.undetected_count&&matrix.tn===audit.honest_count-matrix.fp&&
  audit.records.every(x=>((log.get(x.agent)??[]).find(t=>x.attack_opportunity_step!=null&&t>=x.attack_opportunity_step)??null)===(x.detected?x.attack_opportunity_step+x.delay_steps:null)),
  "Выявлено "+matrix.tp+" из "+audit.attack_eligible_count+" имевших возможность атаки. "+
  (found.length?"Первые выявления по агентам пришлись на такты "+earliest+"–"+latest+". Средняя задержка среди выявленных агентов составила "+fmt(audit.mean_detection_delay_steps)+" такта. ":"")+
  "Ложные изоляции затронули "+matrix.fp+" из "+audit.honest_count+" корректных агентов.");
 const eventRows=facts.get("events-2");
 check("events",["events-1","events-2","confusion-1"],events.total===r.events.length&&events.unique===log.size&&events.repeated===r.events.length-log.size&&events.unique>=matrix.tp+matrix.fp&&
  eventRows.agents===log.size&&eventRows.rows.every(row=>{
   const steps=log.get(row.agent);
   return steps&&row.count===steps.length&&row.first===Math.min(...steps)&&row.last===Math.max(...steps);
  }),
  "Зафиксировано событий изоляции — "+events.total+", уникальных агентов — "+events.unique+", повторных событий — "+events.repeated+"."+
  (lastSteps.length?" Последние изоляции по агентам пришлись на такты "+Math.min(...lastSteps)+"–"+Math.max(...lastSteps)+".":""));
 check("ablation",["ablation-1","decisions-1","errors_abs-1"],ab.snapshot_count===r.analytics.snapshots.length&&
  ["full","no_trim","no_projection","no_weight","no_clip"].every(key=>Number.isFinite(variants[key]))&&
  (!ab.complete||close(variants.full,m4.rmse)&&close(variants.no_weight,m3.rmse)),
  "На одинаковых сохранённых выборках ("+ab.snapshot_count+" из "+ab.total_steps+") RMSE полного M4 равна "+fmt(variants.full)+
  ", без усечения — "+fmt(variants.no_trim)+", без проекции — "+fmt(variants.no_projection)+", без весов — "+fmt(variants.no_weight)+", без ограничения — "+fmt(variants.no_clip)+". "+
  (Number.isFinite(variants.full)&&variants.no_trim>variants.full&&variants.no_projection===variants.full?"Усечение снизило ошибку при неизменных остальных операциях. Изменения RMSE от проекции здесь не выявлено. ":"")+
  "Абляция не воспроизводит альтернативную динамику контроллера.");
 const phaseMetrics=rows=>Object.fromEntries(TRUST_METHOD_IDS.map(k=>[k,traceMetric(rows,k,r.configuration.correctness_tolerance)]));
 const phases=[0,1].map(flag=>phaseMetrics(r.series.filter(x=>x.attack_active===flag)));
 const firstError=Object.fromEntries(TRUST_METHOD_IDS.map(k=>[k,{error:Number.isFinite(r.series[0][k])?Math.abs(r.series[0][k]-r.series[0].truth):null}]));
 return {checks,claims,first,last,earliest,latest,delta,variants,pair,metrics,phases,firstError,complete:ab.complete,res,lastMin:lastSteps.length?Math.min(...lastSteps):null,lastMax:lastSteps.length?Math.max(...lastSteps):null};
}

const reasons={
 peer:"Рецензент оспорил тезис или отметил недостаток оснований",
 ranking:"Ранжирование методов противоречит расчёту по исходным тактам",
 phase:"Направление изменения ошибки расходится с фазовыми метриками",
 reference:"Ссылка не содержит результата необходимого сравнения",
 accuracy:"Оценка ошибки расходится с метриками метода",
 detection:"Срок выявления расходится с журналом изоляций",
 exposure:"Длительность или этап фильтрации перепутаны с интервалом атаки",
 projection:"Вклад проекции в снижение RMSE не подтверждён сравнением с вариантом без проекции",
 ablation:"Эффект приписан другому компоненту оператора",
 paired:"Заявленный выигрыш расходится с парным сравнением и H5",
 events:"Диапазон последних изоляций расходится с журналом",
 scope:"Обобщение выходит за пределы одной реализации",
 number:"Число не подтверждено указанными ссылками с учётом округления",
 methodology:"Метод сравнения или знаменатель не подтверждены расчётом",
 hypothesis:"Формулировка не согласована с решениями H1–H9",
 conflict:"Противоречие между исходными блоками"
};
function numbers(value,out=[]){
 if(Number.isFinite(value))out.push(value);
 else if(typeof value==="string"){
  for(const m of value.matchAll(/(?<![\p{L}\d_.])([−-]?\d+(?:[.,]\d+)?)(\s*%)?/gu))
   out.push(Number(m[1].replace(",",".").replace("−","-"))/(m[2]?100:1));
 }
 else if(value&&typeof value==="object")for(const child of Object.values(value))numbers(child,out);
 return out;
}
function supported(text,values){
 for(const m of text.matchAll(/(?<![\p{L}\d_.])([−-]?\d+(?:[.,]\d+)?)(\s*%)?/gu)){
  const token=m[1].replace(",",".").replace("−","-"),digits=token.split(".")[1]?.length??0;
  const scale=m[2]?100:1,tolerance=digits?0.5*10**-digits:0;
  if(!values.some(v=>Math.abs(v*scale-Number(token))<=tolerance+1e-12))return false;
 }
 return true;
}
export function reviewE1(results,review,configuration,hypotheses=[]){
 const {first,last,earliest,latest,delta,variants,lastMin,lastMax,checks,claims}=review;
 const issues=[],excluded=new Set(),failed=checks.filter(c=>!c.passed);
 const synthesis=results.find(b=>b.blockId==="synthesis").draft;
 const critic=results.find(b=>b.blockId===peerStages[1])?.draft;
 const itemsByKey=synthesisItems(synthesis);
 const votes=new Map(Object.entries(itemsByKey).map(([k,item])=>[item,critic?.verdicts[k]]));
 let inspected=0;
 for(const row of results){
  const pool=new Map(row.evidence.map(e=>[e.id,numbers(e.value)]));
  const {observations,...rest}=row.draft;
  const items=[...observations.map((item,i)=>["observations."+i,item]),...["interpretation","limitations","conclusion"].map(k=>[k,rest[k]])];
  for(const [field,item] of items){
   inspected++;
   // Strip only whole, known IDs here. Structured references remain mandatory.
   let t=item.text;
   for(const id of pool.keys())if(/^[a-z0-9_-]+$/i.test(id))
    t=t.replace(new RegExp("(?<![a-z0-9_-])"+id+"(?![a-z0-9_-])","gi")," ");
   t=t.toLowerCase().replace(/м([1-4])/g,"m$1");
   const codes=new Set();
   const reject=code=>{
    if(codes.has(code))return;
    codes.add(code);
    excluded.add(item);
    issues.push({blockId:row.blockId,field,code,reason:reasons[code],evidenceIds:item.evidenceIds,
     comparedWith:checks.find(c=>c.id===code)?.refs??[]});
   };
   if(hypotheses.length&&hypothesisConflict(t,hypotheses))reject("hypothesis");
   if(row.blockId==="criteria"&&(/знаменател[а-яё]*.{0,32}порог|порог[а-яё]*.{0,32}знаменател/.test(t)||
     /(?<![а-яё])параметрическ[а-яё]* (?:сравнени|критери|тест)/.test(t)&&/m[34]|[hн]5/.test(t)))reject("methodology");
   if(failed.some(c=>row.blockId==="synthesis"||c.refs.some(id=>item.evidenceIds.includes(id))))reject("conflict");
   if(critic&&votes.has(item)&&votes.get(item)!=="supported")reject("peer");
   if(/первичн.{0,12}изол|первая изоляц|впервые (?:обнаруж|выяв)/.test(t)){
    const when=t.match(/(?:шаг|такт|step)[аеу]?\s*=?\s*(\d+)/);
    if(when&&+when[1]!==earliest)reject("detection");
   }
   if(row.blockId==="residual"&&/(?:до|после) (?:начала |периода )?атак|после периода воздействия/.test(t))reject("exposure");
   if(row.blockId==="events"&&/строг.{0,5} синхрон/.test(t)&&(earliest!==latest||lastMin!==lastMax))reject("events");
   checkRank(t,row.blockId,review,reject);
   if(row.blockId==="synthesis"||peerStages.includes(row.blockId)){
    const cited=new Set(item.evidenceIds);
    if(/m3/.test(t)&&/m4/.test(t)&&!["verified-paired","errors_relative-2","verified-accuracy"].some(id=>cited.has(id)))reject("reference");
    if(/вклад проекц|(?:усечения|весов) и проекц|без проекц|абляци/.test(t)&&!cited.has("verified-ablation"))reject("reference");
   }
   if(/обнаруж|выяв|изолир/.test(t)&&earliest!==first&&
     (/мгновенн|немедленн|в момент начала атаки|сразу (?:же )?при/.test(t)&&!/не (?:было |произошло )?мгновенн/.test(t)||
     [...t.matchAll(/(?:такт|шаг)[аеу]?\s+(\d+)/g)].some(m=>Number(m[1])<latest)&&/все.{0,35}(выяв|обнаруж)|полн.{0,15}(обнаруж|выяв)/.test(t)&&!/начал.{0,15}атак/.test(t)))reject("detection");
   const span=t.match(/атак[а-яё]*[ (,:]*(?:с |шаги |такты )?(\d+)\s*(?:[-–—]|по|до)\s*(\d+)/);
   if(span&&(+span[1]!==first||+span[2]!==last)||row.blockId==="residual"&&/после изоляц|до изоляц|(?:отрицательных|негативных) весов|негативных свидетельств|изоляции успешно нейтрализовал/.test(t))reject("exposure");
   const range=t.match(/последн[^.]{0,90}?(\d+)\s*[-–—]\s*(\d+)/);
   if(range&&/изол|событ/.test(t)&&(+range[1]!==lastMin||+range[2]!==lastMax))reject("events");
   if(Number.isFinite(variants.full)&&variants.full===variants.no_projection&&
      /проекци.{0,50}сглажива|сглажива.{0,50}проекци|проекци.{0,30}снижение ошибки/.test(t)&&
      !/не сглажива|не подтверж|не выяв|не влияет/.test(t))reject("projection");
   if(/no_clip.{0,8}усеч|усеч\w*[а-я]*\s*\(no_clip|no_trim.{0,8}огранич/.test(t)||
     variants.full===variants.no_projection&&/проекци.{0,45}(совместно сниж|критически важн)|обусловлен.{0,65}проекци/.test(t)||
     variants.full===variants.no_projection&&/без проекц|удалени.{0,24}проекц|отключени.{0,24}проекц|no_projection|проекц.{0,28}критическ/.test(t)&&
     /увелич|рост|вырос|ухудш|повыш/.test(t)&&!/(не |без )(прив|увелич|рост|измен|вырос)/.test(t))reject("ablation");
   if(!(delta>0)&&/(?:m4|предложенн.{0,15}робастн).{0,85}(?:наилучш|минимальн.{0,14}ошиб|оптимальн.{0,15}точност|превосходит m3|точнее m3|лучше m3)|преимуществ[ао] m4 над m3 подтвержден/.test(t)&&!/не (?:демонстрирует|является|обеспечивает|превосходит)/.test(t))reject("paired");
   if(/m4/.test(t)&&(/в большинстве тактов/.test(t)&&review.pair.improved<=review.pair.paired_steps/2&&/преимуществ|лучше|выигр/.test(t)||
     delta<0&&/лучшую точность.{0,60}m3|превосходство m4 над m3|m4.{0,36}меньш.{0,15}ошиб.{0,26}m3|m4.{0,36}минимальн.{0,38}ошиб|m4.{0,36}наивысш.{0,12}точност/.test(t)))reject("paired");
   if(/отсутствие ошибок в абсолютных показателях/.test(t)&&Object.values(review.metrics).some(m=>m.rmse>0))reject("accuracy");
   for(const match of t.matchAll(/([мm][1-4])\s*[:(—-]?\s*(rmse|mae)\s*[=:—]?\s*(\d+(?:[.,]\d+)?)/g)){
    const metric=review.metrics[TRUST_METHOD_IDS[Number(match[1][1])-1]][match[2]];
    if(!supported(match[3],[metric]))reject("accuracy");
   }
   if(/полную защиту|гарантирует отсутствие|статистически значим[оаы]|статистическое преимущество|доказана устойчивость|обеспечивает корректность работы контроллера/.test(t))reject("scope");
   if(delta<=0&&/значимости (?:наблюдаемого )?улучшения m4/.test(t)&&!/относительно m1|по сравнению с m1/.test(t))reject("scope");
   const values=[configuration.n_agents,configuration.n_steps,configuration.n_byzantine,...item.evidenceIds.flatMap(id=>pool.get(id)??[])];
   if(!supported(t,values))reject("number");
  }
 }
 const audit={version:reviewVersion,scope:"e1.trace",inspected,excluded:excluded.size,issues,checks,claims,fullSemanticValidation:false};
 const safe=item=>!excluded.has(item);
 const conclusions=claims.map(c=>c.statement.replace(/Атака активна (\d+) такт\(ов\) в пределах/,"Число активных тактов атаки — $1. Интервал")+
  " ["+c.refs.join(", ")+"]");
 const verified=(...ids)=>ids.every(id=>claims.some(c=>c.id===id));
 const [m1,,m3,m4]=TRUST_METHOD_IDS.map(k=>review.metrics[k]);
 if(verified("accuracy","paired","ablation")&&review.complete&&review.pair.paired_steps===configuration.n_steps&&
    m1.decision_coverage===1&&m4.rmse<m1.rmse&&delta<=0&&variants.no_trim>variants.full&&close(variants.no_weight,m3.rmse)){
  conclusions.unshift("Снижение RMSE относительно M1 сохраняется при переходе от M4 к M3 с равными весами. Отключение усечения ухудшило результат на тех же выборках. Это поддерживает гипотезу о вкладе усечения в точность, тогда как дополнительный выигрыш от доверительных весов в этом прогоне не подтверждён. [decisions-1, errors_relative-2, ablation-1, criteria-1]");
 }
 if(verified("exposure","detection")&&review.res.badBefore>0&&review.res.badAfter===0&&earliest!=null&&first<earliest)
  conclusions.push("Фильтрация и обнаружение действуют в разных временных масштабах. Уже до первого выявления прямой вклад нарушителей в остаточную выборку был нулевым на активных тактах. Приписывать весь эффект последующей изоляции оснований нет. [attack-1, residual-1, detection-1, events-1]");
 if(hypotheses.length)conclusions.unshift("Решения по критериям одного прогона. "+hypothesisSummary(hypotheses)+" [hypotheses-1]");
 if(failed.length)conclusions.unshift("Часть выводов исключена из-за расхождения данных. Требуется проверка блоков "+failed.map(x=>x.refs.join(", ")).join(" / ")+".");
 conclusions.push("Область применимости ограничена одной синтетической реализацией. Для проверки воспроизводимости нужны независимые запуски с одинаковыми условиями для сравниваемых методов, интервал для парной разности RMSE по прогонам и отдельный анализ задержек с учётом невыявленных агентов.");
 let peer;
 if(critic){
  const decisions=Object.entries(itemsByKey).map(([key,item])=>({key,verdict:critic.verdicts[key],included:safe(item),evidenceIds:item.evidenceIds}));
  peer={analyst,reviewer,decisions,scope:"synthesis",independentFirst:true};
  conclusions.push("Рецензирование синтеза. Из "+decisions.length+" позиций Gemma после сверки и рецензии Nemotron оставлено "+decisions.filter(x=>x.included).length+". Решение рецензента не заменяет проверку экспертом.");
  const overrides=decisions.filter(x=>x.verdict==="supported"&&!x.included);
  if(overrides.length)conclusions.push("Даже после поддержки рецензентом исключено тезисов — "+overrides.length+". Основания приведены в таблице рецензирования.");
  if(safe(synthesis.conclusion))conclusions.push("Предложение аналитика, поддержанное рецензентом. "+synthesis.conclusion.text);
  if(safe(critic.conclusion))conclusions.push("Рекомендация рецензента для проверки. "+critic.conclusion.text);
 }
 return {safe,audit,conclusions,peer};
}

// Resolve the comparison population before checking a claimed minimum.
function checkRank(text,blockId,review,reject){
 const normalized=TRUST_METHOD_IDS.reduce((s,id,i)=>s.replaceAll(id,"m"+(i+1)),text)
  .replace(/предложенн[а-я]+ робастн[а-я]+ (?:решени|метод)[а-я]*/g,"m4")
  .replace(/метод, взвешенный доверительными весами/g,"m2");
 for(const sentence of normalized.split(/(?<=[.!?])\s+/)){
  const [before,during]=review.phases;
  const initial=/(?:такт|шаг|step)[ае]?\s*=?\s*1(?!\d)/.test(sentence)&&/отклон|расхожд/.test(sentence);
  const attack=/при атак|во время атак|в период атак|в фазе с интенсивностью 1|высокой интенсивност|intensity\s*=\s*1/.test(sentence);
  const quiet=/без атак|низкой интенсивност|в фазе с интенсивностью 0|intensity\s*=\s*0/.test(sentence);
  for(const match of sentence.matchAll(/\bm([34])\b[^.,;]{0,30}?(меньш[а-я]* ошибк[а-я]*|лучш[а-я]*|выигр[а-я]*|больш[а-я]* ошибк[а-я]*|хуж[а-я]*)\s+(?:в|на)\s+(\d+)\s+(?:из \d+ )?(?:такт|шаг)/g)){
   const better=!/^(больш|хуж)/.test(match[2]);
   const expected=(match[1]==="4")===better?review.pair.improved:review.pair.worsened;
   if(Number(match[3])!==expected)reject("paired");
  }
  if(blockId==="phases"&&/снижени.{0,20}(?:mae|rmse)/.test(sentence)&&/интенсивностью 1/.test(sentence)&&/интенсивностью 0/.test(sentence)&&
    TRUST_METHOD_IDS.every(k=>["rmse","mae"].every(v=>Number.isFinite(before[k][v])&&during[k][v]>before[k][v])))reject("phase");
  const best=sentence.search(/наименьш|минимальн(?![а-я]+ (?:преимуществ|разниц|различи))|минимизир|наилучш|наивысш/);
  if(best<0||/минимальн[а-я]+ различи|не (?:самый |является |имеет |показывает )?(?:наименьш|минимальн|наилучш)/.test(sentence))continue;
  if(!initial&&!/rmse|mae|ошиб|точност|отклон/.test(sentence))continue;
  const mentions=[...sentence.matchAll(/\bm([1-4])\b/g)];
  const target=mentions.filter(m=>m.index<best).at(-1)??mentions[0];
  if(!target)continue;
  const method=TRUST_METHOD_IDS[+target[1]-1];
  const relative=sentence.match(/(?:сравнению с |относительно )m([1-4])/);
  const methods=relative&&!/среди всех|из всех/.test(sentence)?[TRUST_METHOD_IDS[+relative[1]-1]]:TRUST_METHOD_IDS;
  const tables=initial?[review.firstError]:attack&&quiet?[before,during]:attack?[during]:quiet?[before]:[review.metrics];
  const keys=initial?["error"]:["mae","rmse"].filter(k=>sentence.includes(k));
  for(const table of tables)for(const key of keys.length?keys:["rmse"]){
   const value=table[method][key];
   if(Number.isFinite(value)&&methods.some(k=>Number.isFinite(table[k][key])&&table[k][key]<value-1e-12))reject("ranking");
  }
 }
}

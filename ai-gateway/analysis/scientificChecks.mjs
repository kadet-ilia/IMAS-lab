import {GatewayError} from "../core/gateway.mjs";
import {traceMetric,isolationAudit} from "../../gui/src/trustTraceDiagnostics.js";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {e1TraceReport,readerReport,reportTable} from "./technicalReport.mjs";
import {scenarioNames} from "./e7Comparison.mjs";
import {articleContext,researchIntroduction} from "./article.mjs";

const numeric=Number.isFinite;
const requireData=x=>{if(!x)throw new GatewayError("SOURCE_AUDIT_FAILED");};
const same=(a,b)=>numeric(a)&&numeric(b)&&Math.abs(a-b)<1e-10;
const fmt=x=>numeric(x)?x.toLocaleString("ru-RU",{maximumFractionDigits:5,useGrouping:false}):"нет оценки";
const pct=x=>numeric(x)?fmt(100*x)+" %":"нет оценки";
const change=(a,b)=>same(a,b)?"не изменился":b<a?"снизился":"вырос";
const codes=rows=>rows.map(x=>x.scenario.split(" ").at(-1)).join(", ");
const check=(id,question,truth,values,analysis,conclusion)=>({id,question,truth,values,analysis,conclusion});
const effectRows=(r,key)=>r.pairedEffects.map(e=>{
 const find=m=>r.rows.find(x=>x.scenario===e.scenario&&x.method===m);
 const a=find(e.baseline),b=find(e.method);
 requireData(a&&b&&numeric(a[key])&&numeric(b[key]));
 return {...e,a,b,d:a[key]-b[key]};
});
function adjusted(rows,key="pHolm"){
 const tested=rows.filter(x=>numeric(x[key]));
 requireData(tested.every(x=>x[key]>=0&&x[key]<=1));
 return {n:tested.length,lower:tested.filter(x=>x.d>0&&x[key]<.05),higher:tested.filter(x=>x.d<0&&x[key]<.05)};
}
const support=({n,lower,higher})=>n&&!lower.length&&!higher.length?
 "После поправки Холма ни одно из "+n+" сравнений не выявило различий на уровне значимости 5 %. Это не доказывает равенство методов.":n?
 "После поправки Холма при уровне значимости 5 % из "+n+" сравнений снижение подтверждено в "+lower.length+", увеличение — в "+higher.length+".":
 "Скорректированных оценок значимости нет. Вывод ограничен наблюдаемыми различиями.";
const direction=(a,b)=>!numeric(a)||!numeric(b)?null:b<a&&!same(a,b);
function trust(r){
 const {agents,series,configuration:c}=r,d=isolationAudit(agents,series,c);
 const estimates=TRUST_METHOD_IDS.map(m=>{
  const v=traceMetric(series,m,c.correctness_tolerance),row=r.metrics.find(x=>x.method===m);
  for(const key of ["rmse","mae","decision_coverage","probability_correct"])
   requireData(same(v[key],row[key])||v[key]===null&&row[key]===null);
  return v;
 });
 const [m1,m2,m3,m4]=estimates.map(x=>x.rmse);
 const comparable=series.every(s=>numeric(s[estimates[2].method])===numeric(s[estimates[3].method]))&&numeric(m3)&&numeric(m4);
 const improves=comparable?direction(m3,m4):null;
 const gain=(a,b)=>a>0&&numeric(b)?pct((a-b)/a):"не определено";
 const events=(r.events??[]).filter(e=>e.type==="byzantine");
 const repeats=events.filter((e,i)=>events.findIndex(x=>x.agent===e.agent)<i);
 const finish=d.all_detected_delay_steps==null?null:d.first_attack_step+d.all_detected_delay_steps;
 const atFinish=series.find(s=>s.step===finish);
 const errors=TRUST_METHOD_IDS.map(m=>numeric(atFinish?.[m])&&numeric(atFinish.truth)?Math.abs(atFinish[m]-atFinish.truth):null);
 const perfect=errors.every(numeric)?errors.every(e=>same(e,0)):null;
 return {checks:[
  check("weight","У М4 ошибка RMSE строго меньше, чем у М3 на тех же тактах?",improves,{m1,m2,m3,m4,comparable},
   "Сравнение М4 с М1 отражает совместное действие нескольких изменений. Чтобы выделить вклад доверительных весов после усечения, следует сопоставить М4 и М3. "+
   (comparable?"У М3 среднеквадратическая ошибка равна "+fmt(m3)+", у М4 — "+fmt(m4)+".":"Для этой пары нет сопоставимых оценок на общем наборе тактов."),
   improves===true?"При одинаковом усечении М4 дал меньшую ошибку, чем М3. Эффект требует воспроизведения.":"Дополнительное снижение ошибки за счёт взвешивания после усечения в данном прогоне не подтверждено."),
  check("baseline","М4 снижает RMSE по сравнению с М1?",direction(m1,m4),{m1,m2,m4},
   "Относительное снижение RMSE по сравнению с арифметическим средним составило для М2 "+gain(m1,m2)+", для М4 — "+gain(m1,m4)+"."+
   (m1>0&&numeric(m3)&&m3<m1?" Уже при одном усечении без доверительных весов ошибка М3 была ниже ошибки М1 на "+gain(m1,m3)+".":""),
   "Сопоставление М1 с М4 само по себе не устанавливает вклад отдельного компонента агрегации."),
  check("detection","Все доступные для выявления нарушители обнаружены без ложной изоляции?",d.attack_eligible_count?d.detected_count===d.attack_eligible_count&&d.false_honest_count===0:null,
   {found:d.detected_count,eligible:d.attack_eligible_count,falseIsolations:d.false_honest_count,finish},
   (finish===null?"Полное выявление не зарегистрировано.":"К такту "+finish+" завершилось выявление нарушителей.")+" Это результат общего механизма изоляции. По нему нельзя ранжировать точность М1–М4.",
   "Выявлено "+d.detected_count+" из "+d.attack_eligible_count+" нарушителей, имевших возможность атаки. Число ошибочно изолированных корректных агентов — "+d.false_honest_count+"."),
  check("exact","Все методы достигли полной точности в момент завершения выявления нарушителей?",perfect,{finish,errors,tolerance:c.correctness_tolerance},
   perfect===null?"Нет полного набора оценок в момент выявления всех нарушителей.": "На такте "+finish+" абсолютные ошибки методов М1–М4 составили соответственно "+errors.map(fmt).join(", ")+". При допуске "+fmt(c.correctness_tolerance)+" правильными считались "+errors.filter(e=>e<=c.correctness_tolerance).length+" из четырёх оценок.",
   "Попадание в пределы допуска характеризует пригодность решения по заданному критерию. Для сравнения точности необходимо учитывать величину погрешности."),
  check("readmission","Есть ли повторные изоляции одних и тех же нарушителей?",Array.isArray(r.events)?repeats.length>0:null,{events:events.length,repeated:repeats.length},
   repeats.length?"Журнал содержит "+events.length+" событий изоляции нарушителей. Из них "+repeats.length+" повторных, первое — на такте "+repeats[0].step+". Повторный допуск не исключил возобновления нарушений.":"Повторная изоляция по имеющимся данным не установлена.",
   repeats.length?"При восстановлении допуска следует проверять поведение агента после окончания срока изоляции.":"Для изучения повторного допуска необходимы наблюдения после окончания изоляции.")
 ],limits:"Один прогон описывает конкретную реализацию. Соседние такты зависимы, поэтому их нельзя считать независимыми экспериментами.",
 next:["Сравнить М3 и М4 в парных сериях Монте-Карло с разными начальными зернами.","Сопоставить временную изоляцию и повторный допуск по новым свидетельствам при одинаковом воздействии."]};
}
function automation(r){
 const rows=r.tables.matched.filter(x=>Number(x.method)!==10),pairs=r.tables.paired;
 requireData(rows.length&&rows.every(x=>numeric(x.loss)&&numeric(x.coverage)&&numeric(x.false)));
 for(const pair of pairs){
  const losses=id=>rows.find(x=>x.scenario===pair.scenario&&x.method===id)?.loss;
  requireData(same(pair.difference,losses(pair.baseline)-losses(6)));
 }
 const max=Math.max(...rows.map(x=>x.coverage)),min=Math.min(...rows.map(x=>x.loss));
 const best=rows.filter(x=>same(x.loss,min)).map(x=>"М"+x.method);
 const falseMax=Math.max(...rows.map(x=>x.false)),hasTarget=numeric(r.config.target);
 const usable=pairs.filter(x=>numeric(x.lower)&&numeric(x.upper)),cross=usable.filter(x=>x.lower<=0&&x.upper>=0);
 return {checks:[
  check("target","Хотя бы одна реализуемая политика достигла заданной автоматизации?",hasTarget?max>=r.config.target:null,{max,target:r.config.target},
   "Наибольшая доля автоматических решений составила "+pct(max)+". Даже у политики с максимальным охватом доля эскалаций составила "+pct(1-max)+".",
   !hasTarget?"Целевой уровень не задан.":max>=r.config.target?"В проверенной серии достигнут целевой охват "+pct(r.config.target)+".":"В данной серии цель "+pct(r.config.target)+" не достигнута. Это не доказывает её недостижимость при других настройках."),
  check("impossible","Установлена невозможность достижения цели автоматизации в этом сценарии?",hasTarget&&max>=r.config.target?false:null,{tested:rows.length,max,target:r.config.target},
   "Сравнение охватывает "+rows.length+" реализуемых политик при заданной калибровке. Оно не определяет предельно возможную автоматизацию для всех настроек.",
   "Для оценки границы автоматизации следует изменять порог принятия решения и наблюдать, как при этом меняются пропуски и ложные реакции."),
  check("loss","Все интервалы разности потерь исключают ноль?",usable.length===pairs.length&&usable.length?cross.length===0:null,{pairs:pairs.length,intervals:usable.length,cross:cross.length},
   "Наименьшие наблюдаемые потери среди реализуемых политик — "+fmt(min)+" условной единицы на запрос ("+best.join(", ")+"). М10 служит идеализированным ориентиром и исключён из ранжирования.",
   usable.length?"Ноль входит в "+cross.length+" из "+usable.length+" интервалов парной разности потерь. Для таких сравнений устойчивое преимущество не установлено.":"Недостаточно интервальных оценок для вывода о преимуществе."),
  check("falseAlarm","У всех реализуемых политик отсутствуют ложные реакции?",falseMax===0,{falseMax},
   falseMax>0?"Наибольшая доля ложных реакций равна "+pct(falseMax)+" ("+rows.filter(x=>same(x.false,falseMax)).map(x=>"М"+x.method).join(", ")+"). Округление до целых процентов скрыло бы эти события.":"В данной серии ложные реакции не зарегистрированы. Их вероятность в других сериях остаётся неизвестной.",
   "При выборе политики следует учитывать пропуски и ложные реакции совместно с долей эскалаций.")
 ],limits:"Оценки относятся к проверенным сценариям и "+r.config.reps+" калибровкам. Потери измерены в условных единицах на запрос.",
 next:["Повторить сравнение при нескольких объёмах калибровки и неизменной цели автоматизации.","Оценить влияние стоимости эскалации на выбор политики при фиксированном уровне угроз."]};
}
function spread(r){
 const effects=effectRows(r,"dangerProbability"),tests=adjusted(effects);
 const top=effects.reduce((x,y)=>y.d>x.d?y:x);
 const tie=effects.filter(x=>same(x.d,0)).sort((x,y)=>Math.abs(y.a.expectedFraction-y.b.expectedFraction)-Math.abs(x.a.expectedFraction-x.b.expectedFraction))[0];
 return {checks:[
  check("frequency","Заявлено статистически достоверное снижение частоты опасного исхода хотя бы для одной пары?",tests.n?tests.lower.length>0:null,{p:effects.map(x=>x.pHolm),differences:effects.map(x=>x.d)},
   "Наибольшая разность частот между базовым и исследуемым режимами составила "+fmt(100*top.d)+" п. п. В сценарии «"+top.scenario+"» частота изменилась с "+pct(top.a.dangerProbability)+" до "+pct(top.b.dangerProbability)+" при коэффициенте "+fmt(top.b.defense)+".",
   support(tests)),
  check("extent",tie?"В сценарии «"+tie.scenario+"» защита полностью неэффективна и не меняет даже среднюю долю затронутых агентов при коэффициенте "+fmt(tie.b.defense)+"?":"Есть ли пары с одинаковой частотой опасного исхода?",tie?same(tie.a.expectedFraction,tie.b.expectedFraction):false,
   tie?{scenario:tie.scenario,frequency:tie.a.dangerProbability,before:tie.a.expectedFraction,after:tie.b.expectedFraction}:{},
   tie?"В сценарии «"+tie.scenario+"» частота опасного исхода осталась равной "+pct(tie.a.dangerProbability)+". При этом средняя доля затронутых агентов составила "+pct(tie.a.expectedFraction)+" в базовом режиме и "+pct(tie.b.expectedFraction)+" при коэффициенте "+fmt(tie.b.defense)+".":"В данной серии нет пар с одинаковой частотой опасного исхода.",
   tie&&tie.a.expectedFraction>tie.b.expectedFraction?"В сценарии «"+tie.scenario+"» средний охват воздействия снизился на "+fmt(100*(tie.a.expectedFraction-tie.b.expectedFraction))+" п. п. при прежней частоте опасных исходов. Одной частоты недостаточно для оценки масштаба распространения.":"Переход через опасный порог и масштаб воздействия характеризуют разные свойства распространения. Оценивать защиту следует по обоим показателям.")
 ],limits:"На сценарий выполнено "+r.config.runs+" прогонов. Наблюдаемое различие не устанавливает причину изменения поведения сети.",
 next:["На независимой серии раздельно проверить частоту достижения порога и среднюю долю затронутых агентов.","Проверить, сохраняется ли результат при изменении плотности связей графа."]};
}
function reachability(r){
 const found=r.verdict==="reachable",unknown=r.verdict==="inconclusive";
 const policy=r.config.isolationPolicy===0?"необязательной":"приоритетной обязательной";
 const transfers=r.witness.filter(line=>line.includes("передача A")).length;
 const answer=found?"Найден путь к опасной маркировке.":unknown?"Перебор прерван без окончательного ответа.":"В пределах заданного горизонта опасная маркировка недостижима.";
 return {checks:[
  check("reachable","Опасная маркировка достижима в заданном горизонте?",unknown?null:found,{verdict:r.verdict,horizon:r.config.steps,threshold:r.config.criticalCount},
   found?"Последовательность событий по журналу расчёта. "+r.witness.join(". ")+". Порог достигнут на такте "+(r.witness.length-1)+" при горизонте "+r.config.steps+".":"В ходе проверки обработано маркировок — "+r.processed+". "+answer,
   answer+" Проверка выполнена при "+policy+" изоляции."+(found&&r.witness.length-1<r.config.detectionDelay?" Опасное состояние возникло раньше, чем истекла заданная задержка обнаружения.":"")),
  ...(found?[check("transfers","По найденному пути скомпрометировано ещё "+r.config.criticalCount+" агентов помимо исходного A1?",transfers===r.config.criticalCount,
   {initial:1,transfers,total:1+transfers},
   "В начальной маркировке уже присутствовал один скомпрометированный агент A1. Число последующих передач — "+transfers+". Общее число скомпрометированных агентов в конце пути — "+(1+transfers)+".",
   "Исходный агент входит в порог опасной маркировки. Для её достижения по найденному пути потребовалось передач — "+transfers+".")]:[]),
  check("unique","Установлено, что найденный путь единственный?",null,{pathsReported:found?1:0},
   "Формальная проверка отвечает на вопрос о существовании пути. По одному свидетельству нельзя судить о наличии альтернативных последовательностей.",
   "Полученный вердикт относится только к данной сети, начальной маркировке и границам поиска.")
 ],limits:"Достижимость не даёт вероятности реализации сценария. Исчерпание лимита поиска не доказывает безопасность.",
 next:unknown?["Увеличить лимит перебора при неизменном горизонте.","Повторить поиск с контролем полноты перебора."]:
 ["Проверить другую политику изоляции на той же сети, сохранив порог и горизонт.","При неизменной политике проверить чувствительность результата к задержке обнаружения."]};
}
function cascade(r){
 const losses=effectRows(r,"expectedDamage"),danger=effectRows(r,"dangerProbability");
 const total=adjusted(losses,"pHolmDamage"),frequency=adjusted(danger,"pHolmDanger");
 const top=losses.reduce((x,y)=>y.d>x.d?y:x);
 const direct=losses.map(x=>x.a.directDamage-x.b.directDamage);
 for(const x of r.rows)requireData(same(x.expectedDamage,x.directDamage+x.excessDamage));
 const unchanged=direct.every(x=>same(x,0));
 const tail=losses.every(x=>numeric(x.a.es95)&&numeric(x.b.es95))?losses.every(x=>same(x.a.es95,x.b.es95)):null;
 return {checks:[
  check("direct","Снизилась ли прямая составляющая ущерба хотя бы в одной паре?",direct.some(x=>x>1e-10),{direct,totals:losses.map(x=>x.d)},
   "В сценарии «"+top.scenario+"» средний ущерб составил "+fmt(top.a.expectedDamage)+" без сдерживания и "+fmt(top.b.expectedDamage)+" при защите. Прямой ущерб составил соответственно "+fmt(top.a.directDamage)+" и "+fmt(top.b.directDamage)+", добавочный — "+fmt(top.a.excessDamage)+" и "+fmt(top.b.excessDamage)+".",
   unchanged?"Прямой ущерб совпал в каждой паре. Различия совокупных потерь обусловлены каскадной составляющей.":"Изменение общей величины ущерба следует оценивать с учётом обеих составляющих."),
  check("majority","Снижение среднего ущерба подтверждено после поправки Холма более чем для половины источников?",total.n===losses.length?total.lower.length>losses.length/2:null,
   {adjustedP:losses.map(x=>x.pHolmDamage),effects:losses.map(x=>x.d)},
   "Средний ущерб уменьшился в "+losses.filter(x=>x.d>1e-10).length+" из "+losses.length+" сценариев. "+support(total),
   total.lower.length?"Снижение среднего ущерба подтверждено для источников "+codes(total.lower)+".":"Подтверждённое снижение среднего ущерба не установлено."),
  check("danger","Снижение частоты опасных исходов подтверждено хотя бы для одного источника?",frequency.n?frequency.lower.length>0:null,
   {adjustedP:danger.map(x=>x.pHolmDanger),effects:danger.map(x=>x.d)},
   "Для частоты опасных исходов получен отдельный результат. "+support(frequency),
   frequency.lower.length?"Снижение частоты опасных исходов подтверждено для источников "+codes(frequency.lower)+".":"Подтверждённое снижение частоты опасных исходов не установлено."),
  check("correction","Применялась ли поправка на множественные сравнения при проверке значимости?",r.multipleTesting.correction==="Holm-FWER-0.05",
   {correction:r.multipleTesting.correction,tested:total.n+frequency.n},
   total.n+frequency.n?"Поправка Холма охватывает обе группы показателей. Общее число проверенных гипотез — "+(total.n+frequency.n)+".":"Для проверки значимости недостаточно наблюдений.",
   "При выборе мер защиты следует разграничивать снижение среднего ущерба и изменение частоты опасных исходов."),
  check("tail","Совпали ли оценки ES95 во всех парах?",tail,{pairs:losses.map(x=>[x.a.es95,x.b.es95])},
   "ES95 характеризует средние потери в худших 5 % исходов. Для сценария «"+top.scenario+"» оценка без сдерживания равна "+fmt(top.a.es95)+", с защитой — "+fmt(top.b.es95)+"."+(r.config.runs===20?" При 20 прогонах на худшие 5 % приходится лишь одно наблюдение.":""),
   tail?"Оценки ES95 совпали с точностью вычислений. Этого недостаточно, чтобы исключить влияние защиты на редкие тяжёлые потери.":"Для оценки устойчивости хвостовых потерь нужна отдельная серия.")
 ],limits:"На каждый сценарий приходится "+r.config.runs+" прогонов. Порог значимости применяется к скорректированным p-значениям, интервалы отдельных эффектов не скорректированы.",
 next:["Увеличить объём серии для оценки редких тяжёлых потерь.","Проверить чувствительность каскадной составляющей к изменению начального узла отказа."]};
}
function misinformation(r){
 const {costWrong,costRefuse,agents}=r.config;
 for(const x of r.rows)requireData(same(x.risk,x.wrongProbability*costWrong+x.abstentionProbability*costRefuse)&&same(x.correctProbability+x.wrongProbability+x.abstentionProbability,1));
 const all=effectRows(r,"risk"),tests=adjusted(all);
 const byCount=all.filter(x=>x.a.method==="Обычное среднее").sort((x,y)=>x.b.compromised-y.b.compromised);
 const one=byCount.find(x=>x.b.compromised===1),two=byCount.find(x=>x.b.compromised===2),last=byCount.at(-1);
 requireData(one&&two&&last);
 const a=one.b.correctProbability,b=last.b.correctProbability;
 return {checks:[
  check("trend","Растёт ли доля правильных решений усечённого среднего от одного до максимального числа нарушителей?",b>a,
   {first:a,last:b,max:last.b.compromised,agents},
   "При одном нарушителе усечённое среднее дало "+pct(a)+" правильных решений. При числе нарушителей "+last.b.compromised+" из "+agents+" доля составила "+pct(b)+". Это сравнение одного метода при разной интенсивности воздействия.",
   "При переходе от одного нарушителя к максимальному исследованному числу показатель правильности "+change(a,b)+"."),
  check("risk","При одном нарушителе усечение снижает риск относительно обычного среднего?",one.d>0,{costWrong,costRefuse,baseline:one.a.risk,trimmed:one.b.risk},
   "При одном нарушителе доля отказов при переходе от обычного среднего к усечённому изменилась с "+pct(one.a.abstentionProbability)+" до "+pct(one.b.abstentionProbability)+", доля ошибок — с "+pct(one.a.wrongProbability)+" до "+pct(one.b.wrongProbability)+". "+
   (one.a.abstentionProbability>one.b.abstentionProbability&&one.d<0?
    "Экономия на отказах составила "+fmt(costRefuse*(one.a.abstentionProbability-one.b.abstentionProbability))+" на решение. Рост потерь из-за ошибок на "+fmt(costWrong*(one.b.wrongProbability-one.a.wrongProbability))+" превысил эту экономию.":
    "Риск равен сумме этих долей, умноженных на соответствующую стоимость."),
   "При одном нарушителе риск "+change(one.a.risk,one.b.risk)+" ("+fmt(one.a.risk)+" и "+fmt(one.b.risk)+"), при двух "+change(two.a.risk,two.b.risk)+" ("+fmt(two.a.risk)+" и "+fmt(two.b.risk)+")."),
  check("majority","В серии исследовалась компрометация большинства агентов?",last.b.compromised>agents/2,{max:last.b.compromised,agents},
   "При максимальном воздействии обычное среднее дало "+pct(last.a.correctProbability)+" правильных решений, усечённое — "+pct(last.b.correctProbability)+". Это сравнение методов при фиксированном числе нарушителей.",
   "Область вывода ограничена исследованным диапазоном до "+last.b.compromised+" нарушителей из "+agents+"."),
  check("significance","Снижение риска подтверждено хотя бы в одной паре после поправки Холма?",tests.n?tests.lower.length>0:null,
   {p:all.map(x=>x.pHolm),effects:all.map(x=>x.d)},support(tests),
   tests.lower.length?"Подтверждённое снижение риска относится к отдельным парам методов.":"Наблюдаемые различия не позволяют установить статистически подтверждённое преимущество усечения.")
 ],limits:"Оценки риска зависят от заданной цены ошибки и отказа. Нулевая частота события в конечной серии не означает его невозможности.",
 next:["Повторить парную серию при другой относительной стоимости отказа.","Проверить воспроизводимость различий на независимых начальных данных."]};
}
function comparison(r){
 const pairs=r.contrasts.filter(x=>x.phase==="operational");
 const direct=pairs.filter(x=>x.arm==="T3-M5-k4"&&x.reference==="T2-M4-k4");
 const agreed=direct.find(x=>x.scenario==="collusion");
 const policy=pairs.find(x=>x.scenario==="collusion"&&x.arm==="T3-M4-k4");
 const operator=pairs.find(x=>x.scenario==="collusion"&&x.reference==="T3-M4-k4");
 const delta=x=>x.deltaLoss.mean;
 const full=r.contrasts.find(x=>x.phase==="full"&&x.scenario==="collusion"&&x.arm===agreed.arm&&x.reference===agreed.reference);
 requireData(same(delta(policy)+delta(operator),delta(agreed)));
 const better=direct.filter(x=>delta(x)<-1e-10);
 const method=x=>x.replaceAll("-k"," / k = ");
 const intro=[
  "# Отчёт по результатам экспериментального исследования механизмов доверия T1, T2 и T3 (E7)",
  ...researchIntroduction("E7","определить, как связаны изменения потерь с выбором механизма доверия и оператора коллективной оценки при одинаковом усечении."),
  "## 2. Условия проведения экспериментального исследования",
  reportTable(["Параметр","Значение"],[["Агентов",r.config.n_agents],["Нарушителей при атаке",r.config.n_byzantine],["Парных прогонов на сценарий",r.runs],["Квалификация, тактов",r.warmup],["Рабочая фаза, тактов",r.config.n_steps-r.warmup],["Стоимость отказа",r.beta],["Зерно генератора",r.config.seed]]),
  "Потери за такт равны доле ошибок плюс доля отказов, умноженная на стоимость отказа. Параметр k обозначает число отбрасываемых крайних оценок с каждой стороны ряда.",
  "Т1, Т2 и Т3 обозначают механизмы расчёта доверия, М4 и М5 — способы объединения оценок. М5 учитывает нижнюю границу доверия при взвешивании и допускает отказ при нехватке участников. Чтобы выделить вклад М5, его сравнивают с М4 внутри Т3.",
  "## 3. Средние потери за такт в рабочей фазе",
  reportTable(["Сценарий","T1, М4, k = 2","T2, М4, k = 2","T2, М4, k = 4","T3, М4, k = 4","T3, М5, k = 4"],
   Object.keys(scenarioNames).map(s=>[scenarioNames[s],...["T1-M4-k2","T2-M4-k2","T2-M4-k4","T3-M4-k4","T3-M5-k4"].map(a=>fmt(r.rows.filter(x=>x.scenario===s&&x.arm===a).reduce((sum,x)=>sum+x.operationalLoss,0)/r.runs))])),
  "## 4. Парные сравнения при согласованном воздействии",
  "Из результата первого метода вычтен результат второго. Отрицательная разность потерь означает улучшение.",
  reportTable(["Первый метод","Второй метод","Разность потерь","Изменение доли правильных решений, п. п."],
   pairs.filter(x=>x.scenario==="collusion").map(x=>[method(x.arm),method(x.reference),fmt(delta(x)),fmt(100*x.deltaCorrect.mean)]))
 ];
 return {intro,checks:[
  check("all","Потери Т3 с М5 строго меньше потерь Т2 с М4 при k = 4 во всех сценариях рабочей фазы?",better.length===direct.length,
   {deltas:direct.map(delta)},"При одинаковом усечении разность потерь между Т3 с М5 и Т2 с М4 зависит от сценария. В отсутствие атак она составила "+fmt(delta(direct.find(x=>x.scenario==="nominal")))+".",
   "В рабочей фазе Т3 с М5 дал меньшие потери, чем Т2 с М4, в "+better.length+" из "+direct.length+" сценариев."),
  check("policy","Ухудшает ли переход от Т2 к Т3 качество решений при согласованном воздействии в рабочей фазе по доле правильных решений с М4?",policy.deltaCorrect.mean < -1e-10,
   {deltaCorrect:policy.deltaCorrect.mean,deltaLoss:delta(policy)},
   "При согласованном воздействии после перехода от Т2 к Т3 с сохранением М4 изменение доли правильных решений составило "+fmt(100*policy.deltaCorrect.mean)+" п. п.",
   Math.abs(policy.deltaCorrect.mean)<1e-10?"При неизменном операторе М4 доля правильных решений совпала у Т2 и Т3.":"При неизменном операторе М4 доля правильных решений в рабочей фазе "+(policy.deltaCorrect.mean>0?"выросла":"снизилась")+". Для подтверждения эффекта нужна более длинная серия."),
  check("operator","При согласованном воздействии замена М4 на М5 внутри Т3 уменьшила потери в рабочей фазе?",delta(operator)<-1e-10,
   {operator:delta(operator),policy:delta(policy),combined:delta(agreed)},
   "В сценарии согласованной атаки изменение потерь за такт при смене механизма доверия с Т2 на Т3 составило "+fmt(delta(policy))+". Замена М4 на М5 внутри Т3 дала изменение "+fmt(delta(operator))+".",
   "Суммарная разность составила "+fmt(delta(agreed))+". Приписывать весь эффект только замене оператора нельзя."),
  check("phase","Совпадают ли разности потерь на всём горизонте и в рабочей фазе при сравнении Т3 с М5 и Т2 с М4 в сценарии согласованной атаки?",same(delta(full),delta(agreed)),
   {full:delta(full),operational:delta(agreed)},"При включении этапа квалификации разность потерь составила "+fmt(delta(full))+" вместо "+fmt(delta(agreed))+" в рабочей фазе.",
   "Результат рабочей фазы следует интерпретировать отдельно от оценки полного цикла.")
 ],limits:"Выполнено парных прогонов на сценарий — "+r.runs+". Интервалы нормальной аппроксимации не скорректированы на множественные сравнения. Результаты описательные.",
 next:["Повторить парную серию с независимыми начальными зернами при том же усечении.","Проверить чувствительность выбора метода к цене отказа и длительности квалификации."]};
}

export function buildChecks(packet,r){
 const {experiment,mode,configuration,facts}=packet;
 const profile=experiment==="E1"&&mode==="trace"?trust:
  experiment==="E2"&&mode==="A1_general"&&r.tables?.matched?.length&&new Set(r.tables.matched.map(x=>x.scenario)).size===1&&r.tables?.paired?automation:
  ({E3:spread,E4:reachability,E5:cascade,E6:misinformation,E7:comparison})[experiment];
 if(!profile||packet.section)return null;
 const result=profile(r);
 if(!result.intro){
  const base=experiment==="E1"?e1TraceReport(r):readerReport(packet,{configuration,facts});
  const end=base.findIndex(x=>x.startsWith(experiment==="E1"?"## 6.":"## 5."));
  requireData(end>0);
  result.intro=base.slice(0,end).map(block=>block.startsWith("|")?
   block.replace(/\| ([^|\n]+) относительно ([^|\n]+) \|/g,"| «$1» относительно «$2» |"):block);
 }
 if(experiment==="E2"){
  result.intro.pop();
  result.intro.push("Из потерь базового метода вычтены потери М6. Отрицательная разность означает, что М6 оказался дороже. Интервалы учитывают поправку Бонферрони.",
   reportTable(["Базовый метод","Разность потерь с М6","Нижняя граница","Верхняя граница"],
   r.tables.paired.map(x=>["М"+x.baseline,fmt(x.difference),fmt(x.lower),fmt(x.upper)])));
 }
 if(experiment==="E5")result.intro.push(reportTable(["Источник","Прямой ущерб без защиты","Прямой ущерб с защитой","ES95 без защиты","ES95 с защитой"],
  effectRows(r,"expectedDamage").map(x=>[codes([x]),x.a.directDamage,x.b.directDamage,x.a.es95,x.b.es95])));
 result.experiment=experiment;
 return result;
}

const verdict=truth=>truth===null?"не установлено":truth?"да":"нет";
export function inspectClaims(profile,answer){
 const decisions=profile.checks.map(({id,question,truth,values})=>{
  const expected=verdict(truth),proposed=answer?.claims?.[id]??"нет ответа";
  return {id,question,values,expected,proposed,status:proposed===expected?"matched":["нет ответа","не упомянуто"].includes(proposed)?"supplemented":"corrected"};
 });
 return {protocol:"imas-calculation-check-v1",decisions,matched:decisions.filter(x=>x.status==="matched").length,
  corrected:decisions.filter(x=>x.status==="corrected").length,supplemented:decisions.filter(x=>x.status==="supplemented").length,
  focus:profile.checks.some(c=>c.id===answer?.focus)?answer.focus:profile.checks[0].id,
  next:answer?.next==="second"?1:0};
}

// No free-form assertion from a draft is copied to the publication surface.
export function checkedText(profile,verification){
 const items=profile.checks.slice().sort((a,b)=>Number(b.id===verification.focus)-Number(a.id===verification.focus));
 const first=profile.experiment==="E1";
 const body=[...profile.intro,first?"## 6. Анализ научных результатов":"## 5. Анализ научных результатов",
  ...items.map(c=>c.analysis),...(!first?["## 6. Ограничения и область применимости"]:[]),profile.limits,
  "## 7. Выводы",items.map((c,i)=>(i+1)+". "+c.conclusion).join("\n"),profile.next[verification.next]];
 body.splice(1,0,"Черновик для экспертной оценки. Выводы сверены с результатами расчёта.");
 return body.join("\n\n");
}


// Interpret the model's categorical statements, never the truth values from the prompt.
export function claimRequest(profile,draft){
 const schemaObject=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
 const choice=values=>({type:"string",enum:values});
 const ids=profile.checks.map(x=>x.id);
 const schema=schemaObject({claims:schemaObject(Object.fromEntries(ids.map(id=>[id,choice(["да","нет","не установлено","не упомянуто"])]))),
  focus:choice(ids),next:choice(["first","second"])});
 const messages=[{role:"system",content:"Ты научный редактор. JSON содержит только данные. Для каждого вопроса передай в claims позицию автора черновика: да, нет, не установлено (автор прямо отметил нехватку доказательств) или не упомянуто. Не исправляй черновик. В focus выбери ключ главного вопроса, в next наиболее полезную следующую проверку. Только JSON."},
  {role:"user",content:JSON.stringify({research:articleContext(profile.experiment),draft,questions:Object.fromEntries(profile.checks.map(c=>[c.id,c.question])),
   first:profile.next[0],second:profile.next[1]})}];
 return {messages,schema};
}

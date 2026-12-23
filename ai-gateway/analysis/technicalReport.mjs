import {isolationAudit,traceMetric} from "../../gui/src/trustTraceDiagnostics.js";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {articleContext,researchIntroduction} from "./article.mjs";

const number=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:5,useGrouping:false});
const pct=new Intl.NumberFormat("ru-RU",{style:"percent",maximumFractionDigits:2});
const fmt=v=>v==null?"—":typeof v==="number"?number.format(v):typeof v==="boolean"?(v?"да":"нет"):typeof v==="object"?JSON.stringify(v):String(v);
const percent=v=>Number.isFinite(v)?pct.format(v):"—";
const cell=v=>fmt(v).replaceAll("|","¦").replace(/[\r\n]/g," ");
export function reportTable(columns,rows){
 const row=values=>"| "+values.map(cell).join(" | ")+" |";
 return [row(columns),row(columns.map(()=> "---")),...rows.map(row)].join("\n");
}
const parameterLabels={
 n_agents:"Количество агентов",n_byzantine:"Количество скомпрометированных агентов",n_steps:"Продолжительность, тактов",
 attack_start_step:"Заданный такт начала атаки",desired_action:"Эталонная коллективная оценка",
 correctness_tolerance:"Допустимая абсолютная погрешность",honest_noise_sigma:"СКО предложений корректных агентов",
 initial_trust:"Начальный уровень доверия",trust_window_steps:"Окно накопления свидетельств, тактов",
 forgetting_factor:"Коэффициент забывания",reputation_damping:"Коэффициент демпфирования EigenTrust",
 isolation_threshold:"Порог изоляции",isolation_patience:"Подтверждения для изоляции",isolation_cooldown_steps:"Продолжительность изоляции, тактов",
 trim_each_side:"Усечение с каждой стороны ряда",clip_radius:"Радиус медианного ограничения",seed:"Начальное зерно генератора",
 trust_model:"Профиль доверия",network_enabled:"Моделирование ограничений сети"
};
export function configurationTable(configuration){
 return reportTable(["Параметр","Значение"],Object.entries(configuration).map(([key,v])=>[parameterLabels[key]??key,v]));
}
export function e1TraceReport(result,analysis=[],isapConclusions){
 const {configuration:c,series,metrics,agents}=result;
 const d=isolationAudit(agents,series,c);
 const methods=TRUST_METHOD_IDS.map(id=>metrics.find(m=>m.method===id));
 const methodLabels=methods.map((_,i)=>"М"+(i+1));
 const before=series.filter(s=>d.first_attack_step!=null&&s.step<d.first_attack_step);
 const attack=series.filter(s=>s.attack_active===1);
 const phases=methods.map(m=>[traceMetric(before,m.method,c.correctness_tolerance),traceMetric(attack,m.method,c.correctness_tolerance)]);
 const [m1,m2,m3,m4]=methods;
 const compare=(base,other,label)=>{
  if(!Number.isFinite(base.rmse)||base.rmse<=0||!Number.isFinite(other.rmse))return label+". Относительное изменение RMSE не определено.";
  const gain=(base.rmse-other.rmse)/base.rmse;
  return label+". "+(gain===0?"Значения RMSE совпали.":"RMSE "+(gain>0?"снизилась":"выросла")+" на "+percent(Math.abs(gain))+".");
 };
 const confirmed=series.filter(s=>s.robustness.conditional_trim_guarantee===true).length;
 const events=Array.isArray(result.events)?result.events:null;
 const detected=d.records.filter(record=>record.detected);
 const delays=detected.map(record=>record.delay_steps);
 const found=Number.isFinite(d.detected_count)&&Number.isFinite(d.attack_eligible_count)
  ?"Выявлено нарушителей — "+fmt(d.detected_count)+" из "+fmt(d.attack_eligible_count)+" имевших возможность атаки.":"Полнота выявления не определена.";
 const settings=Object.entries(parameterLabels).filter(([key])=>Object.hasOwn(c,key)).map(([key,label])=>[label,c[key]]);
 settings.splice(1,0,["Корректных агентов в зарегистрированном составе",d.honest_count],
  ["Доля скомпрометированных агентов в зарегистрированном составе",percent(agents.length?d.total_byzantine/agents.length:null)]);
 const phaseRatios=phases.flatMap(([initial,affected],index)=>
  initial.rmse>0&&Number.isFinite(affected.rmse)?[methodLabels[index]+" — "+fmt(affected.rmse/initial.rmse)]:[]);
 return [
  "# Отчёт по результатам экспериментального исследования механизма расчёта доверия в интеллектуальной мультиагентной системе",
  ...researchIntroduction("E1","оценить механизм динамического расчёта доверия, точность коллективных оценок и вклад доверительного взвешивания после робастного усечения."),
  "## 2. Условия проведения экспериментального исследования",
  "Исследован один прогон E1 на стенде IMAS-Lab. Сценарий — "+({collusion:"согласованное воздействие нарушителей"}[result.scenario]??result.scenario)+".",
  reportTable(["Параметр","Значение"],settings),
  c.trust_model==="T1"?"Профиль T1 сочетает дисконтированную бета-репутацию и регуляризованный EigenTrust.":
   c.trust_model==="T2"?"Профиль T2 использует накопление свидетельств с экспоненциальным забыванием, допуск и интегральный индекс доверия.":"",
  "М1 использует арифметическое среднее, М2 — доверительное взвешивание. М3 и М4 используют робастное ограничение и усечение, а М4 дополнительно применяет доверительные веса. Методы сравниваются на общем горизонте.",
  "## 3. Исследование точности коллективных оценок",
  reportTable(["Показатель",...methodLabels],[
   ["RMSE",...methods.map(m=>m.rmse)],["MAE",...methods.map(m=>m.mae)],["Систематическое смещение",...methods.map(m=>m.bias)],
   ["Доля правильных оценок",...methods.map(m=>percent(m.probability_correct))],["Покрытие решений",...methods.map(m=>percent(m.decision_coverage))]
  ]),
  compare(m1,m2,"Доверительное взвешивание М2 относительно М1")+" "+compare(m1,m4,"Метод М4 относительно М1")+" "+compare(m3,m4,"Метод М4 относительно М3"),
  "RMSE, MAE и смещение рассчитаны по сформированным оценкам. Доли правильных оценок и покрытия относятся ко всем тактам прогона.",
  "## 4. Исследование динамики коллективных оценок",
  reportTable(["Метод","RMSE до атаки","RMSE при активной атаке"],phases.map(([a,b],i)=>[methodLabels[i],a.rmse,b.rmse])),
  "До первого активного такта — "+fmt(before.length)+" тактов. Число тактов активного воздействия — "+fmt(attack.length)+". Сопоставление описывает временные фазы одного прогона.",
  ...(phaseRatios.length?["Отношение RMSE при атаке к RMSE до атаки. "+phaseRatios.join(", ")+"."]:[]),
  "## 5. Исследование процессов выявления и изоляции агентов",
  reportTable(["Показатель","Результат"],[
   ["Выявлено нарушителей",d.detected_count],["Имели возможность атаки",d.attack_eligible_count],["Полнота выявления",percent(d.detection_rate)],
   ["Минимальная задержка, тактов",delays.length?Math.min(...delays):null],
   ["Средняя задержка, тактов",d.mean_detection_delay_steps],
   ["Максимальная задержка, тактов",delays.length?Math.max(...delays):null],
   ["Время полного выявления, тактов",d.all_detected_delay_steps],
   ["Ложно изолировано корректных агентов",d.false_honest_count],["Сохранение активности корректных агентов",percent(result.summary?.preserved_functionality)],
   ["Первое выявление после начала воздействия, такт",detected.length?Math.min(...detected.map(record=>record.attack_opportunity_step+record.delay_steps)):null],
   ...(events?[["Событий изоляции за прогон",events.length]]:[])
  ]),found,
  "## 6. Анализ научных результатов",
  "Достаточные условия робастного усечения выполнены на "+fmt(confirmed)+" из "+fmt(series.length)+" тактов. Условная гарантия относится к диапазону ограниченных корректных предложений до выходной проекции.",
  ...analysis,
  ...(isapConclusions?["## 7. Научное заключение ISAP",...isapConclusions]:[
  "## 7. Выводы",
  "1. "+found,
  "2. "+compare(m1,m4,"Робастная агрегация М4 относительно арифметического среднего М1"),
  "3. "+compare(m3,m4,"Дополнительное взвешивание в М4 относительно М3"),
  "4. Результаты характеризуют одну реализацию. Для оценки воспроизводимости эффекта нужна серия независимых прогонов и анализ чувствительности."])
 ];
}

const templates={
 E7:["механизмов доверия T1, T2 и T3","Оценить изменение потерь при переходе от T2 к T3 и при замене оператора М4 на М5.",
 "Парные разности потерь","Доля правильных решений",/deltaLoss/,/deltaCorrect/,
 "Сравниваются одни и те же сценарии и прогоны. Учитываются отказы и ошибки, квалификация рассматривается отдельно."],
 "E1.trace":[
  "механизма расчёта доверия в одном прогоне",
  "Определить, как взвешивание и усечение влияют на точность коллективной оценки и выявление нарушителей.",
  "Точность и доступность оценок М1–М4","Выявление и изоляция агентов",
  /rmse|mae|coverage|correct/i,/detection|isolation|false/i,
  "Сравнивай методы на одних тактах. Разделяй эффект взвешивания, усечения и изоляции."
 ],
 "E1.monte_carlo":[
  "механизма расчёта доверия в серии прогонов Монте-Карло",
  "Сопоставить результаты М1–М4 по независимым прогонам и оценить неопределённость различий.",
  "Точность, покрытие и правильность оценок","Парные эффекты и интервальные оценки",
  /rmse|mae|bias|coverage|correct|detection/i,/paired|effect|difference|contrast|primary|confidence|interval/i,
  "Учитывайте число независимых прогонов и парный дизайн. Доли отдельных тактов описывают один прогон."
 ],
 "E1.stability":[
  "точности и устойчивости динамики коллективных оценок",
  "Оценить отклонение от эталона и наблюдаемую динамику состояния в заданных режимах.",
  "Точность решений и состояния","Динамика функции Ляпунова и время установления",
  /rmse|error|correct|coverage/i,/delta|settling|lyapunov|bound|gain/i,
  "Показатели траекторий относятся к заданным начальным условиям и горизонту моделирования."
 ],
 "E1.e1_pilot":[
  "механизма расчёта доверия в пилотной серии",
  "Оценить величину и разброс предварительного эффекта доверительного взвешивания после усечения.",
  "Предварительные оценки эффекта","Разброс оценки и условия планирования",
  /rmse|difference|effect/i,/variance|sample|power|interval|runs|n$/i,
  "Пилотная серия служит для планирования независимой контрольной серии."
 ],
 "E1.e1_campaign":[
  "механизма расчёта доверия по контрольному протоколу",
  "Сопоставить результаты контрольной серии, варианты агрегирования и исходный критерий научной гипотезы.",
  "Основной критерий и показатели контрольной серии","Парные эффекты и абляция агрегирования",
  /primary|rmse|coverage|detection/i,/contrast|operator|interaction|theorem|interval/i,
  "Сопоставление учитывает протокол, независимость прогонов и заявленный практический порог."
 ],
 E1:[
  "чувствительности механизма расчёта доверия",
  "Оценить изменение точности и обнаружения нарушителей при изменении параметров и состава метода.",
  "Точность и результативность в исследованных конфигурациях","Эффекты факторов, взаимодействий и абляции",
  /rmse|mae|correct|coverage|detection/i,/effect|contrast|interaction|sensitivity|morris|sobol|factor|confirmation/i,
  "Выводы о чувствительности относятся к выбранным диапазонам параметров и плану исследования."
 ],
 A1:[
  "эффективности автоматического принятия решений",
  "Сопоставить политики по автоматизации, ожидаемым потерям, пропускам и ложным реакциям.",
  "Автоматизация и потери","Ошибки, эскалация и сравнение политик",
  /coverage|loss|risk|estimate/i,/miss|false|fn|fp|bound|difference|interval|escalation/i,
  "Условные ошибки, безусловные доли и аналитические границы интерпретируются с их исходными знаменателями."
 ],
 A2:[
  "чувствительности и закономерностей автоматического принятия решений",
  "Исследовать отклик показателей на параметры модели и вклад отдельных факторов и взаимодействий.",
  "Отклик показателей на изменение параметров","Эффекты факторов и взаимодействий",
  /risk|loss|coverage|error/i,/sensitivity|sobol|morris|interaction|effect|contrast|index/i,
  "Оценки вклада факторов зависят от выбранного плана, диапазонов и распределений входных параметров."
 ],
 A3:[
  "робастности принятия решений при изменении исходных условий",
  "Оценить работу политик при заданных сдвигах, неопределённости и ограничениях на данные.",
  "Результаты при исходных условиях и сдвигах","Границы риска и допуск политики",
  /risk|loss|coverage|miss|fn|fp/i,/bound|radius|shift|robust|certificate|stress|tv/i,
  "Границы относятся к указанному классу сдвигов и предпосылкам их расчёта."
 ],
 A5:[
  "динамики и устойчивости автоматических решений",
  "Оценить динамику ошибок, потерь и реакции политики на изменение состояния.",
  "Точность и динамика решений","Устойчивость, адаптация и переходные режимы",
  /loss|error|rmse|risk|coverage/i,/delta|settling|stability|switch|adapt|delay|bound/i,
  "Оценки динамики действуют на исследованном горизонте и при заданных воздействиях."
 ],
 A4:[
  "оптимизации автоматических решений и структуры обработки",
  "Сопоставить конфигурации по достигаемой автоматизации, риску и затратам при заданных ограничениях.",
  "Риск, автоматизация и затраты","Ограничения, допустимость и эффекты выбора",
  /risk|loss|coverage|cost|tight/i,/bound|constraint|eligible|feasible|radius|difference/i,
  "Сравнение конфигураций учитывает их ограничения и пространство поиска."
 ],
 A6:[
  "оперативности принятия решений и характеристик системы массового обслуживания",
  "Оценить нагрузку, показатели обслуживания и потери при заданном потоке заявок.",
  "Нагрузка, ожидание и обслуживание","Потери, ограничения и сопоставление режимов",
  /wait|queue|arrival|rho|load|service|time/i,/loss|risk|cost|bound|sla|coverage/i,
  "Выводы применимы к указанным интенсивностям, дисциплине обслуживания и конфигурации очереди."
 ],
 E3:[
  "распространения воздействия в графовой модели",
  "Сопоставить масштаб распространения и эффект защитных мер в заданных графовых сценариях.",
  "Масштаб распространения и опасные состояния","Парные эффекты защитных мер",
  /dangerProbability|expectedFraction|p95Fraction|reach|peak/i,/reduction|effect|adjusted|confidence/i,
  "При сравнении мер учитываются общий сценарий, парность прогонов и исходные интервальные оценки."
 ],
 E4:[
  "ограниченной достижимости опасных состояний в сети Петри",
  "Установить формальный вердикт достижимости опасной маркировки для заданной сети и границ поиска.",
  "Вердикт, горизонт и порог опасной маркировки","Объём поиска и ограничения перебора",
  /^(verdict|horizon|criticalCount)$/,/processed|enqueued|stateLimit|depth|marking|path/i,
  "Вердикт характеризует логическую достижимость при заданном горизонте, лимите состояний и начальной маркировке."
 ],
 E5:[
  "каскадных отказов и устойчивости к их распространению",
  "Сопоставить прямой и дополнительный ущерб, хвостовые потери и эффект защиты при каскадном распространении.",
  "Ущерб и опасные исходы","Каскадный вклад и парные эффекты защиты",
  /expectedDamage|directDamage|dangerProbability|es95|p95/i,/excessDamage|cascade|reduction|effect/i,
  "Средний ущерб, хвостовые потери и частота опасного исхода отражают разные характеристики одной модели."
 ],
 E6:[
  "влияния дезинформации на качество коллективных решений",
  "Оценить ошибки, правильные решения, отказы и риск при разных воздействиях и методах защиты.",
  "Качество решений и нормированный риск","Интенсивность воздействия и парные эффекты защиты",
  /^(wrongProbability|correctProbability|abstentionProbability|risk)$/,/riskReduction|exposed|deviation|effect/i,
  "Оценка риска зависит от заданной стоимости ошибок и отказов, а сравнение методов — от сопоставимости сценариев."
 ]
};
const scopeLabels={scenario:"Сценарий",method:"Метод",baseline:"База",runs:"Прогонов",run:"Прогон",area:"Область",detail:"Контекст"};
const verdicts={reachable:"Достижимо",unreachable_within_bound:"Недостижимо в проверенных границах",inconclusive:"Поиск не дал окончательного вердикта"};

function representativeFacts(facts,limit=24){
 const groups=new Map();
 for(const fact of facts){
  const {runs,...scope}=fact.scope??{};
  const key=JSON.stringify(scope);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(fact);
 }
 const result=[];
 for(let index=0;result.length<Math.min(limit,facts.length);index++){
  for(const rows of groups.values()){
   if(rows[index])result.push(rows[index]);
   if(result.length===limit)break;
  }
 }
 return result;
}

function templateFor({experiment,mode}){
 const e2Area=/^A[1-6]/.exec(mode??"")?.[0];
 const key=experiment==="E2"?(mode==="stability"?"A5":e2Area??"A1")
  :experiment==="E1"&&templates["E1."+mode]?"E1."+mode:experiment;
 return templates[key];
}

export function researchBrief(identity){
 const [subject,experimentObjective,primary,secondary,,,methodology]=templateFor(identity);
 return {...articleContext(identity.experiment),topic:"Достоверность и устойчивость коллективных решений в многоагентных системах",subject,experimentObjective,primary,secondary,methodology};
}

export function experimentReport(identity,{configuration,facts,limitations=[],analysis=[],conclusions=[],describe=f=>f.metric,unit=f=>f.unit,context=[]}){
 const {experiment,mode,modelVersion}=identity;
 const [subject,objective,primaryTitle,secondaryTitle,primaryPattern,secondaryPattern,methodology]=templateFor(identity);
 const matches=(f,pattern)=>pattern.test(f.metric)||pattern.test(f.kind??"");
 const primary=facts.filter(f=>matches(f,primaryPattern)&&!matches(f,secondaryPattern));
 const overview=representativeFacts(primary.length?primary:facts);
 const overviewIds=new Set(overview.map(f=>f.id));
 const rest=facts.filter(f=>!overviewIds.has(f.id));
 const secondary=rest.filter(f=>matches(f,secondaryPattern));
 const table=rows=>rows.length?reportTable(["ID","Показатель","Сценарий и метод","Значение","Единица","Интервал"],rows.map(f=>[
  f.id,describe(f),Object.entries(f.scope??{}).filter(([k,v])=>k!=="group"&&v!=null).map(([k,v])=>(scopeLabels[k]??k)+" — "+fmt(v)).join(", ")||"—",
  f.metric==="verdict"?verdicts[f.value]??f.value:f.value,unit(f),f.lower==null&&f.upper==null?"—":"["+fmt(f.lower)+"; "+fmt(f.upper)+"]"
 ])):"В выбранной области отсутствуют показатели для этой таблицы.";
 return [
  "# Отчёт по результатам экспериментального исследования "+subject+" ("+experiment+")",
  ...researchIntroduction(experiment,objective),
  "## 2. Условия проведения экспериментального исследования",
  "Режим — "+(mode??"—")+". Версия модели — "+(modelVersion??"—")+".",configurationTable(configuration??{}),
  "## 3. Результаты эксперимента. "+primaryTitle,table(overview),
  "## 4. "+secondaryTitle,...(!secondary.length&&rest.length?["Дополнительные показатели источника"]:[]),
  table(representativeFacts(secondary.length?secondary:rest)),
  "В каждой таблице приведено до 24 записей. Доказательная база доступна в приложении.",
  "## 5. Анализ научных результатов",methodology,...analysis,
  "## 6. Ограничения и область применимости",...limitations,...context,
  "## 7. Выводы",conclusions.map((item,index)=>(index+1)+". "+item).join("\n")
 ];
}

const readerParameters={
 E2:{groups:"Размеры групп",m:"Объём калибровки",reps:"Независимых калибровок",prior:"Доля угроз по модели",target:"Целевая автоматизация",c:"Стоимость эскалации",alpha:"Уровень значимости",seed:"Зерно генератора"},
 E3:{agents:"Агентов",steps:"Тактов",runs:"Прогонов на сценарий",edgeProbability:"Вероятность связи",spread:"Базовая вероятность распространения",criticalFraction:"Порог опасного состояния",seed:"Зерно генератора"},
 E4:{agents:"Агентов",steps:"Горизонт поиска, тактов",criticalCount:"Порог опасной маркировки, агентов",detectionDelay:"Задержка обнаружения, тактов",stateLimit:"Лимит перебора состояний",seed:"Зерно генератора"},
 E5:{agents:"Агентов",runs:"Прогонов на сценарий",spread:"Вероятность распространения отказа",defenseFactor:"Коэффициент действия защиты",lossScale:"Масштаб ущерба",seed:"Зерно генератора"},
 E6:{agents:"Агентов",runs:"Прогонов на сценарий",attackBias:"Смещение предложения нарушителя",noise:"Уровень шума",threshold:"Допуск к коллективной оценке",costWrong:"Цена ошибки",costRefuse:"Цена отказа",seed:"Зерно генератора"},
};
const readerMetrics={
 E2:[["coverage","Автоматизация",true],["loss","Потери на запрос"],["miss","Доля пропусков",true],["false","Доля ложных реакций",true]],
 E3:[["dangerProbability","Опасные исходы",true],["expectedFraction","Средняя доля затронутых агентов",true]],
 E5:[["expectedDamage","Средний ущерб"],["excessDamage","Добавочный ущерб"],["dangerProbability","Опасные исходы",true]],
 E6:[["correctProbability","Правильные решения",true],["wrongProbability","Ошибки",true],["abstentionProbability","Отказы",true],["risk","Нормированный риск"]],
};
const effectMetric={E2:"loss_difference",E3:"reductionDanger",E5:"reductionDamage",E6:"riskReduction"};
const effectTitle={E2:"Снижение потерь на запрос",E3:"Снижение доли опасных исходов, п. п.",E5:"Снижение среднего ущерба",E6:"Снижение нормированного риска"};
const methodName=method=>{
 if(String(method)==="10")return "М10 (идеализированный эталон)";
 if(/^\d+$/.test(String(method)))return "М"+method;
 return String(method??"—").replace("(fmax=3)","(по три крайние оценки с каждой стороны)")
  .replace(/\(η=([\d,]+)\)/,"(коэффициент снижения $1)");
};
const effectValue=(experiment,value)=>experiment==="E3"&&Number.isFinite(value)?value*100:value;
const displayVerdict=value=>verdicts[value]??"Вердикт отсутствует в источнике";

function inferPairedEffects(experiment,facts,effects){
 if(!effects.length)return [];
 const scopeKey=f=>JSON.stringify(f.scope);
 const intervals=new Map(facts.filter(f=>f.metric===effectMetric[experiment]&&
  Number.isFinite(f.lower)&&Number.isFinite(f.upper)&&f.lower<=f.upper).map(f=>[scopeKey(f),f]));
 const adjusted=new Map(facts.filter(f=>f.metric===effectMetric[experiment]+"_pHolm"&&
  Number.isFinite(f.value)&&Number.isFinite(f.alpha)).map(f=>[scopeKey(f),f]));
 const improved=effects.filter(f=>f.value>0),worse=effects.filter(f=>f.value<0);
 const summary=improved.length===effects.length
  ?"Снижение наблюдалось во всех рассмотренных парных сравнениях."
  :worse.length===effects.length
   ?"Во всех рассмотренных парных сравнениях показатель вырос относительно базового метода."
  :improved.length===0
   ?"Ни одно из рассмотренных парных сравнений не показало снижения."
   :"Эффект зависел от сценария или базового метода. Снижение наблюдалось в "+improved.length+" из "+effects.length+" сравнений.";
 const measuredQuantity={E2:"потери на запрос",E3:"долю опасных исходов",E5:"средний ущерб",E6:"нормированный риск"}[experiment];
 const differenceUnit={E2:" усл. ед. на запрос",E3:" п. п.",E5:" усл. ед.",E6:""}[experiment];
 const describe=(f,verb)=>"В сценарии «"+(f.scope.scenario??"—")+"» метод «"+methodName(f.scope.method)+"» "+verb+
  " "+measuredQuantity+" на "+fmt(effectValue(experiment,Math.abs(f.value)))+differenceUnit+" относительно метода «"+methodName(f.scope.baseline)+"».";
 const best=improved.reduce((a,b)=>a.value>b.value?a:b,improved[0]);
 const worst=worse.reduce((a,b)=>a.value<b.value?a:b,worse[0]);
 const withIntervals=effects.map(f=>intervals.get(scopeKey(f))).filter(Boolean);
 const confirmed=withIntervals.filter(f=>f.lower>0);
 const confirmedWorse=withIntervals.filter(f=>f.upper<0);
 const tested=effects.map(f=>({effect:f,p:adjusted.get(scopeKey(f))})).filter(row=>row.p);
 const supported=tested.filter(({effect,p})=>effect.value>0&&p.value<p.alpha);
 return [summary,...(best?[describe(best,"снизил")]:[]),...(worst?[describe(worst,"увеличил")]:[]),
  ...(tested.length?[
   supported.length?"Скорректированные тесты поддерживают снижение в "+supported.length+" из "+tested.length+" проверенных сравнений.":
    "После поправки на множественные сравнения статистических подтверждений снижения в проверенных парах не получено."
  ]:withIntervals.length?[
   "Доверительные интервалы по отдельным сравнениям подтверждают снижение в "+confirmed.length+
   " из "+withIntervals.length+" случаев и увеличение в "+confirmedWorse.length+" из "+withIntervals.length+" случаев."
  ]:[])];
}

function readerResults(experiment,facts,highlights,configuration){
 if(experiment==="E4"){
  const get=metric=>facts.find(f=>f.metric===metric)?.value;
  const verdict=displayVerdict(get("verdict"));
  const interpretation={
   reachable:"Найден путь от исходной маркировки до опасного состояния. При данных параметрах сети и режима изоляции такой переход возможен в пределах проверенного горизонта.",
   unreachable_within_bound:"В пределах проверенного горизонта переход к опасной маркировке исключён для заданной сети. Для большего горизонта или другой начальной маркировки требуется отдельная проверка.",
   inconclusive:"Перебор завершился без полного ответа. Перед использованием результата в обосновании безопасности требуется повторить проверку с подходящими пределами перебора."
  }[get("verdict")];
  return {
   primary:reportTable(["Показатель","Результат"],[["Формальный вердикт",verdict],["Горизонт поиска, тактов",get("horizon")],["Порог опасной маркировки, агентов",get("criticalCount")]]),
   secondary:reportTable(["Показатель","Результат"],[["Обработано маркировок",get("processed")],["Зарегистрировано маркировок",get("enqueued")],["Лимит перебора состояний",get("stateLimit")]]),
   analysis:["Маркировка описывает состояние сети Петри. Перебор проверяет логическую достижимость опасного состояния в пределах проверенного горизонта."],
   conclusions:[interpretation??verdict+". Область вывода ограничена условиями перебора.",
    "Чтобы установить, исключает ли другая политика изоляции такой переход, её нужно проверить на той же сети и горизонте."]
  };
 }
 const metrics=readerMetrics[experiment],keys=new Set(metrics.map(([key])=>key));
 const scopes=new Map();
 for(const f of facts){
  if(!keys.has(f.metric)||!Number.isFinite(f.value)||f.scope?.method==null||f.scope?.baseline!=null)continue;
  const {group,scenario,method}=f.scope;
  const key=JSON.stringify([group,scenario,method]);
  if(!scopes.has(key))scopes.set(key,{group,scenario,method,values:new Map()});
  scopes.get(key).values.set(f.metric,f.value);
 }
 if(!scopes.size)return null;
 const rows=[...scopes.values()];
 const scopeName=value=>experiment==="E2"&&value!=null?"Сценарий "+value:value??"—";
 const display=(value,asPercent)=>asPercent?percent(value):value;
 const primary=reportTable(["Сценарий","Метод",...metrics.map(([,label])=>label)],
  rows.slice(0,20).map(r=>[scopeName(r.scenario),methodName(r.method),...metrics.map(([key,,asPercent])=>display(r.values.get(key),asPercent))]));
 const effects=facts.filter(f=>f.metric===effectMetric[experiment]&&Number.isFinite(f.value)&&f.scope?.baseline!=null);
 const secondary=effects.length?reportTable(["Сценарий","Сравнение с базовым методом",effectTitle[experiment]],effects.slice(0,16).map(f=>[
  scopeName(f.scope.scenario),methodName(f.scope.method)+" относительно "+methodName(f.scope.baseline),effectValue(experiment,f.value)
 ])):"Парные оценки для этого набора результатов отсутствуют.";
 const [mainMetric,mainLabel,asPercent]=metrics.find(([key])=>key===({E2:"loss",E3:"dangerProbability",E5:"expectedDamage",E6:"risk"}[experiment]))??metrics[0];
 const preferred=highlights.find(f=>f.scope?.scenario!=null)?.scope.scenario;
 const comparable=new Map();
 for(const row of rows){
  if(!Number.isFinite(row.values.get(mainMetric))||experiment==="E2"&&String(row.method)==="10")continue;
  const key=JSON.stringify([row.group,row.scenario]);
  if(!comparable.has(key))comparable.set(key,[]);
  comparable.get(key).push(row);
 }
 const bySize=[...comparable.values()].sort((a,b)=>b.length-a.length);
 const largestGroup=bySize.find(group=>group.length>=2&&group[0].scenario===preferred)??bySize[0]??[];
 const measured=largestGroup.sort((a,b)=>a.values.get(mainMetric)-b.values.get(mainMetric));
 const first=measured[0],last=measured.at(-1),metricValue=r=>fmt(display(r.values.get(mainMetric),asPercent));
 const lowest=first?[...new Set(measured.filter(r=>metricValue(r)===metricValue(first)).map(r=>"«"+methodName(r.method)+"»"))]:[];
 const comparison=first&&last&&first.method!==last.method
  ?scopeName(first.scenario).replace(/^./,char=>char.toUpperCase())+". "+mainLabel+" у метода «"+methodName(first.method)+"» — "+metricValue(first)+", у метода «"+methodName(last.method)+"» — "+metricValue(last)+"."
  :"Точечные оценки приведены по каждой сопоставимой строке таблицы.";
 const paired=inferPairedEffects(experiment,facts,effects);
 const coverage=measured.map(r=>r.values.get("coverage")).filter(Number.isFinite);
 const coverageTarget=experiment==="E2"&&coverage.length&&Number.isFinite(configuration?.target)
  ?Math.max(...coverage)<configuration.target
    ?"Ни одна из рассмотренных политик в этом сценарии не достигла целевой автоматизации "+percent(configuration.target)+
     ". Максимальная наблюдаемая доля автоматических решений составила "+percent(Math.max(...coverage))+
     ". По этой серии более низкие потери сами по себе не подтверждают выполнение цели по автоматизации."
    :"Целевого уровня автоматизации достигли "+coverage.filter(v=>v>=configuration.target).length+" из "+coverage.length+" рассмотренных политик."
  :null;
 const tradeoff={
  E2:"Рекомендуемая по потерям политика должна отдельно удовлетворять условиям по автоматизации, пропускам и ложным реакциям.",
  E3:"Для выбора меры защиты полезно рассматривать и долю опасных исходов, и средний охват воздействия. Эти показатели описывают разные свойства распространения.",
  E5:"При выборе защиты следует учитывать начальную точку отказа и добавочный ущерб от каскада. Сравнение средних потерь само по себе не характеризует тяжёлые исходы.",
  E6:"Меньший риск при заданной цене ошибки и отказа означает предпочтение в этой модели. Для практического выбора нужно отдельно оценить частоту ошибочных решений и отказов."
 };
 let observedTradeoff=null;
 if(experiment==="E6"&&first&&last&&first.method!==last.method&&first.values.get("risk")<last.values.get("risk")){
  const errorDelta=first.values.get("wrongProbability")-last.values.get("wrongProbability");
  const refuseDelta=first.values.get("abstentionProbability")-last.values.get("abstentionProbability");
  if(Number.isFinite(errorDelta)&&Number.isFinite(refuseDelta)&&errorDelta<0&&refuseDelta>0)
   observedTradeoff="В сценарии «"+scopeName(first.scenario)+"» у метода «"+methodName(first.method)+
    "» меньший риск сопровождается сокращением доли ошибок на "+fmt(-100*errorDelta)+" п. п. и ростом доли отказов на "+fmt(100*refuseDelta)+" п. п. относительно метода «"+methodName(last.method)+"».";
 }
 return {
  primary,secondary,
  analysis:[comparison,...(observedTradeoff?[observedTradeoff]:[])],
  conclusions:[
   ...(first&&last&&first.method!==last.method&&first.values.get(mainMetric)<last.values.get(mainMetric)
    ?["Наименьшее наблюдаемое значение показателя «"+mainLabel+"» в сценарии «"+scopeName(first.scenario)+"» "+
      (lowest.length>1?"получено методами ":"получено методом ")+lowest.join(" и ")+"."]
    :["Результаты сопоставляются в пределах каждого сценария по доступным оценкам."]),
   ...(coverageTarget?[coverageTarget]:[]),...paired,tradeoff[experiment]
  ],
 };
}

export function readerReport(identity,{configuration,facts,highlights=[]}){
 const {experiment,mode}=identity;
 if(!readerParameters[experiment]||experiment==="E2"&&mode!=="A1_general")return null;
 const result=readerResults(experiment,facts,highlights,configuration);
 if(!result)return null;
 const [subject,objective,primaryTitle,secondaryTitle]=templates[experiment==="E2"?"A1":experiment];
 const parameters=Object.entries(readerParameters[experiment]).flatMap(([key,label])=>{
  const value=configuration?.[key];
  if(value==null)return [];
  const formatted=Array.isArray(value)?value.join(", "):["prior","target","edgeProbability","spread","criticalFraction"].includes(key)?percent(value):value;
  return [[label,formatted]];
 });
 const limitations={
  E2:"Потери выражены в условных единицах на запрос. Значения относятся к заданным сценариям и калибровкам.",
  E3:"Проценты описывают доли в серии моделирования. На результат влияют структура графа и параметры распространения.",
  E4:"Достижимость характеризует заданную сеть и границы поиска. При изменении начальной маркировки или ограничений требуется новый расчёт.",
  E5:"Ущерб выражен в условных единицах. Результат зависит от начальной точки отказа и условий распространения.",
  E6:"Оценка риска зависит от заданной стоимости ошибки и отказа. Выводы относятся к исследованным сценариям воздействия."
 };
 return [
  "# Отчёт по результатам экспериментального исследования "+subject+" ("+experiment+")",
  ...researchIntroduction(experiment,objective),
  "## 2. Условия проведения экспериментального исследования",
  "Расчёт выполнен на вычислительном ядре стенда IMAS-Lab. В таблице приведены параметры, необходимые для чтения результатов.",
  reportTable(["Параметр","Значение"],parameters),
  "## 3. Результаты эксперимента. "+primaryTitle,result.primary,
  "## 4. "+secondaryTitle,result.secondary,
  "## 5. Анализ научных результатов",...result.analysis,
  "## 6. Ограничения и область применимости",limitations[experiment],
  "## 7. Выводы",result.conclusions.map((item,index)=>(index+1)+". "+item).join("\n")
 ];
}

import React,{useState} from "react";
import {MODULE_MANUAL} from "./ResearchManual.js";
import {SIMPLE_GUIDES} from "./SimpleGuides.js";
import {mechanismManual} from "./MechanismManual.js";
import {E2_AREAS} from "./automaticDecisions/researchNavigation.js";
import Formula from "./ManualMath.jsx";
import "./manual.css";

const TRUST_GROUPS={
 "Постановка и исходные данные":["purpose","configuration","agents"],
 "Доверие и коллективное решение":["trust","reputation","isolation","t2-trust","aggregation","network","sybil"],
 "Серии, статистика и устойчивость":["statistics","bootstrap","distributions","sensitivity","lyapunov","ablation"],
 "Расчёт и проверка результатов":["provenance-new","mc-panel","mc-p2","parallel","process","up34-parity","software","interpretation","glossary","limits"]
};
const INTRO=[
 {id:"guide-purpose",title:"Как выбрать эксперимент",paragraphs:[
  "Начните с исследовательского вопроса. В содержании выберите эксперимент, изучите условия расчёта и только затем переходите к формулам. Обозначения действуют в пределах соответствующей модели."
 ]},
 {id:"guide-workflow",title:"От настройки до сохранения",steps:[
  "Откройте эксперимент и выберите режим. Проверьте состав системы, единицы измерения, сценарий воздействия и параметры защитного механизма.",
  "Для случайной модели запишите зерно генератора. Один прогон удобен для разбора событий. Для оценки частот и разброса задайте серию повторов. В E4 задайте горизонт и лимит поиска.",
  "Запустите расчёт. Проверьте статус завершения и фактический объём данных. После изменения параметров выполните новый расчёт.",
  "Сначала изучите базовый вариант, затем сравните его с исследуемым при тех же условиях. Сохраните параметры и результат вместе. Для повторного анализа выбирайте полный экспорт данных."
 ]},
 {id:"guide-graphics",title:"Как читать графики и таблицы",paragraphs:[
  "Проверьте подписи осей, единицы и легенду. Такт обозначает шаг модели, прогон — отдельную реализацию. На схемах различайте начальные источники и агентов, затронутых позднее. Если воспроизведение схематическое, порядок событий проверяйте по журналу расчёта.",
  "Уточните знаменатель доли. Если из 100 запросов принято 80 решений, из них 76 правильных, покрытие равно 80 %, доля правильных решений среди принятых — 95 %, среди всех запросов — 76 %. При отсутствии принятых решений условная точность не определена.",
  "Различайте процент и процентный пункт. Снижение частоты с 20 % до 15 % составляет 5 процентных пунктов, или 25 % относительно исходного значения."
 ]},
 {id:"guide-analysis",title:"Парные сравнения и неопределённость",paragraphs:[
  "В парном сравнении методы получают общие исходные условия каждого повтора. Сначала найдите разность внутри пары, затем усредните разности. Проверьте порядок вычитания в заголовке таблицы. Для потерь меньшая величина предпочтительнее, для доли правильных решений — большая.",
  "Интервал разности, включающий ноль, не устанавливает превосходства одного метода. При проверке нескольких гипотез пользуйтесь скорректированными уровнями значимости, если они приведены. Равенство методов требует отдельной проверки.",
  "Нулевая частота события в конечной серии не исключает его появления в будущем. Для E4 ответ относится к существованию пути в модели и не задаёт частоту реализации."
 ]},
 {id:"guide-ai",title:"Итоговый интеллектуальный анализ",paragraphs:[
  "Выберите модель в верхнем меню. После завершения расчёта откройте «Итоговый интеллектуальный анализ» внизу результатов. Используйте текущий результат или совместимые импортированные данные. Подготовьте пакет и проверьте условия передачи. Для локальной Ollama ключ провайдера не нужен.",
  "Выполните научный анализ. В поддерживаемых режимах откройте «Проверка научных выводов по расчёту». Сопоставьте ответы модели с численными основаниями. Счётчик расхождений относится к вопросам проверки. Он не измеряет научное качество всего текста.",
  "Сохраните отчёт в Word для чтения или экспортируйте данные для повторной проверки. Локальный архив привязан к браузеру и адресу стенда. До экспертной оценки заключение остаётся черновиком."
 ]}
].map(s=>({...s,group:"Работа со стендом"}));

const mapE2 = {
 "Постановка и модель":"purpose r3-navigation agents observations calibration choice certificates scenarios aggregation metrics procedure",
 A1:"efficiency-start efficiency-view efficiency-exact efficiency-mc montecarlo mc_acceptance_p2 efficiency-rare rare_next efficiency-safe alt_risk efficiency-limits",
 A2:"sensitivity_ext sensitivity-p2 interaction_next patterns_next",
 A3:"robust_ext dep_tv partial_fit identified_next data_ext adequacy_next",
 A4:"stability_e2 dynamics_p0 dynamics_p1 dynamics_p2 dynamic_ext dynamic_next pomdp_next",
 A5:"optimization structure_next research_next",
 A6:"queue_ext queue_p0 queue_p1 queue_p2a queue_p2bc queue_next operators_next",
 "Расширения и проверка":"multi_ext batch_next external_next software glossary"
};
const optimization={
 id:"optimization",title:"Выбор параметров и состава групп",
 paragraphs:[
  "В A5.1 задайте допустимые значения параметров и выберите целевую величину. Сначала исключите варианты, нарушающие ограничения. Если допустимых вариантов нет, зафиксируйте, какое условие не выполнено.",
  "В A5.2 сравните разбиения агентов на группы с учётом риска, автоматизации и сложности. В A5.3 проверьте зависимость наблюдений при фиксированном истинном состоянии. Общее изменение наблюдений вслед за состоянием само по себе не доказывает зависимости внутри класса.",
  "В A5.4 оцените сочетания параметров и структуры при заданной неопределённости. Проверьте выбранный вариант на отдельной выборке. Лучший результат среди проверенных вариантов не гарантирует глобального оптимума."
 ]
};
const sectionsE2=[...MODULE_MANUAL.uncertainty.sections,optimization];
const orderedE2=Object.entries(mapE2).flatMap(([key,ids])=>{
 const area=E2_AREAS.find(a=>a.id===key);
 return ids.split(" ").map((id,i)=>{
  const item=sectionsE2.find(s=>s.id===id);
  if(!item) throw Error("Unknown help topic "+id);
  return {...item,group:area?key+" · "+area.title:key,routes:i===0?area?.routes:null};
 });
});
const startSteps={
 trust:[
  "Выберите профиль доверия и откройте «Динамика доверия и выявление нарушителей». Укажите состав, длительность и сценарий. Проверьте момент начала атаки относительно конца моделирования.",
  "После запуска сопоставьте изменения доверия с журналом изоляции и погрешностью решения на тех же тактах. Различайте число изоляций и число разных изолированных агентов.",
  "Для оценки разброса повторите сценарий в «Монте-Карло». В «Чувствительности» определите изменяемые параметры, а в «Устойчивости и точности» проверьте реакцию на выбранный профиль воздействия."
 ],
 uncertainty:[
  "Начните с A1.1. Задайте размеры групп, объём калибровки, вероятность угрозы и стоимости исходов. Запишите, какая доля запросов передана оператору.",
  "В A1.2 сравните политики при равной автоматизации. В A1.3 проверьте, как меняется точность оценок с объёмом серии.",
  "Выберите дальнейшее направление по вопросу исследования. Для анализа перегрузки операторов используйте A6, для проверки последствий изменения закона наблюдений — A4."
 ],
 probgraph:[
  "В «Основных параметрах» задайте число агентов и прогонов. В «Графе взаимодействий» выберите вероятность ребра и число тактов.",
  "В «Сценарии распространения» укажите вероятность передачи, критическую долю и порог риска. Для проверки первичных событий включите архивирование до запуска.",
  "Сравните 21 значение снижения вероятности передачи нарушения внутри каждого из четырёх сценариев. Для вывода о снижении частоты сверьте парные разности и значимость после поправки Холма."
 ],
 petri:[
  "В «Маркировках и переходах» задайте горизонт, опасное число агентов, задержку обнаружения и политику изоляции. В «Формальной верификации» проверьте лимит маркировок.",
  "Выполните один поиск. Если найден путь, проверьте исходную маркировку, последовательность переходов и такт достижения порога.",
  "При неопределённом ответе увеличьте лимит, сохранив горизонт. Изменение горизонта меняет сам вопрос о достижимости."
 ],
 cascade:[
  "Задайте число прогонов. В «Каскадных воздействиях» выберите вероятность передачи и масштаб ущерба, в «Защитных мерах» — коэффициент снижения вероятности.",
  "Для каждого исходного агента сравните режимы без сдерживания и с защитой. Начните со среднего ущерба, затем проверьте частоту опасного исхода.",
  "Сопоставьте прямую и добавочную части ущерба. Для тяжёлых исходов проверьте, сколько наблюдений определяют среднее в верхнем хвосте."
 ],
 misinformation:[
  "Укажите вероятность распространения и смещение нарушителя. В «Согласовании решений» выберите уровень шума и порог уверенности. В «Функции риска» задайте цены ошибки и отказа.",
  "Для фиксированного числа нарушителей сопоставьте три метода по правильным решениям, ошибкам, отказам и риску. Сумма трёх долей с учётом округления должна составлять 100 %.",
  "Затем выберите один метод и проследите изменение риска при росте числа нарушителей. Для сравнения методов при другой цене отказа сохраните условия генерации наблюдений."
 ]
};
const examples={
 trust:"Меньшая ошибка М4 по сравнению с обычным средним М1 показывает совместный эффект нескольких изменений. Чтобы проверить пользу доверительных весов после усечения, сравните М4 с М3 на одних тактах. Отдельно сопоставьте покрытие и частоту ошибочных изоляций.",
 uncertainty:"При одинаковой доле автоматических решений сравните потери на запрос. Если различие обусловлено редкими пропусками, проверьте число таких событий и интервал парной разности. Идеализированный эталон М10 использует дополнительную информацию и не участвует в выборе реализуемой политики.",
 probgraph:"Пусть порог равен половине состава. Если затронуто шесть агентов из восьми без защиты и четыре с защитой, оба исхода опасны. Масштаб при этом снизился с 75 % до 50 %. Поэтому сопоставляйте частоту достижения порога и среднюю долю затронутых агентов отдельно.",
 petri:"Если в начале скомпрометирован А1, а затем произошли передачи от А1 к А2 и от А1 к А3, порог из трёх агентов достигнут за два такта. Исходный агент уже входит в подсчёт. Найденный путь доказывает достижимость при выбранных правилах, но не показывает, единственный ли он.",
 cascade:"При прямом ущербе 1 и среднем суммарном ущербе 9 добавочная составляющая равна 8. Если защита снизила суммарный ущерб до 6 при том же источнике, уменьшение на 3 относится к каскаду. При 20 прогонах в худшие 5 % попадает один исход, поэтому оценка тяжёлых потерь особенно чувствительна к составу серии.",
 misinformation:"При цене ошибки 1 и цене отказа 0,2 десять ошибок и 25 отказов на 100 решений дают риск 0,15. Если ошибок стало 20, а отказов 5, риск возрастает до 0,21. Рост числа правильных решений с 65 до 75 сам по себе не означает снижения потерь."
};
const studies=[
 ["trust","Расчёт доверия","Как взвешивание, усечение и изоляция влияют на точность коллективной оценки?"],
 ["uncertainty","Автоматические решения","Какие запросы можно обработать автоматически и какова цена ошибок и передачи оператору?"],
 ["probgraph","Реализация угроз","Как часто воздействие достигает опасного порога и какую долю агентов оно затрагивает?"],
 ["petri","Опасные состояния","Существует ли путь к опасной маркировке за заданное число тактов?"],
 ["cascade","Каскадные последствия","Какая часть ущерба связана с исходным отказом и какая возникает при его распространении?"],
 ["misinformation","Нарушение коллективного решения","Как дезинформация меняет долю правильных решений, ошибок и отказов?"],
 ["mechanism","Механизм доверия","Как квалификация агентов и выбор оператора влияют на потери в разных фазах работы?"]
];
const normalize=s=>s.toLocaleLowerCase("ru").replaceAll("ё","е").replace(/е(?=\d)/g,"e");
const makeNode=(node,id)=>({...node,id,search:normalize([node.title,node.group,...(node.routes||[]).map(r=>r.id+" "+r.title)].join(" "))});
const chapters=studies.map(([key,title,question],i)=>{
 const prefix="manual-"+key;
 const name="E"+(i+1)+" · "+title;
 const other=MODULE_MANUAL[key]?.sections||[];
 const subjects=key==="uncertainty"?orderedE2:key==="mechanism"?mechanismManual:
  [...other.filter(s=>!["source_events","marking_log","software","glossary"].includes(s.id)),
   ...other.filter(s=>["source_events","marking_log","software","glossary"].includes(s.id))];
 const nodes=[...(key==="mechanism"?[]:[{...SIMPLE_GUIDES[key],id:"simple",example:examples[key],steps:startSteps[key]}]),...subjects].map(s=>
  makeNode(s,key==="trust"?"simple-trust":prefix+"-"+s.id));
 return {key,name,question,prefix,nodes};
});

function ContentsBranch({name,nodes,selected,query,onSelect,initial=false}){
 const all=normalize(name).includes(query);
 const visible=all?nodes:nodes.filter(node=>node.search.includes(query));
 if(!visible.length)return null;
 const groups=new Map();
 for(const node of visible){
  if(!groups.has(node.group))groups.set(node.group,[]);
  groups.get(node.group).push(node);
 }
 return <details className="r27-help-branch" open={Boolean(query)||initial}>
  <summary>{name}<small>{visible.length}</small></summary>
  {Array.from(groups,([group,items],i)=><details key={group} className="r27-help-subbranch" open={Boolean(query)||i===0}>
   <summary>{group}</summary>
   {items.map(s=><a key={s.id} href={"#"+s.id} aria-current={selected===s.id?"location":undefined}
    className={selected===s.id?"r27-help-current":""} onClick={e=>onSelect(e,s.id)}>{s.title}</a>)}
  </details>)}
 </details>;
}
// Short expressions embedded in prose and definitions shared with the E2 charts.
const metricNotation = {
 "b·miss + f·false + d·TP + c·(1−γ)":String.raw`bP_{\mathrm{miss}}+fP_{\mathrm{false}}+dP_{\mathrm{TP}}+c(1-\gamma)`,
 "γ=P(A≠оператор)":String.raw`\gamma=P(A\ne a_{\mathrm{op}})`,
 "P(X=1,A=a₀)":"P(X=1,A=a_0)", "P(X=0,A=a₁)":"P(X=0,A=a_1)",
 "1−γ":String.raw`1-\gamma`, "TP+TN":String.raw`P_{\mathrm{TP}}+P_{\mathrm{TN}}`,
 "(miss+false)/γ":String.raw`\frac{P_{\mathrm{miss}}+P_{\mathrm{false}}}{\gamma}`,
 "miss/π":String.raw`\frac{P_{\mathrm{miss}}}{\pi}`,
 "false/(1−π)":String.raw`\frac{P_{\mathrm{false}}}{1-\pi}`
};
function notation(text){
 return text.split("$").map((part,i)=>i%2?<Formula inline key={i}>{part}</Formula>:part);
}
function Definition({text,number}){
 const match=/ Формула: ([^.]+)\./.exec(text);
 if(!match||!metricNotation[match[1]])return notation(text);
 return <>{text.slice(0,match.index)}<Formula number={"A1."+number}>{metricNotation[match[1]]}</Formula>{notation(text.slice(match.index+match[0].length).trim())}</>;
}
function DocSection({id,title,paragraphs=[],equations=[],steps=[],terms=[],note,routes,example,children}){
 return <section id={id} className={"r27-doc-section"+(id==="simple-trust"||id.endsWith("-simple")?" r27-doc-simple":"")}>
  <h2>{title}</h2>
  {routes&&<ul className="manual-routes">{routes.map(r=><li key={r.id}>{r.id} · {r.title}</li>)}</ul>}
  {paragraphs.map((p,i)=><p key={i}>{notation(p)}</p>)}
  {equations.map((eq,i)=><Formula key={i} number={i+1}>{eq}</Formula>)}
  {example&&<h3>Порядок работы</h3>}
  {steps.length>0&&<ol>{steps.map((step,i)=><li key={i}>{notation(step)}</li>)}</ol>}
  {terms.length>0&&<dl className="glossary">{terms.map(([term,def],i)=><React.Fragment key={term}><dt>{term}</dt><dd><Definition text={def} number={i+1}/></dd></React.Fragment>)}</dl>}
  {note&&<p className="r27-document-caution">{notation(note)}</p>}
  {example&&<p className="manual-example"><strong>Как читать результат. </strong>{example}</p>}
  {children}
 </section>;
}
const ManualBody=React.memo(function ManualBody({baselineArticle,onSelect}){
 return <div className="r27-manual-body">
  <article className="help-article r27-overview-article">
   <h1 className="r27-manual-title">Справка IMAS</h1>
   {INTRO.map(s=><DocSection key={s.id} {...s}>
    {s.id==="guide-purpose"&&<ol className="manual-index">
     {chapters.map(c=><li key={c.key}><a href={"#"+c.prefix} onClick={e=>onSelect(e,c.prefix)}>{c.name}</a><span>{c.question}</span></li>)}
    </ol>}
   </DocSection>)}
  </article>
  {chapters.map(({key,name,prefix,question,nodes})=><React.Fragment key={key}>
   <header className="r27-manual-chapter" id={prefix}><h2>{name}</h2><p>{question}</p></header>
   <article className="help-article r27-module-article">{nodes.map(s=><DocSection key={s.id} {...s}/>)}</article>
   {key==="trust"&&baselineArticle}
  </React.Fragment>)}
 </div>;
});

export default function UnifiedHelp({baselineArticle,baselineSections}){
 const [search,setSearch]=useState(""),[selected,setSelected]=useState("guide-purpose");
 const query=normalize(search.trim());
 const nav=React.useMemo(()=>[
  {name:"Общая справка",nodes:INTRO.map(s=>makeNode(s,s.id))},
  ...chapters.map(c=>c.key!=="trust"?c:{...c,nodes:[...c.nodes,...baselineSections.map(([id,title])=>
   makeNode({title,group:Object.keys(TRUST_GROUPS).find(g=>TRUST_GROUPS[g].includes(id))},id))]})
 ],[baselineSections]);
 const count=nav.reduce((n,c)=>n+c.nodes.filter(s=>normalize(c.name).includes(query)||s.search.includes(query)).length,0);
 const jump=React.useCallback((event,id)=>{
  const target=document.getElementById(id);
  if(!target)return;
  event.preventDefault();
  setSelected(id);
  target.tabIndex=-1;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"start"});
 },[]);
 return <div className="r27-manual-layout">
  <aside className="help-toc r27-help-tree" id="manual-index">
   <h2>Содержание</h2>
   <label className="r27-help-search">Поиск по разделам<input type="search" aria-label="Поиск по содержанию справки" placeholder="Например, E4 или изоляция" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <p className="r27-help-count" role="status">{query?"Найдено тем — "+count:chapters.length+" экспериментов · "+count+" тем"}</p>
   <nav aria-label="Дерево разделов справки">{nav.map((c,i)=><ContentsBranch key={c.name} {...c} initial={i===0} query={query} selected={selected} onSelect={jump}/>)}</nav>
   {query&&!count&&<button type="button" onClick={()=>setSearch("")}>Сбросить поиск</button>}
  </aside>
  <ManualBody baselineArticle={baselineArticle} onSelect={jump}/>
  <a className="manual-top" href="#manual-index" onClick={e=>jump(e,"manual-index")}>↑ Содержание</a>
 </div>;
}

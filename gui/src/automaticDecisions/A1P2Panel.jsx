import React,{useState} from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {equalBudgetAudit,plannedPairs,pairedPlanContext,reportData,reportMarkdown,csvTable,publicationSvg} from "./a1P2.js";
const f=v=>Number.isFinite(v)?v.toLocaleString("ru-RU",{maximumSignificantDigits:7}):"—";
function download(name,data,type){
 const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function EqualBudgetPanel({config,variant,rows,metric,complete}){
 const audit=equalBudgetAudit(config,variant,rows,metric,complete);
 if(!audit.length)return null;
 return <ExperimentPanel researchRole="support" title="Аудит равного вычислительного бюджета" subtitle="Одна политика, одна калибровка; пилот включён"><div data-testid="a1-equal-budget">
 <p>Проверено равенство бюджета: {audit.filter(r=>r.workVerified).length}/{audit.length}. Единица работы — генерация наблюдаемой группы. Время CPU не уравнивается.</p>
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Метод / алгоритм / повтор","Полная работа","Пилот","Основная работа","Независимые единицы","Показатель","Отношение к прямому MC","Статус"].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{audit.map((r,i)=><tr key={i}><th>M{r.method} / {r.algorithm} / R{r.rep+1}</th><td>{f(r.work)}</td><td>{f(r.pilot)}</td><td>{f(r.main)}</td><td>{f(r.units)} ({r.unit==="blocks"?"блоки":"запросы"})</td><td>{f(r.value)}</td><td>{f(r.ratio)}</td><td>{{comparable:"Сопоставимо",preliminary:"Предварительно",incomparable:"Несопоставимо",unavailable:"Нет показателя",zero_reference:"Нулевой эталон"}[r.status]??r.status}</td></tr>)}</tbody></table></div>
 <p className="r27-note">{variant==="multiRare"?"Точная условная MSE фиксированного предложения, включая уменьшение N из-за пилота; не безусловная MSE по случайным пилотам.":"Оценка дисперсии × общий бюджет генераций, а не точная MSE."} Отношение меньше 1 предпочтительно; при нулевом знаменателе, несопоставимой работе или незавершённой серии оно отсутствует. Разные показатели эффективности не объединяются.</p>
 </div></ExperimentPanel>;
}
export default function A1P2Panel({kind,config,complete,integrity=true,scope={},rows=[],findings=[],source=null,result=null,active=null,variant=null,metric="loss"}){
 const [effect,setEffect]=useState("0.05"),[power,setPower]=useState("0.8"),[precision,setPrecision]=useState("0.05"),[exportMetric,setExportMetric]=useState("loss");
 const context=kind==="general"&&integrity?pairedPlanContext(result,active,config,complete):null;
 const plans=context?context.contrasts.map(r=>({baseline:r.baseline,observed:r.delta,plan:r.n===null?null:plannedPairs({alpha:context.alpha,family:context.family,lossMax:context.lossMax,effect:effect===""?NaN:Number(effect),power:power===""?NaN:Number(power),precision:precision===""?null:Number(precision),actual:r.n})})):[];
 const budget=kind==="mc"?equalBudgetAudit(config,variant,rows,metric,complete):[];
 const makeReport=()=>reportData({kind,config,complete,integrity,scope,rows,findings,budget,design:plans.length?plans:null,source,metric});
 const save=format=>{const report=makeReport(),prefix="imas_e2_a1_"+kind;
  if(format==="json")download(prefix+".json",JSON.stringify(report,null,2),"application/json");
  if(format==="csv")download(prefix+"_table.csv","\ufeff"+csvTable(report.rows),"text/csv;charset=utf-8");
  if(format==="budget")download(prefix+"_budget.csv","\ufeff"+csvTable(report.budget),"text/csv;charset=utf-8");
  if(format==="md")download(prefix+"_report.md",reportMarkdown(report),"text/markdown;charset=utf-8");
  if(format==="svg")download(prefix+"_"+exportMetric+".svg",publicationSvg(report,exportMetric),"image/svg+xml;charset=utf-8");
 };
 return <ExperimentPanel researchRole="support" title="Расширение исследований и публикационный пакет" subtitle={complete&&integrity?"Завершённый расчёт; внешняя приёмка не установлена":"Предварительные или недостоверные данные"}><div data-testid="a1-p2-panel">
 {context?<><h3>Проспективное планирование числа парных калибровок</h3><div className="r27-result-tools"><label>Минимальный эффект ΔR <input aria-label="Минимальный эффект A1" type="number" min="0.000001" step="0.01" value={effect} onChange={e=>setEffect(e.target.value)}/></label><label>Целевая мощность <input aria-label="Целевая мощность A1" type="number" min="0.01" max="0.99" step="0.05" value={power} onChange={e=>setPower(e.target.value)}/></label><label>Полуширина ДИ <input aria-label="Полуширина A1" type="number" min="0.000001" step="0.01" value={precision} onChange={e=>setPrecision(e.target.value)}/></label></div>
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Альтернатива","Пар","Достаточный N (мощность)","Дефицит относительно N","Достаточный N (полуширина)","Нижняя оценка мощности при текущем N"].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{plans.map(r=><tr key={r.baseline}><th>M{r.baseline}</th><td>{f(r.plan?.actual)}</td><td>{f(r.plan?.required)}</td><td>{f(r.plan?.additional)}</td><td>{f(r.plan?.precisionN)}</td><td>{f(r.plan?.powerLower)}</td></tr>)}</tbody></table></div><p className="r27-note">Консервативный дизайн Хёффдинга: парная разность ограничена [-L,L], L=max(b,f,d,c), независимые калибровки, фиксированное N, предзаданная альтернатива и семейство {context.family}. Это нижняя оценка мощности отдельного теста с поправкой Бонферрони, не совместная мощность и не ретроспективная мощность существующего t-критерия. Дефицит N — справочная разность, а не разрешение досчитать повторы после просмотра результатов. Независимая подтверждающая серия требует полного заранее заданного N; расчёт не изменяет текущие ДИ или параметры запуска.</p></>:kind==="general"?<p>Планирование парной мощности доступно для завершённой серии равной автоматизации по всем калибровкам.</p>:null}
 <h3>Научный отчёт и данные</h3><p>Контекст: {JSON.stringify(scope)}. Строк: {integrity?rows.length:0}. Доли экспортируются в шкале 0–1 (взвешенные оценки могут выйти за пределы); потери — усл. ед. / запрос. JSON включает исходный научный контекст, выводы и первичные результаты, если они сохранены.</p>
 <label className="field"><span>Показатель публикационного графика</span><select aria-label="Показатель публикационного графика A1" value={exportMetric} onChange={e=>setExportMetric(e.target.value)}>{["loss","coverage","fn","fp","miss","false",...(kind==="mc"?["estimate"]:[])].map(k=><option key={k} value={k}>{k}</option>)}</select></label>
 <div className="r27-result-tools"><button type="button" disabled={!integrity} onClick={()=>save("md")}>Научный отчёт MD</button><button type="button" disabled={!integrity} onClick={()=>save("json")}>Пакет A1 JSON</button><button type="button" disabled={!integrity||!rows.length} onClick={()=>save("csv")}>Таблица A1 CSV</button><button className="svg-action" type="button" disabled={!integrity||!rows.length} onClick={()=>save("svg")}>График A1 SVG</button>{budget.length?<button type="button" disabled={!integrity} onClick={()=>save("budget")}>Бюджет A1 CSV</button>:null}</div>
 <p className="r27-note">Пакет не заменяет нативный экспорт и не утверждает научную новизну. Неполные серии маркируются; статистические и условные выводы блокируются. В SVG показаны описательные средние по идентичному контексту, без вымышленных интервалов.</p>
 </div></ExperimentPanel>;
}

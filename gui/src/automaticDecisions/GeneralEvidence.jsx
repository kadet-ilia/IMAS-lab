import React,{useMemo,useState} from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {stageArea,E2_AREAS} from "./researchNavigation.js";
import {RESEARCH_CATALOG,RESEARCH_EVIDENCE,researchSourceUrl,researchRunUrl} from "./researchCatalog.js";
import {summarizeResearchCatalog,P2_REVIEW_REQUIREMENTS} from "./p2ResearchCatalog.js";
const num=v=>Number.isFinite(v)?v.toLocaleString("ru-RU"):"—";
const titles={running:"Предварительные результаты · расчёт выполняется",stopped:"Предварительные результаты · расчёт остановлен",failed:"Расчёт прерван ошибкой",complete:"Расчёт завершён · полнота и арифметика проверены",invalid:"Ошибка целостности · выводы заблокированы",idle:"Готов к запуску"};
export function EvidenceStatus({evidence}){
 return <section className="e2-evidence" data-e2-phase={evidence.status} data-e2-completed={evidence.completed} data-e2-total={evidence.total} role="status" aria-label="Статус полноты расчёта">
 <strong>{titles[evidence.status]||"Статус не определён"}</strong>
 <p>Проверено и сохранено: {num(evidence.completed)} / {num(evidence.total)} расчётных единиц.</p>
 {evidence.complete?<p>Предзаданный план выполнен полностью. Это вычислительная проверка, не независимая научная или эксплуатационная приёмка.</p>:<p>Показаны только сохранённые результаты. Итоговые доверительные интервалы, парные контрасты и подтверждение требований недоступны до окончания полного плана. Остановка не удаляет завершённые единицы.</p>}
 {evidence.errors?.length?<details><summary>Ошибки проверки ({evidence.errors.length})</summary><ul>{evidence.errors.map((e,i)=><li key={i}>{e}</li>)}</ul></details>:null}
 </section>;
}
const statusLabels={preliminary:"Предварительно",descriptive:"Описательный результат",conditional:"Условное подтверждение",statistical:"Статистическое сравнение",unknown:"Не подтверждено",observed_violation:"Обнаруженное нарушение",invalid:"Ошибка целостности"};
export function ScientificFindings({conclusions,complete}){
 const scope=conclusions.scope;
 return <ExperimentPanel researchRole="conclusion" title="Формализованные научные выводы" subtitle={(complete?"Итоговый расчёт":"Предварительный расчёт")+" · "+scope.series+(scope.scenario==null?"":" · S"+scope.scenario)+(scope.method==null?"":" · M"+scope.method)+(scope.rep==null?"":" · повтор "+(scope.rep+1))+(scope.pointKey?" · "+scope.pointKey+"="+scope.point:"")} className="e2-scientific-findings">
 <div className="e2-findings">{conclusions.findings.map(f=><div key={f.id} className="e2-finding" data-status={f.status} data-finding={f.id}><strong>{statusLabels[f.status]||f.status}: {f.statement}</strong><p>{f.detail}</p></div>)}</div>
 <p className="r27-note">Выводы формируются детерминированными правилами по метрикам выбранной серии, без генеративной модели. Неопределённость не заменяется утверждением о невозможности или превосходстве.</p>
 </ExperimentPanel>;
}
function Campaign({title,campaign}){
 return <div><strong>{title}</strong><p>{num(campaign.shards)} / {num(campaign.shards)} шардов · {num(campaign.configurations)} базовых конфигураций · {num(campaign.units)} расчётных единиц</p><a href={researchRunUrl(campaign.run)} target="_blank" rel="noreferrer">Протокол CI {campaign.run}</a></div>;
}
export function ResearchCatalogPanel(){
 const [query,setQuery]=useState(""),[range,setRange]=useState("all"),[area,setArea]=useState("all"),[status,setStatus]=useState("all");
 const catalog=useMemo(()=>summarizeResearchCatalog(),[]);
 const saveCatalog=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(catalog,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="imas_e2_historical_catalog.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const rows=useMemo(()=>RESEARCH_CATALOG.filter(r=>{
  const id=Number(r.id.split(".")[1]),q=query.trim().toLocaleLowerCase("ru-RU");
  return (status==="all"||r.status===status)&&(area==="all"||stageArea(id)===area)&&(range==="all"||(range==="base"&&id<=19)||(range==="extension"&&id>=20&&id<=35)||(range==="theory"&&id>=36))&&(!q||r.id.toLowerCase()===q||(!/^e2\.\d+$/.test(q)&&[r.id,r.title,r.status,r.result].join(" ").toLocaleLowerCase("ru-RU").includes(q)));
 }),[query,range,area,status]);
 return <ExperimentPanel title="Научные результаты E2" subtitle={"Исторический реестр E2.1–E2.50 · срез "+RESEARCH_EVIDENCE.asOf+" · отдельно от текущего расчёта"} className="e2-research-catalog">
 <p className="r27-note">Реестр отражает зафиксированные постановки, результаты и ограничения. Исторический успех CI не означает приёмку текущего коммита, а синтетическая проверка не заменяет нативные измерения.</p>
 <div className="e2-research-campaigns"><Campaign title="E2.50 — первая кампания, повторный аудит" campaign={RESEARCH_EVIDENCE.first}/><Campaign title="E2.50 — отдельный исходный план, консолидация" campaign={RESEARCH_EVIDENCE.confirmation}/></div>
 <p className="r27-note">Предметная, научная и эксплуатационная приёмка не подтверждены: отсутствуют независимые нативные наблюдения. Конфигурации разных кампаний не суммируются как доказанно уникальные.</p>
 <div data-testid="p2-catalog-summary"><p>Учтено {catalog.total} этапов; {catalog.sources.length} уникальных документов в закреплённой редакции <code>{catalog.sourceRef.slice(0,12)}</code>. Число этапов не является числом независимых подтверждений.</p><div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Статус исторических результатов</th><th>Этапов</th></tr></thead><tbody>{Object.entries(catalog.byStatus).map(([k,n])=><tr key={k}><td>{k}</td><td>{n}</td></tr>)}</tbody></table></div><div className="r27-result-tools"><button type="button" onClick={saveCatalog}>Экспорт исторического реестра JSON</button></div></div>
 <details className="e2a-details"><summary>Реестр всех 50 этапов, источники и ограничения</summary>
 <div className="e2-research-filter"><label>Поиск <input aria-label="Поиск по результатам E2" value={query} onChange={e=>setQuery(e.target.value)} placeholder="E2.50 или термин"/></label><label>Группа <select aria-label="Группа исследований E2" value={range} onChange={e=>setRange(e.target.value)}><option value="all">Все 50 этапов</option><option value="base">E2.1–E2.19</option><option value="extension">E2.20–E2.35</option><option value="theory">E2.36–E2.50</option></select></label><label>Направление <select aria-label="Научное направление E2" value={area} onChange={e=>setArea(e.target.value)}><option value="all">Все направления</option>{E2_AREAS.map(a=><option key={a.id} value={a.id}>{a.id} — {a.title}</option>)}<option value="shared">Общие службы</option><option value="archive">Архив внешней валидации</option><option value="mixed">Смешанная консолидация</option></select></label><label>Статус <select aria-label="Статус исторического исследования" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Все статусы</option>{Object.keys(catalog.byStatus).map(v=><option key={v} value={v}>{v}</option>)}</select></label><span>Найдено: {rows.length} / {RESEARCH_CATALOG.length}</span></div>
 <div className="r27-table-scroll"><table className="r27-table e2-research-table"><thead><tr><th>Этап и постановка</th><th>Статус</th><th>Результат и ограничения</th><th>Источники</th></tr></thead><tbody>{rows.map(r=><tr key={r.id} data-stage={r.id}><td><strong>{r.id}</strong> · {stageArea(Number(r.id.split(".")[1]))}<br/>{r.title}</td><td>{r.status}</td><td>{r.result}</td><td>{r.sources.map(p=><a key={p} href={researchSourceUrl(p)} target="_blank" rel="noreferrer">{p}</a>)}{r.runIds.map(id=><a key={id} href={researchRunUrl(id)} target="_blank" rel="noreferrer">CI {id}</a>)}</td></tr>)}</tbody></table></div>{!rows.length?<p>Нет этапов, соответствующих фильтру.</p>:null}
 </details></ExperimentPanel>;
}

export function P2ReviewPanel(){
 return <ExperimentPanel researchRole="conclusion" title="Условия комплексной научно-методической приёмки" subtitle="Обязательства по доказательной базе, а не автоматическое заключение">
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Критерий</th><th>Состояние</th><th>Необходимое свидетельство</th></tr></thead><tbody>{P2_REVIEW_REQUIREMENTS.map(v=><tr key={v.id} data-review={v.id}><td>{v.title}</td><td>{v.status==="blocked"?"Не подтверждено":"Требуется протокол актуального CI"}</td><td>{v.evidence}</td></tr>)}</tbody></table></div>
 <p className="r27-note">Даже полное прохождение R5 не устанавливает научную новизну или эксплуатационный допуск. Свидетельства внешней валидации не подменяются локальными синтетическими сериями.</p>
 </ExperimentPanel>;
}

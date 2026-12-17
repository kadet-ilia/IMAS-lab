import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {ThemeToggle} from "./Workbench.jsx";
import ResearchTopbar from "./ResearchTopbar.jsx";
import {ButtonInk} from "./ButtonInk.jsx";
import {EXPERIMENT_CATALOG} from "./experimentCatalog.js";
import "./theme/experimentCatalog.css";

const theme=globalThis.IMASTheme;
const shapes={
 E1:<><path d="M12 32 24 22 38 29 51 9"/><circle cx="12" cy="32" r="3"/><circle cx="24" cy="22" r="3"/><circle cx="38" cy="29" r="3"/><circle cx="51" cy="9" r="3"/><path d="M8 8v34h48" opacity=".45"/></>,
 E2:<><path d="M10 12h12l12 12 16-14M10 36h12l12-12 16 14"/><circle cx="34" cy="24" r="5"/><circle cx="10" cy="12" r="3"/><circle cx="10" cy="36" r="3"/><circle cx="50" cy="10" r="3"/><circle cx="50" cy="38" r="3"/></>,
 E3:<><path d="m12 13 20 9 18-11M12 13l6 23 14-14 14 15 4-26M18 36l28 1"/>{[[12,13],[32,22],[50,11],[18,36],[46,37]].map(([x,y])=><circle key={x} cx={x} cy={y} r="4"/>)}</>,
 E4:<><circle cx="10" cy="24" r="7"/><path d="M17 24h9m10 0h9M22 20l4 4-4 4m19-8 4 4-4 4"/><rect x="26" y="12" width="10" height="24" rx="2"/><circle cx="52" cy="24" r="7"/><circle cx="10" cy="24" r="2" fill="currentColor"/></>,
 E5:<>{[0,1,2].map(i=><g key={i}><rect x={9+i*16} y={7+i*10} width="12" height="12" rx="2"/>{i<2&&<path d={"M"+(21+i*16)+" "+(13+i*10)+"h4v10"}/>}</g>)}<path d="M8 44h48" opacity=".4"/></>,
 E6:<><path d="M8 25h8l5-12 7 24 7-26 6 14h15"/><path d="M8 6h48v36H8z" opacity=".35"/><circle cx="35" cy="11" r="3" fill="var(--coral)" stroke="var(--coral)"/></>
};
function Glyph({id}){return <svg className="catalog-glyph" viewBox="0 0 64 48" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[id]}</svg>;}
function ArticlePanel({item}){
 const a=item?.article;
 return <aside id="article-panel" className="catalog-paper" aria-label="Данные научной статьи">
  <div className="catalog-paper-top"><span>НАУЧНОЕ ОСНОВАНИЕ</span><span className="catalog-dot" aria-hidden="true"/></div>
  {!item?<div className="catalog-empty"><div className="catalog-empty-icon" aria-hidden="true">§</div><h2>Паспорт научной статьи</h2><p>Наведите курсор на плитку эксперимента, перейдите к ней с клавиатуры или нажмите «О статье».</p><p>Щёлкните по названию, чтобы открыть соответствующий рабочий раздел.</p></div>:
   <div className="catalog-paper-content" key={item.id}>
    <div className="catalog-paper-ref"><span>{item.id}</span>{a.origin}</div>
    <h2>{a.title}</h2>
    <dl><dt>Авторство</dt><dd>{a.authors}</dd>
    {a.institution&&<><dt>Организация</dt><dd>{a.institution}</dd></>}
    <dt>Связь с экспериментом</dt><dd>{item.scope}</dd>
    <dt>Методический аппарат</dt><dd>{item.method}</dd></dl>
    <h3>Оцениваемые показатели</h3><div className="catalog-metrics">{item.metrics.map(x=><span key={x}>{x}</span>)}</div>
    <div className="catalog-source"><strong>Источник:</strong> {a.source}<br/>{a.status}</div>
   </div>}
 </aside>;
}
function Catalog(){
 const [active,setActive]=useState(null);
 const [mode,setMode]=useState(()=>theme.read());
 useEffect(()=>{
   const root=document.documentElement;
   const sync=()=>setMode(root.dataset.themeMode||theme.read());
   const observer=new MutationObserver(sync);observer.observe(root,{attributes:true,attributeFilter:["data-theme-mode"]});sync();
   return ()=>observer.disconnect();
 },[]);
 const openArticle=id=>{
   setActive(id);
   // On stacked layouts, reveal the detail pane without opening the workspace.
   if(matchMedia("(max-width: 1000px)").matches)
     requestAnimationFrame(()=>document.getElementById("article-panel")?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}));
 };
 return <div id="imas-app" className="catalog-shell">
  <ResearchTopbar showCatalog={false}><div className="toolbar catalog-toolbar"><span className="catalog-header-label">КАТАЛОГ / E1–E6</span><ThemeToggle/></div></ResearchTopbar>
  <main className="catalog-main">
   <div className="catalog-intro"><div><div className="catalog-eyebrow"><span className="catalog-dot"/> ИССЛЕДОВАТЕЛЬСКИЙ КОНТУР</div><h1>Выбор эксперимента</h1><p>Шесть взаимосвязанных исследований интеллектуальной мультиагентной системы. Выберите научную задачу для перехода в рабочую область.</p></div><div className="catalog-count"><strong>06</strong><span>ЭКСПЕРИМЕНТОВ<br/>E1 — E6</span></div></div>
   <div className="catalog-layout">
    <section className="catalog-grid" aria-label="Эксперименты">
     {EXPERIMENT_CATALOG.map(item=><article key={item.id} className={"catalog-card"+(active===item.id?" catalog-card-active":"")} data-experiment={item.id} onPointerEnter={event=>{if(event.pointerType!=="touch")setActive(item.id);}} onFocus={()=>setActive(item.id)}>
      <a className="catalog-card-link" href={theme.workspaceURL(mode,item.id)} aria-label={"Открыть "+item.id+" — "+item.label}>
       <div className="catalog-card-top"><span className="catalog-id">{item.id}</span><Glyph id={item.id}/></div>
       <div className="catalog-category">{item.category}</div><h2>{item.label}</h2><p>{item.summary}</p>
       <span className="catalog-enter">Открыть эксперимент <span aria-hidden="true">↗</span></span>
      </a>
      <button type="button" className="catalog-info" aria-controls="article-panel" aria-expanded={active===item.id} onClick={()=>openArticle(item.id)}>О статье <span aria-hidden="true">→</span></button>
     </article>)}
    </section>
    <ArticlePanel item={EXPERIMENT_CATALOG.find(x=>x.id===active)}/>
   </div>
   <footer className="catalog-footer"><span>IMAS LAB / ЭКСПЕРИМЕНТАЛЬНО-ИССЛЕДОВАТЕЛЬСКИЙ СТЕНД</span><span>Сценарные модели · результаты требуют независимой валидации</span></footer>
  </main>
 </div>;
}
createRoot(document.getElementById("root")).render(<><ButtonInk/><Catalog/></>);

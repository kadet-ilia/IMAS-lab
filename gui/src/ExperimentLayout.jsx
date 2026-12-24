import {BlockHelp,BlockHelpContext} from "./BlockHelp.jsx";
import {experimentById} from "./experimentCatalog.js";
import {AIAnalysisPanel} from "./ai/AIWorkspace.jsx";
import {MotionProvider, MotionControl, useFrameAccent, useStudyMotion} from "./E1Motion.jsx";
import {useDisclosureFocus} from "./Workbench.jsx";
import React, {useId,useRef,useState} from "react";
import {ResearchPresentation,useResearchView,useResearchDisclosure} from "./automaticDecisions/ResearchPresentation.jsx";
import {panelRole,panelInitiallyOpen} from "./automaticDecisions/presentationCatalog.js";
import {availablePanelFormats,savePanelAsset} from "./figureExport.js";
import {useE2ContextHelp} from "./automaticDecisions/E2ContextHelp.jsx";

/**
 * Single structural shell for all experiments.
 * Workspace must have exactly two adjacent children: aside.sidebar and main.content.
 * Experimental differences belong inside the body, not in the page chrome.
 */
const studyScopes = {mechanism:"E7",uncertainty:"E2", probgraph:"E3", petri:"E4", cascade:"E5", misinformation:"E6"};

export function ExperimentLayout({motionResult, motionRunning, ...props}) {
 const scope = studyScopes[props.studyId];
 if (!scope || motionRunning === undefined) return <LayoutBody {...props}/>;
 return <MotionProvider key={scope} scope={scope} active result={motionResult} running={motionRunning}>
   <LayoutBody {...props}/>
 </MotionProvider>;
}

function LayoutBody({sidebar,navigation,title,progress=null,error=null,studyId,children,aiResult=null,aiSourceFactory,aiSourceIdentity=aiResult,aiRunning=false,aiTitle=title,aiSectionVisible=true}){
 const paper=experimentById(studyId==="trust"?"E1":studyScopes[studyId]);
 const mainRef=useRef(null);useE2ContextHelp(mainRef,studyId);
 return <BlockHelpContext.Provider value={studyId==="probgraph"}>
  {sidebar}
  <main ref={mainRef} className="content r27-experiment-content imas-experiment-content" data-study={studyId}>
   {navigation}
   <details className="imas-experiment-heading"><summary>Об эксперименте</summary>
    <div className="article-field-label">Авторы статьи</div>
    <div className="r27-kicker">{paper.article.authors}</div>
    <div className="article-field-label">Название статьи</div>
    <h2 className="r27-study-title">{paper.article.title}</h2>
    <div className="article-field-label">Цель исследования</div>
    <p className="r27-study-purpose">{paper.objective}</p>
   </details>
   {progress}
   {error}
   {studyId==="uncertainty"?<ResearchPresentation>{children}</ResearchPresentation>:children}
   {aiSectionVisible&&(studyId==="trust"||studyScopes[studyId])?<AIAnalysisPanel key={aiTitle} title={aiTitle} experiment={studyId==="trust"?"E1":studyScopes[studyId]} result={aiResult} sourceFactory={aiSourceFactory} sourceIdentity={aiSourceIdentity} running={aiRunning}/>:null}
  </main>
 </BlockHelpContext.Provider>;
}

/** Common card components: all experiments use the same class names and DOM shape. */
export function ExperimentPanel({title,subtitle,children,className="",headerAside=null,exportAction=null,researchRole=null,chartFrame=false}){
 const root=useRef(null),[open,setOpen]=useState(false),[error,setError]=useState("");
 const disclosure=useDisclosureFocus(open,setOpen);
 useFrameAccent(root,chartFrame?"chart":null);
 const view=useResearchView(),nested=useResearchDisclosure(),role=view?panelRole(researchRole,className):null,[expanded,setExpanded]=useState(false),bodyId=useId(),visible=!view||view.detailed||nested||panelInitiallyOpen(role)||expanded;
 const formats=open&&visible?availablePanelFormats(root.current):[];
 const save=format=>{
  setOpen(false);setError("");
  savePanelAsset(root.current,title,format).catch(e=>setError(e.message||String(e)));
 };
 return <section ref={root} className={["panel",className].filter(Boolean).join(" ")} data-e2-role={role??undefined} data-e2-expanded={view?String(visible):undefined}>
  <header className="panel-header"><div><h2>{title}<BlockHelp title={title}/></h2>{subtitle?<p>{subtitle}</p>:null}</div>
   <div className="panel-header-actions">{view&&!view.detailed&&!nested&&role==="diagnostic"?<button type="button" className="e2-panel-toggle" aria-label={(visible?"Свернуть: ":"Раскрыть: ")+title} aria-expanded={visible} aria-controls={bodyId} onClick={()=>{setExpanded(v=>!v);setOpen(false);}}>{visible?"Свернуть":"Раскрыть"}</button>:null}{visible?headerAside:null}
    <div className="panel-export" {...disclosure.containerProps} hidden={!visible}>
     <button type="button" className="panel-export-trigger" {...disclosure.triggerProps}
      aria-label={(exportAction?"Сохранить: ":"Сохранить объект: ")+title}
      aria-expanded={exportAction?undefined:open}
      onClick={exportAction||(()=>setOpen(v=>!v))}>Сохранить</button>
     {open&&!exportAction?<div className="panel-export-menu" id={disclosure.panelId} role="group" aria-label={"Форматы экспорта: "+title}>
      {formats.length?formats.map(format=><button type="button" key={format} className={format==="SVG"?"svg-action":undefined} onClick={()=>save(format)}>{format}</button>)
       :<span>Нет графика или таблицы</span>}
     </div>:null}
    </div>
   </div>
  </header>
  {error?<p className="imas-validation-error" role="alert">{error}</p>:null}
  <div className="panel-body" id={bodyId} hidden={!visible}>{children}</div>
 </section>;
}
export function ExperimentKpi({label,value,note,tone="blue"}){
 const card=useRef(null);
 useFrameAccent(card,"metric",value);
 return <div ref={card} className="kpi"><div className="kpi-label">{label}<BlockHelp title={label}/></div><div className={["kpi-value",tone].filter(Boolean).join(" ")}>{value}</div><div className="kpi-note">{note}</div></div>;
}
export function ExperimentParameterTooltip({text}){
 if(!text)return null;
 return <span className="parameter-tooltip" tabIndex={0} aria-label={text} onClick={e=>{e.preventDefault();e.currentTarget.focus();}}>
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.7"/><path d="M9.8 9.1a2.4 2.4 0 1 1 3.7 2c-1 .6-1.5 1.1-1.5 2.2M12 17h.01" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
  <span role="tooltip">{text}</span>
 </span>;
}

/** Uniform progress indicator; research workers can flag indeterminate progress. */
export function ExperimentProgress({progress=null,running=false,cacheHit=false,interrupted=false}){
 const motion=useStudyMotion();
 const unknown=motion && (!progress || interrupted || progress.stage==="queued" || progress.indeterminate || !Number.isFinite(progress.completed) || !Number.isFinite(progress.percent) || !(progress.total>0));
 const data=progress||{message:"Готов к запуску",completed:0,total:1,percent:0};
 const percentage=Math.max(0,Math.min(100,Number(data.percent||0)));
 const seconds=data.eta_seconds==null?NaN:Number(data.eta_seconds);
 const remaining=Number.isFinite(seconds)&&seconds>=0
  ? (seconds<60?Math.ceil(seconds)+" с":Math.floor(seconds/60)+" мин "+Math.ceil(seconds%60)+" с")
  : "—";
 return <div className={"progress-strip "+(running?"running":"done")} role={motion?undefined:"status"} data-motion={motion?.mode}>
  <div className="progress-head">
   <strong role={motion?"status":undefined}>{motion&&interrupted?"Расчёт прерван":!progress&&running?"Выполняется":data.message||(running?"Выполняется":"Готов к запуску")}</strong>
   {!unknown&&<span>{Number(data.completed||0)} / {Number(data.total||1)} · {percentage.toFixed(1)}%</span>}
   {cacheHit&&!unknown?<em>кэш</em>:null}
   {motion&&<MotionControl/>}
   <span>Осталось: {remaining}</span>
  </div>
  <div className="progress-track" data-unknown={unknown||undefined}
    role={motion&&(!unknown||running)?"progressbar":undefined}
    aria-label={motion&&(!unknown||running)?"Ход расчёта "+motion.scope:undefined}
    aria-valuenow={motion&&!unknown?percentage:undefined}>
   {!unknown&&<i className={data.indeterminate?"r27-progress-indeterminate":""} style={data.indeterminate?undefined:{width:percentage+"%"}}/>}
  </div>
 </div>;
}

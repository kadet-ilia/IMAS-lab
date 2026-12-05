import React,{createContext,useContext,useId,useState} from "react";
import {PRESENTATION_KEY,FIGURES_PER_PAGE,figurePages} from "./presentationCatalog.js";
import "./researchPresentation.css";
const View=createContext(null),Disclosure=createContext(false);
export const useResearchDisclosure=()=>useContext(Disclosure);
export const useResearchView=()=>useContext(View);
function initialDetailed(){try{return sessionStorage.getItem(PRESENTATION_KEY)==="detailed";}catch{return false;}}
export function ResearchPresentation({children}){
 const [detailed,setDetailed]=useState(initialDetailed);
 const choose=value=>{setDetailed(value);try{sessionStorage.setItem(PRESENTATION_KEY,value?"detailed":"compact");}catch{}};
 return <View.Provider value={{detailed}}><div className="e2-view-toolbar" data-testid="e2-view-toolbar"><div><strong>Представление результатов</strong><small>Ключевые показатели и графики; методика, первичные данные и диагностика доступны по раскрытию.</small></div><div className="e2-view-switch" role="group" aria-label="Представление результатов E2"><button type="button" aria-pressed={!detailed} onClick={()=>choose(false)}>Основные результаты</button><button type="button" aria-pressed={detailed} onClick={()=>choose(true)}>Подробный режим</button></div></div><div className="e2-result-layout" data-e2-view={detailed?"detailed":"compact"}>{children}</div></View.Provider>;
}
export function ResearchDisclosure({title,children,className=""}){
 const view=useResearchView(),[open,setOpen]=useState(false),id=useId(),visible=!view||view.detailed||open;
 return <section className={"e2-disclosure "+className} data-e2-role="diagnostic" data-e2-expanded={String(visible)}><button type="button" className="e2-disclosure-trigger" aria-expanded={visible} aria-controls={id} disabled={!!view?.detailed} onClick={()=>setOpen(v=>!v)}>{title}<span aria-hidden="true">{visible?"−":"+"}</span></button><div id={id} hidden={!visible}><Disclosure.Provider value={true}>{children}</Disclosure.Provider></div></section>;
}
// A page of figures is a view only; the inputs and raw exports remain unchanged.
// Each figure is mounted only on its selected page (or all in detailed mode).
export function ResearchFigureDeck({children,limit=FIGURES_PER_PAGE,label="Графики",className=""}){
 const view=useResearchView(),[page,setPage]=useState(0),all=React.Children.toArray(children),pages=figurePages(all.length,limit),p=Math.min(page,Math.max(0,pages.length-1)),range=pages[p],detailed=!view||view.detailed;
 if(!all.length)return null;
 return <div className="e2-figure-deck" data-e2-figure-count={all.length} data-e2-figure-page-size={limit}>{!detailed&&pages.length>1?<div className="e2-figure-nav" role="group" aria-label={label}><span>{label}: {range.from+1}–{range.to} из {all.length}</span><button type="button" disabled={p===0} onClick={()=>setPage(p-1)}>Предыдущие</button><button type="button" disabled={p===pages.length-1} onClick={()=>setPage(p+1)}>Следующие</button></div>:null}<div className={className}>{detailed?all:all.slice(range.from,range.to)}</div></div>;
}

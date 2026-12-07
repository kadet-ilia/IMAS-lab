import React,{forwardRef,useEffect,useImperativeHandle,useRef,useState} from "react";
import {ExperimentLayout,ExperimentPanel,ExperimentKpi,ExperimentProgress} from "../ExperimentLayout.jsx";
import {VERIFICATION_MATRIX} from "./verificationReport.js";
import {runAutonomousVerification} from "./autonomousVerification.js";
import {ResearchCatalogPanel,P2ReviewPanel} from "./GeneralEvidence.jsx";
const link="https://github.com/kadet-ilia/IMAS-lab/actions/runs/";
export const VerificationPanel=forwardRef(function VerificationPanel({navigation,onRuntimeChange,title,author},ref){
 const [report,setReport]=useState(null),[error,setError]=useState(""),[running,setRunning]=useState(false),[at,setAt]=useState(null);
 const generation=useRef(0),busy=useRef(false);
 useEffect(()=>()=>{generation.current++;},[]);
 const stop=()=>{generation.current++;busy.current=false;setRunning(false);};
 const reset=()=>{stop();setReport(null);setError("");setAt(null);};
 useImperativeHandle(ref,()=>({start:()=>void verify(),stop,reset,newSeed:()=>{}}));
 useEffect(()=>{onRuntimeChange?.({studyId:"uncertainty",running,seed:null,hasResult:!!report,lastCompletedAt:at,steps:report?.checks.length??0,elapsedMs:null});},[running,report,at,onRuntimeChange]);
 async function verify(){
  if(busy.current)return;busy.current=true;
  const n=++generation.current;setError("");setRunning(true);setReport(null);setAt(null);
  try{const v=await runAutonomousVerification();if(n!==generation.current)return;setReport(v);setAt(new Date());}
  catch(e){if(n===generation.current)setError(e.message||String(e));}
  finally{if(n===generation.current){busy.current=false;setRunning(false);}}
 }
 return <ExperimentLayout motionResult={report} motionRunning={running} studyId="uncertainty" navigation={navigation} authors={author} title={title} description="Реестр математических эталонов и контроль комплектности итогового протокола. Не акт научной приёмки." sidebar={<aside className="sidebar r27-unified-settings"><div className="sidebar-scroll"><h2>Верификация</h2><p className="r27-note">Локальные проверки встроенного эталона, синтетического генератора и последней завершённой серии. Исторический CI не считается проверкой текущей сборки.</p><button type="button" className="r27-settings-reset" disabled={running} onClick={reset}>Сбросить отчёт</button></div><button type="button" className="run-button" disabled={running} onClick={()=>void verify()}>Выполнить локальную проверку</button></aside>} progress={<ExperimentProgress running={running} progress={{message:running?"Локальные проверки":report?"Локальные проверки завершены":"Готов к проверке",completed:report?report.checks.length:0,total:4,percent:report?100:0,indeterminate:running}}/>} error={error?<div className="error-banner" role="alert">{error}</div>:null}>
 <div className="kpi-grid r27-research-kpis"><ExperimentKpi label="Этапов плана" value={VERIFICATION_MATRIX.length}/><ExperimentKpi label="Локальные проверки" value={report?report.checks.filter(v=>v.status==="passed").length+" / "+report.checks.length:"—"}/><ExperimentKpi label="Независимый CI" value="Не выполнялся"/><ExperimentKpi label="Научная приёмка" value="Открыта"/></div>
 <ExperimentPanel title="Матрица верификации E2.20–E2.35" subtitle="Исторические свидетельства и область применимости; не статус нового коммита"><div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Этап","Направление","Область проверки","Исторический CI","Ограничение"].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{VERIFICATION_MATRIX.map(v=><tr key={v.id}><td>{v.id}</td><td>{v.title}</td><td>{v.scope}{v.reference?<p className="r27-note">{v.reference}</p>:null}</td><td>{v.run?<a href={link+v.run} target="_blank" rel="noreferrer">{v.run}</a>:"См. итоговый протокол"}</td><td>{v.limit}</td></tr>)}</tbody></table></div></ExperimentPanel>
 <ExperimentPanel researchRole="primary" title="Локальный протокол" subtitle="Только проверенные свойства текущего локального запуска">{report?<><p>{report.scope}</p><div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Проверка</th><th>Состояние</th><th>Сведения</th></tr></thead><tbody>{report.checks.map(v=><tr key={v.id}><td>{v.id}</td><td>{v.status}</td><td>{v.detail}</td></tr>)}</tbody></table></div></>:<p>Проверки не запускались. Успех не предполагается.</p>}</ExperimentPanel>
 <ExperimentPanel researchRole="conclusion" title="Незакрытые условия научной приёмки"><p>Нативные сопоставленные наблюдения ИМАС, независимо подтверждённая разметка, обоснованные цены решений, полный проектный объём экспериментов, независимая экспертная оценка и испытания на целевой аппаратуре. Ни хеш, ни локальная проверка, ни успешный CI не закрывают эти условия.</p></ExperimentPanel>
 <P2ReviewPanel/>
 <ResearchCatalogPanel/>
 </ExperimentLayout>;
});

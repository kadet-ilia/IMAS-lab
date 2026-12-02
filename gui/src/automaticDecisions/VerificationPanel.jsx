import React,{forwardRef,useEffect,useImperativeHandle,useRef,useState} from "react";
import {ExperimentLayout,ExperimentPanel,ExperimentKpi,ExperimentProgress} from "../ExperimentLayout.jsx";
import {VERIFICATION_MATRIX,REQUIRED_CHECKS,inspectVerification} from "./verificationReport.js";
const link="https://github.com/kadet-ilia/IMAS-lab/actions/runs/";
export const VerificationPanel=forwardRef(function VerificationPanel({navigation,onRuntimeChange,title,author},ref){
 const [report,setReport]=useState(null),[error,setError]=useState(""),[running,setRunning]=useState(false),[name,setName]=useState(""),[at,setAt]=useState(null);
 const input=useRef(null),generation=useRef(0);
 useEffect(()=>()=>{generation.current++;},[]);
 const stop=()=>{generation.current++;setRunning(false);};
 const reset=()=>{stop();setReport(null);setError("");setName("");setAt(null);};
 useImperativeHandle(ref,()=>({start:()=>input.current?.click(),stop,reset,newSeed:()=>{}}));
 useEffect(()=>{onRuntimeChange?.({studyId:"uncertainty",running,seed:null,hasResult:!!report,lastCompletedAt:at,steps:report?.checks.length??0,elapsedMs:null});},[running,report,at,onRuntimeChange]);
 async function upload(f){
  const n=++generation.current;setError("");setRunning(true);setReport(null);setAt(null);setName("");
  try{
   if(f.size>6*1024*1024)throw Error("Лимит файла — 6 МБ");
   const v=await inspectVerification(await f.text());
   if(n!==generation.current)return;
   setReport(v);setName(f.name);setAt(new Date());
  }catch(e){if(n===generation.current)setError(e.message||String(e));}
  finally{if(n===generation.current)setRunning(false);}
 }
 return <ExperimentLayout studyId="uncertainty" navigation={navigation} authors={author} title={title} description="Реестр математических эталонов и контроль комплектности итогового протокола. Не акт научной приёмки." sidebar={<aside className="sidebar r27-unified-settings"><div className="sidebar-scroll"><h2>Верификация</h2><label className="field"><span>Отчёт итоговой верификации</span><input ref={input} aria-label="Отчёт итоговой верификации" type="file" accept=".json,application/json" disabled={running} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void upload(f);}}/></label><p className="r27-note">Загрузите verification.json из итогового workflow E2.35. Хеш проверяет целостность, а не автора или исполнение CI.</p>{name?<p>{name}</p>:null}<button type="button" className="r27-settings-reset" disabled={running} onClick={reset}>Сбросить отчёт</button></div><button type="button" className="run-button" disabled={running} onClick={()=>input.current?.click()}>Загрузить протокол</button></aside>} progress={<ExperimentProgress running={running} progress={{message:running?"Проверка протокола":report?"Целостность протокола проверена":"Готов к загрузке",completed:report?REQUIRED_CHECKS.length:0,total:REQUIRED_CHECKS.length,percent:report?100:0,indeterminate:running}}/>} error={error?<div className="error-banner" role="alert">{error}</div>:null}>
 <div className="kpi-grid r27-research-kpis"><ExperimentKpi label="Этапов плана" value={VERIFICATION_MATRIX.length}/><ExperimentKpi label="Заявлено успешных проверок" value={report?report.reportedPassed+" / "+REQUIRED_CHECKS.length:"—"}/><ExperimentKpi label="Целостность файла" value={report?"Проверена":"—"}/><ExperimentKpi label="Научная приёмка" value="Открыта"/></div>
 <ExperimentPanel title="Матрица верификации E2.20–E2.35" subtitle="Исторические свидетельства и область применимости; не статус нового коммита"><div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Этап","Направление","Область проверки","Исторический CI","Ограничение"].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{VERIFICATION_MATRIX.map(v=><tr key={v.id}><td>{v.id}</td><td>{v.title}</td><td>{v.scope}{v.reference?<p className="r27-note">{v.reference}</p>:null}</td><td>{v.run?<a href={link+v.run} target="_blank" rel="noreferrer">{v.run}</a>:"См. итоговый протокол"}</td><td>{v.limit}</td></tr>)}</tbody></table></div></ExperimentPanel>
 <ExperimentPanel title="Итоговый протокол" subtitle="Заявленные результаты исполнения, без удостоверения источника">{report?<><p>Коммит: <code>{report.commit}</code></p><p className="r27-note">SHA-256: {report.sha256}. Сверьте коммит и оригинальный CI самостоятельно. Совпадение хеша не удостоверяет подлинность.</p><div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Проверка","Состояние","Код возврата","Показатели"].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{report.checks.map(v=><tr key={v.id}><td>{v.id}</td><td>{v.status}</td><td>{v.exitCode??"—"}</td><td>{v.metrics?JSON.stringify(v.metrics):"—"}</td></tr>)}</tbody></table></div></>:<p>Итоговый протокол не загружен. Успешные проверки не предполагаются.</p>}</ExperimentPanel>
 <ExperimentPanel title="Незакрытые условия научной приёмки"><p>Нативные сопоставленные наблюдения ИМАС, независимо подтверждённая разметка, обоснованные цены решений, полный проектный объём экспериментов, независимая экспертная оценка и испытания на целевой аппаратуре. Ни хеш, ни импорт отчёта, ни успешный CI не закрывают эти условия.</p></ExperimentPanel>
 </ExperimentLayout>;
});

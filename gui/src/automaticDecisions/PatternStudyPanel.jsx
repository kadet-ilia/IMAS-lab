// Read-only analysis of a complete, integrity-checked batch archive.
import React,{forwardRef,useState,useRef,useEffect,useImperativeHandle,useCallback} from "react";
import {ExperimentLayout,ExperimentPanel,ExperimentKpi,ExperimentProgress} from "../ExperimentLayout.jsx";
import {openBatchArchive} from "./batchArchive.js";
import PatternPanel from "./PatternPanel.jsx";
export const PatternStudyPanel=forwardRef(function PatternStudyPanel({navigation,onRuntimeChange,title,author},ref){
 const [archive,setArchive]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[name,setName]=useState(""),[loadedAt,setLoadedAt]=useState(null);
 const input=useRef(null),analysis=useRef(null),token=useRef(0);
 useEffect(()=>()=>{token.current++;},[]);
 const onBusy=useCallback(v=>setBusy(v),[]);
 const reset=()=>{token.current++;analysis.current?.stop();setArchive(null);setName("");setError("");setLoading(false);setBusy(false);setLoadedAt(null);};
 const stop=()=>{if(loading){token.current++;setLoading(false);}else analysis.current?.stop();};
 useImperativeHandle(ref,()=>({start:()=>archive?analysis.current?.start():input.current?.click(),stop,reset,newSeed:()=>analysis.current?.newSeed()}));
 useEffect(()=>{onRuntimeChange?.({studyId:"uncertainty",running:busy||loading,seed:archive?.config.seed??null,lastCompletedAt:loadedAt,hasResult:!!archive,steps:archive?.records.length??0,elapsedMs:null});},[busy,loading,archive,loadedAt,onRuntimeChange]);
 async function upload(file){
  if(!file||busy||loading)return;
  const id=++token.current;setLoading(true);setError("");
  try{
   if(file.size>100*1024*1024)throw Error("Лимит архива — 100 МБ");
   const a=await openBatchArchive(await file.text());
   if(!a.complete)throw Error("Для анализа необходима полностью завершённая серия");
   if(id!==token.current)return;
   setArchive(a);setName(file.name);setLoadedAt(new Date());
  }catch(e){if(id===token.current)setError(e.message||String(e));}
  finally{if(id===token.current)setLoading(false);}
 }
 const config=archive?.config,records=archive?.records??[],N=new Set(records.map(r=>r.unit.case)).size;
 return <ExperimentLayout studyId="uncertainty" navigation={navigation} authors={author} title={title} description="Анализ закономерностей и независимая проверка по архиву завершённой серии." sidebar={<aside className="sidebar r27-unified-settings"><div className="sidebar-scroll"><h2>Исходные данные</h2><label className="field"><span>Архив завершённой серии</span><input ref={input} type="file" accept=".json,application/json" aria-label="Архив завершённой серии" disabled={busy||loading} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)upload(f);}}/></label><p className="r27-note">Используйте архив подраздела «Серии экспериментов». Проверка хешей и плана обязательна. Хранилище исходных серий не изменяется.</p>{name?<p>{name}</p>:null}<button type="button" className="r27-settings-reset" disabled={busy||loading} onClick={reset}>Сбросить анализ</button></div><button type="button" className="run-button" disabled={busy||loading} onClick={()=>archive?analysis.current?.start():input.current?.click()}>{archive?"Выявить закономерности":"Загрузить архив"}</button></aside>} progress={<ExperimentProgress running={busy||loading} progress={{message:loading?"Проверка архива":busy?"Проспективная проверка":archive?"Архив готов к анализу":"Готов к загрузке",completed:records.length,total:archive?.plan.length??1,percent:archive?100:0,indeterminate:busy||loading}}/>} error={error?<div className="error-banner" role="alert">{error}</div>:null}>
 <div className="kpi-grid r27-research-kpis"><ExperimentKpi label="Конфигураций" value={N}/><ExperimentKpi label="Расчётных единиц" value={records.length}/><ExperimentKpi label="Факторов" value={config?(config.batchAxes?.length??2):0}/><ExperimentKpi label="Контроль целостности" value={archive?"Пройден":"—"}/></div>
 {archive?<PatternPanel key={name+String(loadedAt)} ref={analysis} records={records} config={config} complete={true} onBusyChange={onBusy}/>:<ExperimentPanel title="Методика выявления закономерностей"><p>Загрузите завершённый архив. Поиск правил и символическая аппроксимация выполняются на отдельных выборках; для независимого подтверждения формируется новый замороженный план.</p></ExperimentPanel>}
 </ExperimentLayout>;
});

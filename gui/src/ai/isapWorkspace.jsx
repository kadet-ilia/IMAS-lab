import {providerErrors} from "./providerErrors.mjs";
import React,{useEffect,useState} from "react";
import {SOURCE_MAX_MIB,SOURCE_REQUEST_MAX_BYTES} from "../../../ai-gateway/analysis/sourceLimits.mjs";
import {hashJSON,hashSourceJSON} from "../../../ai-gateway/analysis/canonical.mjs";
import {operatorOrigin} from "./client.mjs";
import {downloadFile,makeDocx} from "./reportExport.mjs";
import ReportDocument from "./ReportDocument.jsx";
import {analyst,reviewer} from "../../../ai-gateway/analysis/isapPeer.mjs";

const loopback="http://127.0.0.1:4174";
const jsonMime="application/json;charset=utf-8";
const states={paused:"Приостановлено",running:"Выполняется AI анализ",pausing:"Приостанавливается",
 cancelling:"Отменяется",cancelled:"Отменено",failed:"Остановлено с ошибкой",completed:"Завершено"};
const errors={...providerErrors,PAYLOAD_TOO_LARGE:`Превышен допустимый размер источника (${SOURCE_MAX_MIB} МиБ) или запроса.`,SOURCE_TOO_LARGE:`Превышен предел размера (${SOURCE_MAX_MIB} МиБ), числа элементов или глубины структуры источника.`,LOCAL_ORIGIN_REQUIRED:"Локальный компонент не разрешил этот адрес.",
 ROLE_MODEL_NOT_QUALIFIED:"Для парной рецензии выберите одиночный прогон E1 и локальную Gemma 4 E4B.",
 ROLE_MODEL_REVISION_UNAVAILABLE:"Проверьте доступность и допуск обеих локальных моделей в Ollama.",
 ROLE_MODEL_REVISION_CHANGED:"Версия модели изменилась. Создайте новое задание для текущих версий.",
 COMPANION_PAIRING_DENIED:"Код истёк или введён неверно.",
 COMPANION_ORIGIN_REQUIRED:"Укажите HTTPS-адрес стенда в локальной конфигурации.",
 UNAUTHORIZED:"Локальная сессия недоступна или истекла. Подключитесь снова.",
 PROXY_SOURCE_NOT_APPROVED:"Пакет не допущен к облачной передаче или токен не настроен.",
 JOB_BUDGET_EXHAUSTED:"Бюджет задания исчерпан.",JOB_BUDGET_TOO_LOW:"Лимит вызовов ниже необходимого для плана.",
 OPERATOR_BUSY:"Локальный исполнитель уже занят.",PACKET_HASH_MISMATCH:"Контрольная сумма источника не совпадает."};
const explain=e=>errors[e.message]??(e instanceof TypeError?
 "Локальный компонент недоступен. Проверьте запуск или используйте обмен файлами.":e.message);
export async function companionRequest(path,{token,session,body,signal}={}){
 const local=operatorOrigin();
 const headers={...(local?{"X-IMAS-Local-Session":"1"}:{}),
  ...((local?token:session)?{Authorization:"Bearer "+(local?token:session)}:{}),
  ...(body===undefined?{}:{"Content-Type":"application/json"})};
 const response=await fetch((local??loopback)+"/api/ai/companion"+path,{
  method:body===undefined?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body),
  signal,cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",
  ...(!local?{targetAddressSpace:"loopback"}:{}),
 });
 const data=await response.json();
 if(!response.ok)throw Error(data.error??"ISAP_FAILED");
 return data;
}

export function IsapSettings({token,settings,setSettings}){
 const local=Boolean(operatorOrigin());
 const hasReviewer=settings.models.some(m=>m.connectionId==="ollama-local"&&m.modelId===reviewer&&m.eligible!==false);
 const [code,setCode]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function action(fn){
  setError("");setNotice("");setBusy(true);
  try{await fn();}catch(e){setError(explain(e));}finally{setBusy(false);}
 }
 async function models(session=settings.session){
  const catalog=await companionRequest("/models",{token,session});
  setSettings(old=>({...old,session,models:catalog.models,
   selected:catalog.models.find(model=>key(model)===old.selected)?old.selected:key(catalog.models[0])}));
  if(catalog.cloudUnavailable)setNotice("Каталог OpenRouter недоступен. Список локальных моделей обновлён.");
 }
 return <fieldset>
  <legend>Параметры задания ISAP</legend>
  {!local&&<><label><input type="checkbox" checked={settings.enabled}
   onChange={e=>setSettings(old=>({...old,enabled:e.target.checked}))}/> Использовать задания ISAP</label></>}
  {local?<div className="ai-row">
   <button type="button" disabled={busy} onClick={()=>action(async()=>{
    const data=await companionRequest("/pairing-code",{token,body:{}});
    setNotice("Код для "+data.origin+" (действует 2 минуты): "+data.code);
   })}>Создать код сопряжения</button>
  </div>:<div className="ai-row">
   <a href={loopback} target="_blank" rel="noopener noreferrer">Открыть настройки на ПК</a>
   <label>Код сопряжения <input autoComplete="off" maxLength={12} value={code} onChange={e=>setCode(e.target.value)}/></label>
   <button type="button" disabled={busy||!code} onClick={()=>action(async()=>{
    const permission=await navigator.permissions?.query({name:"loopback-network"}).catch(()=>null);
    if(permission?.state==="denied")throw Error("Доступ к loopback запрещён. Разрешите его в настройках сайта или используйте обмен файлами.");
    const data=await companionRequest("/pair",{body:{code:code.trim().toLowerCase()}});
    setCode("");setSettings(old=>({...old,enabled:true,session:data.session}));await models(data.session);
   })}>Подключить локальный компонент</button>
  </div>}
  {!local&&<><button type="button" disabled={busy||!local&&!settings.session} onClick={()=>action(()=>models())}>Обновить модели ISAP</button>
  <label className="ai-field">Модель ISAP <select value={settings.selected} onChange={e=>setSettings(old=>({...old,selected:e.target.value}))}>
   <option value="">Выберите модель</option>{settings.models.map(model=><option key={key(model)} value={key(model)}>{model.modelId} · {model.connectionId}</option>)}
  </select></label></>}
  <label className="ai-field">Лимит вызовов на задание <input type="number" min={1} max={512} value={settings.maxCalls}
   onChange={e=>setSettings(old=>({...old,maxCalls:Number(e.target.value)}))}/></label>
  {settings.selected==="ollama-local|"+analyst?<div>
   <label className="ai-group"><input type="checkbox" checked={!!settings.peerReview} disabled={!hasReviewer&&!settings.peerReview}
    onChange={e=>{const enabled=e.target.checked;setSettings(old=>({...old,peerReview:enabled,roleFile:null}));}}/>
    Независимая рецензия Nemotron · E1</label>
   <p className="ai-note">{hasReviewer?"E1 · Динамика доверия и выявление нарушителей. Gemma 4 E4B выполняет анализ, Nemotron сначала оценивает данные самостоятельно, затем проверяет синтез. Всего 23 этапа, минимум 46 вызовов.":"Добавьте nemotron-3.5-bolt:e4b в локальный каталог и разрешите использование модели."}</p>
  </div>:null}
  {!(settings.peerReview&&settings.selected==="ollama-local|"+analyst)&&<label className="ai-field">Рецензирование несколькими моделями (JSON с report, journal и assignments)
   <input type="file" accept=".json,application/json" onChange={e=>setSettings(old=>({...old,roleFile:e.target.files?.[0]??null}))}/>
  </label>}
  {notice?<p role="status">{notice}</p>:null}{error?<p role="alert" className="ai-error">{error}</p>:null}
 </fieldset>;
}
const key=m=>m?m.connectionId+"|"+m.modelId:"";
const runningStates=["running","pausing","cancelling"];
async function checkReport(report){
 const {reportSha256,...body}=report;
 if(report.status!=="reference_checked_unreviewed_draft"||report.scientificAcceptance!==false||
    typeof report.text!=="string"||await hashJSON(body)!==reportSha256)throw Error("Хеш черновика не совпадает.");
 return report;
}
export function IsapWorkspace({experiment,result,sourceFactory,sourceIdentity,file,running,settings,token,maxBytes,maxOutputTokens}){
 const [job,setJob]=useState(null),[report,setReport]=useState(null),[list,setList]=useState([]),[error,setError]=useState(""),[busy,setBusy]=useState(false),[consent,setConsent]=useState(false);
 const canConnect=Boolean(operatorOrigin()||settings.session);
 const model=settings.models.find(model=>key(model)===settings.selected);
 const peerReview=experiment==="E1"&&settings.selected==="ollama-local|"+analyst&&settings.peerReview===true;
 const cloud=model?.executionLocation==="cloud";
 useEffect(()=>setConsent(false),[settings.selected,settings.maxCalls,sourceIdentity,file,maxBytes,maxOutputTokens]);
 const auth={token,session:settings.session};
 const openJob=async(id,signal)=>{
  const next=await companionRequest("/jobs/"+id,{...auth,signal});
  const result=next.state==="completed"?await checkReport(await companionRequest("/jobs/"+id+"/report",{...auth,signal})):null;
  if(!signal?.aborted){setJob(next);setReport(result);}
 };
 useEffect(()=>{
  if(!job||!runningStates.includes(job.state))return;
  const controller=new AbortController();
  const timer=setTimeout(()=>openJob(job.id,controller.signal).catch(e=>{if(!controller.signal.aborted)setError(explain(e));}),1200);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[job,settings.session,token]);
 async function action(fn){
  setError("");setBusy(true);
  try{await fn();}catch(e){setError(explain(e));}finally{setBusy(false);}
 }
 async function sourceBundle(){
  if(file&&file.size>SOURCE_REQUEST_MAX_BYTES)throw Error("PAYLOAD_TOO_LARGE");
  const data=file?JSON.parse((await file.text()).replace(/^\uFEFF/,"")):sourceFactory?sourceFactory():result;
  const imported=data?.schemaVersion==="imas-isap-source-v1";
  const snapshot=imported?data.source.result:JSON.parse(JSON.stringify(data));
  const sourceSha256=await hashSourceJSON(snapshot);
  const source=imported?data.source:{experiment,runId:experiment+"-"+sourceSha256.slice(0,20),result:snapshot};
  if(source.experiment!==experiment)throw Error("Эксперимент в пакете не совпадает с текущим разделом.");
  if(imported&&data.sourceSha256!==sourceSha256)throw Error("PACKET_HASH_MISMATCH");
  return {source,sourceSha256};
 }
 const start=()=>action(async()=>{
  const bundle=await sourceBundle();
  if(!model)throw Error("Выберите модель ISAP в верхних настройках.");
  const roleReview=!peerReview&&settings.roleFile?JSON.parse(await settings.roleFile.text()):undefined;
  const state=await companionRequest("/jobs",{...auth,body:{...bundle,connectionId:model.connectionId,modelId:model.modelId,
   budget:{maxBytes,maxOutputTokens,maxCalls:settings.maxCalls},externalConsent:cloud&&consent===true,...(peerReview?{peerReview}:{}),...(roleReview?{roleReview}:{})}});
  await openJob(state.id);
 });
 const command=kind=>action(async()=>{await companionRequest("/jobs/"+job.id+"/"+kind,{...auth,body:{}});await openJob(job.id);});
 const exportDraft=format=>{
  const data=format==="json"?JSON.stringify(report,null,2):format==="docx"?makeDocx(report.text,report.identity.experiment):report.text;
  const mime=format==="json"?jsonMime:format==="docx"?"application/vnd.openxmlformats-officedocument.wordprocessingml.document":"text/markdown;charset=utf-8";
  downloadFile("imas-isap-"+report.identity.experiment+"-"+report.reportSha256.slice(0,12)+"."+format,data,mime);
 };
 return <div className="panel-body ai-body">
  {peerReview?<p className="ai-note">Аналитик · Gemma 4 E4B　 Рецензент · Nemotron 3.5 Bolt E4B</p>:null}
  {cloud?<label className="ai-group"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
    Разрешаю отправить утверждённые открытые данные в {model.connectionId+" (возможна оплата)"} в пределах {settings.maxCalls} вызовов.</label>:null}
  <div className="ai-row">
   <button type="button" disabled={!Number.isInteger(maxBytes)||maxBytes<4096||maxBytes>61440||!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>4096||busy||!canConnect||running||!(file||sourceIdentity)||!model||cloud&&!consent} onClick={start}>Запустить общий ISAP-анализ</button>
   <button type="button" disabled={busy||!canConnect} onClick={()=>action(async()=>{
    const data=await companionRequest("/jobs",auth);setList(data.jobs.filter(job=>job.experiment===experiment));
   })}>Открыть локальные задания</button>
   <button type="button" disabled={busy||running||!(file||sourceIdentity)} onClick={()=>action(async()=>{
    const bundle=await sourceBundle();
    downloadFile("imas-isap-source-"+experiment+".json",JSON.stringify({schemaVersion:"imas-isap-source-v1",...bundle}),jsonMime);
   })}>Скачать источник для локального анализа</button>
  </div>
  <label className="ai-field">Импорт заключения ISAP <input type="file" accept=".json,application/json" onChange={event=>{
   const input=event.target.files?.[0];
   if(input)void action(async()=>{
    const imported=await checkReport(JSON.parse(await input.text()));
    if(imported.identity.experiment!==experiment)throw Error("Заключение относится к другому эксперименту.");
    setJob(null);setReport(imported);
   });
  }}/></label>
  {list.length?<ul>{list.map(item=><li key={item.id}><button type="button" disabled={busy} onClick={()=>action(()=>openJob(item.id))}>{item.runId} · {item.completed}/{item.planned} · {states[item.state]}</button></li>)}</ul>:null}
  {job?<><p role="status">{states[job.state]} · {job.completed}/{job.planned}{job.stage?" · "+job.stage:""}</p>
   {job.error?<p role="alert" className="ai-error">{errors[job.error]??job.error}</p>:null}
   <div className="ai-row">
    {job.state==="running"?<button type="button" disabled={busy} onClick={()=>command("pause")}>Пауза</button>:null}
    {["paused","failed"].includes(job.state)?<button type="button" disabled={busy} onClick={()=>command("resume")}>Продолжить</button>:null}
    {["paused","failed","running","pausing"].includes(job.state)?<button type="button" disabled={busy} onClick={()=>command("cancel")}>Отменить задание</button>:null}
   </div></>:null}
  {error?<p role="alert" className="ai-error">{error}</p>:null}
  {report?<details open><summary>Научный черновик ISAP</summary>
   <p>Проверены структура ответа и ссылки на доказательства. Требуется экспертная проверка выводов.</p>
   {report.peerReview?<p className="ai-note">Аналитик · {report.peerReview.analyst}　 Рецензент · {report.peerReview.reviewer}. Оценки по каждому тезису приведены в разделе 6.</p>:null}
   {Array.isArray(report.semanticReview?.checks)&&Array.isArray(report.semanticReview?.issues)?<details>
    <summary>Сверка данных E1 · пройдено {report.semanticReview.checks.filter(c=>c.passed).length} из {report.semanticReview.checks.length} · исключено утверждений {report.semanticReview.excluded} из {report.semanticReview.inspected}</summary>
    <p>Проверки охватывают численные ссылки и отдельные противоречия. Исходные ответы модели сохранены в JSON.</p>
    <ul>{report.semanticReview.checks.map(c=><li key={c.id}>{c.passed?"Согласовано":"Расхождение"} · {c.refs.join(", ")}</li>)}</ul>
    <ol>{report.semanticReview.issues.map((i,n)=><li key={n}>{i.blockId} · {i.field} — {i.reason}</li>)}</ol>
   </details>:null}
   <div className="ai-row">{["json","md","docx"].map(format=><button type="button" key={format} onClick={()=>exportDraft(format)}>Скачать {format.toUpperCase()}</button>)}</div>
   {report.acceptedUsage?<p>Токены принятых ответов по всем этапам, включая восстановленные. Вход — {report.acceptedUsage.inputTokens??"нет данных"}, выход — {report.acceptedUsage.outputTokens??"нет данных"}. Отклонённые попытки не учтены.</p>:null}
   <ReportDocument text={report.text}/>
   {report.reconciliation?<pre>{JSON.stringify(report.reconciliation,null,2)}</pre>:null}
  </details>:null}
 </div>;
}

import React,{createContext,useContext,useEffect,useId,useRef,useState} from "react";
import {aiRequest,eligibleLocal,eligibleProxy,operatorOrigin,snapshotSource} from "./client.mjs";
import {verifyArchiveRecord,saveArchive,listArchive,deleteArchive,compareArchives} from "./reportArchive.mjs";
import {downloadFile,downloadReport} from "./reportExport.mjs";
import ReportDocument from "./ReportDocument.jsx";
import {compactE1Result} from "../../../ai-gateway/analysis/e1Sections.mjs";
import {compactE2Stability} from "../../../ai-gateway/analysis/e2Stability.mjs";
import {IsapSettings,IsapWorkspace} from "./isapWorkspace.jsx";
import "./aiWorkspace.css";
const AIContext=createContext(null);
const useAI=()=>useContext(AIContext);
const providerNames={openrouter:"OpenRouter",ollama:"Ollama",openwebui:"Open WebUI"};
const errorText={PROXY_PUBLIC_ANALYSIS_DISABLED:"На сервере не разрешён облачный анализ PUBLIC.",PROXY_SOURCE_NOT_APPROVED:"Хеш источника отсутствует в серверном списке разрешённых к облачной передаче.",EXTERNAL_CONSENT_REQUIRED:"Необходимо явное согласие на облачную обработку.",LOCAL_ATTESTATION_CONFLICT:"Ollama Proxy включён: LOCAL_ONLY недоступен. Для локального режима отключите Proxy.",PROVIDER_PAYMENT_REQUIRED:"Ollama требует оплаты или кредитов.",PROVIDER_FORBIDDEN:"Провайдер запретил доступ.",CATALOG_RATE_LIMIT:"Повторите обновление каталога не ранее чем через 5 секунд.",PROVIDER_NETWORK_FAILED:"Не удалось подключиться к API провайдера.",PROVIDER_AUTH_FAILED:"API-ключ провайдера отклонён.",BAD_PROVIDER_SECRET:"На сервере отсутствует или некорректен API-ключ провайдера.",NETWORK_POLICY_DENIED:"Адрес или HTTP не разрешён серверной политикой.",PROVIDER_NOT_AVAILABLE:"Маршрут API провайдера не найден.",LOCAL_ORIGIN_REQUIRED:"Доступно только с локального сервера 127.0.0.1.",LOCAL_RUNTIME_REQUIRED:"AI Gateway недоступен по этому адресу. Откройте локальный адрес, который выводит start_gui.bat или npm run dev.",LOCAL_ANALYSIS_DISABLED:"Локальный анализ отключён администратором.",UNAUTHORIZED:"Неверный или отсутствующий токен оператора.",DATA_POLICY_DENIED:"Модель, транспорт или класс данных не допущены серверной политикой.",QUOTA_DENIED:"Исчерпана серверная квота.",CONTEXT_BUDGET_EXCEEDED:"Выбранный контекст слишком велик. Уменьшите число групп.",PACKET_HASH_MISMATCH:"Источник изменился. Подготовьте новый пакет.",INCOMPLETE_SOURCE:"Расчётная серия не завершена.",SOURCE_AUDIT_FAILED:"Исходный результат не прошёл внутренний аудит.",UNSUPPORTED_E1_RESULT:"Этот режим E1 пока не адаптирован.",UNSUPPORTED_E2_RESULT:"Этот формат E2 пока не адаптирован.",OPERATOR_BUSY:"Локальный аналитический контур занят.",PAYLOAD_TOO_LARGE:"Размер источника превышает 16 МиБ.",ARCHIVE_FULL:"Достигнут предел 100 записей. Экспортируйте и удалите ненужные записи.",ARCHIVE_HASH_MISMATCH:"Контрольная сумма записи не совпадает.",INCOMPARABLE_REPORTS:"Сопоставимы только анализы одного пакета и одного контекста.",TIMEOUT:"Истекло время выполнения запроса.",OUTPUT_TRUNCATED:"Модель исчерпала бюджет вывода.",SEMANTIC_INTERPRETATION_INVALID:"Интерпретация модели не прошла проверку.",REPORT_SCHEMA_INVALID:"Модель нарушила формат научного доклада.",REPORT_JSON_INVALID:"Модель вернула ответ в неверном формате.",REPORT_FORMAT_FAILED:"Модель дважды вернула ответ в неверном формате. Выберите другую модель или увеличьте лимит токенов ответа.",THINKING_ONLY:"Модель не вернула итоговый ответ."};
const message=e=>e?.name==="AbortError"?"Запрос отменён":e?.message==="ANALYSIS_SECTION_EMPTY"?"Для выбранного такта или интервала данных для анализа нет.":errorText[e?.message]??(/^[A-Z_]{1,80}$/.test(e?.message??"")?e.message:"Операция не выполнена.");
const connections={
 "ollama-local":"Ollama", "ollama-cloud":"Ollama Cloud", "openrouter-default":"OpenRouter", "openwebui-local":"Open WebUI"
};
const direct=m=>m?.executionLocation==="cloud"&&m.eligible&&
 (m.connectionId==="ollama-cloud"||m.connectionId==="openrouter-default"&&m.freeVerified);
const remote=m=>eligibleProxy(m)||direct(m);
const approved=(m,status,packet)=>direct(m)?packet?.publicApproved:status?.proxyPublicEnabled&&packet?.proxyPublicApproved;
const key=m=>m.connectionId+"|"+m.modelId;
const pct=v=>Number.isFinite(v)?(100*v).toFixed(1)+"%":"—";
const val=v=>v===null||v===undefined?"—":typeof v==="object"?JSON.stringify(v):String(v);
function currentSource({experiment,value,runId,raw=false}){
 const result=raw?value:experiment==="E1"?compactE1Result(value):experiment==="E2"?
  value?.mode==="dynamics"?{...value,analysisView:"dynamics_summary"}:compactE2Stability(value):value;
 return snapshotSource(experiment,result,runId);
}

async function preparePacket(source,{local,token,trustedLocalSession,signal}){
 if(!local){
  const [{buildExperimentPacket},{evidenceGroups}]=await Promise.all([
   import("../../../ai-gateway/analysis/packet.mjs"),
   import("../../../ai-gateway/analysis/narrative.mjs"),
  ]);
  signal.throwIfAborted();
  const packet=await buildExperimentPacket(source);
  return {...packet,packet,factCount:packet.facts.length,groups:evidenceGroups(packet)};
 }
 const packet=await aiRequest("/api/ai/local/prepare",{token,trustedLocalSession,body:{source},signal});
 if(packet.experiment!==source.experiment||packet.runId!==source.runId||!Array.isArray(packet.groups)||!packet.groups.length||!packet.packetSha256)throw Error("BAD_API_RESPONSE");
 return packet;
}

async function requestAnalysis({source,packet,groupIds,model,token,trustedLocalSession,maxBytes,maxOutputTokens,externalConsent,signal}){
 const record=await aiRequest("/api/ai/local/analyze",{token,trustedLocalSession,signal,body:{
  source,packetSha256:packet.packetSha256,groupIds,connectionId:model.connectionId,modelId:model.modelId,
  maxBytes,maxOutputTokens,...(externalConsent?{externalConsent:true}:{})
 }});
 await verifyArchiveRecord(record);
 if(record.report.packetSha256!==packet.packetSha256||record.modelId!==model.modelId||
    record.connectionId!==model.connectionId||record.runId!==source.runId)throw Error("BAD_API_RESPONSE");
 return record;
}

function downloadPacket(prepared){
 downloadFile("imas-evidence-"+prepared.experiment+"-"+prepared.packetSha256.slice(0,12)+".json",
  JSON.stringify(prepared.packet,null,2),"application/json;charset=utf-8");
}

export function AIProvider({children}){
 const [token,setToken]=useState(""),[status,setStatus]=useState(null),[providers,setProviders]=useState([]),[models,setModels]=useState([]),[selection,setSelection]=useState(""),[standardBytes,setStandardBytes]=useState(48000),[maxOutputTokens,setMaxOutputTokens]=useState(4096),[dialog,setDialog]=useState(null);
 const [sourceFile,setSourceFile]=useState(null);
 const [isap,setIsap]=useState({enabled:false,session:null,models:[],selected:"",maxCalls:84,roleFile:null});
 const [jobBytes,setJobBytes]=useState(24000);
 const [maxBytes,setMaxBytes]=isap.enabled?[jobBytes,setJobBytes]:[standardBytes,setStandardBytes];
 const [connection,setConnection]=useState("ollama-local");
 const [ports,setPorts]=useState({"ollama-local":"11434","openwebui-local":"3000"});
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const requestRef=useRef(null);
 const invalidate=()=>{setProviders([]);setModels([]);setSelection("");setError("");};
 const changeToken=value=>{invalidate();setToken(value);};
 const refresh=async(input)=>{
  if(requestRef.current)return;
  const controller=new AbortController();
  requestRef.current=controller;setBusy(true);invalidate();
  try{
   const next=await aiRequest("/api/ai/local/status",{signal:controller.signal});
   if(next?.runtime!=="local"||next?.policy!=="LOCAL_ONLY")throw Error("LOCAL_RUNTIME_REQUIRED");
   setStatus(next);
   if(!next.enabled)throw Error("LOCAL_ANALYSIS_DISABLED");
   const diagnostic=connection==="ollama-proxy"&&!input.reset;
   const catalog=await aiRequest(diagnostic?"/api/ai/local/catalog":"/api/ai/local/connection",
    {body:diagnostic?{}:input,token,trustedLocalSession:next.trustedLocalSession,signal:controller.signal});
   if(input.reset){
    setToken("");setSourceFile(null);setStatus(null);setConnection("ollama-local");
    setPorts({"ollama-local":"11434","openwebui-local":"3000"});
    setIsap(old=>({...old,session:null,roleFile:null,selected:"",models:[]}));return;
   }
   if(!Array.isArray(catalog.providers)||!Array.isArray(catalog.models))throw Error("BAD_API_RESPONSE");
   const provider=catalog.providers.find(p=>p.connectionId===connection);
   if(provider?.status==="error")throw Error(provider.code||"DISCOVERY_UNAVAILABLE");
   setProviders(provider?[provider]:catalog.providers);
   setModels(catalog.models.filter(m=>m.connectionId===connection&&m.availability!=="not_listed"));
   if(input.permitModel)setSelection(connection+"|"+input.permitModel);
  }catch(e){
   if(!controller.signal.aborted)setError(({BAD_PROVIDER_SECRET:"Введите действующий API-токен выбранного сервиса.",UNAUTHORIZED:"Введите токен оператора локального стенда.",DISCOVERY_UNAVAILABLE:"Сервер не ответил. Проверьте подключение и порт.",BAD_REQUEST:"Проверьте параметры подключения."})[e.message]||message(e));
  }finally{
   if(requestRef.current===controller){requestRef.current=null;setBusy(false);}
  }
 };
 useEffect(()=>()=>requestRef.current?.abort(),[]);
 const model=models.find(m=>key(m)===selection)??null;
 const settings=operatorOrigin()?{...isap,models,selected:eligibleLocal(model)||direct(model)?selection:""}:isap;
 return <AIContext.Provider value={{token,changeToken,connection,setConnection,ports,setPorts,invalidate,status,providers,models,model,selection,setSelection,maxBytes,setMaxBytes,maxOutputTokens,setMaxOutputTokens,sourceFile,setSourceFile,refresh,busy,error,isap:settings,setIsap,openSettings:()=>setDialog("settings")}}>
  {children}
  {dialog?<AISettingsDialog initialTab={dialog} onClose={()=>setDialog(null)}/>:null}
 </AIContext.Provider>;
}
export function AISettingsButton(){
 const ai=useAI();return ai?<button type="button" onClick={ai.openSettings} className="ai-settings-trigger" title="Настройки интеллектуального анализа" aria-label="Настройки интеллектуального анализа" data-testid="ai-settings-button">AI · Настройки</button>:null;
}
function AISettingsDialog({initialTab,onClose}){
 const ref=useRef(null),[tab,setTab]=useState(initialTab),ai=useAI(),local=Boolean(operatorOrigin());
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
 return <dialog ref={ref} className="ai-dialog" aria-label="AI Gateway" onCancel={e=>{e.preventDefault();onClose();}}>
  <header className="ai-row"><h2>AI Gateway</h2><button type="button" onClick={onClose}>Закрыть</button></header>
  <div className="ai-row ai-tabs"><button type="button" aria-pressed={tab==="settings"} onClick={()=>setTab("settings")}>Настройки</button><button type="button" aria-pressed={tab==="archive"} onClick={()=>setTab("archive")}>Архив заключений</button></div>
  {tab==="archive"?<ArchiveView/>:<>
   {local?<ProviderSettings/>:<><p className="ai-note">Для настройки провайдера откройте локальный стенд. Здесь доступны сопряжение и обмен файлами.</p>
    <IsapSettings token={ai.token} settings={ai.isap} setSettings={ai.setIsap}/>
    <AnalysisLimits ai={ai}/></>}
   <details className="ai-extra" open={Boolean(ai.sourceFile)}><summary>Источник данных · {ai.sourceFile?.name||"текущий эксперимент"}</summary>
   <label className="ai-field">Источник для общего анализа или пакета (JSON)<input key={ai.sourceFile?"with-file":"no-file"} aria-label="Исходный JSON AI" type="file" accept=".json,application/json" onChange={e=>ai.setSourceFile(e.target.files?.[0]??null)}/></label>
   {ai.sourceFile?<div className="ai-row"><span>{ai.sourceFile.name}</span><button type="button" onClick={()=>ai.setSourceFile(null)}>Использовать текущий результат</button></div>:null}
   </details>
  </>}
 </dialog>;
}
function AnalysisLimits({ai}){
 const min=ai.isap.enabled?4096:1024;
 const valid=Number.isInteger(ai.maxBytes)&&ai.maxBytes>=min&&ai.maxBytes<=61440&&
  Number.isInteger(ai.maxOutputTokens)&&ai.maxOutputTokens>=1&&ai.maxOutputTokens<=4096;
 const windowSize=ai.model?.contextWindow;
 return <div>
  <div className="ai-limit-fields">
   <label className="ai-field">Бюджет контекста, байт
    <input aria-label="Бюджет контекста AI" type="number" min={min} max={61440} value={ai.maxBytes||""} onChange={e=>ai.setMaxBytes(Number(e.target.value))}/>
   </label>
   <label className="ai-field">Максимум токенов ответа
    <input aria-label="Максимум токенов AI" type="number" min={1} max={4096} value={ai.maxOutputTokens||""} onChange={e=>ai.setMaxOutputTokens(Number(e.target.value))}/>
   </label>
  </div>
  {!valid?<p role="alert" className="ai-error">Допустимо от {min} до 61 440 байт и от 1 до 4 096 токенов. Укажите целые числа.</p>:null}
  <p className="ai-note">Для развёрнутого анализа рекомендуем {ai.isap.enabled?"24 000 байт на блок":"48 000 байт на запрос"} и до 4 096 токенов ответа. Окно модели должно вместить запрос и ответ. При неполном охвате используйте ISAP.</p>
  {ai.model?<p className="ai-note">Окно модели · {windowSize?windowSize.toLocaleString("ru-RU")+" токенов":"не указано провайдером"}. Точное число входных токенов зависит от токенизатора.</p>:null}
  {windowSize&&windowSize<=ai.maxOutputTokens?<p role="alert" className="ai-error">Уменьшите лимит ответа, чтобы оставить место для запроса.</p>:null}
 </div>;
}

function ProviderSettings(){
 const ai=useAI(),id=ai.connection,port=ai.ports[id];
 const [secret,setSecret]=useState(""),[attest,setAttest]=useState(false);
 const checked=ai.providers.length>0;
 const allowed=m=>eligibleLocal(m)||direct(m)||eligibleProxy(m)&&ai.status?.proxyPublicEnabled;
 const canPermit=ai.providers[0]?.sessionChoice;
 const change=()=>{ai.invalidate();setSecret("");setAttest(false);};
 const check=async(permitModel)=>{
  await ai.refresh({connectionId:id,permitModel,...(port!==undefined?{port:Number(port),attest}:{}),...(secret?{apiKey:secret}:{})});
  setSecret("");
 };
 return <div className="ai-setup">
  <fieldset disabled={ai.busy}><legend>01　Сервис LLM</legend>
   <div className="ai-providers">{Object.entries(ai.status?.proxyPublicEnabled?{...connections,"ollama-proxy":"Ollama Proxy"}:connections).map(([value,label])=>
    <label key={value}><input type="radio" name="ai-provider" checked={id===value} onChange={()=>{change();ai.setConnection(value);if(value==="ollama-proxy")ai.setIsap(old=>({...old,enabled:false}));}}/>{label}</label>)}</div>
   <div className="ai-limit-fields">
    {port!==undefined?<label className="ai-field">Порт {id==="ollama-local"?"http":"https"}://127.0.0.1
     <input aria-label="Порт сервера" type="number" min="1" max="65535" value={port} onChange={e=>{change();ai.setPorts({...ai.ports,[id]:e.target.value});}}/>
    </label>:null}
    {id!=="ollama-local"&&id!=="ollama-proxy"?<label className="ai-field">API-токен · {connections[id]}
     <input type="password" autoComplete="off" maxLength={512} value={secret} placeholder="Оставьте пустым для серверного ключа" onChange={e=>{ai.invalidate();setSecret(e.target.value);}}/>
    </label>:null}
   </div>
   {port!==undefined?<label className="ai-group"><input type="checkbox" checked={attest} onChange={e=>{if(!canPermit||allowed(ai.model))ai.invalidate();setAttest(e.target.checked);}}/>Подтверждаю, что сервер выполняет модель локально и не передаёт данные вовне.{id==="openwebui-local"?" Внешние подключения, инструменты, фильтры, каналы и RAG отключены.":""}</label>:
     id==="ollama-proxy"?<p className="ai-note">Параметры прокси заданы на сервере. Доступен стандартный анализ утверждённых открытых данных.</p>:<p className="ai-note">{id==="openrouter-default"?"Доступны модели с подтверждённой нулевой ценой.":"Вызовы Ollama Cloud могут быть платными."} Передача данных требует согласия и допуска SHA-256 в AI_GATEWAY_COMPANION_PUBLIC_SHA256.</p>}
   {!ai.status?.trustedLocalSession?<label className="ai-field">Токен оператора · оставьте пустым для доверенной сессии
    <input aria-label="Токен оператора AI" type="password" autoComplete="off" maxLength={512} value={ai.token} onChange={e=>ai.changeToken(e.target.value)}/>
   </label>:<p className="ai-note">Доверенная локальная сессия активна. Токен оператора не требуется.</p>}
   <div className="ai-row"><button type="button" className="ai-connect" disabled={port!==undefined&&(!Number.isInteger(+port)||+port<1||+port>65535)} onClick={()=>check()}>{ai.busy?"Проверка…":"Проверить сервер и обновить модели"}</button>
    <button type="button" onClick={()=>{change();ai.refresh({reset:true});}}>Очистить сеанс</button></div>
   {ai.error?<p role="alert" className="ai-error">{ai.error}</p>:null}
   {checked?<p role="status" className="ai-note">Сервер доступен · Моделей в каталоге {ai.models.length} · Допущено {ai.models.filter(allowed).length}</p>:null}
   {checked&&ai.models.some(m=>!allowed(m))?<p className="ai-note">{canPermit?"Укажите модель и подтвердите её использование на сеанс.":"Модели без допуска недоступны. Проверьте список разрешённых моделей и параметры исполнения."}</p>:null}
   {id!=="ollama-local"&&id!=="ollama-proxy"?<small>Введённый ключ остаётся в памяти локального сервера до очистки сеанса или перезапуска.</small>:null}
  </fieldset>
  <fieldset disabled={ai.busy}><legend>02　Модель и лимиты</legend>
   <label className="ai-field">Модель для анализа
    <select aria-label="Модель AI" disabled={!checked} value={ai.selection} onChange={e=>ai.setSelection(e.target.value)}>
     <option value="">{checked?"Выберите модель":"Сначала проверьте сервер"}</option>
     {ai.models.map(m=><option key={key(m)} value={key(m)} disabled={!allowed(m)&&!canPermit}>{m.modelId}{allowed(m)?"":canPermit?" · требуется подтверждение":" · нет допуска"}</option>)}
    </select>
   </label>
   {canPermit&&ai.model&&!allowed(ai.model)?<div>
    <p className="ai-note">Серверный список пуст. Выбор разрешает только эту модель до очистки сеанса. {port!==undefined?"Подтвердите локальное исполнение выше.":""}</p>
    <button type="button" disabled={port!==undefined&&!attest} onClick={()=>check(ai.model.modelId)}>Разрешить выбранную модель на сеанс</button>
   </div>:null}
   <AnalysisLimits ai={ai}/>
  </fieldset>
  <fieldset disabled={ai.busy}><legend>03　Режим анализа</legend>
   <div className="ai-providers">{[false,true].map(enabled=><label key={String(enabled)}>
    <input type="radio" name="ai-mode" disabled={enabled&&id==="ollama-proxy"} checked={ai.isap.enabled===enabled} onChange={()=>ai.setIsap(old=>({...old,enabled}))}/>
    {enabled?"Долговременный · ISAP":"Стандартный"}
   </label>)}</div>
   <p className="ai-note">{ai.isap.enabled?"Поэтапный разбор всего эксперимента с сохранением прогресса. Лимиты применяются к каждому вызову.":"Анализ выбранных групп данных текущего эксперимента."}</p>
   {ai.isap.enabled?<IsapSettings token={ai.token} settings={ai.isap} setSettings={ai.setIsap}/>:null}
  </fieldset>
 </div>;
}

function EvidenceTable({facts}){
 const [query,setQuery]=useState(""),[page,setPage]=useState(0);
 const filtered=facts.filter(f=>(f.id+" "+f.metric+" "+JSON.stringify(f.scope)).toLowerCase().includes(query.toLowerCase())),pages=Math.max(1,Math.ceil(filtered.length/25)),index=Math.min(page,pages-1);
 return <><label className="ai-field">Фильтр доказательств<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} placeholder="F00001, метрика, сценарий"/></label>
 <div className="r27-table-scroll ai-evidence-table"><table className="r27-table"><thead><tr><th>ID / метрика</th><th>Значение / интервал</th><th>Тип / единица</th><th>Область и источник</th></tr></thead><tbody>{filtered.slice(index*25,(index+1)*25).map(f=><tr key={f.id}><td>{f.id}<br/>{f.metric}</td><td>{val(f.value)}{f.lower!==null||f.upper!==null?<div>[{val(f.lower)}; {val(f.upper)}]</div>:null}</td><td>{f.kind}<br/>{f.unit}<br/>α: {val(f.alpha)}</td><td><details><summary>{f.scope?.group??"Область"} / {val(f.scope?.method)}</summary><pre>{JSON.stringify(f.scope,null,2)}</pre><div>{f.denominator}</div>{f.sources.map((s,i)=><div key={i}>{s}</div>)}{f.assumptions.map((s,i)=><div key={i}>{s}</div>)}</details></td></tr>)}</tbody></table></div>
 <div className="ai-row"><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Предыдущие</button><span>{filtered.length} фактов · {index+1}/{pages}</span><button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Следующие</button></div></>;
}
function ReportView({record,save=false,onSaved}){
 const [error,setError]=useState(""),[saved,setSaved]=useState(false),[pending,setPending]=useState(false),r=record.report,c=r.coverage;
 const action=async fn=>{setError("");setPending(true);try{await fn();}catch(e){setError(message(e));}finally{setPending(false);}};
 return <div className="ai-report" data-testid="ai-report">
  <h3>Научно-технический доклад · {record.experiment}</h3>
  <p>{providerNames[record.providerId]??record.providerId} / {record.modelId} · {record.connectionId} · {record.dataClass} · {record.createdAt} · {r.status}</p>
  <div className="ai-grid"><div className="ai-tile"><strong>{c.selectedFacts}/{c.packetFacts}</strong><span>Охват реестра: {pct(c.scopeCoverage)}</span><progress aria-label="Охват реестра" value={c.scopeCoverage} max={1}/></div><div className="ai-tile"><strong>{c.renderedFacts}/{c.selectedFacts}</strong><span>Представление выбранных фактов: {pct(c.selectedEvidenceCoverage)}</span><progress aria-label="Полнота выбранных фактов" value={c.selectedEvidenceCoverage} max={1}/></div><div className="ai-tile"><strong>{c.mandatorySupplemented}</strong><span>Обязательных фактов дополнено после ответа модели</span></div></div>
  <p className="ai-note">Вне выбранной области: {c.omittedFacts} фактов. Разделов исходной базы без прямых ссылок: {c.unadaptedSourceSections?.length??0}. Полнота исходной научной базы, научная и эксплуатационная приёмка не установлены.</p>
  <div className="ai-row">{["json","md","docx"].map(format=><button type="button" key={format} disabled={pending} onClick={()=>action(()=>downloadReport(record,format))}>Экспорт {format==="md"?"Markdown":format.toUpperCase()}</button>)}{save?<button type="button" disabled={saved||pending} onClick={()=>action(async()=>{await saveArchive(record);setSaved(true);onSaved?.();})}>{saved?"Сохранено в архиве":"Сохранить в архив"}</button>:null}</div>
  {error?<p role="alert" className="ai-error">{error}</p>:null}
  <details open><summary>Текст заключения</summary><ReportDocument text={r.text}/></details>
  <details><summary>Доказательная база ({r.facts.length})</summary><EvidenceTable facts={r.facts}/></details>
  <details><summary>Паспорт и контрольные суммы</summary><pre>{JSON.stringify({runId:record.runId,sourceCommit:record.sourceCommit,sourceSha256:r.sourceSha256,packetSha256:r.packetSha256,contextSha256:r.contextSha256,recordSha256:record.recordSha256,groupIds:record.groupIds,contextBytes:record.contextBytes,maxOutputTokens:record.maxOutputTokens,elapsedMs:record.elapsedMs,usage:record.usage},null,2)}</pre></details>
 </div>;
}
function ArchiveView(){
 const [records,setRecords]=useState([]),[invalid,setInvalid]=useState([]),[selected,setSelected]=useState(""),[peer,setPeer]=useState(""),[error,setError]=useState(""),[loaded,setLoaded]=useState(false);
 const refresh=async()=>{setError("");try{const r=await listArchive();setRecords(r.records);setInvalid(r.invalidIds);setLoaded(true);}catch(e){setError(message(e));}};
 const current=records.find(r=>r.id===selected),others=current?records.filter(r=>r.id!==current.id&&r.report.packetSha256===current.report.packetSha256&&r.report.contextSha256===current.report.contextSha256):[],other=others.find(r=>r.id===peer);
 const comparison=current&&other?compareArchives(current,other):null;
 return <><p className="ai-note">Архив IndexedDB хранится в данном профиле браузера и origin. Записи не синхронизируются, не зашифрованы приложением и не являются подлинной подписью источника. Экспортируйте необходимые заключения.</p><button type="button" onClick={refresh}>Загрузить локальный архив</button>{loaded?<p role="status">Проверенных записей: {records.length}; повреждённых: {invalid.length}</p>:null}
 {error?<p role="alert" className="ai-error">{error}</p>:null}
 {invalid.map((id,i)=><div key={i} className="ai-row"><span>Запись отклонена по целостности: {id}</span><button type="button" onClick={async()=>{try{await deleteArchive(id);await refresh();}catch(e){setError(message(e));}}}>Удалить повреждённую запись</button></div>)}
 {records.length?<label className="ai-field">Заключение<select aria-label="Запись архива AI" value={selected} onChange={e=>{setSelected(e.target.value);setPeer("");}}><option value="">Выберите запись</option>{records.map(r=><option key={r.id} value={r.id}>{r.experiment} / {r.runId} / {r.modelId} / {r.createdAt}</option>)}</select></label>:null}
 {current?<><button type="button" onClick={async()=>{if(!window.confirm("Удалить выбранное заключение из локального архива?"))return;try{await deleteArchive(current.id);setSelected("");setPeer("");await refresh();}catch(e){setError(message(e));}}}>Удалить выбранную запись</button><label className="ai-field">Повторный анализ того же пакета и контекста<select value={peer} onChange={e=>setPeer(e.target.value)}><option value="">Не сравнивать</option>{others.map(r=><option key={r.id} value={r.id}>{r.modelId} / {r.createdAt}</option>)}</select></label>
 {comparison?<div className="ai-tile"><strong>Совпадение выделенных фактов: {pct(comparison.jaccard)}</strong><span>Общих {comparison.common.length}; только первый {comparison.onlyA.length}; только второй {comparison.onlyB.length}.</span><span>Время, мс: {comparison.elapsedA} / {comparison.elapsedB}. Это согласованность выбора, не оценка точности моделей.</span><details><summary>Различия и ресурсы</summary><pre>{JSON.stringify(comparison,null,2)}</pre></details></div>:null}
 <ReportView key={current.id} record={current}/></>:null}</>;
}
export function AIAnalysisPanel({experiment,result,sourceFactory,sourceIdentity=result,running=false,title}){
 const ai=useAI(),[open,setOpen]=useState(false),bodyId=useId();
 if(!ai)return null;
 return <section className="panel ai-analysis-panel ai-summary-panel" data-testid="ai-analysis-panel"><header className="panel-header"><div><h2>Итоговый интеллектуальный анализ</h2>{title?<p>{title}</p>:null}</div><button type="button" aria-expanded={open} aria-controls={open?bodyId:undefined} onClick={()=>setOpen(x=>!x)}>{open?"Свернуть AI-анализ":"Открыть AI-анализ"}</button></header>
 {open?<div id={bodyId}>{ai.isap.enabled?
  <IsapWorkspace experiment={experiment} result={result} sourceFactory={sourceFactory} sourceIdentity={sourceIdentity}
   file={ai.sourceFile} running={running} settings={ai.isap} token={ai.token} maxBytes={ai.maxBytes} maxOutputTokens={ai.maxOutputTokens}/>:
  <AnalysisBody experiment={experiment} result={result} sourceFactory={sourceFactory} sourceIdentity={sourceIdentity} running={running}/>}</div>:null}</section>;
}
function AnalysisBody({experiment,result,sourceFactory,sourceIdentity,running=false}){
 const ai=useAI(),local=Boolean(operatorOrigin()),file=ai.sourceFile,[runId]=useState(()=>experiment+"-"+crypto.randomUUID()),[snapshot,setSnapshot]=useState(null),[prepared,setPrepared]=useState(null),[groups,setGroups]=useState([]),[query,setQuery]=useState(""),[page,setPage]=useState(0),[record,setRecord]=useState(null),[stage,setStage]=useState(""),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false);
 const pending=useRef(null);
 const invalidate=()=>{pending.current?.abort();pending.current=null;setStage("");setSnapshot(null);setPrepared(null);setGroups([]);setRecord(null);setConfirmed(false);setError("");};
 useEffect(()=>{invalidate();return()=>pending.current?.abort();},[sourceIdentity,running,experiment,ai.token,file]);
 useEffect(()=>{pending.current?.abort();pending.current=null;setStage("");setConfirmed(false);setRecord(null);},[ai.selection,ai.maxBytes,ai.maxOutputTokens]);
 const ready=local&&ai.status?.enabled&&(ai.token.length>=32||ai.status.trustedLocalSession===true);
 const run=async(name,fn)=>{
  if(pending.current)return;
  const controller=new AbortController();pending.current=controller;setStage(name);setError("");
  try{await fn(controller.signal);}catch(e){if(!controller.signal.aborted)setError(message(e));}
  finally{if(pending.current===controller){pending.current=null;setStage("");}}
 };
 const prepare=()=>{setRecord(null);setPrepared(null);setSnapshot(null);setGroups([]);setConfirmed(false);
  return run("Подготовка доказательств",async signal=>{
   if(file&&file.size>16*1024*1024-4096)throw Error("PAYLOAD_TOO_LARGE");
   const value=file?JSON.parse((await file.text()).replace(/^\uFEFF/,"")):sourceFactory?sourceFactory():result;
   if(signal.aborted)return;
   const source=currentSource({experiment,value,runId,raw:!!file||remote(ai.model)});
   const p=await preparePacket(source,{local,token:ai.token,trustedLocalSession:ai.status?.trustedLocalSession===true,signal});
   if(signal.aborted)return;
   setSnapshot(source);setPrepared(p);setGroups(p.groups.map(g=>g.id));setQuery("");setPage(0);
  });
 };
 const analyze=()=>{setRecord(null);return run(remote(ai.model)?"Выполняется облачный анализ":"Выполняется локальный анализ",async signal=>{
  const r=await requestAnalysis({source:snapshot,packet:prepared,groupIds:groups,model:ai.model,
   token:ai.token,trustedLocalSession:ai.status?.trustedLocalSession===true,maxBytes:ai.maxBytes,
   maxOutputTokens:ai.maxOutputTokens,externalConsent:remote(ai.model)&&confirmed,signal});
  if(!signal.aborted)setRecord(r);
 });};
 const canPrepare=(!local||ready)&&!stage&&!running&&(file||sourceIdentity);
 const canAnalyze=ready&&!stage&&!running&&prepared&&snapshot&&groups.length>0&&(eligibleLocal(ai.model)||remote(ai.model)&&approved(ai.model,ai.status,prepared)===true)&&confirmed&&Number.isSafeInteger(ai.maxBytes)&&ai.maxBytes>=1024&&ai.maxBytes<=61440&&Number.isSafeInteger(ai.maxOutputTokens)&&ai.maxOutputTokens>=1&&ai.maxOutputTokens<=4096;
 const visible=prepared?.groups.filter(g=>(g.id+" "+JSON.stringify(g.scope)).toLowerCase().includes(query.toLowerCase()))??[],pages=Math.max(1,Math.ceil(visible.length/30)),index=Math.min(page,pages-1),chosen=new Set(groups);
 const selectedCount=prepared?.groups.filter(g=>chosen.has(g.id)).reduce((n,g)=>n+g.factIds.length,0)??0;
 return <div className="panel-body ai-body">
 {!local?<p className="ai-note">Пакет формируется в браузере. Анализ через Ollama доступен на локальном стенде.</p>:null}
 {file?<p>Источник из настроек: {file.name}</p>:running?<p>Расчёт выполняется; подготовка заблокирована.</p>:!sourceIdentity?<p>Дождитесь завершённого результата для этого раздела.</p>:<p>Доступен текущий результат поддерживаемого режима.</p>}
 <div className="ai-row"><button type="button" disabled={!canPrepare} onClick={prepare}>Подготовить доказательный пакет</button>{stage?<button type="button" onClick={()=>{pending.current?.abort();pending.current=null;setStage("");setError("Запрос отменён");}}>Отменить AI-запрос</button>:null}</div>
 {local&&!ready?<p className="ai-note">Проверьте локальный сервер в настройках AI вверху страницы.</p>:null}
 {stage?<p role="status" data-testid="ai-stage">{stage}…</p>:null}{error?<p role="alert" className="ai-error">{error}</p>:null}
 {prepared?<div data-testid="ai-prepared"><h3>Доказательный пакет</h3><div className="ai-grid"><div className="ai-tile"><strong>{prepared.factCount}</strong><span>Зарегистрировано фактов</span></div><div className="ai-tile"><strong>{prepared.groups.length}</strong><span>Экспериментальных групп</span></div><div className="ai-tile"><strong>{prepared.sourceAudit}</strong><span>Уровень проверки источника</span></div></div>
 <details><summary>Хеши и ограничения источника</summary><pre>{JSON.stringify({packetSha256:prepared.packetSha256,sourceSha256:prepared.sourceSha256,modelVersion:prepared.modelVersion,limitations:prepared.limitations,sourceInventory:prepared.sourceInventory},null,2)}</pre></details>
 {!local?<button type="button" onClick={()=>downloadPacket(prepared)}>Скачать доказательный пакет JSON</button>:<>
 <details><summary>Доказательные группы ({groups.length}/{prepared.groups.length})</summary><p>Выбрано фактов: {selectedCount}/{prepared.factCount}.</p>
 <div className="ai-row"><button type="button" disabled={!!stage} onClick={()=>{setRecord(null);setConfirmed(false);setGroups(prepared.groups.map(g=>g.id));}}>Выбрать все группы</button><button type="button" disabled={!!stage} onClick={()=>{setRecord(null);setConfirmed(false);setGroups([]);}}>Снять выбор</button></div>
 <label className="ai-field">Поиск по группам<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
 <div className="ai-group-list">{visible.slice(index*30,(index+1)*30).map(g=><label key={g.id} className="ai-group"><input type="checkbox" disabled={!!stage} checked={chosen.has(g.id)} onChange={e=>{setRecord(null);setConfirmed(false);setGroups(old=>e.target.checked?[...old,g.id]:old.filter(x=>x!==g.id));}}/><span><strong>{g.id}</strong> · {g.factIds.length} фактов · {g.mandatoryIds.length} обязательных<br/>{JSON.stringify(g.scope)}</span></label>)}</div>
 <div className="ai-row"><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Предыдущая страница</button><span>{index+1}/{pages}</span><button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Следующая страница</button></div></details>
 <p>Выбранная модель: {ai.model?.modelId??"не выбрана"}</p>{remote(ai.model)?<p className="ai-note">Удалённая обработка, возможна оплата. {approved(ai.model,ai.status,prepared)?"Источник утверждён сервером.":"Источник не утверждён: передача заблокирована. Для заведомо открытых данных оператор может добавить sourceSha256 в локальную конфигурацию и перезапустить сервер."}</p>:null}<label className="ai-group"><input type="checkbox" checked={confirmed} disabled={!!stage} onChange={e=>setConfirmed(e.target.checked)}/>{remote(ai.model)?"Разрешаю передачу выбранных открытых данных в "+(connections[ai.model.connectionId]||"Ollama Proxy")+". Возможна оплата.":"Разрешаю анализ выбранных данных указанной локальной моделью в рамках LOCAL_ONLY."}</label>
 <button type="button" className="primary-small" disabled={!canAnalyze} onClick={analyze}>Выполнить научный анализ</button></>}</div>:null}
 {record?<ReportView key={record.id} record={record} save/>:null}
 </div>;
}

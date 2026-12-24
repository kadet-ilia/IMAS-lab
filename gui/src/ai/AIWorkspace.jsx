import {BlockHelp} from "../BlockHelp.jsx";
import {catalogError,providerErrors} from "./providerErrors.mjs";
import React,{createContext,useContext,useEffect,useId,useRef,useState} from "react";
import {aiRequest,eligibleLocal,eligibleProxy,eligibleWebHttp,operatorOrigin,snapshotSource,composeZaiKey} from "./client.mjs";
import {verifyArchiveRecord,saveArchive,listArchive,deleteArchive,compareArchives} from "./reportArchive.mjs";
import {downloadFile,downloadReport} from "./reportExport.mjs";
import ReportDocument from "./ReportDocument.jsx";
import {SOURCE_MAX_BYTES,SOURCE_MAX_MIB} from "../../../ai-gateway/analysis/sourceLimits.mjs";
import {IsapSettings,IsapWorkspace} from "./isapWorkspace.jsx";
import "./aiWorkspace.css";
const AIContext=createContext(null);
const useAI=()=>useContext(AIContext);
const providerNames={openrouter:"OpenRouter",ollama:"Ollama",openwebui:"Open WebUI"};
const errorText={ANALYSIS_CALL_LIMIT:"Достигнут предел вызовов. Для длительного исследования используйте ISAP.",...providerErrors,PROVIDER_CERTIFICATE:"Не удалось проверить сертификат API.",PROXY_PUBLIC_ANALYSIS_DISABLED:"На сервере не разрешён облачный анализ PUBLIC.",PROXY_SOURCE_NOT_APPROVED:"Хеш источника отсутствует в серверном списке разрешённых к облачной передаче.",EXTERNAL_CONSENT_REQUIRED:"Необходимо явное согласие на облачную обработку.",LOCAL_ATTESTATION_CONFLICT:"Ollama Proxy включён: LOCAL_ONLY недоступен. Для локального режима отключите Proxy.",PROVIDER_PAYMENT_REQUIRED:"Сервис требует оплаты или кредитов.",PROVIDER_FORBIDDEN:"Провайдер запретил доступ.",CATALOG_RATE_LIMIT:"Повторите обновление каталога не ранее чем через 5 секунд.",PROVIDER_NETWORK_FAILED:"Не удалось подключиться к API провайдера: проверьте сеть, прокси и доступность сервиса.",PROVIDER_TLS_PROTOCOL:"Ошибка протокола TLS: проверьте, поддерживает ли сервер HTTPS на указанном порту.",OPENWEBUI_HTTP_DISABLED:"HTTP Open WebUI запрещён серверной политикой. Для HTTP требуется явное разрешение в локальном файле.",PROVIDER_DNS_FAILED:"Не удалось разрешить DNS-имя провайдера.",PROVIDER_CONNECTION_REFUSED:"Соединение отклонено: проверьте адрес, порт и запуск сервиса.",PROVIDER_CONNECTION_RESET:"Соединение с провайдером было разорвано.",PROVIDER_SOCKET_TIMEOUT:"Сетевое соединение превысило время ожидания.",PROVIDER_NETWORK_UNREACHABLE:"Сеть или узел провайдера недоступны.",BAD_PROVIDER_SECRET:"На сервере отсутствует или некорректен API-ключ провайдера.",NETWORK_POLICY_DENIED:"Адрес или HTTP не разрешён серверной политикой.",PROVIDER_NOT_AVAILABLE:"Маршрут API или каталог моделей провайдера недоступен. Для Z.AI при недоступности каталога укажите ID модели вручную и повторите проверку.",LOCAL_ORIGIN_REQUIRED:"Доступно только с локального сервера 127.0.0.1.",LOCAL_RUNTIME_REQUIRED:"AI Gateway недоступен по этому адресу. Откройте локальный адрес, который выводит start_gui.bat или npm run dev.",LOCAL_ANALYSIS_DISABLED:"Локальный анализ отключён администратором.",UNAUTHORIZED:"Неверный или отсутствующий токен оператора.",DATA_POLICY_DENIED:"Модель, транспорт или класс данных не допущены серверной политикой.",QUOTA_DENIED:"Исчерпана серверная квота.",CONTEXT_BUDGET_EXCEEDED:"Полный контекст не помещается в бюджет. Увеличьте лимит блока или используйте поэтапный анализ ISAP.",PACKET_HASH_MISMATCH:"Источник изменился. Подготовьте новый пакет.",INCOMPLETE_SOURCE:"Расчётная серия не завершена.",SOURCE_AUDIT_FAILED:"Исходный результат не прошёл внутренний аудит.",UNSUPPORTED_E1_RESULT:"Этот режим E1 пока не адаптирован.",UNSUPPORTED_E2_RESULT:"Этот формат E2 пока не адаптирован.",OPERATOR_BUSY:"Локальный аналитический контур занят.",PAYLOAD_TOO_LARGE:`Превышен допустимый размер источника (${SOURCE_MAX_MIB} МиБ) или запроса.`,SOURCE_TOO_LARGE:`Превышен предел размера (${SOURCE_MAX_MIB} МиБ), числа элементов или глубины структуры источника.`,RESPONSE_TOO_LARGE:"Превышен лимит размера ответа сервера. Выберите более узкую область анализа.",ARCHIVE_FULL:"Достигнут предел 100 записей. Экспортируйте и удалите ненужные записи.",ARCHIVE_HASH_MISMATCH:"Контрольная сумма записи не совпадает.",INCOMPARABLE_REPORTS:"Сопоставимы только анализы одного пакета и одного контекста.",TIMEOUT:"Истекло время выполнения запроса.",OUTPUT_TRUNCATED:"Модель исчерпала бюджет вывода.",SEMANTIC_INTERPRETATION_INVALID:"Интерпретация модели не прошла проверку.",REPORT_SCHEMA_INVALID:"Модель нарушила формат научного доклада.",REPORT_JSON_INVALID:"Модель вернула ответ в неверном формате.",REPORT_FORMAT_FAILED:"Модель дважды вернула ответ в неверном формате. Выберите другую модель или увеличьте лимит токенов ответа.",THINKING_ONLY:"Модель не вернула итоговый ответ."};
const message=e=>e?.name==="AbortError"?"Запрос отменён":e?.message==="ANALYSIS_SECTION_EMPTY"?"Для выбранного такта или интервала данных для анализа нет.":errorText[e?.message]??(/^[A-Z_]{1,80}$/.test(e?.message??"")?e.message:"Операция не выполнена.");
const connections={
 "ollama-proxy":"Ollama Proxy", "gemini":"Google Gemini","zai":"Z.AI","gigachat":"GigaChat", "ollama-local":"Ollama", "ollama-cloud":"Ollama Cloud", "openrouter-default":"OpenRouter", "openwebui-local":"Open WebUI"
};
const direct=m=>m?.executionLocation==="cloud"&&m.eligible&&
 (["ollama-cloud","gemini","zai","gigachat"].includes(m.connectionId)||m.connectionId==="openrouter-default"&&m.freeVerified);
const remote=m=>eligibleProxy(m)||direct(m);
const cloudReady=(m,status)=>direct(m)||eligibleProxy(m)&&status?.proxyPublicEnabled===true;
const key=m=>m.connectionId+"|"+m.modelId;
const pct=v=>Number.isFinite(v)?(100*v).toFixed(1)+"%":"—";
const val=v=>v===null||v===undefined?"—":typeof v==="object"?JSON.stringify(v):String(v);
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
  source,scientific:true,packetSha256:packet.packetSha256,groupIds,connectionId:model.connectionId,modelId:model.modelId,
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
 const [ports,setPorts]=useState({"ollama-local":"11434","ollama-proxy":"11434","openwebui-local":"3000"});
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
   const catalog=await aiRequest("/api/ai/local/connection",
    {body:input,token,trustedLocalSession:next.trustedLocalSession,signal:controller.signal});
   if(input.reset){
    setToken("");setSourceFile(null);setStatus(null);setConnection("ollama-local");
    setPorts({"ollama-local":"11434","ollama-proxy":"11434","openwebui-local":"3000"});
    setIsap(old=>({...old,session:null,roleFile:null,selected:"",models:[]}));return;
   }
   if(!Array.isArray(catalog.providers)||!Array.isArray(catalog.models))throw Error("BAD_API_RESPONSE");
   const provider=catalog.providers.find(p=>p.connectionId===connection);
   if(provider?.status==="error")throw Error(provider.code||"DISCOVERY_UNAVAILABLE");
   if(catalog.proxyPublicEnabled!==undefined)setStatus({...next,proxyPublicEnabled:catalog.proxyPublicEnabled});
   setProviders(provider?[provider]:catalog.providers);
   setModels(catalog.models.filter(m=>m.connectionId===connection&&m.availability!=="not_listed"));
   const preferred=input.input?.permitModel??input.permitModel;
   if(preferred)setSelection(connection+"|"+preferred);
   return catalog;
  }catch(e){
   if(!controller.signal.aborted)setError(catalogError(connection,e.message)||({BAD_PROVIDER_SECRET:"Введите действующий API-токен выбранного сервиса.",UNAUTHORIZED:"Введите токен оператора локального стенда.",DISCOVERY_UNAVAILABLE:"Сервер не ответил. Проверьте подключение и порт.",BAD_REQUEST:"Проверьте параметры подключения."})[e.message]||message(e));
  }finally{
   if(requestRef.current===controller){requestRef.current=null;setBusy(false);}
  }
 };
 useEffect(()=>()=>requestRef.current?.abort(),[]);
 const model=models.find(m=>key(m)===selection)??null;
 const settings=operatorOrigin()?{...isap,models,selected:eligibleLocal(model)||remote(model)?selection:""}:isap;
 return <AIContext.Provider value={{standardBytes,setStandardBytes,jobBytes,setJobBytes,setToken,setProviders,setModels,setStatus,token,changeToken,connection,setConnection,ports,setPorts,invalidate,status,providers,models,model,selection,setSelection,maxBytes,setMaxBytes,maxOutputTokens,setMaxOutputTokens,sourceFile,setSourceFile,refresh,busy,error,isap:settings,setIsap,openSettings:()=>setDialog("settings")}}>
  {children}
  {dialog?<AISettingsDialog initialTab={dialog} onClose={()=>setDialog(null)}/>:null}
 </AIContext.Provider>;
}
export function AISettingsButton(){
 const ai=useAI();return ai?<button type="button" onClick={ai.openSettings} className="ai-settings-trigger" title="Настройки интеллектуального анализа" aria-label="Настройки интеллектуального анализа" data-testid="ai-settings-button">AI · Настройки</button>:null;
}
function AISettingsDialog({initialTab,onClose}){
 const ref=useRef(null),[tab,setTab]=useState(initialTab),ai=useAI(),local=Boolean(operatorOrigin());
 const draft=useProviderDraft(ai,onClose,local);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
 return <dialog ref={ref} className="ai-dialog" aria-label="AI Gateway" onCancel={e=>{e.preventDefault();draft.cancel();}}>
  <header className="ai-row"><h2>AI Gateway</h2><button type="button" onClick={()=>tab==="settings"&&local&&draft.ready?draft.commit(false):draft.cancel()}>Закрыть</button></header>
  <div className="ai-row ai-tabs"><button type="button" aria-pressed={tab==="settings"} onClick={()=>setTab("settings")}>Настройки</button><button type="button" aria-pressed={tab==="archive"} onClick={()=>setTab("archive")}>Архив заключений</button></div>
  {tab==="archive"?<ArchiveView/>:<>
   {local?<ProviderSettings draft={draft}/>:<><p className="ai-note">Для настройки провайдера откройте локальный стенд. Здесь доступны сопряжение и обмен файлами.</p>
    <IsapSettings token={ai.token} settings={ai.isap} setSettings={ai.setIsap}/>
    <AnalysisLimits ai={ai}/></>}
   <details className="ai-extra" open={Boolean(ai.sourceFile)}><summary>Источник данных · {ai.sourceFile?.name||"текущий эксперимент"}</summary>
   <label className="ai-field">Источник для общего анализа или пакета (JSON)<input key={ai.sourceFile?"with-file":"no-file"} aria-label="Исходный JSON AI" type="file" accept=".json,application/json" onChange={e=>ai.setSourceFile(e.target.files?.[0]??null)}/></label>
   {ai.sourceFile?<div className="ai-row"><span>{ai.sourceFile.name}</span><button type="button" onClick={()=>ai.setSourceFile(null)}>Использовать текущий результат</button></div>:null}
   </details>
  </>}
 {local&&tab==="settings"?<footer className="ai-actions">
  {draft.notice?<span role="status">{draft.notice}</span>:null}
  <button type="button" disabled={ai.busy||draft.pending||!draft.ready} onClick={()=>draft.commit(false)}>ОК</button>
  <button type="button" className="ai-connect" disabled={ai.busy||draft.pending||!draft.ready} onClick={()=>draft.commit(true)}>Сохранить</button>
  <button type="button" disabled={ai.busy||draft.pending} onClick={draft.cancel}>Отмена</button>
 </footer>:null}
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
  <p className="ai-note">Байты ограничивают размер данных на один запрос. Лимит выходных токенов применяется к каждому ответу. Для длительных расчётов с сохранением прогресса используйте ISAP.</p>
  {ai.model?<p className="ai-note">Окно модели · {windowSize?windowSize.toLocaleString("ru-RU")+" токенов":"не указано провайдером"}. Точное число входных токенов зависит от токенизатора.</p>:null}
  {windowSize&&windowSize<=ai.maxOutputTokens?<p role="alert" className="ai-error">Уменьшите лимит ответа, чтобы оставить место для запроса.</p>:null}
 </div>;
}

const localPrefixes={"ollama-local":"AI_GATEWAY_OLLAMA_LOCAL","ollama-proxy":"AI_GATEWAY_OLLAMA_PROXY","openwebui-local":"AI_GATEWAY_OPENWEBUI"};
const keyLinks={
 gemini:"https://aistudio.google.com/api-keys",zai:"https://z.ai/manage-apikey/apikey-list",
 gigachat:"https://developers.sber.ru/studio/workspaces/01a274a7-73c0-7e05-8698-5df504980a03/gigachat-api/projects/01a274a7-ae0b-7aa4-9d85-e3a716f2d8f0/settings"
};
function useProviderDraft(ai,onClose,local){
 const original=useRef(ai).current,session=useRef(null),chosenProvider=useRef(null),closed=useRef(false);
 const [profiles,setProfiles]=useState({}),[notice,setNotice]=useState(""),[pending,setPending]=useState(false),[ready,setReady]=useState(false);
 const selected=ai.connection;
 function switchProvider(id){
  chosenProvider.current=id;
  ai.invalidate();
  ai.setConnection(id);
  setNotice("");
 }
 function populate({values:v,hasKey},imported){
  const next={},ports={...ai.ports},saved=JSON.parse(v.AI_UI_SELECTIONS||"{}");
  for(const id of Object.keys(connections)){
   const prefix=localPrefixes[id];
   const row={hasKey:hasKey?.[id],apiKey:"",attest:v[prefix+"_ATTESTED"]==="true"};
   if(prefix){
    const origin=v[prefix+"_ORIGIN"]||(id==="ollama-proxy"&&v.AI_GATEWAY_OLLAMA_LOCAL_ORIGIN);
    const url=origin?new URL(origin):null;
    row.ip=url?.hostname??"127.0.0.1";
    if(id==="openwebui-local"){row.protocol="http";row.httpAllowed=v.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED==="true";if(url?.protocol==="https:"){row.attest=false;row.hasKey=false;}}
    if(url)ports[id]=url.port||(url.protocol==="https:"?(id==="openwebui-local"?"3000":"443"):"80");
   }
   if(id==="gigachat")row.scope=v.GIGACHAT_SCOPE||"GIGACHAT_API_PERS";
   if(id==="zai")row.modelName=v.ZAI_MODEL||"";
   if(saved[id])row.preferred=id+"|"+saved[id];
   if(v.AI_UI_SELECTION?.startsWith(id+"|"))row.preferred=v.AI_UI_SELECTION;
   next[id]=row;
  }
  setProfiles(next);setReady(true);
  if(imported||!ai.providers.length){
   ai.setPorts(ports);
   ai.setConnection(chosenProvider.current??(v.AI_UI_PROVIDER||selected));
   if(v.AI_UI_STANDARD_BYTES)ai.setStandardBytes(+v.AI_UI_STANDARD_BYTES);
   if(v.AI_UI_ISAP_BYTES)ai.setJobBytes(+v.AI_UI_ISAP_BYTES);
   if(v.AI_UI_MAX_TOKENS)ai.setMaxOutputTokens(+v.AI_UI_MAX_TOKENS);
   ai.setIsap(old=>({...old,enabled:v.AI_UI_MODE?v.AI_UI_MODE==="isap":old.enabled,maxCalls:Number(v.AI_UI_MAX_CALLS||old.maxCalls),peerReview:v.AI_UI_PEER==="true",roleFile:null}));
   if(imported)ai.invalidate();
  }
 }
 async function request(body,token=ai.token,force=false){
  const status=await aiRequest("/api/ai/local/status",{});
  if(closed.current)return;
  ai.setStatus(status);
  const post=data=>aiRequest("/api/ai/local/connection",{token,trustedLocalSession:status.trustedLocalSession,body:data});
  if(!session.current){
   const data=await post({action:"begin"});
   if(closed.current){await post({action:"cancel",session:data.session});return;}
   session.current=data.session;
   if(!body){populate(data,force);setNotice("Параметры загружены с сервера.");return;}
  }
  return post({...body,session:session.current});
 }
 function feedback(e){setNotice(({LOCAL_CONFIG_INVALID:"Проверьте структуру JSON, адреса и ограничения.",UNAUTHORIZED:"Введите токен оператора для доступа к конфигурации.",BAD_REQUEST:"Проверьте введённые поля.",BAD_PROVIDER_SECRET:"Нужен действующий ключ доступа.",ZAI_KEY_PARTS_INVALID:"Введите обе части ключа Z.AI без точки и пробелов. Готовый ключ вводите в режиме полного API-токена.",NETWORK_POLICY_DENIED:"Допустим адрес IPv4 локальной сети или этого компьютера.",LOCAL_CONFIG_WRITE_FAILED:"Не удалось записать файл настроек.",OPENWEBUI_HTTP_DISABLED:"HTTP запрещён серверной политикой. Разрешение задаётся в локальном файле.",DATA_POLICY_DENIED:"Политика безопасности запрещает выбранный режим."})[e.message]||"Не удалось применить настройки.");}
 useEffect(()=>{if(local&&!ready&&!session.current){setPending(true);request().catch(feedback).finally(()=>setPending(false));}},[local,ai.token,ready]);
 const row=profiles[selected]??{};
 const change=patch=>{ai.invalidate();setProfiles(old=>({...old,[selected]:{...old[selected],...patch,dirty:true}}));setNotice("");};
 function input(id){
  const r=profiles[id]??{};
  let apiKey=r.apiKey;
  if(id==="gigachat"&&r.pair&&(r.clientId||r.clientSecret)){
   if(!/^[A-Za-z0-9._-]+$/.test(r.clientId||"")||!/^[!-~]+$/.test(r.clientSecret||""))throw Error("BAD_PROVIDER_SECRET");
   apiKey=btoa(r.clientId+":"+r.clientSecret);
  }
  if(id==="zai"&&r.pair)apiKey=composeZaiKey(r.clientId,r.clientSecret);
  return {connectionId:id,...(localPrefixes[id]?{ip:r.ip||"127.0.0.1",port:Number(ai.ports[id]),...(id==="ollama-local"?{attest:!!r.attest}:{}),...(id==="openwebui-local"?{protocol:"http"}:{})}:{}),
   ...(apiKey?{apiKey}:{}),...(id==="gigachat"?{scope:r.scope}:{}),...(id==="zai"?{modelName:r.modelName}:{} )};
 }
 async function check(permitModel){
  setNotice("");setPending(true);
  try{
   if(!ready||!session.current){setNotice("Сначала авторизуйтесь в локальном стенде.");return;}
   const catalog=await ai.refresh({action:"preview",session:session.current,input:{...input(selected),permitModel}});
   if(catalog){
    const preferred=permitModel?selected+"|"+permitModel:row.preferred;
    if(catalog.models.some(m=>key(m)===preferred))ai.setSelection(preferred);
    setProfiles(old=>({...old,[selected]:{...row,apiKey:"",clientId:"",clientSecret:"",dirty:true,hasKey:!!row.apiKey||!!row.clientSecret||row.hasKey}}));
   }
  }catch(e){feedback(e);}finally{setPending(false);}
 }
 async function importFile(file){
  if(!file)return;
  setPending(true);
  try{
   if(file.size>65536)throw Error("LOCAL_CONFIG_INVALID");
   const data=JSON.parse((await file.text()).replace(/^\uFEFF/,""));
   if(!data||typeof data!=="object"||Array.isArray(data)||!Object.keys(data).some(k=>k.startsWith("AI_")||k.endsWith("_API_KEY")))throw Error("LOCAL_CONFIG_INVALID");
   const token=data.AI_GATEWAY_OPERATOR_TOKEN||ai.token;
   const fields=Object.fromEntries(Object.entries(data).filter(([k])=>k!=="AI_GATEWAY_OPERATOR_TOKEN"));
   const result=await request({action:"import",file:fields},token);
   ai.setToken(token);
   populate(result,true);setNotice("Поля загружены. Проверьте подключение выбранного сервиса.");
  }catch(e){feedback(e);}finally{setPending(false);}
 }
 function cancel(){
  closed.current=true;
  if(session.current)void aiRequest("/api/ai/local/connection",{token:ai.token,trustedLocalSession:ai.status?.trustedLocalSession,body:{action:"cancel",session:session.current}}).catch(()=>{});
  ai.setConnection(original.connection);ai.setToken(original.token);ai.setPorts(original.ports);
  ai.setStandardBytes(original.standardBytes);ai.setJobBytes(original.jobBytes);ai.setMaxOutputTokens(original.maxOutputTokens);
  ai.setSourceFile(original.sourceFile);ai.setIsap(original.isap);ai.setProviders(original.providers);
  ai.setModels(original.models);ai.setSelection(original.selection);ai.setStatus(original.status);onClose();
 }
 async function commit(save){
  if(!local)return onClose();
  if(pending||ai.busy||!ready||!session.current)return;
  setPending(true);
  try{
   const selections=Object.fromEntries(Object.entries(profiles).filter(([,p])=>p.preferred).map(([id,p])=>[id,p.preferred.split("|")[1]]));
   const ui={AI_UI_SELECTIONS:JSON.stringify(selections),AI_UI_PROVIDER:selected,AI_UI_SELECTION:ai.selection||row.preferred||"",AI_UI_STANDARD_BYTES:String(ai.standardBytes),AI_UI_ISAP_BYTES:String(ai.jobBytes),
    AI_UI_MAX_TOKENS:String(ai.maxOutputTokens),AI_UI_MODE:ai.isap.enabled?"isap":"standard",AI_UI_MAX_CALLS:String(ai.isap.maxCalls),AI_UI_PEER:String(!!ai.isap.peerReview)};
   const edits=Object.keys(profiles).filter(id=>profiles[id].dirty||id===selected&&localPrefixes[id]&&id!=="openwebui-local").map(input);
   const result=await request({action:save?"save":"apply",ui,connections:edits});
   ai.setStatus(old=>({...old,proxyPublicEnabled:result.proxyPublicEnabled}));
   onClose();
  }catch(e){feedback(e);}finally{setPending(false);}
 }
 function choose(preferred){
  ai.setSelection(preferred);
  setProfiles(old=>({...old,[selected]:{...old[selected],preferred}}));
 }
 async function reset(){
  setPending(true);
  try{
   chosenProvider.current=selected;
   populate(await request({action:"reset"}),true);
   ai.setSourceFile(null);
   setNotice("Восстановлены сохранённые параметры. Для применения нажмите ОК.");
  }catch(e){feedback(e);}finally{setPending(false);}
 }
 return {row,switchProvider,change,choose,check,cancel,commit,pending,ready,notice,importFile,reset};
}
function ProviderSettings({draft}){
 const ai=useAI(),id=ai.connection,port=ai.ports[id];
 const {row,change,check}=draft,attest=!!row.attest;
 const checked=ai.providers.length>0;
 const allowed=m=>eligibleLocal(m)||direct(m)||eligibleProxy(m)||eligibleWebHttp(m);
 const webHttp=id==="openwebui-local";
 const canPermit=ai.providers[0]?.sessionChoice;
 return <div className="ai-setup">
  <fieldset disabled={ai.busy||draft.pending}><legend>01　Сервис LLM</legend>
   <label className="ai-field">Загрузить настройки · ai-secrets.local.json
    <input type="file" accept=".json,application/json" onChange={e=>{void draft.importFile(e.target.files?.[0]);e.target.value="";}}/>
   </label>
   <div className="ai-providers">{Object.entries(connections).map(([value,label])=>
    <label key={value}><input type="radio" name="ai-provider" checked={id===value} onChange={()=>draft.switchProvider(value)}/>{label}</label>)}</div>
   <div className="ai-limit-fields">
    {port!==undefined?<><label className="ai-field">IPv4 · HTTP
     <input aria-label="IP сервера" value={row.ip??"127.0.0.1"} onChange={e=>change({ip:e.target.value,attest:false,apiKey:""})}/>
    </label><label className="ai-field">Порт
     <input aria-label="Порт сервера" type="number" min="1" max="65535" value={port} onChange={e=>{change({attest:false,apiKey:""});ai.setPorts({...ai.ports,[id]:e.target.value});}}/>
    </label></>:null}
    {id==="gigachat"?<label className="ai-group"><input type="checkbox" checked={!!row.pair} onChange={e=>change({pair:e.target.checked,apiKey:"",clientId:"",clientSecret:""})}/>Использовать Client ID и Client Secret</label>:null}
    {id==="zai"?<label className="ai-group"><input type="checkbox" checked={!!row.pair} onChange={e=>change({pair:e.target.checked,apiKey:"",clientId:"",clientSecret:""})}/>Ввести API Key ID и секретную часть отдельно</label>:null}
    {id==="zai"&&row.pair?<><label className="ai-field">API Key ID<input aria-label="Z.AI API Key ID" value={row.clientId??""} autoComplete="off" maxLength={1024} onChange={e=>change({clientId:e.target.value})}/></label>
     <label className="ai-field">API Key (секретная часть)<input aria-label="Z.AI API Key (секретная часть)" type="password" autoComplete="new-password" maxLength={1024} value={row.clientSecret??""} placeholder={row.hasKey?"Ключ сохранён · введите обе части для замены":"Введите секретную часть"} onChange={e=>change({clientSecret:e.target.value})}/></label></>:
    id==="gigachat"&&row.pair?<><label className="ai-field">Client ID<input value={row.clientId??""} autoComplete="off" onChange={e=>change({clientId:e.target.value})}/></label>
     <label className="ai-field">Client Secret<input type="password" autoComplete="off" value={row.clientSecret??""} placeholder={row.hasKey?"Есть ключ авторизации":"Введите секрет"} onChange={e=>change({clientSecret:e.target.value})}/></label></>:
    id!=="ollama-local"&&id!=="ollama-proxy"?<label className="ai-field">{id==="gigachat"?"Ключ авторизации (Base64)":"API-токен"} · {connections[id]}
     <input key={id} name={"ai-key-"+id} type="password" autoComplete="new-password" maxLength={2048} value={row.apiKey??""} placeholder={row.hasKey?"Ключ загружен · введите только для замены":"Введите ключ"} onChange={e=>change({apiKey:e.target.value.trim().replace(/^(?:Bearer +)/i,"")})}/>
    </label>:null}
    {id==="gigachat"?<label className="ai-field">Тип доступа<select value={row.scope??"GIGACHAT_API_PERS"} onChange={e=>change({scope:e.target.value})}>
    <option value="GIGACHAT_API_PERS">Физическое лицо</option><option value="GIGACHAT_API_B2B">Бизнес · пакеты</option><option value="GIGACHAT_API_CORP">Бизнес · по потреблению</option></select></label>:null}
    {id==="zai"?<label className="ai-field">ID модели при отсутствии каталога<input value={row.modelName??""} onChange={e=>change({modelName:e.target.value})} placeholder="glm-4.7-flash"/></label>:null}
   </div>
   {id==="zai"?<p className="ai-note">Стандартный API Z.AI. Если кабинет показывает ID и секрет отдельно, используйте составной ключ ID.secret. Если скопирован готовый ключ, не добавляйте ID повторно. {row.apiKey&&!row.apiKey.includes(".")?"Введённый ключ не содержит точки: проверьте, не скопирован ли только ID или секрет.":""}</p>:null}
   {keyLinks[id]?<a href={keyLinks[id]} target="_blank" rel="noopener noreferrer">Получить ключ · {connections[id]}</a>:null}
   {id==="ollama-local"?<label className="ai-group"><input type="checkbox" checked={attest} onChange={e=>change({attest:e.target.checked})}/>Подтверждаю локальное исполнение без передачи данных вовне. В локальной сети HTTP не шифруется.</label>:webHttp?null:
     <p className="ai-note">{id==="ollama-proxy"?"Облачные модели через приложение Ollama. Войдите в Ollama и добавьте облачную модель. Для передачи требуется допуск прокси.":id==="openrouter-default"?"Доступны бесплатные модели OpenRouter.":"Возможна оплата. Для стандартного анализа достаточно запуска; для ISAP сохраняется допуск SHA-256."} Данные передаются при ручном запуске анализа.</p>}
   {id==="openwebui-local"?<p className="ai-note">{!row.httpAllowed?"HTTP запрещён серверной политикой; задайте AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED=true в ai-secrets.local.json и перезапустите сервер.":"Только открытые данные (PUBLIC): канал не шифруется, фактическое размещение модели может быть неизвестно. LOCAL_ONLY и ISAP недоступны."}</p>:null}
   {!ai.status?.trustedLocalSession?<label className="ai-field">Токен оператора · оставьте пустым для доверенной сессии
    <input aria-label="Токен оператора AI" type="password" autoComplete="off" maxLength={512} value={ai.token} onChange={e=>ai.changeToken(e.target.value)}/>
   </label>:<p className="ai-note">Доверенная локальная сессия активна. Токен оператора не требуется.</p>}
   <p role="status" className="ai-note">{draft.ready?"Серверный профиль загружен. Ключи не возвращаются в браузер.":"Профиль загружается автоматически после авторизации. При необходимости введите токен оператора."}</p>
   <div className="ai-row"><button type="button" className="ai-connect" disabled={!draft.ready||webHttp&&!row.httpAllowed||port!==undefined&&(!Number.isInteger(+port)||+port<1||+port>65535)} onClick={()=>check()}>{ai.busy?"Проверка…":"Проверить сервер и обновить модели"}</button>
    <button type="button" disabled={!draft.ready} onClick={draft.reset}>Восстановить настройки</button></div>
   {ai.error?<p role="alert" className="ai-error">{ai.error}</p>:null}
   {checked?<p role="status" className="ai-note">{ai.models.some(m=>m.availability==="manual")?"Модель введена вручную, доступ не подтверждён":"Сервер доступен"} · Моделей в каталоге {ai.models.length} · Допущено {ai.models.filter(allowed).length}</p>:null}
   {checked&&id==="ollama-proxy"&&!ai.models.length?<p className="ai-note">Приложение Ollama не вернуло облачных моделей. Проверьте адрес приложения и добавьте в нём облачную модель.</p>:null}
   {checked&&ai.models.some(m=>!allowed(m))?<p className="ai-note">{canPermit?"Укажите модель и подтвердите её использование на сеанс.":"Модели без допуска недоступны. Проверьте список разрешённых моделей и параметры исполнения."}</p>:null}
   {id!=="ollama-local"&&id!=="ollama-proxy"?<small>ОК применяет настройки на сеанс. Сохранить записывает ключ в локальный файл открытым текстом.</small>:null}
  </fieldset>
  <fieldset disabled={ai.busy||draft.pending}><legend>02　Модель и лимиты</legend>
   <label className="ai-field">Модель для анализа
    <select aria-label="Модель AI" disabled={!checked} value={checked?ai.selection:row.preferred||""} onChange={e=>draft.choose(e.target.value)}>
     <option value="">{checked?"Выберите модель":"Сначала проверьте сервер"}</option>
     {!checked&&row.preferred?<option value={row.preferred}>{row.preferred.split("|")[1]} · сохранено</option>:null}
     {ai.models.map(m=><option key={key(m)} value={key(m)} disabled={!allowed(m)&&!canPermit}>{m.modelId}{allowed(m)?"":canPermit?" · требуется подтверждение":" · нет допуска"}</option>)}
    </select>
   </label>
   {canPermit&&ai.model&&!allowed(ai.model)?<div>
    <p className="ai-note">Серверный список пуст. ОК разрешит выбранную модель на сеанс. Сохранить запишет допуск в файл. {port!==undefined?"Подтвердите локальное исполнение выше.":""}</p>
    <button type="button" disabled={port!==undefined&&id!=="ollama-proxy"&&!attest} onClick={()=>check(ai.model.modelId)}>Разрешить выбранную модель</button>
   </div>:null}
   <AnalysisLimits ai={ai}/>
  </fieldset>
  <fieldset disabled={ai.busy||draft.pending}><legend>03　Режим анализа</legend>
   <div className="ai-providers">{[false,true].map(enabled=><label key={String(enabled)}>
    <input type="radio" name="ai-mode"  checked={ai.isap.enabled===enabled} onChange={()=>ai.setIsap(old=>({...old,enabled}))}/>
    {enabled?"Долговременный · ISAP":"Стандартный"}
   </label>)}</div>
   <p className="ai-note">{ai.isap.enabled?"Поэтапный разбор всего эксперимента с сохранением прогресса. Лимиты применяются к каждому вызову.":"Научно-технический анализ всех групп текущего эксперимента."}</p>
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
  {r.audit?<><p>Модель получила {c.selectedFacts} из {c.packetFacts} показателей. Запросов с учётом повторов — {r.audit.calls.length}. Токены на входе — {record.usage?.inputTokens??"нет данных"}, на выходе — {record.usage?.outputTokens??"нет данных"}.</p>
  <details><summary>Что получила модель и как сформирован вывод</summary>
   {r.audit.verification?<details open><summary>Проверка научных выводов по расчёту</summary>
    <p>Совпало — {r.audit.verification.matched}. Расхождений — {r.audit.verification.corrected}. Дополнено по расчёту — {r.audit.verification.supplemented}.</p>
    <p>Стенд сверяет ответы на контрольные вопросы и составляет текст по проверенным значениям. Свободный черновик доступен в JSON.</p>
    <p>Счётчики относятся к контрольным вопросам. Модель может неверно истолковать черновик. В отчёте используются ответы по расчёту.</p>
    <ol>{r.audit.verification.decisions.map(d=><li key={d.id}>{d.question} Ответ модели — {d.proposed}. Расчёт — {d.expected}.</li>)}</ol>
   </details>:null}
   <p>{r.audit.research.topic}. {r.audit.research.objective} {r.audit.research.methodology}</p>
   <p>Системная инструкция задаёт роль научного сотрудника. Сообщение пользователя содержит условия эксперимента и данные в JSON. {r.audit.raw?"Разделы исходного результата — "+r.audit.sourceSections.join(", "):"Использованы параметры и доказательный пакет без полного журнала. Дополнительные разделы — "+(r.audit.sourceSections.join(", ")||"нет")+"."} {r.audit.sourceProjection?"Использована сокращённая выгрузка.":""}</p>
   <p>{c.completeSourceCoverage?"Исходный результат передан целиком.":"В анализе использована часть исходного журнала или только сводные показатели."} Размер исходного результата — {r.audit.sourceBytes} байт.</p>
   <details><summary>Инструкции модели</summary>{r.audit.systemInstructions?.analysis?<p>{r.audit.systemInstructions.analysis}</p>:null}<p>{r.audit.systemInstructions?.synthesis}</p><p>{r.audit.systemInstructions?.verification}</p></details>
   <details><summary>Исходные параметры расчёта</summary><pre>{JSON.stringify(r.audit.configuration,null,2)}</pre></details>
   <p>Лимит ответа — {record.maxOutputTokens} токенов. Окно модели — {r.audit.contextTokens??"не указано"}.</p>
   <ol>{r.audit.calls.map((call,i)=><li key={i}>{call.role==="analysis"?"Анализ блока":call.role==="verification"?"Проверка выводов":"Итоговый вывод"} · попытка {call.attempt} · {call.contextBytes} байт · вход {call.usage?.inputTokens??"—"} · выход {call.usage?.outputTokens??"—"}</li>)}</ol>
  </details></>:<><div className="ai-grid"><div className="ai-tile"><strong>{c.selectedFacts}/{c.packetFacts}</strong><span>Охват реестра: {pct(c.scopeCoverage)}</span><progress aria-label="Охват реестра" value={c.scopeCoverage} max={1}/></div><div className="ai-tile"><strong>{c.renderedFacts}/{c.selectedFacts}</strong><span>Представление выбранных фактов: {pct(c.selectedEvidenceCoverage)}</span><progress aria-label="Полнота выбранных фактов" value={c.selectedEvidenceCoverage} max={1}/></div><div className="ai-tile"><strong>{c.mandatorySupplemented}</strong><span>Обязательных фактов дополнено после ответа модели</span></div></div>
  <p className="ai-note">Вне выбранной области: {c.omittedFacts} фактов. Разделов исходной базы без прямых ссылок: {c.unadaptedSourceSections?.length??0}. Полнота исходной научной базы, научная и эксплуатационная приёмка не установлены.</p></>}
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
 return <section className="panel ai-analysis-panel ai-summary-panel" data-testid="ai-analysis-panel"><header className="panel-header"><div><h2>Итоговый интеллектуальный анализ<BlockHelp title="Итоговый интеллектуальный анализ"/></h2>{title?<p>{title}</p>:null}</div><button type="button" aria-expanded={open} aria-controls={open?bodyId:undefined} onClick={()=>setOpen(x=>!x)}>{open?"Свернуть AI-анализ":"Открыть AI-анализ"}</button></header>
 {open?<div id={bodyId}>{ai.isap.enabled?
  <IsapWorkspace experiment={experiment} result={result} sourceFactory={sourceFactory} sourceIdentity={sourceIdentity}
   file={ai.sourceFile} running={running} settings={ai.isap} token={ai.token} maxBytes={ai.maxBytes} maxOutputTokens={ai.maxOutputTokens}/>:
  <AnalysisBody experiment={experiment} result={result} sourceFactory={sourceFactory} sourceIdentity={sourceIdentity} running={running}/>}</div>:null}</section>;
}
function AnalysisBody({experiment,result,sourceFactory,sourceIdentity,running=false}){
 const ai=useAI(),local=Boolean(operatorOrigin()),file=ai.sourceFile,[runId]=useState(()=>experiment+"-"+crypto.randomUUID()),[snapshot,setSnapshot]=useState(null),[prepared,setPrepared]=useState(null),[groups,setGroups]=useState([]),[record,setRecord]=useState(null),[stage,setStage]=useState(""),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false);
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
   if(file&&file.size>SOURCE_MAX_BYTES)throw Error("PAYLOAD_TOO_LARGE");
   const value=file?JSON.parse((await file.text()).replace(/^\uFEFF/,"")):sourceFactory?sourceFactory():result;
   if(signal.aborted)return;
   const source=snapshotSource(experiment,value,runId);
   const p=await preparePacket(source,{local,token:ai.token,trustedLocalSession:ai.status?.trustedLocalSession===true,signal});
   if(signal.aborted)return;
   setSnapshot(source);setPrepared(p);setGroups(p.groups.map(g=>g.id));
  });
 };
 const analyze=()=>{setRecord(null);return run(eligibleWebHttp(ai.model)?"Выполняется анализ Open WebUI по HTTP":remote(ai.model)?"Выполняется облачный анализ":"Выполняется локальный анализ",async signal=>{
  const r=await requestAnalysis({source:snapshot,packet:prepared,groupIds:groups,model:ai.model,
   token:ai.token,trustedLocalSession:ai.status?.trustedLocalSession===true,maxBytes:ai.maxBytes,
   maxOutputTokens:ai.maxOutputTokens,externalConsent:remote(ai.model)||eligibleWebHttp(ai.model),signal});
  if(!signal.aborted)setRecord(r);
 });};
 const canPrepare=(!local||ready)&&!stage&&!running&&(file||sourceIdentity);
 const canAnalyze=ready&&!stage&&!running&&prepared&&snapshot&&groups.length>0&&((eligibleLocal(ai.model)||eligibleWebHttp(ai.model))&&confirmed||cloudReady(ai.model,ai.status))&&Number.isSafeInteger(ai.maxBytes)&&ai.maxBytes>=1024&&ai.maxBytes<=61440&&Number.isSafeInteger(ai.maxOutputTokens)&&ai.maxOutputTokens>=1&&ai.maxOutputTokens<=4096;
 return <div className="panel-body ai-body">
 {!local?<p className="ai-note">Пакет формируется в браузере. Анализ через Ollama доступен на локальном стенде.</p>:null}
 {file?<p>Источник из настроек: {file.name} · {(file.size/(1024*1024)).toFixed(2)} МиБ / {SOURCE_MAX_MIB} МиБ</p>:running?<p>Расчёт выполняется; подготовка заблокирована.</p>:!sourceIdentity?<p>Дождитесь завершённого результата для этого раздела.</p>:<p>Доступен текущий результат поддерживаемого режима.</p>}
 <div className="ai-row"><button type="button" disabled={!canPrepare} onClick={prepare}>Подготовить доказательный пакет</button>{stage?<button type="button" onClick={()=>{pending.current?.abort();pending.current=null;setStage("");setError("Запрос отменён");}}>Отменить AI-запрос</button>:null}</div>
 {local&&!ready?<p className="ai-note">Проверьте локальный сервер в настройках AI вверху страницы.</p>:null}
 {stage?<p role="status" data-testid="ai-stage">{stage}…</p>:null}{error?<p role="alert" className="ai-error">{error}</p>:null}
 {prepared?<div data-testid="ai-prepared"><h3>Доказательный пакет</h3><div className="ai-grid"><div className="ai-tile"><strong>{prepared.factCount}</strong><span>Зарегистрировано фактов</span></div><div className="ai-tile"><strong>{prepared.groups.length}</strong><span>Экспериментальных групп</span></div><div className="ai-tile"><strong>{prepared.sourceAudit}</strong><span>Уровень проверки источника</span></div></div>
 <details><summary>Хеши и ограничения источника</summary><pre>{JSON.stringify({packetSha256:prepared.packetSha256,sourceSha256:prepared.sourceSha256,modelVersion:prepared.modelVersion,limitations:prepared.limitations,sourceInventory:prepared.sourceInventory},null,2)}</pre></details>
 {!local?<button type="button" onClick={()=>downloadPacket(prepared)}>Скачать доказательный пакет JSON</button>:<>
 <p>В анализ войдут все группы ({prepared.groups.length}) и все зарегистрированные показатели ({prepared.factCount}). {ai.model?.connectionId==="ollama-local"?"Локальная Ollama получит параметры и все показатели. Для выгрузок до 128 КиБ включён весь исходный журнал. Для более крупных расчётов используются сводные данные, для одного прогона E1 также анализируются 20 тематических блоков. До 32 обращений с учётом повторов.":"Передаются настройки эксперимента и проверенные показатели без исходных журналов. Для внешней обработки возможна одна повторная попытка."}</p>
 <p>Выбранная модель: {ai.model?.modelId??"не выбрана"}</p>{remote(ai.model)?<p className="ai-note">{ai.model.connectionId==="openrouter-default"?"Удалённая обработка · модель с подтверждённой нулевой тарификацией.":"Удалённая обработка · возможна оплата."} При запуске анализа выбранные доказательные данные передаются в {connections[ai.model.connectionId]}. Используйте только данные, разрешённые к внешней обработке.{eligibleProxy(ai.model)&&!ai.status?.proxyPublicEnabled?" Облачный анализ через Ollama Proxy отключён на сервере.":""}</p>:<label className="ai-group"><input type="checkbox" checked={confirmed} disabled={!!stage} onChange={e=>setConfirmed(e.target.checked)}/>{eligibleWebHttp(ai.model)?"Подтверждаю, что данные открытые (PUBLIC), и разрешаю их передачу через Open WebUI по HTTP, включая возможную внешнюю обработку.":"Разрешаю анализ данных эксперимента указанной локальной моделью в рамках LOCAL_ONLY."}</label>}
 <button type="button" className="primary-small" disabled={!canAnalyze} onClick={analyze}>Выполнить научный анализ</button></>}</div>:null}
 {record?<ReportView key={record.id} record={record} save/>:null}
 </div>;
}

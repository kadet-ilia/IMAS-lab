import React,{createContext,useContext,useEffect,useRef,useState} from "react";
import {aiRequest,eligibleLocal,eligibleProxy,operatorOrigin,snapshotSource} from "./client.mjs";
import {verifyArchiveRecord,saveArchive,listArchive,deleteArchive,compareArchives} from "./reportArchive.mjs";
import {downloadReport} from "./reportExport.mjs";
import "./aiWorkspace.css";
const AIContext=createContext(null);
const useAI=()=>useContext(AIContext);
const providerNames={openrouter:"OpenRouter",ollama:"Ollama",openwebui:"Open WebUI"};
const errorText={PROXY_PUBLIC_ANALYSIS_DISABLED:"На сервере не разрешён облачный анализ PUBLIC.",PROXY_SOURCE_NOT_APPROVED:"Хеш источника отсутствует в серверном списке разрешённых к облачной передаче.",EXTERNAL_CONSENT_REQUIRED:"Необходимо явное согласие на облачную обработку.",LOCAL_ATTESTATION_CONFLICT:"Ollama Proxy включён: LOCAL_ONLY недоступен. Для локального режима отключите Proxy.",PROVIDER_PAYMENT_REQUIRED:"Ollama требует оплаты или кредитов.",PROVIDER_FORBIDDEN:"Провайдер запретил доступ.",CATALOG_RATE_LIMIT:"Повторите обновление каталога не ранее чем через 5 секунд.",PROVIDER_NETWORK_FAILED:"Не удалось подключиться к API провайдера.",PROVIDER_AUTH_FAILED:"API-ключ провайдера отклонён.",BAD_PROVIDER_SECRET:"На сервере отсутствует или некорректен API-ключ провайдера.",NETWORK_POLICY_DENIED:"Адрес или HTTP не разрешён серверной политикой.",PROVIDER_NOT_AVAILABLE:"Маршрут API провайдера не найден.",LOCAL_ORIGIN_REQUIRED:"Доступно только с локального сервера 127.0.0.1.",LOCAL_RUNTIME_REQUIRED:"Запустите локальный сервер AI Gateway, а не Vite preview.",LOCAL_ANALYSIS_DISABLED:"Локальный анализ отключён администратором.",UNAUTHORIZED:"Неверный или отсутствующий токен оператора.",DATA_POLICY_DENIED:"Модель, транспорт или класс данных не допущены серверной политикой.",QUOTA_DENIED:"Исчерпана серверная квота.",CONTEXT_BUDGET_EXCEEDED:"Выбранный контекст слишком велик. Уменьшите число групп.",PACKET_HASH_MISMATCH:"Источник изменился. Подготовьте новый пакет.",INCOMPLETE_SOURCE:"Расчётная серия не завершена.",SOURCE_AUDIT_FAILED:"Исходный результат не прошёл внутренний аудит.",UNSUPPORTED_E1_RESULT:"Этот режим E1 пока не адаптирован.",UNSUPPORTED_E2_RESULT:"Этот формат E2 пока не адаптирован.",OPERATOR_BUSY:"Локальный аналитический контур занят.",PAYLOAD_TOO_LARGE:"Размер источника превышает 16 МиБ.",ARCHIVE_FULL:"Достигнут предел 100 записей. Экспортируйте и удалите ненужные записи.",ARCHIVE_HASH_MISMATCH:"Контрольная сумма записи не совпадает.",INCOMPARABLE_REPORTS:"Сопоставимы только анализы одного пакета и одного контекста.",TIMEOUT:"Истекло время выполнения запроса.",OUTPUT_TRUNCATED:"Модель исчерпала бюджет вывода.",SEMANTIC_INTERPRETATION_INVALID:"Интерпретация модели не прошла проверку.",REPORT_SCHEMA_INVALID:"Модель нарушила формат научного заключения.",THINKING_ONLY:"Модель не вернула итоговый ответ."};
const message=e=>e?.name==="AbortError"?"Запрос отменён":errorText[e?.message]??(/^[A-Z_]{1,80}$/.test(e?.message??"")?e.message:"Операция не выполнена.");
const key=m=>m.connectionId+"|"+m.modelId;
const pct=v=>Number.isFinite(v)?(100*v).toFixed(1)+"%":"—";
const val=v=>v===null||v===undefined?"—":typeof v==="object"?JSON.stringify(v):String(v);
export function AIProvider({children}){
 const [token,setToken]=useState(""),[status,setStatus]=useState(null),[providers,setProviders]=useState([]),[models,setModels]=useState([]),[selection,setSelection]=useState(""),[maxBytes,setMaxBytes]=useState(48000),[maxOutputTokens,setMaxOutputTokens]=useState(2048),[dialog,setDialog]=useState(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const requestRef=useRef(null);
 const clear=()=>{requestRef.current?.abort();requestRef.current=null;setBusy(false);setToken("");setStatus(null);setProviders([]);setModels([]);setSelection("");setError("");};
 const changeToken=value=>{requestRef.current?.abort();requestRef.current=null;setBusy(false);setToken(value);setError("");};
 const refresh=async(catalog=false)=>{
  if(requestRef.current)return;
  const controller=new AbortController();requestRef.current=controller;setBusy(true);setError("");setStatus(null);
  if(catalog){setProviders([]);setModels([]);setSelection("");}
  try{
   const next=await aiRequest("/api/ai/local/status",{signal:controller.signal});
   if(next?.runtime!=="local"||next?.policy!=="LOCAL_ONLY")throw Error("LOCAL_RUNTIME_REQUIRED");
   if(controller.signal.aborted)return;
   setStatus(next);
   if(catalog){
    const b=await aiRequest("/api/ai/local/catalog",{body:{},signal:controller.signal});
    if(!Array.isArray(b.providers)||!Array.isArray(b.models))throw Error("BAD_API_RESPONSE");
    if(controller.signal.aborted)return;
    setProviders(b.providers);setModels(b.models);setSelection(old=>b.models.some(m=>key(m)===old)?old:"");
   }
  }catch(e){if(!controller.signal.aborted)setError(message(e));}
  finally{if(requestRef.current===controller){requestRef.current=null;setBusy(false);}}
 };
 useEffect(()=>()=>requestRef.current?.abort(),[]);
 const model=models.find(m=>key(m)===selection)??null;
 return <AIContext.Provider value={{token,changeToken,clear,status,providers,models,model,selection,setSelection,maxBytes,setMaxBytes,maxOutputTokens,setMaxOutputTokens,refresh,busy,error,openSettings:()=>setDialog("settings"),openArchive:()=>setDialog("archive")}}>
  {children}
  {dialog?<AISettingsDialog initialTab={dialog} onClose={()=>setDialog(null)}/>:null}
 </AIContext.Provider>;
}
export function AISettingsButton(){
 const ai=useAI();return ai?<button type="button" onClick={ai.openSettings} className="icon-button" title="AI Gateway" aria-label="AI Gateway" data-testid="ai-settings-button">AI</button>:null;
}
function AISettingsDialog({initialTab,onClose}){
 const ref=useRef(null),[tab,setTab]=useState(initialTab),ai=useAI(),local=Boolean(operatorOrigin());
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
 return <dialog ref={ref} className="ai-dialog" aria-label="AI Gateway" onCancel={e=>{e.preventDefault();onClose();}}>
  <header className="ai-row"><h2>AI Gateway</h2><button type="button" onClick={onClose}>Закрыть</button></header>
  <div className="ai-row ai-tabs"><button type="button" aria-pressed={tab==="settings"} onClick={()=>setTab("settings")}>Настройки</button><button type="button" aria-pressed={tab==="archive"} onClick={()=>setTab("archive")}>Архив заключений</button></div>
  {!local?<p className="ai-note">Публичный контур не принимает данные исследований и токены оператора. Используйте локальный сервер.</p>:tab==="archive"?<ArchiveView/>:<>
   <p className="ai-note">Ключи и адреса хранятся в ai-secrets.local.json. Для обнаружения Ollama токен не нужен. В доверенном локальном режиме повторный ввод токена оператора не требуется.</p>
   {ai.status?.trustedLocalSession?<p role="status">Доверенная локальная сессия активна. Токен вводить не требуется.</p>:null}<label className="ai-field">Токен оператора (если локальная сессия отключена)<input aria-label="Токен оператора AI" type="password" autoComplete="off" maxLength={512} value={ai.token} onChange={e=>ai.changeToken(e.target.value)}/></label>
   <div className="ai-row"><button type="button" disabled={ai.busy} onClick={()=>ai.refresh(false)}>Проверить локальный сервер</button><button type="button" disabled={ai.busy} onClick={()=>ai.refresh(true)}>Обновить каталог моделей</button><button type="button" onClick={ai.clear}>Очистить сеанс</button></div>
   <p className="ai-note">Обновление проверяет Ollama Local, Ollama Proxy и настроенный Open WebUI независимо, без отправки результатов. Прямые облачные каталоги не запрашиваются.</p>
   {ai.busy?<p role="status">Запрос метаданных выполняется…</p>:null}
   {ai.status?<p data-testid="ai-runtime-status">Версия {ai.status.version}; локальный анализ: {ai.status.enabled?"разрешён":"отключён"}; политика LOCAL_ONLY; Ollama Proxy PUBLIC: {ai.status.proxyPublicEnabled?"разрешён для утверждённых источников":"выключен"}.</p>:null}
   {ai.error?<p role="alert" className="ai-error">{ai.error}</p>:null}
   <div className="ai-grid">{["openrouter","ollama","openwebui"].map(p=><div className="ai-tile" key={p}><strong>{providerNames[p]}</strong><span>{ai.providers.find(x=>x.providerId===p)?.configured?"Настроен на сервере":ai.providers.length?"Не настроен":"Не проверен"}</span><span>{ai.models.filter(m=>m.providerId===p).length} моделей в полученном каталоге</span>{ai.providers.find(x=>x.providerId===p)?.status==="reachable"?<span>API доступен</span>:null}{ai.providers.find(x=>x.providerId===p)?.code?<span className="ai-error">{errorText[ai.providers.find(x=>x.providerId===p).code]??ai.providers.find(x=>x.providerId===p).code}</span>:null}</div>)}</div>
   {ai.providers.filter(p=>p.providerId==="ollama"&&p.connectionId).map(p=><p key={p.connectionId} className="ai-note">{p.connectionId}: {p.status}; {p.modelCount??0} моделей {p.code?("— "+(errorText[p.code]??p.code)):""}</p>)}
   <label className="ai-field">Модель для анализа<select aria-label="Модель AI" value={ai.selection} onChange={e=>ai.setSelection(e.target.value)}><option value="">Выберите модель</option>{ai.models.map(m=><option key={key(m)} value={key(m)} disabled={!(eligibleLocal(m)||eligibleProxy(m)&&ai.status?.proxyPublicEnabled)}>{providerNames[m.providerId]??m.providerId} / {m.connectionId} / {m.modelId} — {eligibleLocal(m)?"LOCAL_ONLY":eligibleProxy(m)?(ai.status?.proxyPublicEnabled?"PUBLIC · облако":"облако · анализ отключён"):m.transportSecurity==="plaintext"?"HTTP — только каталог":"только каталог / нет допуска"}</option>)}</select></label>
   {ai.model?<p className="ai-note">Исполнение: {ai.model.executionLocation}; контекст модели: {ai.model.contextWindow??"не заявлен"}; {ai.model.transportSecurity??"локальный транспорт"}. Допуск основан на серверной проверке метаданных и аттестации оператора, а не независимой проверке модели.</p>:null}
   <div className="ai-grid"><label className="ai-field">Бюджет контекста, байт<input aria-label="Бюджет контекста AI" type="number" min={1024} max={61440} step={1024} value={ai.maxBytes} onChange={e=>ai.setMaxBytes(Number(e.target.value))}/></label><label className="ai-field">Максимум токенов ответа<input aria-label="Максимум токенов AI" type="number" min={1} max={4096} value={ai.maxOutputTokens} onChange={e=>ai.setMaxOutputTokens(Number(e.target.value))}/></label><div className="ai-tile"><strong>Temperature = 0</strong><span>Без автоматического fallback. Облачный анализ только для утверждённых PUBLIC-источников.</span></div></div>
   <p className="ai-note">Байт-бюджет не равен токен-бюджету. Сервер повторно проверяет ограничения и квоту перед вызовом модели.</p>
  </>}
 </dialog>;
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
  <h3>Научное заключение {record.experiment}</h3>
  <p>{providerNames[record.providerId]??record.providerId} / {record.modelId} · {record.connectionId} · {record.dataClass} · {record.createdAt} · {r.status}</p>
  <div className="ai-grid"><div className="ai-tile"><strong>{c.selectedFacts}/{c.packetFacts}</strong><span>Охват реестра: {pct(c.scopeCoverage)}</span><progress aria-label="Охват реестра" value={c.scopeCoverage} max={1}/></div><div className="ai-tile"><strong>{c.renderedFacts}/{c.selectedFacts}</strong><span>Представление выбранных фактов: {pct(c.selectedEvidenceCoverage)}</span><progress aria-label="Полнота выбранных фактов" value={c.selectedEvidenceCoverage} max={1}/></div><div className="ai-tile"><strong>{c.mandatorySupplemented}</strong><span>Обязательных фактов дополнено после ответа модели</span></div></div>
  <p className="ai-note">Вне выбранной области: {c.omittedFacts} фактов. Разделов исходной базы без прямых ссылок: {c.unadaptedSourceSections?.length??0}. Полнота исходной научной базы, научная и эксплуатационная приёмка не установлены.</p>
  <div className="ai-row">{["json","md","docx"].map(format=><button type="button" key={format} disabled={pending} onClick={()=>action(()=>downloadReport(record,format))}>Экспорт {format==="md"?"Markdown":format.toUpperCase()}</button>)}{save?<button type="button" disabled={saved||pending} onClick={()=>action(async()=>{await saveArchive(record);setSaved(true);onSaved?.();})}>{saved?"Сохранено в архиве":"Сохранить в архив"}</button>:null}</div>
  {error?<p role="alert" className="ai-error">{error}</p>:null}
  <details open><summary>Текст заключения</summary><pre className="ai-report-text">{r.text}</pre></details>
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
export function AIAnalysisPanel({experiment,result,sourceFactory,sourceIdentity=result,running=false}){
 const ai=useAI(),[open,setOpen]=useState(false);
 if(!ai)return null;
 return <section className="panel ai-analysis-panel" data-testid="ai-analysis-panel"><header className="panel-header"><div><h2>Интеллектуальный анализ</h2><p>AI Gateway · {experiment} · явный запуск оператора</p></div><button type="button" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?"Свернуть AI-анализ":"Открыть AI-анализ"}</button></header>
 {open?<AnalysisBody experiment={experiment} result={result} sourceFactory={sourceFactory} sourceIdentity={sourceIdentity} running={running}/>:null}</section>;
}
function AnalysisBody({experiment,result,sourceFactory,sourceIdentity,running}){
 const ai=useAI(),local=Boolean(operatorOrigin()),[commit,setCommit]=useState(""),[runId,setRunId]=useState(()=>experiment+"-"+Date.now()),[file,setFile]=useState(null),[snapshot,setSnapshot]=useState(null),[prepared,setPrepared]=useState(null),[groups,setGroups]=useState([]),[query,setQuery]=useState(""),[page,setPage]=useState(0),[record,setRecord]=useState(null),[stage,setStage]=useState(""),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false);
 const pending=useRef(null);
 const invalidate=()=>{pending.current?.abort();pending.current=null;setStage("");setSnapshot(null);setPrepared(null);setGroups([]);setRecord(null);setConfirmed(false);setError("");};
 useEffect(()=>{invalidate();return()=>pending.current?.abort();},[sourceIdentity,running,experiment,ai.token]);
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
   const source=snapshotSource(experiment,value,runId,commit.trim());
   const p=await aiRequest("/api/ai/local/prepare",{token:ai.token,trustedLocalSession:ai.status?.trustedLocalSession===true,body:{source},signal});
   if(signal.aborted)return;
   if(p.experiment!==experiment||p.runId!==source.runId||p.sourceCommit!==source.sourceCommit||!Array.isArray(p.groups)||!p.groups.length||!p.packetSha256)throw Error("BAD_API_RESPONSE");
   setSnapshot(source);setPrepared(p);setGroups([]);setQuery("");setPage(0);
  });
 };
 const analyze=()=>{setRecord(null);return run(eligibleProxy(ai.model)?"Выполняется облачный анализ Ollama Proxy":"Выполняется локальный анализ",async signal=>{
  const r=await aiRequest("/api/ai/local/analyze",{token:ai.token,trustedLocalSession:ai.status?.trustedLocalSession===true,signal,body:{source:snapshot,packetSha256:prepared.packetSha256,groupIds:groups,connectionId:ai.model.connectionId,modelId:ai.model.modelId,maxBytes:ai.maxBytes,maxOutputTokens:ai.maxOutputTokens,...(eligibleProxy(ai.model)?{externalConsent:confirmed}:{} )}});
  await verifyArchiveRecord(r);
  if(r.report.packetSha256!==prepared.packetSha256||r.modelId!==ai.model.modelId||r.connectionId!==ai.model.connectionId||r.runId!==snapshot.runId)throw Error("BAD_API_RESPONSE");
  if(!signal.aborted)setRecord(r);
 });};
 const canPrepare=ready&&!stage&&!running&&(file||sourceIdentity)&&(commit.trim().length===40)&&/^[A-Za-z0-9._:/-]{1,200}$/.test(runId);
 const canAnalyze=ready&&!stage&&!running&&prepared&&snapshot&&groups.length>0&&(eligibleLocal(ai.model)||eligibleProxy(ai.model)&&ai.status?.proxyPublicEnabled&&prepared.proxyPublicApproved===true)&&confirmed&&Number.isSafeInteger(ai.maxBytes)&&ai.maxBytes>=1024&&ai.maxBytes<=61440&&Number.isSafeInteger(ai.maxOutputTokens)&&ai.maxOutputTokens>=1&&ai.maxOutputTokens<=4096;
 const visible=prepared?.groups.filter(g=>(g.id+" "+JSON.stringify(g.scope)).toLowerCase().includes(query.toLowerCase()))??[],pages=Math.max(1,Math.ceil(visible.length/30)),index=Math.min(page,pages-1),chosen=new Set(groups);
 const selectedCount=prepared?.groups.filter(g=>chosen.has(g.id)).reduce((n,g)=>n+g.factIds.length,0)??0;
 return <div className="panel-body ai-body"><div className="ai-row"><button type="button" onClick={ai.openSettings}>Настройки AI Gateway</button><button type="button" onClick={ai.openArchive}>Архив AI</button></div>
 <p className="ai-note">Анализ не запускается автоматически. Проверка источника выполняется локально; генерация допускается на локальной модели либо через Ollama Proxy только для заранее утверждённого PUBLIC-источника. Публичный сервер не принимает данные.</p>
 {!local?<p>Для выполнения анализа откройте локальный сервер 127.0.0.1.</p>:<>
 <p>{running?"Расчёт выполняется; подготовка заблокирована.":sourceIdentity?"Доступен текущий результат поддерживаемого режима.":"Нет завершённого результата в текущем режиме. Можно выбрать нативный JSON."}</p>
 <div className="ai-grid"><label className="ai-field">Исходная ревизия Git (40 символов)<input aria-label="Ревизия источника AI" maxLength={40} value={commit} onChange={e=>{invalidate();setCommit(e.target.value);}}/></label><label className="ai-field">Идентификатор прогона<input aria-label="Идентификатор прогона AI" value={runId} maxLength={200} onChange={e=>{invalidate();setRunId(e.target.value);}}/></label><label className="ai-field">Необязательный экспорт JSON<input aria-label="Исходный JSON AI" type="file" accept=".json,application/json" onChange={e=>{invalidate();setFile(e.target.files?.[0]??null);}}/></label></div>
 <p className="ai-note">Указывайте фактическую ревизию выполнения эксперимента. Ревизия без встроенного подтверждения остаётся декларацией оператора. Выбранный файл имеет приоритет над текущим результатом.</p>
 {file?<button type="button" onClick={()=>{invalidate();setFile(null);}}>Использовать текущий результат вместо файла</button>:null}
 <div className="ai-row"><button type="button" disabled={!canPrepare} onClick={prepare}>Подготовить доказательный пакет</button>{stage?<button type="button" onClick={()=>{pending.current?.abort();pending.current=null;setStage("");setError("Запрос отменён");}}>Отменить AI-запрос</button>:null}</div>
 {!ready?<p className="ai-note">Проверьте локальный сервер. Для анализа необходима доверенная локальная сессия или токен оператора.</p>:null}
 {stage?<p role="status" data-testid="ai-stage">{stage}…</p>:null}{error?<p role="alert" className="ai-error">{error}</p>:null}
 {prepared?<div data-testid="ai-prepared"><h3>Доказательный пакет</h3><div className="ai-grid"><div className="ai-tile"><strong>{prepared.factCount}</strong><span>Зарегистрировано фактов</span></div><div className="ai-tile"><strong>{prepared.groups.length}</strong><span>Экспериментальных групп</span></div><div className="ai-tile"><strong>{prepared.sourceAudit}</strong><span>Уровень проверки источника</span></div></div>
 <details><summary>Хеши и ограничения источника</summary><pre>{JSON.stringify({packetSha256:prepared.packetSha256,sourceSha256:prepared.sourceSha256,modelVersion:prepared.modelVersion,limitations:prepared.limitations,sourceInventory:prepared.sourceInventory},null,2)}</pre></details>
 <h3>Область исследования</h3><p>Выбрано групп: {groups.length}/{prepared.groups.length}; фактов: {selectedCount}/{prepared.factCount}.</p>
 <div className="ai-row"><button type="button" disabled={!!stage} onClick={()=>{setRecord(null);setConfirmed(false);setGroups(prepared.groups.map(g=>g.id));}}>Выбрать все группы</button><button type="button" disabled={!!stage} onClick={()=>{setRecord(null);setConfirmed(false);setGroups([]);}}>Снять выбор</button></div>
 <label className="ai-field">Поиск по группам<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
 <div className="ai-group-list">{visible.slice(index*30,(index+1)*30).map(g=><label key={g.id} className="ai-group"><input type="checkbox" disabled={!!stage} checked={chosen.has(g.id)} onChange={e=>{setRecord(null);setConfirmed(false);setGroups(old=>e.target.checked?[...old,g.id]:old.filter(x=>x!==g.id));}}/><span><strong>{g.id}</strong> · {g.factIds.length} фактов · {g.mandatoryIds.length} обязательных<br/>{JSON.stringify(g.scope)}</span></label>)}</div>
 <div className="ai-row"><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Предыдущая страница</button><span>{index+1}/{pages}</span><button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Следующая страница</button></div>
 <p>Выбранная модель: {ai.model?.modelId??"не выбрана"}</p>{eligibleProxy(ai.model)?<p className="ai-note">Удалённая обработка, возможна оплата. {prepared.proxyPublicApproved?"Источник утверждён сервером.":"Источник не утверждён: передача заблокирована. Для заведомо открытых данных оператор может добавить sourceSha256 в локальную конфигурацию и перезапустить сервер."}</p>:null}<label className="ai-group"><input type="checkbox" checked={confirmed} disabled={!!stage} onChange={e=>setConfirmed(e.target.checked)}/>{eligibleProxy(ai.model)?"Разрешаю передачу выбранных открытых данных в Ollama Cloud через приложение; понимаю, что возможна оплата.":"Разрешаю анализ выбранных данных указанной локальной моделью в рамках LOCAL_ONLY."}</label>
 <button type="button" className="primary-small" disabled={!canAnalyze} onClick={analyze}>Выполнить научный анализ</button></div>:null}
 {record?<ReportView key={record.id} record={record} save/>:null}</>}
 </div>;
}

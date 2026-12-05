import React,{useState,useRef,useEffect,useImperativeHandle,forwardRef} from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {analyzeBatch} from "./patternAnalysis.js";
import {symbolicFormula} from "./symbolicPattern.js";
import {freezeProspective,finishProspective} from "./prospectivePattern.js";
import {runBatchPool} from "./batchPool.js";
import {batchPlan,batchAxes} from "./batchStudy.js";
import {patternRegistry,DASHBOARD_SCHEMA} from "./sensitivityDashboard.js";
const fmt=v=>v===null||v===undefined?"—":typeof v==="number"?v.toLocaleString("ru-RU",{maximumFractionDigits:6}):String(v);
const condition=r=>r.conditions.length?r.conditions.map(c=>c.factor+" "+(c.side==="equal"?"=":c.side==="low"?"≤":">")+" "+fmt(c.cut)).join(" ∧ "):"Вся область";
function save(r){const u=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="imas_e2_patterns.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
const PatternPanel=forwardRef(function PatternPanel({records,config,complete,onBusyChange},ref){
 const policies=[...new Set(records.flatMap(r=>r.summary.map(v=>v.policy)))],metrics=["loss","coverage","miss","false","failed","upperRisk","tight"].filter(k=>records.some(r=>r.summary.some(v=>Number.isFinite(v[k]))));
 const [metric,setMetric]=useState("loss"),[candidate,setCandidate]=useState(""),[baseline,setBaseline]=useState(""),[threshold,setThreshold]=useState("0.8"),[margin,setMargin]=useState("0"),[minN,setMinN]=useState("12"),[target,setTarget]=useState("0.75"),[seed,setSeed]=useState("20261127"),[report,setReport]=useState(null),[error,setError]=useState("");
 const cand=candidate||policies.at(-1)||"",base=baseline|| (policies.length>1?policies[0]:"__threshold");
 const [frozen,setFrozen]=useState(null),[prospective,setProspective]=useState(null),[freshN,setFreshN]=useState("64"),[challengeN,setChallengeN]=useState("16"),[busy,setBusy]=useState(false),[phase,setPhase]=useState(""),[attempted,setAttempted]=useState(false);
 const pool=useRef(null),generation=useRef(0);
 useEffect(()=>{onBusyChange?.(busy);},[busy,onBusyChange]);
 useImperativeHandle(ref,()=>({start:()=>run(),stop:()=>stopFresh(),newSeed:()=>change(setSeed,String((+seed+1)>>>0||1))}));
 useEffect(()=>()=>{generation.current++;pool.current?.terminate();},[]);
 const settings=()=>({metric,candidate:cand,baseline:base==="__threshold"?null:base,threshold:+threshold,direction:["coverage","tight"].includes(metric)?"higher":"lower",margin:+margin,minN:+minN,target:+target,seed:+seed,maxRules:5});
 function freeze(){
  try{
   if(busy||attempted)throw Error("Семейство уже запускалось; повторная проверка не входит в исходный бюджет");
   if(![threshold,margin,minN,target,seed,freshN,challengeN].every(v=>v.trim()!==""&&Number.isFinite(+v)))throw Error("Проверьте параметры");
   const entropy=crypto.getRandomValues(new Uint32Array(1))[0]||1;
   setFrozen(freezeProspective(config,records,settings(),{confirmationN:+freshN,challengeN:+challengeN,poolN:Math.max(64,4*+challengeN),seed:entropy}));setProspective(null);setError("");setPhase("План заморожен, исходы ещё не рассчитаны");
  }catch(e){setError(e.message||String(e));}
 }
 function runFresh(){
  if(!frozen||busy||attempted)return;
  setAttempted(true);setBusy(true);setError("");const token=++generation.current,a=[],b=[],f=frozen;
  const fail=e=>{if(token!==generation.current)return;setBusy(false);setError(e.message||String(e));setPhase("Проверка прервана; выводы не сформированы");};
  const run=(config,plan,buffer,label,done)=>{
   setPhase(label+": 0 / "+plan.length);
   pool.current=runBatchPool({config,plan,index:0,onWave:async wave=>{if(token===generation.current){buffer.push(...wave);setPhase(label+": "+buffer.length+" / "+plan.length);}},onDone:()=>{if(token===generation.current)done();},onError:fail});
  };
  run(f.freshConfig,f.freshPlan,a,"Независимая проверка",()=>run(f.challengeConfig,f.challengePlan,b,"Целевые контрпримеры",()=>{
   try{setProspective(finishProspective(f,a,b));setPhase("Обе фазы завершены");setBusy(false);}catch(e){fail(e);}
  }));
 }
 function stopFresh(){generation.current++;pool.current?.terminate();setBusy(false);setPhase("Проверка остановлена; частичные исходы не используются");}

 function run(){try{
  if(!complete)throw Error("Завершите серию");
  if(![threshold,margin,minN,target,seed].every(v=>v.trim()!==""&&Number.isFinite(Number(v)))||!Number.isInteger(+seed)||+seed<1||+seed>4294967295)throw Error("Проверьте числовые параметры");
  const direction=["coverage","tight"].includes(metric)?"higher":"lower";
  setReport(analyzeBatch(records,batchPlan(config),batchAxes(config).map(a=>a.factor),{metric,candidate:cand,baseline:base==="__threshold"?null:base,threshold:+threshold,direction,margin:+margin,minN:+minN,target:+target,seed:+seed,maxRules:5}));setError("");
 }catch(e){setReport(null);setError(e.message||String(e));}}
 const registry=patternRegistry(report,prospective);
 const change=(setter,v)=>{if(busy||attempted)return;setter(v);setReport(null);setError("");if(!attempted)setFrozen(null);};
 return <ExperimentPanel researchRole="primary" title="Выявление закономерностей и контрпримеров" subtitle="Поиск правил на одной половине конфигураций, оценка фиксированных правил на другой">
 <p className="r27-note">Единица анализа — конфигурация, не повтор. Положительный эффект означает улучшение. Для уже рассчитанной серии проверка описательная, без p-значений. Подбор настроек после просмотра результатов не является независимой проверкой.</p>
 <div className="r27-result-tools"><label>Показатель <select aria-label="Показатель закономерности" value={metric} onChange={e=>change(setMetric,e.target.value)}>{metrics.map(k=><option key={k} value={k}>{({loss:"Потери",coverage:"Автоматизация",miss:"Пропуск",false:"Ложная реакция",failed:"Отказы",upperRisk:"Верхняя граница риска",tight:"Нижняя граница автоматизации"})[k]}</option>)}</select></label>
 <label>Исследуемая политика <select aria-label="Исследуемая политика" value={cand} onChange={e=>change(setCandidate,e.target.value)}>{policies.map(k=><option key={k}>{k}</option>)}</select></label>
 <label>Базовая политика <select aria-label="Базовая политика" value={base} onChange={e=>change(setBaseline,e.target.value)}><option value="__threshold">Заданный уровень метрики</option>{policies.map(k=><option key={k}>{k}</option>)}</select></label></div>
 <div className="r27-result-tools">{base==="__threshold"?<label>Уровень <input aria-label="Уровень метрики" type="number" step=".01" value={threshold} onChange={e=>change(setThreshold,e.target.value)}/></label>:null}
 <label>Минимальный эффект <input aria-label="Минимальный эффект" type="number" min="0" step=".01" value={margin} onChange={e=>change(setMargin,e.target.value)}/></label><label>Минимум конфигураций <input aria-label="Минимум конфигураций в правиле" type="number" min="2" step="1" value={minN} onChange={e=>change(setMinN,e.target.value)}/></label><label>Целевая доля успехов <input aria-label="Целевая доля успехов" type="number" min=".51" max=".99" step=".01" value={target} onChange={e=>change(setTarget,e.target.value)}/></label><label>Зерно разбиения <input aria-label="Зерно разбиения" type="number" min="1" value={seed} onChange={e=>change(setSeed,e.target.value)}/></label></div>
 <div className="r27-result-tools"><button type="button" disabled={!complete||!policies.length||busy} onClick={run}>Выявить закономерности</button>{report?<button type="button" onClick={()=>save(report)}>Скачать анализ JSON</button>:null}</div>
 {error?<p role="alert">{error}</p>:null}
 {registry.length?<section data-testid="sensitivity-hypothesis-registry"><h4>Реестр научных гипотез и контрпримеров</h4><p>Номера правил локальны для каждого семейства. Разбиение исходной серии — описательная проверка; проспективный тест относится к доле успехов замороженного правила, не к универсальному закону.</p><div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Семейство","Условие","Поиск N / эффект","Проверка N / эффект","Новая iid N / доля успехов","p Холма","Статус","Обратный эффект / исключения"].map(n=><th key={n}>{n}</th>)}</tr></thead><tbody>{registry.map(r=><tr key={r.family+":"+r.id}>{[r.family==="retrospective"?"Разбиение":"Проспективное",condition(r),fmt(r.discovery?.n)+" / "+fmt(r.discovery?.mean),fmt(r.confirmation?.n)+" / "+fmt(r.confirmation?.mean),fmt(r.fresh?.n)+" / "+fmt(r.fresh?.fraction),fmt(r.pHolm),({insufficient:"Недостаточно данных",descriptive_support:"Описательная поддержка",not_reproduced:"Не воспроизведено",prospective_support:"Поддержка доли успехов (Холм)",prospective_not_established:"Не установлено проспективно",not_evaluated:"Не проверено"})[r.status]??r.status,r.opposite+" / "+r.exceptions.length].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div><details className="advanced"><summary>Контрпримеры и источники проверок</summary>{registry.map(r=><div key={r.family+":"+r.id}><h5>{r.family==="retrospective"?"Разбиение":"Проспективное"}: правило {r.id}: {condition(r)}</h5><p>Исключений: {r.exceptions.length}; обратных эффектов: {r.opposite}.</p><pre>{JSON.stringify(r.exceptions.slice(0,10),null,2)}</pre></div>)}<p>До 10 исключений на правило в интерфейсе; полный реестр в JSON.</p></details><button type="button" onClick={()=>save({schema:DASHBOARD_SCHEMA,registry,settings:report?.settings??prospective?.frozenPlan?.settings,split:report?.split,scope:prospective?.scope??report?.warning})}>Скачать реестр гипотез JSON</button></section>:null}
 {report?<><p>Поиск: {report.discoveryN}; проверка: {report.confirmationN}; рассмотрено правил: {report.examined}; отобрано: {report.rules.length}.</p><div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Правило","Поиск N","Средний эффект","Доля успехов","Проверка N","Средний эффект","Доля успехов","Исключений","Статус"].map((k,i)=><th key={i}>{k}</th>)}</tr></thead><tbody>{report.rules.map(r=><tr key={r.id}>{[condition(r),r.discovery.n,r.discovery.mean,r.discovery.fraction,r.confirmation.n,r.confirmation.mean,r.confirmation.fraction,r.exceptions.length,({insufficient:"Недостаточно данных",descriptive_support:"Описательно воспроизведено",not_reproduced:"Не воспроизведено"})[r.status]].map((v,i)=><td key={i}>{fmt(v)}</td>)}</tr>)}</tbody></table></div>
 {report.polynomial?<><h4>Полиномиальная аппроксимация</h4><p>Степень: {report.polynomial.model.degree}; RMSE поиска: {fmt(report.polynomial.discovery.rmse)}; RMSE проверки: {fmt(report.polynomial.confirmation.rmse)}; R² проверки: {fmt(report.polynomial.confirmation.r2)}.</p><p>Нормированные переменные z = (x − центр) / масштаб. Коэффициенты: {report.polynomial.model.powers.map((p,i)=>fmt(report.polynomial.model.coefficients[i])+" × "+(p.map(j=>"z("+report.axes[j]+")").join("·")||"1")).join("; ")}.</p><p className="r27-note">{report.polynomial.scope}</p></>:null}{report.symbolic?<><h4>Разреженная символическая регрессия</h4><p>{symbolicFormula(report.symbolic.model)}</p><p>RMSE поиска: {fmt(report.symbolic.discovery.rmse)}; RMSE проверки: {fmt(report.symbolic.confirmation.rmse)}; рассмотрено моделей: {report.symbolic.examined}.</p><details className="advanced"><summary>Нормировка и состав словаря</summary><pre>{JSON.stringify(report.symbolic.model.context,null,2)}</pre></details><p className="r27-note">{report.symbolic.scope}</p></>:null}<h4>Контрпримеры и случаи ниже минимального эффекта</h4><div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Правило","Конфигурация",...report.axes,"Эффект","Тип"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{report.rules.flatMap(r=>r.exceptions).slice(0,200).map((v,i)=><tr key={i}>{[v.rule,v.case,...report.axes.map(k=>v[k]),v.gain,({opposite:"Обратный эффект",tie:"Нулевой эффект",below_margin:"Ниже порога"})[v.kind]].map((x,j)=><td key={j}>{fmt(x)}</td>)}</tr>)}</tbody></table></div><p className="r27-note">До 200 строк на экране. Полный протокол, разбиение, условия и зерна — в экспорте анализа. {report.warning}</p></>:null}

 <h4>Проспективная проверка и целевой поиск контрпримеров</h4>
 <p className="r27-note">Только непрерывные числовые факторы специализированной модели. Правила, словарь, зерна, объём и кандидаты контрпримеров фиксируются до расчёта новых исходов. Целевой поиск не участвует в биномиальном тесте. Повторные кампании требуют отдельного бюджета ошибки.</p>
 <div className="r27-result-tools"><label>Новых iid-конфигураций <input type="number" min="16" max="256" value={freshN} disabled={busy||attempted} onChange={e=>{setFreshN(e.target.value);setFrozen(null);}}/></label><label>Целевых конфигураций <input type="number" min="4" max="64" value={challengeN} disabled={busy||attempted} onChange={e=>{setChallengeN(e.target.value);setFrozen(null);}}/></label><button type="button" disabled={busy||attempted||!complete} onClick={freeze}>Заморозить проспективный план</button>{frozen?<button type="button" onClick={()=>save(frozen)}>Скачать замороженный план</button>:null}<button type="button" disabled={!frozen||busy||attempted} onClick={runFresh}>Выполнить независимую проверку</button>{busy?<button type="button" onClick={stopFresh}>Остановить проверку</button>:null}</div>
 {phase?<p role="status">{phase}</p>:null}
 {frozen?<p>Заморожено правил: {frozen.frozen.rules.length}; независимых единиц: {frozen.freshPlan.length}; целевых единиц: {frozen.challengePlan.length}; зерно: {frozen.seed}.</p>:null}
 {prospective?<><button type="button" onClick={()=>save(prospective)}>Скачать полный протокол проверки</button><div className="r27-table-scroll"><table className="r27-table"><thead><tr>{["Правило","N iid","Доля успехов","p Холма","Значимо","N целевых","Целевых исключений"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{prospective.fresh.rules.map((r,i)=><tr key={r.id}>{[condition(r),r.confirmation.n,r.confirmation.fraction,r.pHolm,r.significant?"да":"нет",prospective.targeted.rules[i].confirmation.n,prospective.targeted.rules[i].exceptions.length].map((v,j)=><td key={j}>{fmt(v)}</td>)}</tr>)}</tbody></table></div><p>{prospective.scope}</p><p>Все целевые контрпримеры и первичные расчёты доступны в полном протоколе.</p></>:null}
 </ExperimentPanel>;
});
export default PatternPanel;

import {DecisionFocus} from "../StudyFocus.jsx";
import {ResearchDisclosure} from "./ResearchPresentation.jsx";
import {coverageEvidence} from "./a1Correctness.js";
import {METHOD_COLORS} from "./presentationCatalog.js";
import {StabilityPanel} from "./StabilityPanel.jsx";
import {VerificationPanel} from "./VerificationPanel.jsx";
import {ExtendedStudyPanel} from "./ExtendedStudyPanel.jsx";
import {PatternStudyPanel} from "./PatternStudyPanel.jsx";
import {MonteCarloPanel} from "./MonteCarloPanel.jsx";
import React,{forwardRef,useEffect,useImperativeHandle,useMemo,useRef,useState} from "react";
import {BarChart,Bar,LineChart,Line,CartesianGrid,XAxis,YAxis,Tooltip,Legend,ResponsiveContainer,ReferenceLine} from "recharts";
import {ExperimentLayout,ExperimentPanel,ExperimentKpi,ExperimentParameterTooltip,ExperimentProgress} from "../ExperimentLayout.jsx";
import {VERSION,DEFAULTS,METHODS,SCENARIOS,geometry,validate,units,theta,radius,laws,resolveScenario} from "./kernel.js";
import {auditRecord,scopeEvidence,runEvidence,presentationResults,scientificConclusions} from "./generalAcceptance.js";
import {EvidenceStatus,ScientificFindings} from "./GeneralEvidence.jsx";
import {methodLabel,methodShortLabel,resolveGeneralContext} from "./generalResults.js";
import {heatScore} from "./generalAnalytics.js";
import {COMPARISON_METRICS,metricExplanation} from "./e2HelpCatalog.js";
import {AnalysisPanels,KpiDetails} from "./GeneralAnalytics.jsx";
import A1P2Panel from "./A1P2Panel.jsx";
import {ObservationControls,ObservationMap,useObservation,AdmissionReasonMass} from "./ObservationPanel.jsx";
import {keyFor,load,save,remove} from "./storage.js";
import {loadBundledFixture} from "./autonomousData.js";
import {E2_AREAS,E2_SERVICES,DEFAULT_AREA,areaById,resolveNavigation} from "./researchNavigation.js";
export const TITLE="Модель распределённой поддержки принятия решений интеллектуальными агентами по обеспечению кибербезопасности в условиях неопределённости и информационной зависимости агентов";
const AUTHOR="Автор · ктн Ушаков И.А.";
const SERIES={fixed:"Основное сравнение",matched:"Равная автоматизация",cost:"Стоимость эскалации",sensitivity:"Объём калибровки",validity:"Статистические гарантии",validation:"Независимая валидация",control:"Контроль реализации",all:"Все серии статьи"};
const LABEL={escalation:"Передача оператору",correct_auto:"Правильные автоматические решения",error_given_auto:"Ошибка среди автоматических решений",miss_given_threat:"Пропуск при наличии угрозы",false_given_no_threat:"Ложное реагирование при отсутствии угрозы",true_positive:"Правильное защитное реагирование",true_negative:"Правильное продолжение наблюдения",threat_prior:"Вероятность угрозы",assumptionsByDesign:"Предпосылки по конструкции сценария",diagnosticStatus:"Независимая диагностика",certificateApplicable:"Область сертификата",alpha:"Уровень ошибки",scenario:"Сценарий",method:"Метод",coverage:"Автоматизация",loss:"Ожидаемые потери",miss:"Пропуск угрозы",false:"Ложное реагирование",posterior_mass:"Покрытие интервалом",width:"Ширина интервала",nominal:"Номинальная автоматизация",lower:"Исходная граница",lower_tight:"Уточнённая граница",risk_violation_mass:"Нарушение ограничения риска",calibration_included:"Калибровочный закон в множестве",assumptionsValid:"Условия сертификата",n:"Объём M",rep:"Калибровка",reps:"Повторов",cost:"Цена эскалации",crossing_coverage:"Масса допуска пересекающих порог интервалов",baseline:"Базовый метод",difference:"Разность потерь",upper:"Верхняя граница ДИ",family:"Число контрастов",exact_coverage:"Точная автоматизация",mc_coverage:"Монте-Карло",exact_loss:"Точные потери",mc_loss:"Потери Монте-Карло",se:"Стандартная ошибка",size:"Запросов",box_lp_error:"Ошибка LP M9",l1_lp_error:"Ошибка LP L1",sampled_min_coverage:"Минимум по допустимым законам"};
const COLORS=METHOD_COLORS;
const FRACTIONS=new Set(["width","escalation","correct_auto","error_given_auto","miss_given_threat","false_given_no_threat","true_positive","true_negative","threat_prior","alpha","coverage","miss","false","posterior_mass","nominal","lower","lower_tight","risk_violation_mass","calibration_included","crossing_coverage","exact_coverage","mc_coverage","sampled_min_coverage"]);
const fmt=(v,d=6)=>typeof v==="number"&&Number.isFinite(v)?v.toLocaleString("ru-RU",{maximumFractionDigits:d}):"—";
const format=(k,v,table)=>v==null?"—":k==="pp"?fmt(v*100,4)+" п.п.":k==="scenario"?"S"+v:k==="method"||k==="baseline"?methodLabel(v):k==="assumptionsValid"||k==="assumptionsByDesign"?(v?"Номинальные по конструкции":"Не заявлены для тестового закона"):k==="diagnosticStatus"&&v==="not_tested"?"Не проводилась":k==="certificateApplicable"?(v==="conditional_on_calibration_event"?"Условно на событии калибровки":"Не заявлен"):typeof v==="number"?(k.endsWith("_error")?v.toExponential(3):FRACTIONS.has(k)&&!(table==="paired"&&k==="lower")?fmt(v*100,4)+" %":fmt(v)):String(v);
function Field({label,value,onChange,disabled,min,max,step=1,note}){return <label className="field r27-setting-field"><span className="field-label"><span>{label}</span><ExperimentParameterTooltip text={note}/></span><input aria-label={label} type="number" min={min} max={max} step={step} value={Number.isFinite(value)?value:""} disabled={disabled} onChange={e=>onChange(e.target.value===""?NaN:Number(e.target.value))}/></label>;}
function Choice({label,value,onChange,disabled,choices}){return <label className="field r27-setting-field"><span className="field-label">{label}</span><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)} disabled={disabled}>{choices.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>;}
function Settings({c,update,running,start,stop,reset,clear,fixtureHash}){
 const locked=running||c.mode==="article";
 let dimension="—";try{dimension=geometry(validate(c)).size.toLocaleString("ru-RU");}catch{}
 const f=(k,label,min,max,step,note)=><Field key={k} label={label} min={min} max={max} step={step} value={c[k]} onChange={v=>update(k,v)} disabled={locked} note={note}/>;
 return <aside className="sidebar r27-unified-settings"><div className="sidebar-scroll">
  <h2>Параметры эксперимента</h2>
  <Choice label="Режим исследования" value={c.mode} disabled={running} onChange={v=>update("mode",v)} choices={[["article","Воспроизведение статьи"],["custom","Пользовательское исследование"]]}/>
  <Choice label="Экспериментальная серия" value={c.series} disabled={running} onChange={v=>update("series",v)} choices={Object.entries(SERIES)}/>
  {c.mode==="custom"?<Choice label="Сценарий" value={c.scenario} disabled={running} onChange={v=>update("scenario",+v)} choices={SCENARIOS.map((v,i)=>[i+1,"S"+(i+1)+" — "+v])}/>:<p className="r27-note">Фиксированные параметры публикации. Первичные частоты формируются независимым эталоном Python.</p>}
  {c.mode==="custom"?<div className="sidebar-section"><h3>Фактические параметры сценария</h3>{Object.entries(resolveScenario(c,c.scenario)).filter(([,v])=>v!==null).map(([k,v])=><Field key={k} label={({delivery:"Вероятность доставки (номинальная)",shiftU:"S4: тестовое u первой группы",shiftRho:"S4: тестовая корреляция первой группы",crossWeight:"S7: вес общей компоненты",positiveDelivery:"S8: доставка положительного сообщения",negativeDelivery:"S8: доставка отрицательного сообщения"})[k]} value={v} min={0} max={1} step={.01} disabled={running} onChange={v=>{if(Number.isFinite(v)&&v>=0&&v<=1)update("scenarioParameters",{...resolveScenario(c,c.scenario),[k]:v});}}/>)}<p className="r27-note">S1: корреляция равна нулю; S6: закон минимальной дисперсии. В остальных сценариях используются заданные групповые параметры. Стоимость и чувствительность в пользовательском режиме относятся к выбранному сценарию.</p></div>:null}
  <div className="sidebar-section"><h3>Информационные группы</h3><p className="r27-note">{c.groups.reduce((a,b)=>a+b,0)} агентов · {dimension} конфигураций</p>
  {c.groups.map((n,g)=><details className="advanced" key={g}><summary>Группа {g+1} · {n} агентов</summary><div className="advanced-body">
   <Field label={"n"+(g+1)+" — число агентов"} value={n} min={2} max={30} disabled={locked} onChange={v=>update("groups",c.groups.map((a,i)=>i===g?v:a))}/>
   {[0,1].map(x=><Field key={x} label={"u"+(g+1)+x+" — P(Y=1 | X="+x+")"} value={c.u[x][g]} min={0} max={1} step={.01} disabled={locked} onChange={v=>update("u",c.u.map((a,i)=>i===x?a.map((p,j)=>j===g?v:p):a))}/>)}
   <Field label={"ρ"+(g+1)+" — базовая корреляция"} value={c.rho[g]} min={0} max={1} step={.01} disabled={locked||[1,6].includes(c.scenario)} onChange={v=>update("rho",c.rho.map((a,i)=>i===g?v:a))}/>
   <p className="r27-note">Радиус L1: {fmt(radius(c,n,c.m))}</p>
  </div></details>)}</div>
  <div className="sidebar-section"><h3>Калибровка и статистика</h3>
   {f("m","M — наблюдений на условный закон",1,1000000,1,"Частоты полного группового счётчика, отдельно для каждого состояния.")}
   {f("reps","R — число калибровок",1,100,1,"Независимые калибровки, а не число перечисленных конфигураций.")}
   {f("seed","Начальное зерно генератора",1,4294967295,1)}
   {f("prior","π — вероятность угрозы",.000001,.999999,.01)}
   {f("alpha","α — вероятность ошибки",.000001,.999999,.01)}
   {f("target","γ — требуемая автоматизация",0,1,.01)}
  </div>
  <div className="sidebar-section"><h3>Матрица потерь</h3>
   {f("b","b — пропуск угрозы",.000001,1000,.1)}
   {f("f","f — ложное реагирование",.000001,1000,.1)}
   {f("d","d — правильное реагирование",0,1000,.1)}
   {f("c","c — цена эскалации",0,1000,.05)}
   <p className="r27-note">Порог предпочтения: {fmt(theta(c))}; критическая цена: {fmt(c.b*theta(c))} усл. ед.</p>
  </div>
  <details className="advanced"><summary>Воспроизводимость</summary><div className="advanced-body">
   <p className="r27-note">{fixtureHash?"SHA-256: "+fixtureHash.slice(0,16)+"…":"В режиме статьи используется поставляемый со стендом эталонный набор с закреплённым SHA-256."}</p>
   <button type="button" className="r27-settings-reset" onClick={clear} disabled={running}>Удалить сохранённую серию</button>
   <button type="button" className="r27-settings-reset" onClick={reset} disabled={running}>Восстановить параметры по умолчанию</button>
  </div></details>
 </div><button type="button" className="run-button" onClick={start} disabled={running}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8 18.4 12 7 19.2Z" fill="none" stroke="currentColor" strokeWidth="1.8"/></svg>{running?"Выполняется…":"Запустить эксперимент"}</button>{running?<button type="button" className="r27-settings-stop" onClick={stop}>Остановить расчёт</button>:null}</aside>;
}
function Table({rows,table}){if(!rows?.length)return <div className="r27-summary-empty">Результаты появятся после завершения расчёта.</div>;const cols=[...new Set(rows.flatMap(Object.keys))];return <div className="r27-table-scroll"><table className="r27-table"><thead><tr>{cols.map(k=><th key={k}>{table==="paired"&&k==="lower"?"Нижняя граница ДИ":LABEL[k]||k}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{cols.map(k=><td key={k}>{format(k,r[k],table)}</td>)}</tr>)}</tbody></table></div>;}
function Topology({groups,sample,onExportSvg}){
 const [stage,setStage]=useState(3);useEffect(()=>setStage(3),[sample]);const action=sample?(sample.action===null?"Случайный допуск: "+fmt(sample.admissionProbability*100,2)+"%": ["Продолжить наблюдение","Защитное реагирование","Передать оператору"][sample.action]):"—";
 const [playing,setPlaying]=useState(false);useEffect(()=>{if(!playing)return;const t=setInterval(()=>setStage(v=>{if(v>=3){setPlaying(false);return v;}return v+1;}),750);return ()=>clearInterval(t);},[playing]);
 const phases=["Локальные оценки","Групповые счётчики","Апостериорный интервал","Рекомендация"];
 return <section className="r27-replay r27-replay-compact" aria-label="Информационная структура ИМАС"><div className="r27-replay-heading"><div><h3>Информационная структура ИМАС</h3><p>Этапы одного цикла формирования рекомендации, не временная динамика атаки.</p></div><div className="r27-replay-heading-actions"><strong>Этап {stage+1}/4</strong>{onExportSvg?<button className="r27-export-control" type="button" onClick={onExportSvg}>SVG</button>:null}</div></div>
 <div className="r27-playback-figure"><svg viewBox="0 0 550 320" className="r27-playback-svg" role="img" aria-label="Три информационные группы и отдельный координатор">
  {groups.map((n,g)=>{const x=7+g*181,cols=6,delta=23;const [m,k]=sample?.pairs[g]||[0,0];return <g key={g}><rect x={x} y="8" width="174" height="163" rx="7" fill="#f7fbff" stroke="#95abc0"/><text x={x+87} y="24" fontSize="12" fontWeight="700" fill="#224766" textAnchor="middle">Группа {g+1} · n={n}</text>
  {Array.from({length:Math.max(0,Math.min(30,n||0))},(_,i)=>{const px=x+28+(i%cols)*delta,py=43+Math.floor(i/cols)*22;const state=!sample?"не рассчитано":i<k?"1":i<m?"0":"нет сообщения";return <g key={i}><circle cx={px} cy={py} r="9" fill={!sample?"#e3e8ed":i<k?"#0a947b":i<m?"#6ca6df":"#e3e8ed"} stroke="#638199"/><text x={px} y={py+3} textAnchor="middle" fontSize="8" fill="#1c344d">{i+1}</text><title>{state}</title></g>;})}
  <text x={x+87} y="158" textAnchor="middle" fontSize="12" fill="#224766">{stage>=1&&sample?"m="+m+", k="+k:"m=—, k=—"}</text><path d={"M"+(x+87)+" 171 V188 L275 202"} stroke="#95abc0" strokeWidth="1.5" fill="none"/></g>;})}
  <rect x="142" y="202" width="266" height="49" rx="7" fill="#e3eff8" stroke="#6ca6df"/><text x="275" y="219" textAnchor="middle" fontSize="12" fontWeight="700" fill="#224766">Координационный агент (отдельный)</text><text x="275" y="238" textAnchor="middle" fontSize="12" fill="#224766">{stage>=2&&sample?"p ∈ ["+fmt(sample.lo,4)+"; "+fmt(sample.hi,4)+"]":"p ∈ [—; —]"}</text><path d="M275 251 V267" stroke="#95abc0"/><rect x="112" y="268" width="326" height="36" rx="6" stroke="#95abc0" fill={sample&&stage===3&&sample.action===2?"#fff1d9":"#f2f7fb"}/><text x="275" y="290" textAnchor="middle" fontSize="12" fill="#224766">{stage===3?action:phases[stage]}</text>
 </svg></div>
 <div className="r27-playback-controls"><button type="button" onClick={()=>{setStage(0);setPlaying(false);}}>В начало</button><button type="button" className="r27-play-main" aria-label={playing?"Пауза":"Воспроизвести"} onClick={()=>{if(stage===3&&!playing)setStage(0);setPlaying(v=>!v);}}>{playing?"Пауза":"Воспроизвести"}</button><input type="range" aria-label="Выбор этапа" min="0" max="3" value={stage} onChange={e=>{setStage(+e.target.value);setPlaying(false);}}/></div>
 <p className="r27-note">{sample?"S"+sample.scenario+", M"+sample.method+", калибровка "+(sample.rep+1)+": W₀="+fmt(sample.risk0)+"; W₁="+fmt(sample.risk1)+". P(допуск)="+fmt(sample.admissionProbability*100,2)+"%. "+(sample.action===null?"При допуске: "+["наблюдение","защитное реагирование"][sample.automaticAction]+". ":"")+"Конфигурация данной калибровки; порядок агентов условен.":"Выберите отдельную калибровку в текущей серии, чтобы увидеть решение выбранного метода. Для агрегированных и контрольных результатов схема не подменяется примером M6."}</p></section>;
}
function Matrix({rows,metric}){const ss=[...new Set(rows.map(r=>r.scenario))].filter(Number.isFinite),mm=[...new Set(rows.map(r=>r.method))].filter(Number.isFinite),values=rows.map(r=>r[metric]).filter(Number.isFinite),max=Math.max(...values,1e-15);
 return <ExperimentPanel title="Сравнительная матрица по сценариям и методам" subtitle={(LABEL[metric]||metric)+" · нормировка внутри сценария; зелёный — относительное предпочтение, синий — нейтральная шкала"} className="r27-panel r27-comparison-matrix">{ss.length&&mm.length?<div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Сценарий</th>{mm.map(m=><th key={m} title={methodLabel(m)}>{methodShortLabel(m)}</th>)}</tr></thead><tbody>{ss.map(s=><tr key={s}><th>S{s}</th>{mm.map(m=>{const v=rows.find(r=>r.scenario===s&&r.method===m)?.[metric],h=heatScore(rows.filter(r=>r.scenario===s).map(r=>r[metric]),v,metric);return <td key={m} style={{background:h?"rgba("+(h.direction===0?"24,104,173":"10,148,123")+","+(.07+.40*h.score)+")":undefined}} title={h?.direction===0?"Насыщенность значения, без оценки предпочтения":"Относительное предпочтение внутри сценария"}>{format(metric,v)}</td>;})}</tr>)}</tbody></table></div>:<p className="r27-summary-empty">Сравнительные показатели появятся после расчёта соответствующей серии.</p>}</ExperimentPanel>;
}
function SeriesChart({rows,metric,axis="scenario",line=false,critical=null,methods=METHODS}){
 const ids=[...new Set(rows.map(r=>r[axis]))].sort((a,b)=>a-b);const ms=[...new Set(rows.map(r=>r.method))].filter(m=>methods.includes(m));
 const data=ids.map(id=>({x:axis==="scenario"?"S"+id:id,...Object.fromEntries(ms.map(m=>["M"+m,rows.find(r=>r[axis]===id&&r.method===m)?.[metric]??null]))}));const Chart=line?LineChart:BarChart,Series=line?Line:Bar;
 return <ResponsiveContainer width="100%" height={285}><Chart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#e0e8f0"/><XAxis dataKey="x" type={axis==="scenario"?"category":"number"} domain={["dataMin","dataMax"]} tick={{fontSize:11}}/><YAxis domain={FRACTIONS.has(metric)?[0,1]:[0,"auto"]} tickFormatter={v=>FRACTIONS.has(metric)?fmt(v*100,1)+"%":fmt(v,2)}/><Tooltip formatter={(v,n)=>[format(metric,v),n]}/><Legend/>{critical!==null?<ReferenceLine x={critical} stroke="#7955a8" strokeDasharray="4 3" label="c*"/>:null}{ms.map(m=><Series key={m} dataKey={"M"+m} name={methodLabel(m)} fill={COLORS[m]} stroke={COLORS[m]} strokeWidth={2} strokeDasharray={m===10?"5 3":undefined} isAnimationActive={false}/>)}</Chart></ResponsiveContainer>;
}
function MultiChart({rows,axis,fields,line=false}){const Chart=line?LineChart:BarChart,Series=line?Line:Bar;const colors=["#2164ba","#7955a8","#0a947b","#db6b38"];
 return <ResponsiveContainer width="100%" height={270}><Chart data={rows.map(r=>({...r,x:axis==="scenario"?"S"+r[axis]+(r.assumptionsValid===false?"*":""):r[axis]}))}><CartesianGrid strokeDasharray="3 3" stroke="#e0e8f0"/><XAxis dataKey="x" type={axis==="scenario"?"category":"number"} domain={["dataMin","dataMax"]}/><YAxis domain={fields.every(k=>FRACTIONS.has(k))?[0,1]:[0,"auto"]} tickFormatter={v=>fields.every(k=>FRACTIONS.has(k))?fmt(v*100,1)+"%":fmt(v,3)}/><Tooltip formatter={(v,n)=>[format(fields.find(k=>LABEL[k]===n)||n,v),n]}/><Legend/>{fields.map((f,i)=><Series key={f} dataKey={f} name={LABEL[f]} fill={colors[i]} stroke={colors[i]} strokeWidth={2} isAnimationActive={false}/>)}</Chart></ResponsiveContainer>;
}
function download(name,text,mime){const url=URL.createObjectURL(new Blob([text],{type:mime})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function csv(rows){const cols=[...new Set(rows.flatMap(Object.keys))],escape=x=>'"'+String(x??"").replaceAll('"','""')+'"';return "\ufeff"+cols.join(";")+"\n"+rows.map(r=>cols.map(k=>escape(r[k])).join(";")).join("\n");}
const passports=[
 ["Автоматизация","Σ P(o)·P(допуск|o)","Все запросы"],
 ["Ожидаемые потери","b·miss + f·false + d·TP + c·(1−coverage)","Условные единицы на запрос"],
 ["Пропуск угрозы","Σ πP(o|1)·P(a₀,допуск|o)","Все запросы, не только угрозы"],
 ["Ложное реагирование","Σ (1−π)P(o|0)·P(a₁,допуск|o)","Все запросы"],
 ["Покрытие интервалом","Σ P(o)·1{p истинное ∈ [p−,p+]}","Масса наблюдений, не частота калибровок"],
 ["Ширина","Σ P(o)·(p+−p−)","Средняя по тестовому закону"],
 ["Гарантируемая доля","max(0, γ̂−D, γ̂−d₁−R≥2)","При принятых допущениях, уровень 1−α"],
 ["Нарушение риска","Σ P(o)·1{допуск и истинный риск>c}","Все запросы"],["Ошибка среди автоматических","(miss+false)/coverage","Не определена при coverage=0"],["Условный пропуск","miss/π","При наличии угрозы; не включает решения оператора"],["Условное ложное реагирование","false/(1−π)","При отсутствии угрозы"],["Правильные автоматические","TP+TN","Все запросы"],["Эскалация","1−coverage","Все запросы"]];
const GeneralDecisions=forwardRef(function GeneralDecisions({navigation,onRuntimeChange,onExportSvg,preset={}},ref){
 const [c,setC]=useState(()=>({...DEFAULTS,...preset})),[records,setRecords]=useState(null),[running,setRunning]=useState(false),[progress,setProgress]=useState(null),[error,setError]=useState(""),[last,setLast]=useState(null),[elapsed,setElapsed]=useState(null),[loaded,setLoaded]=useState(null),[metric,setMetric]=useState("loss"),[requestedSeries,setShown]=useState(preset.series??"fixed"),[phase,setPhase]=useState("idle"),[scenario,setScenario]=useState(3),[method,setMethod]=useState(6),[methods,setMethods]=useState(METHODS),[rep,setRep]=useState(null),[point,setPoint]=useState(null);
 const worker=useRef(null),generation=useRef(0),lastKey=useRef(null),currentLoaded=useRef(null),busy=useRef(false);
 const stop=()=>{if(!busy.current)return;generation.current++;worker.current?.terminate();worker.current=null;busy.current=false;setRunning(false);setPhase("stopped");setError("");};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();busy.current=false;},[]);
 const change=(next)=>{generation.current++;worker.current?.terminate();worker.current=null;busy.current=false;setRunning(false);setPhase("idle");setC(next);setRecords(null);setError("");setProgress(null);setLast(null);setElapsed(null);};
 const update=(k,v)=>change(k==="mode"&&v==="article"?{...DEFAULTS,series:c.series}:k==="scenario"?{...c,scenario:v,scenarioParameters:null}:({...c,[k]:v}));
 const reset=()=>change({...DEFAULTS,...preset});
 const newSeed=()=>change({...c,mode:"custom",seed:Math.max(1,Math.floor(Math.random()*4294967295))});
 const ensureFixture=async()=>{if(currentLoaded.current)return currentLoaded.current;const data=await loadBundledFixture();currentLoaded.current=data;setLoaded(data);return data;};
 const clear=async()=>{if(busy.current)return;const id=generation.current;try{const hash=c.mode==="article"?(await ensureFixture()).hash:null,key=await keyFor(c,hash);if(generation.current!==id||busy.current)return;await remove(key);if(generation.current!==id||busy.current)return;setRecords(null);setProgress(null);setLast(null);setElapsed(null);setPhase("idle");setError("");}catch(e){if(generation.current===id)setError(e.message||String(e));}};
 const start=async()=>{
  if(busy.current)return;busy.current=true;const id=++generation.current,startTime=performance.now();
  setRunning(true);setPhase("running");setError("");setRecords(null);setLast(null);setElapsed(null);
  setShown(c.series==="all"||c.series==="control"?"fixed":c.series);setScenario(c.mode==="custom"?c.scenario:c.series==="validation"?2:3);setMethod(6);setRep(null);setPoint(null);setMetric("loss");
  setProgress({message:"Подготовка E2",completed:0,total:1,percent:0,indeterminate:true});
  try{
   const config=validate(c),data=config.mode==="article"?await ensureFixture():null,key=await keyFor(config,data?.hash),plan=units(config);lastKey.current=key;
   const saved=await load(key,config)||[];if(generation.current!==id)return;
   const loadedEvidence=runEvidence(config,saved,"running");if(!loadedEvidence.integrity)throw Error("Контрольная точка не прошла проверку: "+loadedEvidence.errors.join("; "));
   if(saved.length)setRecords([...saved]);
   const finish=(r,cache=false)=>{if(generation.current!==id)return;const evidence=runEvidence(config,r,"complete");if(!evidence.complete)throw Error("Итоговый аудит плана не пройден: "+evidence.errors.join("; "));setRecords([...r]);setLast(new Date());setElapsed(performance.now()-startTime);setPhase("complete");setProgress({message:cache?"Результат восстановлен из IndexedDB":"Все стадии завершены и сохранены",completed:plan.length,total:plan.length,percent:100});worker.current?.terminate();worker.current=null;busy.current=false;setRunning(false);};
   if(saved.length===plan.length){finish(saved,true);return;}
   setProgress({message:"Вычисление калибровок",completed:saved.length,total:plan.length,percent:100*saved.length/plan.length});
   const w=new Worker(new URL("./worker.js",import.meta.url),{type:"module"});worker.current=w;
   const fail=e=>{if(generation.current!==id)return;w.terminate();worker.current=null;busy.current=false;setError(String(e.message||e));setPhase("failed");setRunning(false);};
   w.onerror=fail;
   w.onmessage=async({data:msg})=>{if(generation.current!==id)return;try{if(msg.type==="error")throw Error(msg.error);if(msg.type==="done"){finish(saved);return;}if(msg.type!=="record"||msg.index!==saved.length+1||JSON.stringify(msg.record.unit)!==JSON.stringify(plan[saved.length]))throw Error("Нарушена последовательность расчёта");
    const checked=auditRecord(config,msg.record,plan[saved.length]);if(!checked.valid)throw Error("Расчётная единица отклонена: "+checked.errors.join("; "));
    saved.push(msg.record);await save(key,saved);if(generation.current!==id)return;setRecords([...saved]);setElapsed(performance.now()-startTime);setProgress({message:"Завершено калибровок: "+saved.length+" / "+plan.length,completed:saved.length,total:plan.length,percent:100*saved.length/plan.length});w.postMessage({type:"continue",index:saved.length});
   }catch(e){fail(e);}};
   w.postMessage({type:"start",config,fixture:data?.fixture||null,index:saved.length});
  }catch(e){if(generation.current===id){busy.current=false;setError(e.message||String(e));setPhase("failed");setRunning(false);}}
 };
 useImperativeHandle(ref,()=>({start,stop,reset,newSeed}));
 useEffect(()=>{onRuntimeChange?.({studyId:"uncertainty",running,seed:c.seed,lastCompletedAt:last,hasResult:!!records?.length,steps:progress?.completed??0,elapsedMs:elapsed});},[running,c.seed,last,records,progress,elapsed,onRuntimeChange]);
 const evidence=useMemo(()=>runEvidence(c,records,phase),[c,records,phase]);
 const result=useMemo(()=>presentationResults(records,c.alpha,evidence),[records,c.alpha,evidence]),tables=result?.tables||{};
 const shown=Object.hasOwn(tables,requestedSeries)?requestedSeries:Object.keys(tables)[0]||requestedSeries;
 const active=resolveGeneralContext(result,records,{series:shown,scenario,method,rep,point},c);
 const {displayRows:rows,comparison,sample,kpi,certificate,effects}=active;
 const conclusions=useMemo(()=>scientificConclusions({result,active,config:c,evidence}),[result,active,c,evidence]);
 const selectedScope=result?scopeEvidence(c,records,active):null;
 const [observation,setObservation]=useState({mode:"likely",index:0});
 const observationRecord=active.rep===null?null:records?.find(r=>r.unit.s===active.scenario&&r.unit.rep===active.rep&&r.rows?.[shown]?.some(v=>v.method===active.method&&(!active.pointKey||v[active.pointKey]===active.point)));
 const observationState=useObservation(c,observationRecord,active,loaded?.fixture,observation);
 const shownSample=observationState?.result?observationState.result.sample:observation.mode==="likely"&&!observationState?.error?sample:null;
 useEffect(()=>setObservation({mode:"likely",index:0}),[shown,active.scenario,active.method,active.rep,active.point]);
 const coverageProof=coverageEvidence(active,evidence),guarantee=coverageProof.value;
 const kpiItems=[["Автоматизация",kpi?.coverage,"Все запросы","coverage"],["Передача оператору",kpi?.escalation,"Все запросы","escalation"],["Ожидаемые потери",kpi?.loss,"Условные единицы на запрос","loss"],["Правильные автоматические решения",kpi?.correct_auto,"Все запросы","correct_auto"],["Ошибки при автоматизации",kpi?.error_given_auto,"Среди автоматических решений","error_given_auto"],["Безусловная масса пропусков",kpi?.miss,"P(X=1,A=a0), все запросы","miss"],["Безусловная масса ложных реакций",kpi?.false,"P(X=0,A=a1), все запросы","false"],["Пропуск при наличии угрозы",kpi?.miss_given_threat,"FN = P(A=a0 | X=1)","miss_given_threat"],["Ложное реагирование при отсутствии угрозы",kpi?.false_given_no_threat,"FP = P(A=a1 | X=0)","false_given_no_threat"],["Нижняя граница автоматизации",guarantee,coverageProof.note,"lower_tight"],["Покрытие интервалом",certificate?.posterior_mass,"Масса наблюдений выбранной политики M6","posterior_mass"],["Ширина интервала",certificate?.width,"Средняя по тестовому закону","width"],["Нарушение ограничения риска",certificate?.risk_violation_mass,"Точная синтетическая масса; не верхняя граница совокупного риска","risk_violation_mass"],["Снижение потерь относительно M3",effects?.loss_reduction_vs_m3,"R(M3) − R(метода), одна серия","loss"],["Разность автоматизации относительно M3",effects?.coverage_delta_vs_m3,"γ(метода) − γ(M3), одна серия","pp"],["Разрыв потерь относительно M10",effects?.loss_gap_vs_m10,"R(метода) − R(эталона)","loss"]];
 const primaryLabels=new Set(["Автоматизация","Ожидаемые потери","Пропуск при наличии угрозы","Ложное реагирование при отсутствии угрозы","Нижняя граница автоматизации","Нарушение ограничения риска"]);
 const payload=()=>({id:"uncertainty",resultStatus:evidence.status,complete:evidence.complete,runEvidence:evidence,scientificConclusions:conclusions,selectedScopeEvidence:selectedScope,scientificAcceptance:false,operationalApproval:false,analyticalView:{observation:observationState?.result||null,observationRequest:observation,metric},modelVersion:VERSION,title:TITLE,author:AUTHOR,config:c,fixtureHash:c.mode==="article"?loaded?.hash:null,elapsedMs:elapsed,records,raw:result.raw,tables:result.tables,selectedContext:{series:active.series,scenario:active.scenario,method:active.method,rep:active.rep,point:active.point,pointKey:active.pointKey,effects,certificate,coverageEvidence:coverageProof},metricIntegrity:{valid:evidence.integrity,scope:"durable prefix arithmetic and exact plan identities; independent acceptance separate",checkedUnits:evidence.completed},limits:"Synthetic; stress scenarios S4/S7/S8 do not claim a certificate. See per-record appliedModel."});
 return <ExperimentLayout aiSourceFactory={evidence.complete&&result?payload:undefined} aiSourceIdentity={evidence.complete&&result?records:null} aiRunning={running} motionResult={last} motionRunning={running} studyId="uncertainty" navigation={navigation} authors={AUTHOR} title={TITLE} description="Статистически обоснованное формирование коллективных рекомендаций при информационной зависимости и неполноте наблюдений." sidebar={<Settings c={c} update={update} running={running} start={start} stop={stop} reset={reset} clear={clear} fixtureHash={loaded?.hash}/>} progress={<ExperimentProgress running={running} progress={progress} interrupted={phase==="failed"||phase==="stopped"}/>} error={error?<div className="error-banner" role="alert">{error}</div>:null}>


 {phase!=="idle"?<EvidenceStatus evidence={evidence}/>:null}
 {result?<section className="panel r27-study-summary"><header className="panel-header"><div><h2>{evidence.complete?"Основные результаты исследования":"Предварительные результаты исследования"}</h2><p>Сценарий, метод и исследовательская серия</p></div></header><div className="panel-body">
 <details className="e2a-tech"><summary>Паспорт вычислительного эксперимента</summary><div className="r27-meta"><span>{evidence.completed} / {evidence.total} расчётных единиц</span><span>{VERSION}</span><span>{c.mode==="article"?"Первичные частоты NumPy":"Пользовательский Xorshift32"}</span><span>{fmt(elapsed/1000,2)} с</span><span>seed: {c.seed}</span></div></details>
  <div className="r27-buttons"><Choice label="Таблица результатов" value={shown} onChange={v=>{setShown(v);setRep(null);setPoint(null);}} choices={Object.keys(tables).map(k=>[k,SERIES[k]||({paired:"Парные контрасты",monte_carlo:"Контроль Монте-Карло",certificate_checks:"Контроль сертификатов"})[k]||k])}/>{active.scenarios.length?<Choice label="Сценарий KPI" value={active.scenario} onChange={v=>{setScenario(+v);setRep(null);setPoint(null);}} choices={active.scenarios.map(s=>[s,"S"+s+" — "+SCENARIOS[s-1]])}/>:null}{active.methods.length?<Choice label="Метод KPI" value={active.method} onChange={v=>{setMethod(+v);setRep(null);setPoint(null);}} choices={active.methods.map(m=>[m,methodLabel(m)])}/>:null}{active.points.length?<Choice label={active.pointKey==="cost"?"Цена эскалации KPI":"Объём калибровки KPI"} value={active.point} onChange={v=>{setPoint(+v);setRep(null);}} choices={active.points.map(v=>[v,fmt(v)])}/>:null}{active.reps.length?<Choice label="Калибровка KPI" value={active.rep===null?"all":active.rep} onChange={v=>setRep(v==="all"?null:+v)} choices={[["all","Среднее по калибровкам"],...active.reps.map(v=>[v,String(v+1)])]}/>:null}</div>
  <Choice label="Показатель сравнительных графиков" value={metric} onChange={setMetric} choices={Object.entries(COMPARISON_METRICS).map(([k,m])=>[k,m.label])}/>
 </div></section>:null}
 <ResearchDisclosure title="Структура ИМАС и матрица сценариев"><div className="r27-study-topline"><div className="r27-topology-full"><Topology groups={c.groups} sample={shownSample} onExportSvg={onExportSvg}/></div><Matrix rows={comparison} metric={metric}/></div></ResearchDisclosure>
 <div className="kpi-grid r27-research-kpis">{kpiItems.filter(([label])=>primaryLabels.has(label)).map(([label,value,note,k])=><ExperimentKpi key={label} label={label} value={format(k,value)} note={!evidence.complete&&result?"Предварительно · "+note:note} tone="blue"/>)}</div>
 <DecisionFocus active={active} config={c} result={result} complete={evidence.complete} onMethod={setMethod}/>
 {result?<section className="panel decision-scope"><div className="panel-body">
  <div className="e2-comparison-explanation" data-testid="e2-comparison-explanation" data-metric={metric} aria-live="polite"><strong>{COMPARISON_METRICS[metric]?.label}</strong><p>{metricExplanation(metric)}</p><p><strong>Меняются (при наличии сопоставимых данных):</strong> матрица сценариев, сравнение сценариев и методов, разброс по калибровкам. <strong>Не меняются:</strong> расчёт, карточки KPI, сводная таблица и выводы.</p></div>
  {selectedScope?<p className="r27-note" data-testid="e2-scope-completion">Выбранный контекст: {selectedScope.completed} / {selectedScope.total} единиц. Итоговые статистические выводы — только после полного плана.</p>:null}
  {shown!==requestedSeries?<p className="r27-note">Запрошенная серия пока не рассчитана. Показана доступная серия {SERIES[shown]||shown}.</p>:null}
  <p className="r27-note">Карточки: выбранные серия, сценарий, метод и калибровка. Сравнительные таблица и график: все сценарии и методы текущей серии для выбранной калибровки либо средние. Для стоимости/чувствительности таблица и графики охватывают все точки параметра, карточки — выбранную точку. Неизвестные значения — «—».</p>
  <p className="r27-note" data-testid="a1-coverage-evidence" data-status={coverageProof.status}>{coverageProof.note}. Значение в карточке относится только к условной границе одной политики; средние и номинальные границы остаются диагностическими.</p>
  {certificate?<p className="r27-note"><strong>{!evidence.complete?"Предварительная диагностика завершённых калибровок, не итоговый вывод.":certificate.status==="conditional_on_calibration_event"?"Условный сертификат: номинальные предпосылки по конструкции сценария.":"Сертификат для тестового закона не заявлен."}</strong> Независимая диагностика не проводилась. Номинальная автоматизация: {format("nominal",certificate.nominal)}; исходная и уточнённая нижние границы: {format("lower",certificate.lower)} / {format("lower_tight",certificate.lower_tight)}. Событие включения известного синтетического закона: {certificate.calibrationIncluded??"—"} / {certificate.count}. {certificate.targetCount===null?"Достижение цели по сертификату не подтверждается.":"Нижняя граница достигает цели "+fmt(c.target*100,2)+"% в "+certificate.targetCount+" / "+certificate.count+" калибровках (условно на событии калибровки, уровень 1−α="+fmt((1-c.alpha)*100,2)+"%)."} {certificate.verifiedTargetCount===null?"":" Совместное выполнение события включения и границы цели на синтетическом законе: "+certificate.verifiedTargetCount+" / "+certificate.count+"."} {active.rep===null?"Средняя граница не является сертификатом каждой калибровки.":""} Эксплуатационная валидация не подтверждена.</p>:<p className="r27-note">Для выбранного метода/серии отдельный сертификат не представлен; отсутствие сертификата не доказывает невыполнимость требований.</p>}
 </div></section>:null}
 {result?<KpiDetails items={kpiItems.filter(([label])=>!primaryLabels.has(label))}/>:null}
 {result?<AnalysisPanels result={result} active={active} config={c} metric={metric} complete={evidence.complete}/>:null}
 {result?<AdmissionReasonMass state={observationState} active={active} complete={evidence.complete}/>:null}
 {result?<A1P2Panel kind="general" config={c} complete={evidence.complete} integrity={evidence.integrity} scope={{series:active.series,scenario:active.scenario,method:active.method,rep:active.rep,point:active.point,pointKey:active.pointKey}} rows={(result.raw[active.series==="paired"?"matched":active.series]??[]).filter(r=>r.scenario===active.scenario&&(active.rep===null||r.rep===active.rep)&&(!active.pointKey||r[active.pointKey]===active.point))} findings={conclusions.findings} source={{modelVersion:VERSION,fixtureHash:c.mode==="article"?loaded?.hash:null,records,runEvidence:evidence,selectedScope,certificate,paired:result.tables.paired??[]}} result={result} active={active}/>:null}
  <ExperimentPanel title="Сводная таблица результатов" subtitle={(!evidence.complete&&result?"Предварительно · ":"")+(SERIES[shown]||shown)+(active.rep===null?" · средние / сводные результаты":" · калибровка "+(active.rep+1))} className="r27-summary-panel"><Table rows={rows} table={shown}/></ExperimentPanel>
 {result?<ScientificFindings conclusions={conclusions} complete={evidence.complete}/>:null}
 {result?<ResearchDisclosure title="Диагностика конкретного наблюдения"><ExperimentPanel title="Исследование наблюдения" subtitle="Только выбранная калибровка"><ObservationControls request={observation} setRequest={setObservation} state={observationState} active={active}/></ExperimentPanel><ObservationMap state={observationState} setRequest={setObservation}/></ResearchDisclosure>:null}

 {result?<><ExperimentPanel chartFrame title="Сравнение сценариев и методов" subtitle={(COMPARISON_METRICS[metric]?.label||metric)+" · M10 — недоступный эксплуатационный эталон"}><div className="r27-buttons">{[...new Set(comparison.map(r=>r.method))].map(m=><label key={m}><input type="checkbox" checked={methods.includes(m)} onChange={e=>setMethods(a=>e.target.checked?[...a,m]:a.filter(x=>x!==m))}/> {methodLabel(m)}</label>)}</div>{comparison.length?<SeriesChart rows={comparison} metric={metric} methods={methods}/>:<p className="r27-note">Для сравнения сценариев запустите основную или сопоставимую серию.</p>}</ExperimentPanel>
 <div className="r27-analytics">
 {shown==="validity"&&rows.length?<><ExperimentPanel title="Автоматизация и нижние границы по сценариям" subtitle="* нарушение предпосылок; номинальные оценки" className="r27-panel"><MultiChart rows={rows} axis="scenario" fields={["coverage","lower","lower_tight"]}/></ExperimentPanel><ExperimentPanel title="Покрытие интервалом и нарушения риска" subtitle="Массы наблюдений; * стресс-сценарии" className="r27-panel"><MultiChart rows={rows} axis="scenario" fields={["posterior_mass","risk_violation_mass"]}/></ExperimentPanel></>:null}
 {shown==="cost"&&rows.length?<><ExperimentPanel title="Автоматизация при изменении цены эскалации" className="r27-panel"><SeriesChart rows={rows} metric="coverage" axis="cost" line critical={c.b*theta(c)}/></ExperimentPanel><ExperimentPanel title="Ожидаемые потери при изменении цены эскалации" className="r27-panel"><SeriesChart rows={rows} metric="loss" axis="cost" line critical={c.b*theta(c)}/></ExperimentPanel></>:null}
 {shown==="sensitivity"&&rows.length?<><ExperimentPanel title="Влияние объёма калибровки на автоматизацию" className="r27-panel"><MultiChart rows={rows} axis="n" fields={["coverage","lower","lower_tight"]} line/></ExperimentPanel><ExperimentPanel title="Потери" className="r27-panel"><MultiChart rows={rows} axis="n" fields={["loss"]} line/></ExperimentPanel><ExperimentPanel title="Ширина интервала" className="r27-panel"><MultiChart rows={rows} axis="n" fields={["width"]} line/></ExperimentPanel></>:null}
 </div>

 </>:null}
 {result?<><ExperimentPanel researchRole="diagnostic" title="Паспорта ключевых показателей" subtitle="Определения, знаменатели, единицы измерения"><Table rows={passports.map(([indicator,formula,denominator])=>({indicator,formula,denominator}))}/><p className="r27-note">Встроенный контроль арифметических инвариантов пройден; это не независимая эксплуатационная валидация.</p></ExperimentPanel>
 <ExperimentPanel researchRole="export" title="Интерпретация и экспорт" subtitle="Первичные калибровки и вычисленные результаты"><div className="r27-result-tools"><button type="button" onClick={()=>download("imas_e2_"+shown+(evidence.complete?"":"_partial")+".csv",csv(rows.map(r=>({...r,result_status:evidence.status,complete:evidence.complete,completed_units:evidence.completed,planned_units:evidence.total}))),"text/csv;charset=utf-8")}>Скачать CSV</button><button type="button" onClick={()=>download("imas_e2_"+c.seed+(evidence.complete?"":"_partial")+".json",JSON.stringify(payload()),"application/json")}>Скачать JSON</button><button type="button" onClick={()=>download("imas_e2_primary"+(evidence.complete?"":"_partial")+".json",JSON.stringify({version:VERSION,config:c,runEvidence:evidence,complete:evidence.complete,records:records.map(r=>({unit:r.unit,counts:r.counts,validation:r.validation,appliedModel:r.appliedModel})),fixtureHash:loaded?.hash}),"application/json")}>Скачать исходные калибровки</button>{c.mode==="article"&&loaded?<button type="button" onClick={()=>download("e2-fixtures.json",JSON.stringify(loaded.fixture),"application/json")}>Скачать эталонный набор</button>:null}</div><p className="r27-note">Синтетические данные. При равной автоматизации тестовый закон используется только для аналитического сравнения. Валидационная серия настраивается на независимой выборке. Контроль LP в режиме статьи использует решения независимого Python LP; в пользовательском режиме он не выполняется.</p></ExperimentPanel>
 </>:null}
 </ExperimentLayout>;
});

export const AutomaticDecisions=forwardRef(function AutomaticDecisions(props,ref){
 const [areaId,setArea]=useState(DEFAULT_AREA),[routeId,setRoute]=useState("A1.1"),[serviceId,setService]=useState(""),[patternKey,setPatternKey]=useState(null),[mcExtended,setMcExtended]=useState(false),[busy,setBusy]=useState(false),actions=useRef(null);
 const {area,selected,active,service}=resolveNavigation(areaId,routeId,serviceId);
 const onRuntime=React.useCallback(value=>{setBusy(Boolean(value.running));props.onRuntimeChange?.(value);},[props.onRuntimeChange]);
 useImperativeHandle(ref,()=>({start:()=>actions.current?.start(),stop:()=>actions.current?.stop(),reset:()=>actions.current?.reset(),newSeed:()=>actions.current?.newSeed()}),[]);
 const chooseArea=id=>{if(busy)return;setPatternKey(null);setArea(id);setRoute(areaById(id).routes[0].id);setService("");setMcExtended(false);};
 const chooseRoute=id=>{if(busy)return;setPatternKey(null);setRoute(id);setService("");setMcExtended(false);};
 const chooseService=id=>{if(busy)return;setService(id);setMcExtended(false);};
 const openPatterns=key=>{if(busy||!key)return;setPatternKey(key);setArea("A2");setRoute("A2.4");setService("");setMcExtended(false);};
 const navigation=React.isValidElement(props.navigation)?React.cloneElement(props.navigation,{},React.Children.map(props.navigation.props.children,child=>{
  if(!React.isValidElement(child)||child.props.className!=="r27-mode-tabs")return child;
  return <React.Fragment key="e2-research-navigation">
   {React.cloneElement(child,{"data-e2-primary":"true"},E2_AREAS.map(a=><button type="button" key={a.id} data-e2-area={a.id} className={"r27-mode-tab"+(a.id===areaId?" active":"")} aria-pressed={a.id===areaId} disabled={busy} title={a.id+" — "+a.title} onClick={()=>chooseArea(a.id)}>{a.title}</button>))}
   <div className="e2-study-navigation" role="group" aria-label="Исследования и общие службы E2" data-e2-route={selected.id} data-e2-active={active.id} data-e2-runner={modeFor(active,mcExtended)}>
    <label>Исследование <select aria-label="Исследование E2" value={selected.id} disabled={busy||service} onChange={e=>chooseRoute(e.target.value)}>{area.routes.map(r=><option key={r.id} value={r.id}>{r.id} — {r.title}</option>)}</select></label>
    <label>Общие службы <select aria-label="Общие службы E2" value={serviceId} disabled={busy} onChange={e=>chooseService(e.target.value)}><option value="">Не выбраны</option>{E2_SERVICES.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
    {service?<button type="button" disabled={busy} onClick={()=>chooseService("")}>К исследованию</button>:null}
   </div>
  </React.Fragment>;
 })):props.navigation;
 const shared={...props,navigation,onRuntimeChange:onRuntime,title:TITLE,author:AUTHOR},mode=active.runner,key=active.id;
 // Each selected preset remounts its native runner; hashed checkpoint identities remain native.
 if(mode==="general")return <GeneralDecisions key={key} {...shared} preset={active.preset} ref={actions}/>;
 if(mode==="stability")return <StabilityPanel key={key} {...shared} ref={actions}/>;
 if(mode==="patterns")return <PatternStudyPanel key={key} {...shared} preferredKey={patternKey} ref={actions}/>;
 if(mode==="verification")return <VerificationPanel key={key} {...shared} ref={actions}/>;
 if(mode==="mc"&&!mcExtended)return <MonteCarloPanel key={key} {...shared} onSwitchMC={()=>{if(!busy)setMcExtended(true);}} ref={actions}/>;
 if(mode==="mc")return <ExtendedStudyPanel key={key+"-extended"} {...shared} mode="mcExtended" onSwitchMC={()=>{if(!busy)setMcExtended(false);}} ref={actions}/>;
 return <ExtendedStudyPanel key={key} {...shared} mode={mode} preset={active.preset} allowedExperiments={active.allowedExperiments} dataRole={active.dataRole} onOpenPatterns={openPatterns} onSwitchMC={mode==="mcExtended"?()=>chooseRoute("A1.3"):undefined} ref={actions}/>;
});
function modeFor(active,mcExtended){return active.runner==="mc"&&mcExtended?"mcExtended":active.runner;}

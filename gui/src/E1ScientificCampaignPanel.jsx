import React,{useState} from "react";
import {ExperimentPanel as Panel,ExperimentKpi as Kpi} from "./ExperimentLayout.jsx";
import {validateCampaignProtocol,E1_ARMS,E1_OPERATOR_ARMS} from "./e1ScientificCampaign.js";
import {defaultAttackPhases} from "./attackProfiles.js";
import {TRUST_METHOD_DEFINITIONS as METHODS} from "./trustMethods.js";
import {formatE1Effect as fmt} from "./e1MonteCarlo.js";
import "./e1MonteCarloDashboard.css";
const finite=Number.isFinite;
const pct=v=>finite(v)?fmt(100*v)+"%":"—";
const labelArm=a=>a.model+" / изол. "+(a.isolation?"вкл.":"выкл.")+" / "+(a.attack?"атака":"контроль");
const armLabel=id=>{const a=E1_ARMS.find(a=>a.id===id);return a?labelArm(a):id;};
const status={criterion_met:"Критерий выполнен",criterion_not_met:"Критерий не выполнен",inconclusive:"Недостаточно оснований",not_declared:"Не задан",partial:"Неполная серия",counterexample:"Обнаружено нарушение"};
const metricLabels={rmse_to_truth:"RMSE",probability_correct:"Правильные оценки",decision_coverage:"Покрытие",es95_abs_error:"ES95",false_honest_rate:"FPR корректных",preserved_functionality:"Активные корректные",detection_rate:"TPR",p95_abs_error:"P95",mean_detection_delay_steps:"Задержка (выявленные)"};
const value=s=>s?fmt(s.mean)+" (n="+s.n+")":"—";
const bounds=s=>s&&finite(s.mean)&&finite(s.ci95)?"["+fmt(s.mean-s.ci95)+"; "+fmt(s.mean+s.ci95)+"]":"—";
function Note({children}){return <p className="r27-note e1mc-note">{children}</p>;}
function Table({headers,rows}){return <div className="table-wrap large"><table><thead><tr>{headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v??"—"}</td>)}</tr>):<tr><td colSpan={headers.length}>Нет данных</td></tr>}</tbody></table></div>;}
function Select({label,value,onChange,options}){return <label className="e1mc-control">{label}<select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>;}
function NumberInput({label,value,onChange,min,max,step="any",placeholder}){return <label className="e1mc-control">{label}<input aria-label={label} type="number" min={min} max={max} step={step} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/></label>;}
const noteFor=s=>status[s]||s||"—";
function SurvivalPlot({arms,title}){
 const W=720,H=315,L=70,R=25,T=35,B=H-62;
 const horizon=Math.max(1,...arms.flatMap(a=>a.survival.curve.map(v=>v.time)));
 const X=t=>L+(W-L-R)*t/horizon,Y=s=>B-(B-T)*s;
 const palette=["#2672ff","#079b91","#d18a31","#123a63"];
 return <svg className="e1mc-svg" viewBox={"0 0 "+W+" "+H} role="img" aria-label={title}><title>{title}</title><rect width={W} height={H} fill="#fff"/><text x={L} y="18" fontSize="13" fill="#24374c" fontWeight="600">{title}</text>
 {[0,.25,.5,.75,1].map(v=><g key={v}><line x1={L} x2={W-R} y1={Y(v)} y2={Y(v)} stroke="#e1e7ee"/><text x={L-8} y={Y(v)+4} textAnchor="end" fontSize="11" fill="#526477">{v}</text></g>)}
 {[...new Set(Array.from({length:6},(_,i)=>Math.round(horizon*i/5)))].map(t=><g key={t}><line x1={X(t)} x2={X(t)} y1={T} y2={B} stroke="#edf0f4"/><text x={X(t)} y={B+15} textAnchor="middle" fontSize="10" fill="#526477">{t}</text></g>)}
 {arms.map((a,i)=>{let d="M"+X(0)+" "+Y(1),s=1;for(const p of a.survival.curve){d+="L"+X(p.time)+" "+Y(s)+"L"+X(p.time)+" "+Y(p.survival);s=p.survival;}
  return <g key={a.id}>{a.survival.n>0&&<path d={d} fill="none" stroke={palette[i%4]} strokeWidth="2"/>}{a.survival.curve.filter(p=>p.censored>0).map(p=><g key={p.time}><line x1={X(p.time)} x2={X(p.time)} y1={Y(p.survival)-4} y2={Y(p.survival)+4} stroke={palette[i%4]} strokeWidth="2"/><title>Цензурировано: {p.censored}, на риске: {p.at_risk}</title></g>)}<g transform={"translate("+(L+(i%2)*310)+" "+(H-24+Math.floor(i/2)*14)+")"}><line x1="0" x2="18" y1="0" y2="0" stroke={palette[i%4]} strokeWidth="2"/><text x="23" y="4" fontSize="10" fill="#34465a">{a.model} / изоляция {a.isolation?"вкл.":"выкл."} (n={a.survival.n})</text></g></g>;})}
 <path d={"M"+L+" "+T+"V"+B+"H"+(W-R)} stroke="#8292a4" fill="none"/><text x={(L+W-R)/2} y={B+32} textAnchor="middle" fontSize="11" fill="#526477">Такты от индивидуальной возможности атаки</text><text x="8" y="29" fontSize="10" fill="#526477">S(t)</text></svg>;
}
function ContrastPlot({rows,title,margin=null}){
 const W=720,H=Math.max(178,72+rows.length*32),L=215,R=110,T=27,B=H-35;
 const vals=rows.flatMap(r=>[r.mean,finite(r.mean)&&finite(r.ci95)?r.mean-r.ci95:null,finite(r.mean)&&finite(r.ci95)?r.mean+r.ci95:null]).filter(finite);
 let lo=Math.min(0,...vals,finite(margin)?-margin:0),hi=Math.max(0,...vals,finite(margin)?margin:0);
 const pad=Math.max((hi-lo)*.08,1e-10);lo-=pad;hi+=pad;const X=v=>L+(v-lo)/(hi-lo)*(W-L-R);
 return <svg className="e1mc-svg" viewBox={"0 0 "+W+" "+H} role="img" aria-label={title}><title>{title}</title><rect width={W} height={H} fill="#fff"/><text x={L} y="17" fontSize="13" fontWeight="600" fill="#24374c">{title}</text>
 {Array.from({length:5},(_,i)=>lo+(hi-lo)*i/4).map((v,i)=><g key={i}><line x1={X(v)} x2={X(v)} y1={T} y2={B} stroke="#e1e7ee"/><text x={X(v)} y={B+15} textAnchor="middle" fontSize="10" fill="#526477">{fmt(v)}</text></g>)}
 <line x1={X(0)} x2={X(0)} y1={T} y2={B} stroke="#64748b" strokeDasharray="4 3"/>
 {finite(margin)&&[-margin,margin].map(v=><line key={v} x1={X(v)} x2={X(v)} y1={T} y2={B} stroke="#a16207" strokeDasharray="3 3"/>)}
 {rows.map((r,i)=>{const y=T+13+i*32;return <g key={i}><text x={L-8} y={y+4} textAnchor="end" fontSize="10" fill="#34465a">{r.label}</text>{finite(r.mean)&&<g>{finite(r.ci95)&&<line x1={X(r.mean-r.ci95)} x2={X(r.mean+r.ci95)} y1={y} y2={y} stroke="#547fae" strokeWidth="2"/>}<circle cx={X(r.mean)} cy={y} r="4" fill="#123a63"/></g>}<text x={W-R+8} y={y+4} fontSize="10" fill="#34465a">{fmt(r.mean)}; n={r.n}</text></g>;})}</svg>;
}
export default function E1ScientificCampaignPanel({config,scenario,data,running,onRun,download}){
 const [pilot,setPilot]=useState("10"),[confirm,setConfirm]=useState(String(config.n_runs||100)),[seed,setSeed]=useState(""),[margin,setMargin]=useState(""),[coverage,setCoverage]=useState(""),[hypothesis,setHypothesis]=useState("superiority"),[fresh,setFresh]=useState(false),[minTPR,setMinTPR]=useState(""),[maxFPR,setMaxFPR]=useState(""),[maxES,setMaxES]=useState("");
 const [method,setMethod]=useState("proposed_robust"),[selectedArm,setSelectedArm]=useState(""),[contrastMetric,setContrastMetric]=useState("rmse_to_truth"),[contrastKind,setContrastKind]=useState("attack_minus_clean");
 const num=v=>v.trim()===""?null:Number(v),raw={pilotRuns:num(pilot),confirmRuns:num(confirm),confirmSeed:num(seed),margin:num(margin),minCoverage:num(coverage),hypothesis,declaredFresh:fresh,minTPR:num(minTPR),maxFPR:num(maxFPR),maxES95:num(maxES)};
 const effectiveConfig=scenario==="dynamic"?{...config,attack_schedule:defaultAttackPhases(config.n_steps,config.attack_start_step)}:config;
 let protocol=null,error=null;
 try{protocol=validateCampaignProtocol(effectiveConfig,scenario,raw);}catch(e){error=e.message;}
 const save=(name,v)=>download(name,JSON.stringify(v),"application/json;charset=utf-8");
 const active=data?.arms.find(a=>a.id===(selectedArm||data.protocol.primaryArm))||data?.arms[0];
 const contrasts=data?.contrasts.filter(r=>r.kind===contrastKind&&r.metric===contrastMetric)||[];
 const primary=data?.primary;
 return <div className="tab-stack e1mc-dashboard e1mc-p2"><Panel title="Научная кампания E1 — расширение и приёмка" subtitle="Отдельный вычислительный протокол, не подмена базовой серии Монте-Карло">
 <Note>Пилотный seed берётся из настроек ({config.seed}). Контрольный seed, размеры серий, основной критерий, порог практической значимости и минимальное покрытие задаются до запуска. Восемь ветвей сравнивают T1/T2, изоляцию и атаку. При выключенной изоляции пороговый допуск T2 сохраняется.</Note>
 <div className="e1mc-controls">
 <NumberInput label="Пилотных прогонов E1 P2" value={pilot} onChange={setPilot} min={2} max={1000} step={1}/>
 <NumberInput label="Контрольных прогонов на ветвь E1 P2" value={confirm} onChange={setConfirm} min={2} max={10000} step={1}/>
 <NumberInput label="Контрольный seed E1 P2" value={seed} onChange={setSeed} min={-2147483648} max={2147483647} step={1}/>
 <NumberInput label="Практический порог RMSE E1 P2" value={margin} onChange={setMargin} min={0} placeholder="Задать"/>
 <NumberInput label="Минимальное покрытие E1 P2" value={coverage} onChange={setCoverage} min={0} max={1} placeholder="0…1"/>
 <Select label="Основная гипотеза E1 P2" value={hypothesis} onChange={setHypothesis} options={[["superiority","Практическое превосходство M4"],["equivalence","Практическая эквивалентность M3/M4"]]}/>
 </div><div className="e1mc-controls">
 <NumberInput label="Минимальный TPR E1 P2 (необязательно)" value={minTPR} onChange={setMinTPR} min={0} max={1}/>
 <NumberInput label="Максимальный FPR E1 P2 (необязательно)" value={maxFPR} onChange={setMaxFPR} min={0} max={1}/>
 <NumberInput label="Максимальный ES95 E1 P2 (необязательно)" value={maxES} onChange={setMaxES} min={0}/>
 </div>
 <label className="e1mc-attestation"><input type="checkbox" checked={fresh} onChange={e=>setFresh(e.target.checked)}/> Контрольный seed ранее не использован для выбора гипотезы/параметров; план зафиксирован до просмотра контрольных результатов.</label>
 {protocol?<><Note>Основная ветвь: {armLabel(protocol.primaryArm)}. Всего {protocol.taskCount} заданий, {protocol.stepCount} прогонных тактов. Для вывода требуется не менее 30 валидных независимых пар; пилот не меняет контрольный R автоматически.</Note></>:<p className="r27-note" role="status">{error}</p>}
 <div className="e1mc-controls"><button type="button" disabled={!protocol||running} onClick={()=>save("e1_p2_protocol.json",{configuration:effectiveConfig,protocol})}>Сохранить протокол E1 P2</button><button type="button" className="secondary-button" disabled={!protocol||running} onClick={()=>onRun(raw)}>Выполнить научную кампанию E1 P2</button></div>
 <Note>Без отметки о независимой контрольной серии исследование остаётся описательным. Самодекларация не заменяет внешнюю пререгистрацию. Повторный запуск идентичного протокола воспроизводит результат, а не создаёт независимую выборку.</Note>
 </Panel>{data&&<>
 {data.partial&&<div className="partial-banner">Неполная кампания: {data.completed_tasks} / {data.requested_tasks}. Подтверждающий вывод заблокирован.</div>}
 <div className="kpi-grid four"><Kpi label="Проверено заданий" value={data.completed_tasks} note={"Запланировано "+data.requested_tasks}/><Kpi label="Основной эффект M3−M4" value={fmt(primary.mean)} note={"Валидные пары: "+primary.n}/><Kpi label="Проверки теоремы" value={data.theorem.checked} note={"Нарушений: "+data.theorem.violations}/><Kpi label="Основная гипотеза" value={noteFor(data.scientific_status)} note="Только синтетическая модель"/></div>
 <Panel title="Научная приёмка: основной критерий" subtitle={"Зафиксированная ветвь: "+armLabel(data.protocol.primaryArm)}>
 <ContrastPlot title="Контрольный эффект и практические границы" rows={[{label:"90% ДИ парного эффекта",mean:primary.mean,ci95:finite(primary.ci90_low)&&finite(primary.ci90_high)?(primary.ci90_high-primary.ci90_low)/2:null,n:primary.n}]} margin={data.protocol.margin}/>
 <Table headers={["Показатель","Значение"]} rows={[["Пилотный seed / R",data.protocol.pilotSeed+" / "+data.pilot.completed],["Контрольный seed / R",data.protocol.confirmSeed+" / "+data.protocol.confirmRuns],["Основная гипотеза",data.protocol.hypothesis==="superiority"?"E[Δ] > δ":"−δ < E[Δ] < δ"],["δ",fmt(data.protocol.margin)],["Среднее Δ",fmt(primary.mean)],["Односторонняя нижняя 95% граница",fmt(primary.lower_one_sided95)],["90% ДИ TOST","["+fmt(primary.ci90_low)+"; "+fmt(primary.ci90_high)+"]"],["Минимальное наблюдаемое покрытие",pct(primary.min_observed_coverage)],["Результат",noteFor(primary.status)]]}/>
 <Table headers={["Предусловие","Состояние"]} rows={Object.entries(primary.gate).map(([k,v])=>[{complete:"Полная кампания",distinct_seed:"Различные seed",declared_fresh:"Декларация независимого плана",all_pairs:"Все запланированные пары",minimum_n:"Не менее 30 пар",nondegenerate:"Невырожденная оценка дисперсии",coverage:"Минимальное покрытие каждого прогона"}[k]||k,v?"Выполнено":"Не выполнено"])}/>
 <Note>Нормальная аппроксимация парных разностей. Для превосходства требуется нижняя односторонняя 95% граница &gt; δ. Эквивалентность — оба односторонних теста уровня 0,05, то есть 90% ДИ внутри (−δ; δ). Подтверждающей является только выбранная заранее гипотеза. Вырожденная выборка не доказывает равенство.</Note>
 <Table headers={["Дополнительный инженерный критерий","Порог","Среднее","Односторонняя граница","n","Статус"]} rows={data.engineering.map(r=>[metricLabels[r.metric],fmt(r.threshold),fmt(r.mean),fmt(r.bound),r.n,noteFor(r.status)])}/>
 <Note>Инженерные критерии не образуют подтверждённую совместную гарантию. Неуказанные пороги не считаются выполненными; отдельные оценки не корректируются за множественность.</Note>
 </Panel>
 <Panel title="Пилотная серия и обоснование объёма контроля" subtitle="Не входит в контрольную выборку"><Table headers={["Показатель","Значение"]} rows={[["Пилотные валидные пары",data.pilot.paired_rmse.length],["СКО парных разностей",fmt(data.pilot.sd)],["Оценка R по точности δ/2",data.pilot.planning?.requiredRunsForPrecision],["Оценка R по мощности 0,8",data.pilot.planning?.requiredPairsForComparison],["Фиксированный контрольный R",data.protocol.confirmRuns]]}/><Note>Оценки планирования описательные; пилот не изменяет ранее зафиксированный контрольный объём. Планирование превосходства относится к эффекту относительно нуля; для практического превосходства необходимо отдельно задать ожидаемое превышение над δ. Для эквивалентности требуется отдельное обоснование ожидаемой разности.</Note></Panel>
 <Panel title="Восемь ветвей независимых контроллеров" subtitle="T1/T2 × управляющая изоляция × атака/контроль" headerAside={<Select label="Метод кампании E1 P2" value={method} onChange={setMethod} options={METHODS.map(m=>[m.id,m.short])}/>}><Table headers={["Ветвь","Прогоны","RMSE (n)","Покрытие","Правильные","P95","ES95","TPR","FPR","Активные корректные"]} rows={data.arms.map(a=>{const m=a.summary.find(m=>m.method===method).metrics;return [labelArm(a),a.completed+" / "+a.requested,value(m.rmse_to_truth),value(m.decision_coverage),value(m.probability_correct),value(m.p95_abs_error),value(m.es95_abs_error),value(m.detection_rate),value(m.false_honest_rate),value(m.preserved_functionality)];})}/><Note>Контрольная ветвь без активного злонамеренного поведения сохраняет исходные латентные идентичности и сетевую конфигурацию. FPR — доля изолированных корректных по исходной разметке; преждевременные изоляции латентных нарушителей учитываются отдельно.</Note></Panel>
 <Panel title="Парные эффекты контроллера и атаки" subtitle="A−B по одинаковым контрольным run ID; исследовательские, не подтверждающие интервалы">
 <div className="e1mc-controls"><Select label="Контраст кампании E1 P2" value={contrastKind} onChange={setContrastKind} options={[["attack_minus_clean","Атака − контроль"],["isolation_on_minus_off","Изоляция вкл. − выкл."],["T2_minus_T1","T2 − T1"]]}/><Select label="Показатель контраста E1 P2" value={contrastMetric} onChange={setContrastMetric} options={["rmse_to_truth","probability_correct","decision_coverage","es95_abs_error","false_honest_rate","preserved_functionality"].map(k=>[k,metricLabels[k]])}/></div>
 <ContrastPlot title="Парные эффекты M4" rows={contrasts.map(r=>({...r,label:r.a+" − "+r.b}))}/>
 <Table headers={["A","B","Показатель","Разность","95% ДИ","Пар"]} rows={contrasts.map(r=>[r.a,r.b,metricLabels[r.metric],fmt(r.mean),bounds(r),r.n])}/><Note>Знак A−B интерпретируется по метрике: рост RMSE, FPR или ES95 неблагоприятен; рост правильности и покрытия обычно благоприятен. Политики моделируются отдельно, но внешние события адресуются одинаково.</Note></Panel>
 <Panel title="Полнофакторная абляция агрегатора E1 P2" subtitle="2³: клиппинг × усечение × доверительные веса; итоговая проекция фиксирована" headerAside={<Select label="Ветвь абляции E1 P2" value={active?.id||""} onChange={setSelectedArm} options={data.arms.map(a=>[a.id,labelArm(a)])}/>}>
 <Table headers={["Вариант","Клиппинг","Усечение","Веса","RMSE (n)","95% ДИ","Покрытие","Правильные"]} rows={data.operators.filter(r=>r.arm===active?.id).map(r=>[r.id,r.clip?"Да":"Нет",r.trim?"Да":"Нет",r.weight?"Да":"Нет",value(r.metrics.rmse),bounds(r.metrics.rmse),value(r.metrics.coverage),value(r.metrics.correct)])}/>
 <ContrastPlot title="Главные эффекты компонентов агрегатора" rows={data.operator_contrasts.filter(r=>r.arm===active?.id).map(r=>({...r,label:{clip:"Клиппинг",trim:"Усечение",weight:"Веса"}[r.factor]}))}/>
 <Note>Главный эффект — среднее четырёх парных разностей RMSE «выкл.−вкл.» внутри одного прогона. Положительное значение соответствует уменьшению ошибки. Варианты C1T1W0 и C1T1W1 точно воспроизводят M3 и M4; другие варианты не переименовываются в M1/M2 из-за фиксированной проекции. Это абляция оператора на общем входе, а не новый контроллер.</Note></Panel>
 <Panel title="Время до обнаружения с правым цензурированием" subtitle="Kaplan–Meier: доля ещё не выявленных после индивидуальной возможности атаки">
 <SurvivalPlot title="Кривые Kaplan–Meier E1 P2" arms={data.arms.filter(a=>a.attack)}/>
 <Table headers={["Ветвь","Под риском","События","Цензурировано","Медиана (такты)","Общий горизонт","Выявлены к горизонту (n прогонов)"]} rows={data.arms.filter(a=>a.attack).map(a=>[labelArm(a),a.survival.n,a.survival.events,a.survival.censored,fmt(a.survival.median),fmt(a.survival.common_horizon),value(a.survival.detected_by_horizon)])}/>
 <Note>Необнаруженные наблюдения не удаляются и не получают нулевой задержки. Метки цензурирования показаны вертикальными засечками. Пул агентов зависим внутри прогона, поэтому KM описательная, без Greenwood ДИ. На минимальном общем горизонте оценивается доля обнаружения по независимым прогонам. Отсутствие медианы означает, что S(t) не снизилась до 0,5 в наблюдаемом интервале.</Note></Panel>
 <Panel title="Проверка условий теоремы об усечении" subtitle="Все прогонные такты, не только разреженные снимки">
 <Table headers={["Ветвь","Условия выполнены и проверены","Нарушения границ","Условия не выполнены","Нет предложений"]} rows={data.arms.map(a=>[labelArm(a),a.theorem.checked,a.theorem.violations,a.theorem.missing,a.theorem.unavailable])}/>
 <Note>Проверяются фактические n, f, b_eff: n&gt;2f, b_eff≥f, n&gt;2b_eff и неотрицательные веса. До проекции M3/M4 должны находиться внутри диапазона ограниченных и исходных корректных предложений; после проекции — в диапазоне проецированных границ. Условие относится к доступным (в том числе запаздывающим) предложениям, не к истинному действию. Отсутствие контрпримеров не доказывает теорему или устойчивость всей ИМАС.</Note>
 {data.theorem.witnesses.length>0&&<Table headers={["Ветвь","Прогон","Такт","n","f","b_eff","Нижняя","Верхняя","M3","M4"]} rows={data.theorem.witnesses.map(w=>[w.arm,w.run,w.step,w.n,w.f,w.k,fmt(w.lo),fmt(w.hi),fmt(w.m3),fmt(w.m4)])}/>}
 </Panel>
 <Panel title="Научная воспроизводимость и контроль целостности" subtitle="Скалярные исходные данные, вычисленные метрики и условия применимости">
 <p>Проверено заданий: {data.integrity.checked_tasks}; тактов: {data.integrity.checked_ticks}. Структурный аудит: {data.integrity.valid?"пройден":"не пройден"}. Полнота: {data.integrity.complete?"полная":"частичная"}.</p>
 <Note>Проверены соответствие первичных скалярных данных прогонным метрикам, хвостовым оценкам, операторным вариантам, индивидуальным срокам обнаружения и численным границам теоремы. Структурный аудит не является научной валидацией или проверкой браузерного рендеринга. Исходные матрицы доверия и предложения отдельных агентов не сохраняются в этом архиве.</Note>
 <div className="e1mc-controls"><button type="button" onClick={()=>save("e1_campaign.json",data)}>Полный протокол E1 P2 JSON</button><button type="button" onClick={()=>save("e1_campaign_raw.json",{protocol:data.protocol,configuration:data.configuration,raw_tasks:data.raw_tasks})}>Первичные данные E1 P2 JSON</button><button type="button" onClick={()=>save("e1_campaign_acceptance.json",{protocol:data.protocol,primary:data.primary,engineering:data.engineering,theorem:data.theorem,integrity:data.integrity,scientific_status:data.scientific_status})}>Заключение E1 P2 JSON</button></div>
 </Panel>
 </>}</div>;
}

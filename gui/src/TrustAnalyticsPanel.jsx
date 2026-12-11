import React,{useEffect,useMemo,useRef,useState} from "react";
import {Area,Bar,BarChart,CartesianGrid,ComposedChart,Legend,Line,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import {ExperimentPanel as Panel,ExperimentKpi as Kpi} from "./ExperimentLayout.jsx";
import {TRUST_METHOD_IDS as IDS,TRUST_METHOD_SHORT_LABELS as LABELS,TRUST_METHOD_COLORS as COLORS} from "./trustMethods.js";
import {trustSeparation,phaseMetrics,pairedEffect,errorSeries} from "./trustAnalytics.js";
import {traceMetric} from "./trustTraceDiagnostics.js";
import {scientificChecks,traceAblation,csvTable} from "./trustScientific.js";
import {nearestSnapshotIndex,nextSnapshot,stateAxisLabels} from "./trustPresentation.js";

const H="#079b91",B="#cf5149",U="#738196",M3="trimmed_unweighted",M4="proposed_robust";
const finite=Number.isFinite,fmt=(v,d=4)=>finite(v)?v.toFixed(d):"Н/Д",pct=v=>finite(v)?(100*v).toFixed(2)+"%":"Н/Д";
const group=(rows)=>{const map=new Map();for(const r of rows){if(!map.has(r.step))map.set(r.step,[]);map.get(r.step).push(r);}return map;};
const fields=[["isolationScore","Управляющий индекс"],["reputation","Глобальная репутация"],["localTrust","Локальная медиана"],["eigenReputation","EigenTrust"],["weightedRecommendation","Взвешенные рекомендации T2"]];
const within=(rows,a,b)=>rows.filter(r=>r.step>=a&&r.step<=b);
const exportCanvas=(canvas,name)=>{if(!canvas)return;canvas.toBlob(blob=>{if(!blob)return;const u=URL.createObjectURL(blob),el=document.createElement("a");el.href=u;el.download=name;document.body.append(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);},"image/png");};
const matrixColor=(snapshot,x,y)=>x===y?"#d1d5db":!snapshot.evidence_counts[y*snapshot.n+x]?"#94a3b8":`hsl(${120*snapshot.direct[y*snapshot.n+x]},55%,45%)`;
function saveTrustMatrix(snapshot){
 if(!snapshot)return;
 const n=snapshot.n,canvas=document.createElement("canvas"),cell=Math.max(1,Math.ceil(600/n));
 canvas.width=canvas.height=n*cell;
 const ctx=canvas.getContext("2d");if(!ctx)return;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){ctx.fillStyle=matrixColor(snapshot,x,y);ctx.fillRect(x*cell,y*cell,cell,cell);}
 exportCanvas(canvas,"e1-trust-matrix-"+snapshot.step+".png");
}
const stateColors=s=>[!s.eligible?"#94a3b8":s.byzantine?(s.attack_scheduled?B:"#d7a24a"):H,s.state==="dormant"?"#94a3b8":s.state==="isolated"?"#334155":"#89c7aa"];
function saveStateMap(states,agents,steps,tick){
 const columns=sample(steps,tick,220);if(!columns.length||!agents.length)return;
 const cellW=Math.max(6,Math.ceil(1100/columns.length)),rowH=30,left=82,top=55,plotW=columns.length*cellW,plotH=agents.length*rowH;
 const canvas=document.createElement("canvas");canvas.width=left+plotW+20;canvas.height=top+plotH+82;
 const ctx=canvas.getContext("2d");if(!ctx)return;
 ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle="#233b52";ctx.font="bold 15px Arial";ctx.fillText("Состояния агентов — такт "+tick,12,20);
 ctx.font="11px Arial";ctx.fillText("Агент / такт",8,43);
 ctx.fillStyle="#e2e8f0";ctx.fillRect(left,top,plotW,plotH);
 const cols=new Map(columns.map((s,i)=>[s.step,i])),ids=new Map(agents.map((a,i)=>[a.agent,i]));
 for(const s of states){const x=cols.get(s.step),y=ids.get(s.agent);if(x===undefined||y===undefined)continue;const colors=stateColors(s);for(let k=0;k<2;k++){ctx.fillStyle=colors[k];ctx.fillRect(left+x*cellW,top+y*rowH+k*rowH/2,cellW,rowH/2);}}
 ctx.strokeStyle="#33415540";ctx.lineWidth=1;
 for(let i=0;i<=columns.length;i++){ctx.beginPath();ctx.moveTo(left+i*cellW,top);ctx.lineTo(left+i*cellW,top+plotH);ctx.stroke();}
 ctx.strokeStyle="#ffffff";
 for(let i=0;i<=agents.length;i++){ctx.beginPath();ctx.moveTo(left,top+i*rowH);ctx.lineTo(left+plotW,top+i*rowH);ctx.stroke();}
 ctx.fillStyle="#233b52";ctx.font="12px Arial";ctx.textAlign="center";
 for(const {index,step} of stateAxisLabels(columns))ctx.fillText(String(step),left+(index+.5)*cellW,43);
 agents.forEach((a,i)=>ctx.fillText("A"+a.agent,40,top+(i+.65)*rowH));
 const selected=cols.get(tick);if(selected!==undefined){ctx.strokeStyle="#0f172a";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(left+(selected+.5)*cellW,top);ctx.lineTo(left+(selected+.5)*cellW,top+plotH);ctx.stroke();}
 ctx.textAlign="left";ctx.font="12px Arial";ctx.fillStyle="#233b52";
 ctx.fillText("Верхняя строка: класс / расписание атаки. Нижняя: управляющее состояние.",12,top+plotH+18);
 const legend=[["#079b91","Корректный"],["#cf5149","Атака"],["#d7a24a","Пауза атаки"],["#94a3b8","Неактивирован"],["#89c7aa","Активен"],["#334155","Изолирован"]];
 let lx=12;for(const [color,label] of legend){ctx.fillStyle=color;ctx.fillRect(lx,top+plotH+28,12,12);ctx.fillStyle="#233b52";ctx.fillText(label,lx+16,top+plotH+39);lx+=ctx.measureText(label).width+32;}
 ctx.fillText("Отображено "+columns.length+" из "+steps.length+" тактов; номера соответствуют сохранённым столбцам.",12,top+plotH+63);
 exportCanvas(canvas,"e1-states-"+steps[0].step+"-"+steps.at(-1).step+".png");
}
const sample=(rows,tick,max=1500)=>{if(rows.length<=max)return rows;const stride=Math.ceil(rows.length/max);return rows.filter((r,i)=>i===0||i===rows.length-1||i%stride===0||r.step===tick);};

function Chart({rows,lines,tick,onStep,domain,reference,step=false,preserveGaps=false}){
 const plot=step||preserveGaps?rows:sample(rows,tick);
 return <><ResponsiveContainer width="100%" height={250}><ComposedChart data={plot} syncId="e1-analytics" syncMethod="value" margin={{top:12,right:18,left:0,bottom:8}} onClick={s=>{if(s?.activeLabel==null)return;const x=Number(s.activeLabel);if(Number.isInteger(x))onStep(x);}}>
 <CartesianGrid stroke="#e6eaef" strokeDasharray="3 3" vertical={false}/><XAxis dataKey="step" type="number" domain={["dataMin","dataMax"]} tick={{fontSize:10}}/><YAxis domain={domain||["auto","auto"]} tick={{fontSize:10}}/><Tooltip formatter={(v,n)=>[fmt(v),n]}/><Legend wrapperStyle={{fontSize:10}}/>
 {reference!==undefined&&<ReferenceLine y={reference} stroke={U} strokeDasharray="4 3"/>}<ReferenceLine x={tick} stroke="#64748b" strokeDasharray="4 3"/>
 {lines.map(l=><Line key={l.key} dataKey={l.key} name={l.label} stroke={l.color} strokeWidth={2} type={step?"stepAfter":"linear"} dot={plot.length===1||preserveGaps&&plot.length<=60} connectNulls={false} isAnimationActive={false}/>)}
 </ComposedChart></ResponsiveContainer>{plot.length<rows.length&&<p className="muted-cell">Для отображения выбрано {plot.length} из {rows.length} точек; расчёты и экспорт используют все такты.</p>}</>;
}
function MatrixPlayback({steps,tick,onStep,trace}){
 const [playing,setPlaying]=useState(false),[speed,setSpeed]=useState(2);
 const current=nearestSnapshotIndex(steps,tick),exact=current>=0&&steps[current]===tick;
 useEffect(()=>{setPlaying(false);},[trace]);
 useEffect(()=>{
  if(!playing)return;
  const next=nextSnapshot(steps,tick);
  if(next===null){setPlaying(false);return;}
  const timer=setTimeout(()=>onStep(next),1000/speed);
  return ()=>clearTimeout(timer);
 },[playing,steps,tick,onStep,speed]);
 const toggle=()=>{
  if(playing){setPlaying(false);return;}
  if(steps.length<2)return;
  if(nextSnapshot(steps,tick)===null||tick<steps[0])onStep(steps[0]);
  else if(!exact)onStep(steps[current]);
  setPlaying(true);
 };
 return <div className="e1-matrix-playback" role="group" aria-label="Управление временем матрицы доверия">
  <div className="e1-matrix-controls">
   <button type="button" className="panel-export-trigger" aria-label={playing?"Пауза матрицы":"Проиграть матрицу"} disabled={steps.length<2} onClick={toggle}>{playing?"❚❚ Пауза":"▶ Проиграть"}</button>
   <label>Скорость <select aria-label="Скорость воспроизведения матрицы" value={speed} onChange={e=>setSpeed(+e.target.value)}>{[1,2,4,8].map(v=><option key={v} value={v}>{v} сним./с</option>)}</select></label>
   <label>Сохранённый снимок <select aria-label="Снимок матрицы доверия" value={exact?tick:""} onChange={e=>{setPlaying(false);if(e.target.value)onStep(+e.target.value);}}><option value="">Выберите такт</option>{steps.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
   <strong aria-live="polite">Такт {tick}{exact?" · "+(current+1)+" / "+steps.length:" · снимок отсутствует"}</strong>
  </div>
  <input type="range" aria-label="Время матрицы доверия" aria-valuetext={current>=0?"Сохранённый такт "+steps[current]:"Нет снимков"} min={0} max={Math.max(0,steps.length-1)} step={1} value={Math.max(0,current)} disabled={steps.length<2} onChange={e=>{setPlaying(false);onStep(steps[+e.target.value]);}}/>
  <div className="e1-matrix-range-labels"><span>Такт {steps[0]??"—"}</span><span>Такт {steps.at(-1)??"—"}</span></div>
  {!steps.length&&<p>В выбранном интервале нет сохранённых матриц. Расширьте общий временной интервал.</p>}
 </div>;
}
function Matrix({snapshot,agents}){
 const canvas=useRef(null),[i,setI]=useState(1),[j,setJ]=useState(2);
 const n=snapshot?.n||0;
 useEffect(()=>{if(!snapshot||!canvas.current)return;const ctx=canvas.current.getContext("2d");for(let x=0;x<n;x++)for(let y=0;y<n;y++){
  ctx.fillStyle=matrixColor(snapshot,x,y);ctx.fillRect(x,y,1,1);
 }},[snapshot,n]);
 if(!snapshot)return <p>Матрица для выбранного такта не сохранена. Выберите один из фактически записанных снимков.</p>;
 const row=Math.min(i,n),col=Math.min(j,n),p=(row-1)*n+col-1;
 return <div><p>Строка — оценивающий агент; столбец — оцениваемый. Перед получением свидетельств текущего такта. Серый — нет свидетельств в недавнем окне (T2 может сохранять более раннее доверие); диагональ не интерпретируется.</p>
 <canvas ref={canvas} width={n} height={n} role="img" aria-label="Матрица прямого доверия; значения доступны через выбор пары" className="e1-direct-matrix" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();setI(Math.min(n,Math.max(1,1+Math.floor((e.clientY-r.top)*n/r.height))));setJ(Math.min(n,Math.max(1,1+Math.floor((e.clientX-r.left)*n/r.width))));}}/>
 <div style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}><span>0 — низкое (красный); 1 — высокое (зелёный)</span><label>i <select value={row} onChange={e=>setI(+e.target.value)}>{agents.map(a=><option key={a.agent} value={a.agent}>{a.agent}{a.byzantine?" (нарушитель)":""}</option>)}</select></label><label>j <select value={col} onChange={e=>setJ(+e.target.value)}>{agents.map(a=><option key={a.agent} value={a.agent}>{a.agent}{a.byzantine?" (нарушитель)":""}</option>)}</select></label></div>
 <p>D({row},{col}) = {row===col?"—":fmt(snapshot.direct[p])}; свидетельств в окне: {row===col?"—":snapshot.evidence_counts[p]}; активны до агрегации: {snapshot.active_before[row-1]?"да":"нет"} / {snapshot.active_before[col-1]?"да":"нет"}.</p></div>;
}
function StagePlot({snapshot}){
 const a=snapshot?.aggregation;
 if(!a)return <p>Подробная трассировка отсутствует на этом такте; выберите записанный снимок.</p>;
 if(!a.points.length)return <p>Доступных предложений нет. M3 и M4 не определены.</p>;
 const all=a.points.flatMap(p=>[p.raw,p.clipped]).concat([a.m3,a.m4]),lo=Math.min(...all),hi=Math.max(...all);
 const x=v=>35+(v-lo)/Math.max(hi-lo,1e-12)*530;
 return <><svg viewBox="0 0 600 200" role="img" aria-label="Исходные, ограниченные и оставшиеся после усечения предложения" style={{width:"100%"}}>
 {["Исходные предложения","Медианное ограничение","После усечения","Итог M3 / M4"].map((s,i)=><g key={s}><text x="12" y={15+i*46} className="e1-stage-label" fontSize="10" fill="currentColor">{s}</text><line x1="35" x2="565" y1={28+i*46} y2={28+i*46} stroke="#94a3b8"/></g>)}
 {a.points.map((p,i)=><g key={p.agent}>{[p.raw,p.clipped,p.clipped].map((v,j)=><circle key={j} cx={x(v)} cy={28+j*46+(i%3-1)*4} r={j===2&&p.retained?3+Math.sqrt(p.normalized_weight)*6:3} fill={p.byzantine?B:H} opacity={j===2&&!p.retained ? .15 : .85}><title>Агент {p.agent}: {fmt(v)}; {p.retained?"оставлен":"удалён"}</title></circle>)}</g>)}
 <circle cx={x(a.m3)} cy="166" r="5" fill={COLORS[M3]}/><circle cx={x(a.m4)} cy="174" r="5" fill={COLORS[M4]}/><text x="35" y="195" fontSize="10" fill="currentColor">{fmt(lo,3)}</text><text x="565" y="195" textAnchor="end" fontSize="10" fill="currentColor">{fmt(hi,3)}</text></svg>
 <p>Медиана {fmt(a.center)}; ограничение [{fmt(a.clip_low)}; {fmt(a.clip_high)}]; k={a.k}; M3 до проекции {fmt(a.m3_before_projection)}, после {fmt(a.m3)}; M4 до проекции {fmt(a.m4_before_projection)}, после {fmt(a.m4)}. {a.weight_fallback?"Нулевая сумма весов: равновесное усреднение.":""}</p>
 <details><summary>Предложения, веса и вклады агентов</summary><div className="table-wrap"><table><thead><tr>{["Агент","Истинный класс","Исходное","Ограниченное","Оставлен","Вес","Норм. вес M4","Вклад до проекции"].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{a.points.map(p=><tr key={p.agent}><td>{p.agent}</td><td>{p.byzantine?"Нарушитель":"Корректный"}</td><td>{fmt(p.raw)}</td><td>{fmt(p.clipped)}</td><td>{p.retained?"Да":"Нет"}</td><td>{fmt(p.weight)}</td><td>{fmt(p.normalized_weight)}</td><td>{fmt(p.contribution)}</td></tr>)}</tbody></table></div></details></>;
}
function StateMatrix({states,agents,steps,tick,onStep}){
 const ref=useRef(null),[selectedAgent,setSelectedAgent]=useState(1);const columns=useMemo(()=>sample(steps,tick,220),[steps,tick]);const ids=useMemo(()=>new Map(agents.map((a,i)=>[a.agent,i])),[agents]);const n=agents.length;
 useEffect(()=>{if(!ref.current||!columns.length)return;const ctx=ref.current.getContext("2d"),idx=new Map(columns.map((s,i)=>[s.step,i]));
  ctx.fillStyle="#e2e8f0";ctx.fillRect(0,0,columns.length,n*2);
  for(const s of states){const x=idx.get(s.step),y=ids.get(s.agent);if(x===undefined||y===undefined)continue;
   const colors=stateColors(s);ctx.fillStyle=colors[0];ctx.fillRect(x,2*y,1,1);
   ctx.fillStyle=colors[1];ctx.fillRect(x,2*y+1,1,1);
  }},[states,columns,ids,n]);
 const agent=Math.min(n,Math.max(1,selectedAgent)),status=states.find(s=>s.agent===agent&&s.step===tick);
 return <><p>Две строки на агента: верхняя — истинный класс / расписание воздействия (не факт доставки); нижняя — состояние после изоляции. Корректный — зелёный, нарушитель в активной фазе — красный, нарушитель в паузе — жёлтый, неактивированный — серый; изоляция — тёмная.</p>
 <div className="e1-state-scroll">
  <div className="e1-state-grid" style={{"--e1-state-height":Math.max(1,n)*26+"px"}}>
   <div className="e1-state-corner">Агент / такт</div>
   <div className="e1-state-axis" aria-label="Такты функционирования">{stateAxisLabels(columns).map(({index,step})=><span key={step} data-step={step} style={{left:((index+.5)/columns.length*100)+"%"}}>{step}</span>)}</div>
   <div className="e1-state-agents" aria-label="Подписи агентов">{agents.map(a=><div key={a.agent} title={"Агент "+a.agent+(a.sybil?" (Sybil)":a.byzantine?" (нарушитель)":"")} className={a.agent===agent?"e1-state-agent-selected":""}>A{a.agent}</div>)}</div>
   <div className="e1-state-plot">
    <canvas ref={ref} width={Math.max(1,columns.length)} height={Math.max(1,n*2)} role="img" aria-label="Двухслойная тепловая карта состояний" onClick={e=>{const r=e.currentTarget.getBoundingClientRect(),i=Math.min(columns.length-1,Math.max(0,Math.floor((e.clientX-r.left)*columns.length/r.width)));if(columns[i])onStep(columns[i].step);setSelectedAgent(Math.min(n,Math.max(1,1+Math.floor((e.clientY-r.top)*n/r.height))));}}/>
    <svg className="e1-state-gridlines" viewBox={`0 0 ${Math.max(1,columns.length)} ${Math.max(1,n)}`} preserveAspectRatio="none" aria-hidden="true">
     {columns.map((col,i)=><line key={col.step} x1={i} x2={i} y1={0} y2={n} vectorEffect="non-scaling-stroke" stroke="#334155" strokeOpacity=".24" strokeWidth=".7"/>)}
     {agents.map((a,i)=><line key={a.agent} x1={0} x2={columns.length} y1={i} y2={i} vectorEffect="non-scaling-stroke" stroke="#fff" strokeOpacity=".85" strokeWidth="1"/>)}
     {columns.some(c=>c.step===tick)&&<line x1={columns.findIndex(c=>c.step===tick)+.5} x2={columns.findIndex(c=>c.step===tick)+.5} y1={0} y2={n} vectorEffect="non-scaling-stroke" stroke="#0f172a" strokeWidth="2"/>}
    </svg>
   </div>
  </div>
 </div>
 <p>Агенты по порядку 1–{n}; такты {columns[0]?.step}–{columns.at(-1)?.step}; отображается {columns.length} из {steps.length} тактов. Выбран: {tick}. {columns.length<steps.length?"При прореживании столбцы имеют равную ширину; подписи указывают фактические номера тактов.":""}</p><label>Агент <select aria-label="Агент на тепловой карте" value={agent} onChange={e=>setSelectedAgent(+e.target.value)}>{agents.map(a=><option key={a.agent} value={a.agent}>{a.agent}</option>)}</select></label><p>{status?("Класс: "+(status.sybil?"Sybil":status.byzantine?"нарушитель":"корректный")+"; расписание атаки: "+(status.attack_scheduled?"активно":"не активно")+"; активен перед агрегацией: "+(status.active_before?"да":"нет")+"; состояние после изоляции: "+({dormant:"не активирован",isolated:"изолирован",honest:"активен",byzantine:"активен",sybil:"активен"}[status.state]||status.state)):"Нет записи."}</p></>;
}
export default function TrustAnalyticsPanel({data,start,end,tick,onStep,trustField="isolationScore"}){
 const [relative,setRelative]=useState(false),[phasePage,setPhasePage]=useState(0),[criteria,setCriteria]=useState({});
 const a=data.analytics,c=data.configuration,series=useMemo(()=>within(data.series,start,end),[data,start,end]);
 const groups=useMemo(()=>group(data.reputation),[data]);
 const separated=useMemo(()=>series.map(s=>({step:s.step,...trustSeparation((groups.get(s.step)||[]).filter(r=>r.active_before),trustField)})),[series,groups,trustField]);
 const errors=useMemo(()=>errorSeries(series),[series]);
 const phase=useMemo(()=>phaseMetrics(series,c.correctness_tolerance),[series,c.correctness_tolerance]);
 useEffect(()=>setPhasePage(0),[start,end,data]);
 const checks=useMemo(()=>data.analytics?scientificChecks(data,criteria):[],[data,criteria]),ablation=useMemo(()=>data.scientific?.operator_ablation||(data.analytics?traceAblation(data):null),[data]);
 if(!a)return <Panel title="Аналитическая панель E1"><p>Архив не содержит промежуточной трассировки P1. Выполните новый прогон.</p></Panel>;
 const audit=data.isolation_audit,det=a.detection_timeline.find(s=>s.step===tick),detection=within(a.detection_timeline,start,end),agg=within(a.aggregation_series,start,end),snapshot=a.snapshots.find(s=>s.step===tick);
 const metrics=IDS.map(m=>traceMetric(series,m,c.correctness_tolerance)),m4=metrics.find(m=>m.method===M4),effect=pairedEffect(series,c.correctness_tolerance);
 const row=series.find(s=>s.step===tick),sep=separated.find(s=>s.step===tick);
 const delay=audit.records.filter(r=>r.detected&&r.attack_opportunity_step+r.delay_steps<=tick).map(r=>r.delay_steps);
 const available=series.reduce((s,r)=>s+r.honest_active_after_isolation,0)/(Math.max(1,audit.honest_count)*Math.max(1,series.length));
 const eligible=audit.records.filter(r=>r.attack_opportunity_step!==null&&r.attack_opportunity_step<=tick);
 const distribution=Array.from({length:10},(_,i)=>({bin:(i/10).toFixed(1),honest:0,bad:0}));
 for(const r of (groups.get(tick)||[]).filter(r=>r.active_before&&finite(r[trustField]))){distribution[Math.max(0,Math.min(9,Math.floor(r[trustField]*10)))][r.byzantine?"bad":"honest"]++;}
 const net=within(data.network_series,start,end).map(r=>({...r,evidence_ratio:r.evidence_attempted?r.evidence_delivered/r.evidence_attempted:null,honest_ratio:audit.honest_count?r.honest_active_after_isolation/audit.honest_count:null}));
 const robust=series.map(s=>({step:s.step,...Object.fromEntries(["honest_majority","sufficient_trim","nonempty_remainder","conditional_trim_guarantee"].map(k=>[k,s.robustness?.[k]==null?null:Number(s.robustness[k])]))}));
 const sectionAI=(id,extra={})=>!data.partial?{result:data,section:{id,start,end,tick,...extra}}:undefined;
 const lines=IDS.map(m=>({key:m+(relative?"_relative":""),label:LABELS[m],color:COLORS[m]}));
 const snapshotOptions=a.snapshot_steps.filter(s=>s>=start&&s<=end);
 const nph=Math.max(1,Math.ceil(phase.length/20)),page=Math.min(phasePage,nph-1);

 const cumulative= c.trust_model==="T2"?series.map(s=>{const r=(groups.get(s.step)||[]).filter(x=>x.active_before&&finite(x.cusum));const h=r.filter(x=>!x.byzantine),b=r.filter(x=>x.byzantine);return {step:s.step,h:h.length?Math.max(...h.map(x=>x.cusum)):null,b:b.length?Math.max(...b.map(x=>x.cusum)):null,excluded:s.admission_excluded};}):[];
 const exportCsv=(name,rows,cols)=>{const u=URL.createObjectURL(new Blob([csvTable(rows,cols)],{type:"text/csv;charset=utf-8"}));const el=document.createElement("a");el.href=u;el.download=name;el.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
 return <section className="e1-analytics-stack" aria-label="Аналитическая панель E1" data-analytics-start={start} data-analytics-end={end} data-analytics-tick={tick}>
 <Panel title="Дополнительные показатели выбранного интервала" subtitle={`Такты ${start}–${end}; изоляция — накопленная история от начала прогона до такта ${tick}, а не только видимый интервал.`}>
 <div className="kpi-grid">
 <Kpi label="Задержка обнаружения" value={delay.length?fmt(delay.reduce((s,v)=>s+v,0)/delay.length,2):"Н/Д"} note="Такты, только выявленные"/>
 <Kpi label="Правильность M4" value={pct(m4.probability_correct)} note="По всем тактам интервала"/>
 <Kpi label="Покрытие M4" value={pct(m4.decision_coverage)} note="Доля выданных оценок"/>
 <Kpi label="Доступность корректных" value={audit.honest_count?pct(available):"Н/Д"} note="Средняя доля активных после изоляции"/>
 </div></Panel>

 <div className="e1-impact-separation-grid">
   <div className="e1-impact-stack">
     <Panel title="Профиль деструктивного воздействия" aiAnalysis={sectionAI("attack")} subtitle="Фактическая интенсивность из вычислительного ядра; выбранный такт отмечен вертикальной линией.">
 <Chart rows={series} lines={[{key:"attack_intensity",label:"Интенсивность",color:B}]} tick={tick} onStep={onStep} step/>
 <p>Такт {tick}: интенсивность {fmt(row?.attack_intensity,2)}; доступно предложений {row?.available_agents??"Н/Д"}.</p>
 </Panel>
    <Panel title="Динамика обнаружения и ложных изоляций" aiAnalysis={sectionAI("detection")} subtitle="Знаменатель TPR изменяется при наступлении возможности атаки новых идентичностей; история накопленная.">
 <Chart rows={detection} lines={[{key:"tpr",label:"TPR",color:H},{key:"fpr",label:"FPR",color:B}]} tick={tick} onStep={onStep} domain={[0,1]} step/>
 </Panel>
   </div>
     <Panel className="e1-separation-panel" title="Разделимость доверия" aiAnalysis={sectionAI("separation",{metric:trustField})} subtitle={`${fields.find(f=>f[0]===trustField)?.[1]||trustField}; участники, активные до агрегации; истинные классы только для исследователя.`}>
 <Chart rows={separated} lines={[{key:"mean_gap",label:"Разность средних",color:H},{key:"strict_gap",label:"Минимальный межгрупповой разрыв",color:B},{key:"auc",label:"AUC-ROC",color:"#3266ac"}]} tick={tick} onStep={onStep} domain={[-1,1]} reference={0} preserveGaps/>
 <Chart rows={separated} lines={[{key:"honest_n",label:"Корректные с оценкой",color:H},{key:"bad_n",label:"Нарушители с оценкой",color:B}]} tick={tick} onStep={onStep} domain={[0,"auto"]} step/>
 <p>Такт {tick}: AUC {fmt(sep?.auc)}; ошибочное ранжирование с половинным учётом ничьих {pct(sep?.misrank)}; n корректных / нарушителей: {sep?.honest_n??0} / {sep?.bad_n??0}. Первый такт строгого разделения в выбранном интервале: {separated.find(s=>s.strict_gap>0)?.step??"не наблюдался"} (не гарантия сохранения разделения).</p>
 <ResponsiveContainer width="100%" height={180}><BarChart data={distribution}><XAxis dataKey="bin"/><YAxis allowDecimals={false}/><Tooltip/><Legend/><Bar dataKey="honest" name="Корректные" fill={H}/><Bar dataKey="bad" name="Нарушители" fill={B}/></BarChart></ResponsiveContainer><p>Интервалы шириной 0,1, последний включает 1. Не вероятностная калибровка.</p>
 </Panel></div>

 <div className="e1-equal-grid"><Panel title="Матрица прямого доверия" aiAnalysis={snapshot&&sectionAI("matrix")} exportAction={snapshot?()=>saveTrustMatrix(snapshot):undefined} subtitle={"Попарные оценки "+(c.trust_model||"T1")+" до обновления текущими свидетельствами."}>
 <MatrixPlayback steps={snapshotOptions} tick={tick} onStep={onStep} trace={data}/>
 <p>Сохранено {a.snapshot_steps.length} из {data.series.length} тактов. Ползунок и проигрыватель используют только фактически сохранённые снимки; интерполяции нет.</p><Matrix snapshot={snapshot} agents={data.agents}/>
 </Panel>
 <Panel title="Матрица ошибок обнаружения" aiAnalysis={det&&sectionAI("confusion")} subtitle="Накопленные уникальные идентичности к выбранному такту; неактивированные по расписанию нарушители исключены из положительного класса.">
 <p className="e1-confusion-tick">Результат обнаружения на такте {tick}</p><div className="e1-confusion-wrap"><table className="e1-confusion-table" aria-label={"Матрица ошибок обнаружения 2 на 2, такт "+tick}><thead><tr><th scope="col">Истинный класс</th><th scope="col">Обнаружен</th><th scope="col">Не обнаружен</th></tr></thead><tbody><tr><th scope="row">Нарушитель</th><td className="e1-confusion-good"><div className="e1-confusion-cell"><strong>TP</strong><b>{det?.tp??"Н/Д"}</b><span>Верно выявлен</span></div></td><td className="e1-confusion-error"><div className="e1-confusion-cell"><strong>FN</strong><b>{det?.fn??"Н/Д"}</b><span>Пропущен</span></div></td></tr><tr><th scope="row">Корректный</th><td className="e1-confusion-error"><div className="e1-confusion-cell"><strong>FP</strong><b>{det?.fp??"Н/Д"}</b><span>Ложная изоляция</span></div></td><td className="e1-confusion-good"><div className="e1-confusion-cell"><strong>TN</strong><b>{det?.tn??"Н/Д"}</b><span>Сохранён</span></div></td></tr></tbody></table></div>
 <p>PPV: {det&&det.tp+det.fp?pct(det.tp/(det.tp+det.fp)):"Н/Д"}; F1: {det&&2*det.tp+det.fp+det.fn?fmt(2*det.tp/(2*det.tp+det.fp+det.fn),3):"Н/Д"}; вне положительного класса: {audit.total_byzantine-(det?.eligible||0)}; преждевременно изолировано нарушителей: {new Set(data.events.filter(e=>e.step<=tick&&e.prematureByzantineIsolation).map(e=>e.agent)).size} (отдельно от TP/FP).</p>
 <details><summary>Задержки и цензурирование по нарушителям</summary><div className="table-wrap"><table><thead><tr><th>Агент</th><th>Начало возможности</th><th>Задержка</th><th>Статус</th></tr></thead><tbody>{eligible.map(r=>{const detected=r.detected&&r.attack_opportunity_step+r.delay_steps<=tick;return <tr key={r.agent}><td>{r.agent}</td><td>{r.attack_opportunity_step}</td><td>{detected?r.delay_steps:"Н/Д"}</td><td>{detected?"Выявлен":"Не выявлен к такту "+tick}</td></tr>;})}</tbody></table></div></details>
 </Panel>
 </div>

 {c.trust_model==="T2"&&<Panel title="Накопительный критерий и пороговый допуск T2" aiAnalysis={sectionAI("admission")} subtitle="Максимальный накопленный дефицит среди активных до агрегации участников; порог применим только к z. Исключение из допуска не равно изоляции."><Chart rows={cumulative} lines={[{key:"h",label:"max z корректных",color:H},{key:"b",label:"max z нарушителей",color:B}]} tick={tick} onStep={onStep} reference={c.t2_cusum_limit}/><Chart rows={cumulative} lines={[{key:"excluded",label:"Исключено порогом допуска",color:U}]} tick={tick} onStep={onStep} step/></Panel>}
 <Panel title="Состояния агентов: истинный класс и управляющее состояние" aiAnalysis={sectionAI("states")} exportAction={()=>saveStateMap(data.states,data.agents,series,tick)}><StateMatrix states={data.states} agents={data.agents} steps={series} tick={tick} onStep={onStep}/></Panel>
 <div className="e1-equal-grid"><Panel title="Погрешность коллективных оценок" aiAnalysis={sectionAI("error",{relative})} headerAside={<label><input type="checkbox" checked={relative} onChange={e=>setRelative(e.target.checked)}/> Относительная к эталону</label>} subtitle="Отказы остаются пропусками; относительная абсолютная ошибка |x−x*|/|x*| не определена при нулевом эталоне.">
 <Chart rows={errors} lines={lines} tick={tick} onStep={onStep} reference={relative?undefined:c.correctness_tolerance}/>
 </Panel><Panel title="Дополнительный вклад доверия: M4 против M3" aiAnalysis={sectionAI("paired")} subtitle="Парная разность абсолютных ошибок M3 − M4; положительное значение означает выигрыш.">
 <Chart rows={errors} lines={[{key:"delta",label:"|e M3| − |e M4|",color:"#3266ac"}]} tick={tick} onStep={onStep} reference={0}/>
 <p>Парных тактов: {effect.paired_steps}; улучшено {effect.improved}; ухудшено {effect.worsened}; абсолютный выигрыш RMSE {fmt(effect.delta)}.</p>
 </Panel></div>
 <Panel title="Декомпозиция робастного агрегирования" aiAnalysis={snapshot?.aggregation&&sectionAI("decomposition")} subtitle="Фактическая выборка доступных, в том числе допустимо устаревших, предложений; общий отбор M3/M4. Красный — нарушители, зелёный — корректные."><StagePlot snapshot={snapshot}/></Panel>
 <div className="e1-equal-grid" data-e1-pair="residual-network"><Panel title="Остаточное влияние нарушителей" aiAnalysis={sectionAI("residual")} subtitle="Число предложений по истинному классу до и после усечения.">
 <Chart rows={agg} lines={[{key:"bad_before",label:"Нарушители до",color:B},{key:"bad_after",label:"Нарушители после",color:"#a37b35"},{key:"honest_removed",label:"Удалено корректных",color:H}]} tick={tick} onStep={onStep}/>
 </Panel><Panel title="Сетевая и функциональная диагностика" aiAnalysis={sectionAI("network")} subtitle="Число компонент и фактически доступные предложения до изоляции.">
 <Chart rows={net} lines={[{key:"component_count",label:"Компоненты",color:B},{key:"largest_component",label:"Крупнейшая",color:"#3266ac"},{key:"available_agents",label:"Доступные",color:H}]} tick={tick} onStep={onStep}/>
 </Panel></div>
 <div className="e1-equal-grid" data-e1-pair="weights-availability"><Panel title="Концентрация доверительных весов" aiAnalysis={sectionAI("weights")} subtitle="Нормированные веса до/после отбора; N_eff — эффективный размер по концентрации, не число независимых измерений.">
 <Chart rows={agg} lines={[{key:"weight_bad_before",label:"Доля веса до",color:B},{key:"weight_bad_after",label:"Доля веса после",color:H}]} tick={tick} onStep={onStep} domain={[0,1]}/>
 <p>N_eff на такте {tick}: {fmt(agg.find(s=>s.step===tick)?.effective_n,2)}.</p>
 <Chart rows={agg} lines={[{key:"effective_n",label:"N_eff",color:"#3266ac"},{key:"retained",label:"Остаток",color:H}]} tick={tick} onStep={onStep}/>
 </Panel><Panel title="Доступность свидетельств и корректных агентов" aiAnalysis={sectionAI("availability")} subtitle="Свидетельства — доля доставленных среди попыток текущего такта; общая доставка — накопленная; агентская доступность после изоляции.">
 <Chart rows={net} lines={[{key:"evidence_ratio",label:"Свидетельства",color:B},{key:"delivery_ratio",label:"Общая доставка",color:"#3266ac"},{key:"honest_ratio",label:"Корректные активны",color:H}]} tick={tick} onStep={onStep} domain={[0,1]}/>
 <p>Очередь предложений {net.find(r=>r.step===tick)?.proposal_queue??"Н/Д"}; средняя задержка доставленных предложений {fmt(net.find(r=>r.step===tick)?.mean_message_delay,2)} такта.</p>
 <Chart rows={net} lines={[{key:"proposal_queue",label:"Очередь",color:"#3266ac"},{key:"messages_lost",label:"Потери",color:B},{key:"messages_bandwidth_dropped",label:"Отброшено по лимиту",color:"#a37b35"},{key:"messages_expired",label:"Просрочено",color:U}]} tick={tick} onStep={onStep}/>
 </Panel></div>
 <Panel title="Выполнение достаточных условий робастности" aiAnalysis={sectionAI("robustness")} subtitle="1 — выполнено, 0 — нарушено, пропуск — неопределённость. Гарантия только для ограниченных корректных значений до проекции.">
 <Chart rows={robust} lines={[{key:"honest_majority",label:"n > 2f",color:H},{key:"sufficient_trim",label:"k ≥ f",color:B},{key:"nonempty_remainder",label:"n > 2k",color:"#a37b35"},{key:"conditional_trim_guarantee",label:"Совместно",color:"#3266ac"}]} tick={tick} onStep={onStep} domain={[0,1]} step/>
 </Panel>
 <Panel title="Сравнительная таблица по фазам" subtitle="Непрерывные интервалы одинаковой фактической интенсивности в выбранном диапазоне. RMSE условна по выданным оценкам; правильность — по всем тактам.">
 <div className="table-wrap"><table><thead><tr><th>Такты</th><th>Интенсивность</th><th>Метод</th><th>RMSE</th><th>MAE</th><th>Смещение</th><th>Правильность</th><th>Покрытие</th><th>Выдано / всего</th></tr></thead><tbody>{phase.slice(page*20,page*20+20).flatMap(p=>p.methods.map(m=><tr key={p.start+"-"+m.method}><td>{p.start}–{p.end}</td><td>{fmt(p.intensity,2)}</td><td>{LABELS[m.method]}</td><td>{fmt(m.rmse)}</td><td>{fmt(m.mae)}</td><td>{fmt(m.bias)}</td><td>{pct(m.probability_correct)}</td><td>{pct(m.decision_coverage)}</td><td>{m.accepted_steps} / {m.step_count}</td></tr>))}</tbody></table></div>
 <p><button disabled={page===0} onClick={()=>setPhasePage(page-1)}>Назад</button> Страница {page+1} / {nph} <button disabled={page+1>=nph} onClick={()=>setPhasePage(page+1)}>Далее</button></p>
 </Panel>
 <Panel title="Абляция оператора M4" subtitle={"Одинаковые фактически допущенные предложения, без изменения контроллера; снимков "+ablation.snapshot_count+" из "+ablation.total_steps+". "+(ablation.complete?"Полный горизонт.":"Только сохранённые такты; не показатель полного прогона.")}><div className="table-wrap"><table><thead><tr><th>Вариант</th><th>RMSE</th><th>Правильность</th><th>Покрытие</th></tr></thead><tbody>{ablation.metrics.map(m=><tr key={m.method}><td>{({full:"M4 полный",no_weight:"Без весов (M3)",no_clip:"Без ограничения",no_trim:"Без усечения",no_projection:"Без проекции"})[m.method]}</td><td>{fmt(m.rmse)}</td><td>{pct(m.probability_correct)}</td><td>{pct(m.decision_coverage)}</td></tr>)}</tbody></table></div><div className="action-controls"><button type="button" className="panel-export-trigger" onClick={()=>exportCsv("e1-operator-ablation.csv",ablation.rows,["step","truth",...ablation.arms.map(a=>a.id)])}>Экспорт абляции CSV</button></div></Panel>
 <Panel title="Научные критерии H1–H9" subtitle="Проверка конкретной реализации за весь прогон, не статистическая значимость. Пороговые требования задаёт исследователь; пустое поле — критерий не задан."><div style={{display:"flex",gap:12,flexWrap:"wrap"}}>{[["min_auc","Мин. AUC",1],["min_tpr","Мин. TPR",1],["max_fpr","Макс. FPR",1],["min_availability","Мин. доступность",1],["max_recovery_delay","Макс. восстановление, такты",50000]].map(([k,label,max])=><label key={k}>{label} <input type="number" min={0} max={max} step={max===1?.01:1} value={criteria[k]??""} onChange={e=>{const v=e.target.value===""?undefined:Number(e.target.value);if(v===undefined||finite(v)&&v>=0&&v<=max)setCriteria(p=>({...p,[k]:v}));}}/></label>)}</div><div className="table-wrap"><table><thead><tr><th>Гипотеза</th><th>Показатель</th><th>Значение</th><th>Критерий</th><th>Результат</th></tr></thead><tbody>{checks.map(h=><tr key={h.id}><td>{h.id}</td><td>{h.label}</td><td>{typeof h.value==="boolean"?String(h.value):fmt(h.value)}</td><td>{typeof h.limit==="boolean"?String(h.limit):fmt(h.limit)}</td><td>{({met:"Выполнен",not_met:"Не выполнен",counterexample:"Контрпример в прогоне",not_evaluable:"Недостаточно данных / не задан критерий"})[h.status]}</td></tr>)}</tbody></table></div><div className="action-controls"><button type="button" className="panel-export-trigger" onClick={()=>exportCsv("e1-hypotheses.csv",checks,["id","label","value","limit","status"])}>Экспорт критериев CSV</button> <button type="button" className="panel-export-trigger" onClick={()=>exportCsv("e1-timeline.csv",data.series,["step","truth","attack_intensity",...IDS,"available_agents","delivered_available_agents","admission_excluded","honest_active_after_isolation"])}>Экспорт полной траектории CSV</button></div></Panel></section>;
}

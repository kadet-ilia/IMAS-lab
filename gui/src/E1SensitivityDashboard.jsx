import React,{useMemo,useState} from "react";
import {ExperimentPanel as Panel,ExperimentKpi as Kpi} from "./ExperimentLayout.jsx";
import {TRUST_METHOD_DEFINITIONS as DEFINITIONS,TRUST_METHOD_IDS as METHODS,TRUST_METHOD_COLORS as COLORS} from "./trustMethods.js";
import {CONTROLLER,PAIR,AGGREGATOR_METRICS,CONTROLLER_METRICS,PAIR_METRICS} from "./e1SensitivityP0.js";
import {validateConfig,factorialRanges,sweepDefinitions,defaultSweepValues} from "./trustEngine.js";
import {pointKey,scopePoints,rankedEffects,interactionMatrix,marginalPair,gainMarginals,advantagePoints,trustHistogram,agentTrustHistogram,isolationRows,ablationBars,panelOverview,panelExport} from "./e1SensitivityP1.js";
import "./e1Sensitivity.css";
import {P2_MODES} from "./e1SensitivityP2.js";
import E1SensitivityP2Dashboard,{SensitivityModeOptions} from "./E1SensitivityP2Dashboard.jsx";

export const METRIC_NAMES={
 rmse_to_truth:"RMSE (при наличии оценки)",mae_to_truth:"MAE (при наличии оценки)",bias:"Систематическое смещение",
 probability_correct:"Доля правильных оценок",decision_coverage:"Покрытие решений",attack_rmse:"RMSE при активной атаке",attack_coverage:"Покрытие при активной атаке",
 detection_rate:"Полнота обнаружения",false_honest_rate:"FPR (ложная изоляция корректных)",mean_detection_delay_steps:"Задержка выявленных, такты",
 preserved_functionality:"Сохранённые корректные агенты",trust_separation:"Разность оценок изоляции",trust_honest:"Оценка изоляции корректных",trust_bad:"Оценка изоляции нарушителей",
 trim_guarantee_rate:"Выполнение предпосылок усечения",trim_effective_mean:"Фактическое число усечений",trim_reduced_rate:"Такты с сокращённым усечением",
 right_censored_count:"Не выявлены к концу",trust_comparable_ticks:"Сопоставимые такты атаки",trim_evaluable_ticks:"Такты с предложениями",no_available_ticks:"Такты без предложений",delivery_ratio:"Доля доставки",
 conditional_rmse:"RMSE (при наличии оценки)",unconditional_correct:"Доля правильных оценок",attack_on_correct:"Правильность при атаке",attack_off_correct:"Правильность в паузах"};
const FACTORS={n_byzantine:"Число нарушителей f",isolation_threshold:"Порог изоляции",trust_window_steps:"Окно доверия",forgetting_factor:"Сохранение свидетельств",attack_intensity_multiplier:"Множитель смещения",honest_noise_sigma:"СКО шума",t2_lambda:"Коэффициент памяти T2",t2_alpha:"Вес прямого доверия T2",trim_each_side:"Число усечений b"};
const armNames={on_off_no_isolation:"On–off / нет",on_off_with_isolation:"On–off / да",persistent_no_isolation:"Постоянная / нет",persistent_with_isolation:"Постоянная / да"};
const statuses={undefined:"Не определено",single_observation:"Один повтор",constant_observed:"Наблюдаемая константа",constant_within_cells:"Нулевая дисперсия в ячейках",incomplete_replicates:"Неполные повторы",inactive_factor:"Неактивный фактор",no_uncertainty:"Недостаточно повторов",estimated:"Оценено",missing_cells:"Нет полного набора ячеек"};
const finite=Number.isFinite,fmt=(x,n=4)=>finite(x)?Number(x.toPrecision(n)).toLocaleString("ru-RU",{maximumSignificantDigits:n}):"—";
const interval=(l,h)=>finite(l)&&finite(h)?fmt(l)+" … "+fmt(h):"—";
const factorName=x=>FACTORS[x]||x||"—";
const scopeName=x=>x===CONTROLLER?"Общий контроллер":x===PAIR?"М3 − М4":DEFINITIONS.find(d=>d.id===x)?.short||x;
const short=x=>DEFINITIONS.find(d=>d.id===x)?.number||scopeName(x);
const pointName=(d,p)=>p===undefined||p===null?"—":d.mode==="ablation"?armNames[p]||p:d.mode==="factorial"?"Точка "+(p+1):fmt(p,7);
const pointSettings=(d,p)=>{if(d?.mode!=="factorial")return "";const row=d.design_points?.find(x=>x.design_index===p);return row?d.factors.map((k,i)=>String.fromCharCode(65+i)+"="+fmt(row["factor_"+k],5)).join("; "):"Нет завершённых прогонов";};
const palette=["#2672ff","#d18a31","#079b91","#123a63"];
const seriesColors={...COLORS,[CONTROLLER]:"#123a63",[PAIR]:"#087c7b",recall:"#087c7b",fpr:"#bf6040",honest:"#2672ff",bad:"#bf6040"};
const save=(name,body,type)=>{const u=URL.createObjectURL(new Blob([body],{type})),a=document.createElement("a");a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);};
const svgTitle=(title)=>({role:"img","aria-label":title});
function range(values,zero=true){
 const a=values.filter(finite);if(zero)a.push(0);if(!a.length)return [-1,1];
 let lo=Math.min(...a),hi=Math.max(...a);if(lo===hi){const p=Math.max(Math.abs(lo)*.1,.01);lo-=p;hi+=p;}
 const pad=(hi-lo)*.08;return [lo-pad,hi+pad];
}
function ticks(lo,hi,n=5){return Array.from({length:n},(_,i)=>lo+(hi-lo)*i/(n-1));}
function Empty({children}){return <p className="r27-note">{children||"Нет определённых значений для выбранного показателя."}</p>;}
function Forest({rows,title,bar=false,compact=false}){
 const W=compact?560:920,L=compact?105:310,R=compact?88:110,top=28,h=compact?30:33,H=Math.max(compact?345:150,top+rows.length*h+45);
 const [lo,hi]=range(rows.flatMap(r=>[r.value,r.low,r.high]));
 const x=v=>L+(W-L-R)*(v-lo)/(hi-lo);
 return <svg className="e1s-svg" viewBox={`0 0 ${W} ${H}`} {...svgTitle(title)}>
 <text x={L} y={15} fill="#34465a" fontSize="12">Контраст; 95% ДИ, если определён</text>
 {ticks(lo,hi).map((v,i)=><g key={i}><line x1={x(v)} x2={x(v)} y1={top} y2={H-38} stroke="#dce4ed"/><text x={x(v)} y={H-20} textAnchor="middle" fill="#34465a" fontSize="11">{fmt(v,3)}</text></g>)}
 <line x1={x(0)} x2={x(0)} y1={top} y2={H-38} stroke="#68798b" strokeDasharray="4 3"/>
 {rows.map((r,i)=>{const y=compact?top+(H-top-45)*(i+.5)/rows.length:top+i*h+15,ok=finite(r.value),ci=finite(r.low)&&finite(r.high),color=r.inactive?"#8b97a4":r.value<0?"#bf6040":"#087c7b";return <g key={r.id||i} data-effect-row={ok?"defined":"missing"}>
 <title>{r.label+"; "+fmt(r.value,7)+"; ДИ "+interval(r.low,r.high)+"; "+(r.note||"")}</title>
 <text x={8} y={y+4} fill="#253b50" fontSize="12">{r.label.length>(compact?13:44)?r.label.slice(0,compact?12:43)+"…":r.label}</text>
 {ok&&bar?<rect x={Math.min(x(0),x(r.value))} y={y-7} width={Math.max(1,Math.abs(x(r.value)-x(0)))} height="14" fill={color} opacity=".68"/>:null}
 {ok&&ci?<g stroke="#253b50" strokeWidth="1.6"><line x1={x(r.low)} x2={x(r.high)} y1={y} y2={y}/><line x1={x(r.low)} x2={x(r.low)} y1={y-5} y2={y+5}/><line x1={x(r.high)} x2={x(r.high)} y1={y-5} y2={y+5}/></g>:null}
 {ok?<circle cx={x(r.value)} cy={y} r={r.significant?5:3.5} fill={color} stroke={r.significant?"#253b50":"none"}/>:<text x={x(0)} y={y+4} textAnchor="middle" fill="#758397" fontSize="11">нет</text>}
 <text x={W-R+8} y={y+4} fill="#253b50" fontSize="11">{fmt(r.value)}{r.significant?" *":""}</text></g>})}
 </svg>;
}
function Lines({title,points,series,nominal,referenceZero=false,xLabel="",numeric=true,compact=false}){
 const W=compact?560:920,H=345,L=compact?65:82,R=compact?26:24,T=35,B=compact?76:90;
 if(!points.length)return <Empty/>;
 const vals=points.flatMap(p=>series.flatMap(s=>{const r=p.values[s.key];return [r?.mean,r?.low,r?.high]}));
 if(!vals.some(finite))return <Empty/>;
 const [lo,hi]=range(vals,referenceZero),xs=points.map(p=>p.x);
 const min=numeric?Math.min(...xs):0,max=numeric?Math.max(...xs):Math.max(1,points.length-1);
 const x=(v,i)=>max===min?(W+L-R)/2:L+(W-L-R)*((numeric?v:i)-min)/(max-min);
 const y=v=>T+(H-T-B)*(hi-v)/(hi-lo);
 // Choose displayed ticks by their actual screen-space separation; retain all data marks.
 const labelIndices=new Set();let lastLabel=-Infinity;
 if(compact){points.forEach((p,i)=>{const px=x(p.x,i);if(i===0||i===points.length-1||(px-lastLabel>=60&&x(points.at(-1).x,points.length-1)-px>=60)){labelIndices.add(i);lastLabel=px;}});}
 const legendStep=compact?Math.min(190,(W-L-R)/Math.max(1,series.length)):205;
 return <svg className="e1s-svg" viewBox={`0 0 ${W} ${H}`} {...svgTitle(title)}>
 {series.map((s,i)=><g key={s.key}><line x1={L+i*legendStep} x2={L+i*legendStep+15} y1="15" y2="15" stroke={s.color} strokeWidth="3"/><text x={L+i*legendStep+20} y="19" fontSize={compact?"13":"12"} fill="#253b50">{s.label}</text></g>)}
 {ticks(lo,hi).map((v,i)=><g key={i}><line x1={L} x2={W-R} y1={y(v)} y2={y(v)} stroke="#dce4ed"/><text x={L-8} y={y(v)+4} textAnchor="end" fontSize="11" fill="#34465a">{fmt(v,3)}</text></g>)}
 {referenceZero?<line x1={L} x2={W-R} y1={y(0)} y2={y(0)} stroke="#68798b" strokeDasharray="4 3"/>:null}
 {numeric&&finite(nominal)&&nominal>=min&&nominal<=max?<g><line x1={x(nominal,0)} x2={x(nominal,0)} y1={T} y2={H-B} stroke="#68798b" strokeDasharray="5 3"/><title>Номинал: {fmt(nominal)}</title></g>:null}
 {points.map((p,i)=>(compact?labelIndices.has(i):points.length<=12||i===0||i===points.length-1||i%Math.ceil(points.length/10)===0)?<text key={i} x={x(p.x,i)} y={H-B+17} textAnchor={numeric?"middle":"end"} transform={numeric?undefined:`rotate(-25 ${x(p.x,i)} ${H-B+17})`} fontSize="11" fill="#34465a">{p.label||fmt(p.x,5)}</text>:null)}
 {series.map(s=><g key={s.key}>{points.map((p,i)=>{const r=p.values[s.key],prev=points[i-1]?.values[s.key];if(!finite(r?.mean))return null;const px=x(p.x,i),py=y(r.mean);return <g key={i}>
 {finite(prev?.mean)?<line x1={x(points[i-1].x,i-1)} x2={px} y1={y(prev.mean)} y2={py} stroke={s.color} strokeWidth="2"/>:null}
 {finite(r.low)&&finite(r.high)?<g stroke={s.color}><line x1={px} x2={px} y1={y(r.low)} y2={y(r.high)}/><line x1={px-4} x2={px+4} y1={y(r.low)} y2={y(r.low)}/><line x1={px-4} x2={px+4} y1={y(r.high)} y2={y(r.high)}/></g>:null}
 <circle cx={px} cy={py} r="4" fill={s.color}><title>{s.label+"; "+(p.label||fmt(p.x))+"; "+fmt(r.mean,7)+"; ДИ "+interval(r.low,r.high)+"; n="+(r.n??"—")}</title></circle></g>})}</g>)}
 <text x={(L+W-R)/2} y={H-7} textAnchor="middle" fontSize="12" fill="#253b50">{xLabel}</text>
 </svg>;
}
function Bars({title,points,series,compact=false}){
 const W=compact?560:920,H=compact?345:315,L=compact?62:70,R=22,T=40,B=compact?88:64;
 if(!points.length||!points.some(p=>series.some(s=>finite(p.values[s.key]))))return <Empty/>;
 const [lo,hi]=range(points.flatMap(p=>series.map(s=>p.values[s.key]))),y=v=>T+(H-T-B)*(hi-v)/(hi-lo),gw=(W-L-R)/points.length,bw=Math.min(38,gw/(series.length+1));
 const labelStep=Math.max(1,Math.ceil(points.length/7));
 return <svg className="e1s-svg" viewBox={`0 0 ${W} ${H}`} {...svgTitle(title)}>
 {series.map((s,i)=>{const lx=L+i*(compact?Math.min(200,(W-L-R)/Math.max(1,series.length)):205);return <g key={s.key}><rect x={lx} y="8" width="12" height="12" fill={s.color}/><text x={lx+17} y="19" fontSize={compact?"13":"12"} fill="#253b50">{s.label}</text></g>})}
 {ticks(lo,hi).map((v,i)=><g key={i}><line x1={L} x2={W-R} y1={y(v)} y2={y(v)} stroke="#dce4ed"/><text x={L-6} y={y(v)+4} textAnchor="end" fontSize="11" fill="#34465a">{fmt(v,3)}</text></g>)}
 {points.map((p,i)=><g key={i}>{!compact||points.length<=10||i===0||i===points.length-1||(i%labelStep===0&&points.length-1-i>=labelStep)?<text x={L+gw*(i+.5)} y={H-B+20} textAnchor={compact&&points.length>6?"end":"middle"} transform={compact&&points.length>6?`rotate(-38 ${L+gw*(i+.5)} ${H-B+20})`:undefined} fill="#253b50" fontSize={compact?"12":points.length>6?"10":"12"}>{p.label}</text>:null}{series.map((s,j)=>{const v=p.values[s.key],px=L+gw*(i+.5)+(j-series.length/2)*bw;return finite(v)?<g key={s.key}><rect x={px} y={Math.min(y(v),y(0))} width={Math.max(1,bw-2)} height={Math.abs(y(v)-y(0))} fill={s.color}><title>{p.label+"; "+s.label+"; "+fmt(v,7)}</title></rect></g>:<text key={s.key} x={px+bw/2} y={y(0)-3} textAnchor="middle" fontSize="10" fill="#758397">—</text>})}</g>)}
 </svg>;
}
const heatColor=(v,max)=>!finite(v)?"#e9edf1":!max||v===0?"#f4f6f7":v>0?`rgba(8,124,123,${.16+.75*Math.abs(v)/max})`:`rgba(191,96,64,${.16+.75*Math.abs(v)/max})`;
function Matrix({matrix,a,b,onPair}){
 const W=750,H=410,L=225,T=52,S=62;
 return <svg className="e1s-svg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Матрица двухфакторных контрастов">
 {matrix.factors.map((f,i)=><g key={f}><text x={L+i*S+S/2} y={T-12} textAnchor="middle" fontSize="12" fill="#253b50">{String.fromCharCode(65+i)}</text><text x={L-12} y={T+i*S+S/2+4} textAnchor="end" fontSize="12" fill="#253b50">{String.fromCharCode(65+i)+" · "+factorName(f)}</text></g>)}
 {matrix.cells.map(cell=>{const i=matrix.factors.indexOf(cell.a),j=matrix.factors.indexOf(cell.b),e=cell.contrast,v=e?.effect,active=cell.a===a&&cell.b===b||cell.a===b&&cell.b===a;return <g key={cell.a+cell.b} data-interaction-cell="true" tabIndex={0} role="button" aria-label={factorName(cell.a)+" × "+factorName(cell.b)} onClick={()=>onPair(cell.a,cell.b)} onKeyDown={ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();onPair(cell.a,cell.b);}}} className="e1s-cell">
 <title>{factorName(cell.a)+" × "+factorName(cell.b)+": "+fmt(v,7)+"; ДИ "+interval(e?.ci95_low,e?.ci95_high)+"; p Холма "+fmt(e?.pHolm)+"; "+(statuses[e?.status]||"—")}</title>
 <rect x={L+j*S} y={T+i*S} width={S-3} height={S-3} rx="3" fill={heatColor(v,matrix.maxAbs)} stroke={active?"#253b50":"#dce4ed"} strokeWidth={active?2.5:1}/><text x={L+j*S+(S-3)/2} y={T+i*S+S/2} textAnchor="middle" fontSize="11" fill="#172c40">{fmt(v,3)}{e?.holmReject05?"*":""}</text></g>})}
 <text x={L} y={H-9} fontSize="11" fill="#34465a">Синий-зелёный: положительный; оранжевый: отрицательный; —: не определён.</text>
 </svg>;
}
function GainMap({cells,a,b,relative=false}){
 if(!cells.length)return <Empty/>;
 const val=c=>relative?c.relative:c.mean;
 const xs=[...new Set(cells.map(c=>c.x))],ys=[...new Set(cells.map(c=>c.y))],max=Math.max(0,...cells.filter(c=>finite(val(c))).map(c=>Math.abs(val(c))));
 return <svg className="e1s-svg" viewBox="0 0 760 310" {...svgTitle("Карта парного выигрыша М4 относительно М3")}>
 <text x="400" y="296" textAnchor="middle" fill="#253b50" fontSize="12">{factorName(a)}</text><text x="16" y="135" transform="rotate(-90 16 135)" textAnchor="middle" fill="#253b50" fontSize="12">{factorName(b)}</text>
 {xs.map((v,i)=><text key={i} x={270+i*210} y="270" textAnchor="middle" fill="#253b50" fontSize="12">{fmt(v,6)}</text>)}
 {ys.map((v,i)=><text key={i} x="150" y={193-i*106} textAnchor="end" fill="#253b50" fontSize="12">{fmt(v,6)}</text>)}
 {cells.map((c,i)=>{const px=170+xs.indexOf(c.x)*210,py=137-ys.indexOf(c.y)*106;return <g key={i} data-advantage-cell="true"><title>{factorName(a)+"="+c.x+"; "+factorName(b)+"="+c.y+"; "+fmt(c.mean,7)+"; "+interval(c.low,c.high)+"; ячеек "+c.validCells+"/"+c.expectedCells+"; n="+c.n}</title><rect x={px} y={py} width="200" height="100" rx="4" fill={heatColor(val(c),max)} stroke="#dce4ed"/><text x={px+100} y={py+40} textAnchor="middle" fill="#172c40" fontSize="20">{fmt(val(c),5)}{relative&&finite(val(c))?"%":""}</text><text x={px+100} y={py+62} textAnchor="middle" fill="#253b50" fontSize="11">{relative?"Описательно; без ДИ":interval(c.low,c.high)}</text><text x={px+100} y={py+82} textAnchor="middle" fill="#253b50" fontSize="11">{c.validCells}/{c.expectedCells} ячеек · n={c.n}</text></g>})}
 </svg>;
}
function StatTable({rows,metric,keyName,pointLabel,companion}){
 return <div className="table-wrap large e1s-table"><table><thead><tr><th>Точка</th><th>Метод / область</th><th>Среднее</th><th>95% ДИ</th><th>Валидные</th><th>Не определены</th><th>Не завершены</th><th>Статус</th>{companion?<th>{METRIC_NAMES[companion]}</th>:null}</tr></thead><tbody>{rows.map((r,i)=>{const s=r.statistics?.[metric];return <tr key={i}><td>{pointLabel(r[keyName])}</td><td>{scopeName(r.method)}</td><td>{fmt(s?.mean,7)}</td><td>{interval(s?.ci95_low,s?.ci95_high)}</td><td>{s?.n??"—"}</td><td>{s?.invalid??"—"}</td><td>{s?.not_completed??"—"}</td><td>{statuses[s?.status]||"—"}</td>{companion?<td>{fmt(r.statistics?.[companion]?.mean)}</td>:null}</tr>})}</tbody></table></div>;
}
function EffectTable({rows}){
 return <div className="table-wrap large e1s-table"><table><thead><tr><th>Фактор</th><th>Уровни</th><th>Эффект</th><th>95% ДИ</th><th>Минимум R</th><th>Нет ячеек</th><th>p исходное</th><th>p Холма</th><th>Статус</th></tr></thead><tbody>{rows.map((e,i)=><tr key={i}><td>{e.factor?factorName(e.factor):e.factors.map(factorName).join(" × ")}</td><td>{finite(e.low_value)?fmt(e.low_value)+" → "+fmt(e.high_value):"—"}</td><td>{fmt(e.effect,7)}</td><td>{interval(e.ci95_low,e.ci95_high)}</td><td>{e.min_replicates_per_cell}</td><td>{e.missing_cells}</td><td>{fmt(e.pRaw,6)}</td><td>{fmt(e.pHolm,6)}{e.holmReject05?" *":""}</td><td>{statuses[e.status]||"—"}</td></tr>)}</tbody></table></div>;
}
export default function E1SensitivityDashboard(props){return P2_MODES.includes(props.mode)?<E1SensitivityP2Dashboard {...props}/>:<SensitivityP1 {...props}/>;}
function SensitivityP1({data,mode,setMode,onRun,running,config,options,setOptions}){
 const [metric,setMetric]=useState("rmse_to_truth"),[scope,setScope]=useState("proposed_robust"),[pair,setPair]=useState([]),[point,setPoint]=useState(null),[abMetric,setAbMetric]=useState("conditional_rmse"),[abContrast,setAbContrast]=useState("probability_correct"),[trustUnit,setTrustUnit]=useState("agent"),[gainUnit,setGainUnit]=useState("absolute");
 const definition=useMemo(()=>{try{const c=validateConfig(config);let ranges={};try{ranges=factorialRanges(c);}catch{}return {c,sweep:sweepDefinitions(c),ranges};}catch{return null;}},[config]);
 const sweepFactor=definition?.sweep[options.sweepFactor]?options.sweepFactor:"n_byzantine";
 const sweepDef=definition?.sweep[sweepFactor];
 const defaults=definition?defaultSweepValues(definition.c,sweepFactor).join("; "):"";
 const valueText=options.sweepTexts?.[sweepFactor]??(sweepFactor==="n_byzantine"?options.fText:undefined)??defaults;
 const ranges=Object.fromEntries(Object.entries(definition?.ranges||{}).map(([k,v])=>[k,options.ranges?.[k]||v.map(String)]));
 const validData=data?.mode===mode?data:null;
 const d=validData;
 const controllerMetrics=[...CONTROLLER_METRICS,...((d?.configuration||config).network_enabled?["delivery_ratio"]:[])];
 const available=scope===CONTROLLER?controllerMetrics:scope===PAIR?PAIR_METRICS:AGGREGATOR_METRICS;
 const selected=available.includes(metric)?metric:available[0];
 const factors=d?.factors||[],a=factors.includes(pair[0])?pair[0]:factors[0],b=factors.includes(pair[1])&&pair[1]!==a?pair[1]:factors.find(f=>f!==a);
 const key=d?pointKey(d):"n_byzantine";
 const pointIds=d?d.mode==="factorial"?Array.from({length:d.designMetadata.points},(_,i)=>i):d.mode==="one_factor"?d.sweep_values||d.f_values||[]:Object.keys(armNames):[];
 const selectedPoint=pointIds.includes(point)?point:pointIds[0];
 const label=p=>pointName(d,p);
 const overview=useMemo(()=>d?panelOverview(d,scope,selected):null,[d,scope,selected]);
 const controls=<div className="action-controls"><select aria-label="Область показателя чувствительности" value={scope} onChange={e=>setScope(e.target.value)}>{DEFINITIONS.map(m=><option key={m.id} value={m.id}>{m.short}</option>)}<option value={CONTROLLER}>Общий контроллер</option><option value={PAIR}>Парный контраст М3 − М4</option></select><select aria-label="Показатель чувствительности" value={selected} onChange={e=>setMetric(e.target.value)}>{available.map(k=><option key={k} value={k}>{METRIC_NAMES[k]}</option>)}</select></div>;
 const statsRows=d?scopePoints(d,scope):[];
 const companion=selected==="attack_rmse"?"attack_coverage":["rmse_to_truth","mae_to_truth","bias"].includes(selected)?"decision_coverage":selected==="mean_detection_delay_steps"?"detection_rate":selected.startsWith("trust_")&&selected!=="trust_comparable_ticks"?"trust_comparable_ticks":selected==="trim_guarantee_rate"?"trim_evaluable_ticks":null;
 const main=d?rankedEffects(d,scope,selected):[],matrix=d?interactionMatrix(d,scope,selected):{cells:[],factors:[]};
 const interactions=matrix.cells.map(x=>x.contrast).filter(Boolean);
 const primarySeries=(scope===CONTROLLER||scope===PAIR?[scope]:METHODS).map(m=>({key:m,label:short(m),color:seriesColors[m]}));
 const readStat=(rows,id,m)=>{const s=rows.find(p=>p[key]===id&&p.method===m)?.statistics?.[selected];return s?{mean:s.mean,low:s.ci95_low,high:s.ci95_high,n:s.n}:null};
 const sweepPoints=d?.mode==="one_factor"?pointIds.map(id=>({x:id,values:Object.fromEntries(primarySeries.map(s=>[s.key,readStat(scopePoints(d,s.key),id,s.key)]))})):[];
 const marginal=d?.mode==="factorial"?marginalPair(d,a,b,scope,selected):[];
 const bLevels=d?.factor_ranges?.[b]||[],interactionSeries=bLevels.map((v,i)=>({key:String(v),label:factorName(b)+" = "+fmt(v,5),color:palette[i]}));
 const interactionPoints=(d?.factor_ranges?.[a]||[]).map(x=>({x,values:Object.fromEntries(bLevels.map(y=>{const r=marginal.find(c=>c.x===x&&c.y===y);return [String(y),r]}))}));
 const gain=d?advantagePoints(d):[],gainMarginal=d?.mode==="factorial"?gainMarginals(d,a,b):[];
 const hist=d?(trustUnit==="agent"?agentTrustHistogram(d,selectedPoint):trustHistogram(d,selectedPoint)):null,iso=d?isolationRows(d):[];
 const isoAt=iso.find(r=>r.point===selectedPoint);
 const m4At=d?.mode==="ablation"?(d.ablation_rows||[]).find(x=>x.arm_id===selectedPoint&&x.method==="proposed_robust"):d?scopePoints(d,"proposed_robust").find(x=>x[key]===selectedPoint):null;
 const trustAt=d?scopePoints(d,CONTROLLER).find(x=>x[key]===selectedPoint):null;
 const abRows=d?.mode==="ablation"?ablationBars(d):[],abComparisons=(d?.ablation_contrasts||[]).filter(r=>r.metric===abContrast);
 const gainPanel=d?(<Panel title="Парный выигрыш М4 относительно М3" subtitle="RMSE М3 − М4; интервалы описательные, положительный знак означает меньшую ошибку М4.">
 <div className={mode==="one_factor"?"e1s-forest-scroll":undefined}><Forest compact={mode==="one_factor"} title="Парный выигрыш" rows={gain.map(r=>({id:r.point,label:label(r.point),value:r.mean,low:r.low,high:r.high,note:"n="+r.n+"; "+(statuses[r.status]||"")}))}/></div></Panel>):null;
 return <div className="tab-stack e1s-dashboard" data-testid="e1-sensitivity-p1">
 <div className="tab-action sensitivity-action"><div><h2>Анализ чувствительности</h2><p>Факторные эффекты, парные оценки и диагностика механизма доверия.</p></div><div className="action-controls"><select aria-label="Режим чувствительности" value={mode} onChange={e=>setMode(e.target.value)}><SensitivityModeOptions/></select><button className="secondary-button" onClick={()=>onRun(mode)} disabled={running}>Выполнить</button></div></div>
 {mode!=="ablation"?<Panel title="Уровни факторов" subtitle="Физические значения; редактирование относится к следующему запуску.">
 {mode==="one_factor"?<div className="e1s-inputs"><label>Изменяемый фактор<select aria-label="Изменяемый фактор" value={sweepFactor} disabled={running} onChange={e=>setOptions(prev=>({...prev,sweepFactor:e.target.value}))}>{Object.keys(definition?.sweep||{n_byzantine:1}).map(f=><option key={f} value={f}>{factorName(f)}</option>)}</select></label><label>Значения через ; ({fmt(sweepDef?.lo,7)} … {fmt(sweepDef?.hi,7)})<input aria-label={sweepFactor==="n_byzantine"?"Значения числа нарушителей":"Значения фактора"} value={valueText} disabled={running} onChange={e=>setOptions(prev=>({...prev,sweepTexts:{...prev.sweepTexts,[sweepFactor]:e.target.value}}))}/></label></div>:<div className="table-wrap e1s-table"><table><thead><tr><th>Фактор</th><th>Нижний</th><th>Верхний</th></tr></thead><tbody>{Object.entries(ranges).map(([k,v])=><tr key={k}><td>{factorName(k)}</td>{v.map((x,i)=><td key={i}><input type="number" step="any" aria-label={factorName(k)+(i?" верхний":" нижний")} value={x} onChange={e=>setOptions(prev=>({...prev,ranges:{...prev.ranges,[k]:v.map((y,j)=>j===i?e.target.value:y)}}))} disabled={running}/></td>)}</tr>)}</tbody></table></div>}
 <button type="button" disabled={running} onClick={()=>setOptions({})}>Восстановить уровни по умолчанию</button></Panel>:null}
 {!d?<div className="empty">{mode==="ablation"?"Запустите абляционный эксперимент.":"Запустите эксперимент для получения аналитических результатов."}</div>:<>
 {d.partial?<div className="partial-banner">Частичные результаты: {d.completed_tasks} из {d.requested_tasks}. Подтверждающие проверки отключены.</div>:null}
 <Panel title="Ключевые научные показатели" subtitle={(d.sensitivityPassport?.trust_model_description||"")+" · "+(d.scenario||"—")} headerAside={mode==="ablation"?null:controls}>
 <div className="kpi-grid four">
 <Kpi label="Завершено заданий" value={overview.completed+" / "+overview.requested} note="Единица повторения — прогон"/>
 {d.mode!=="ablation"?<Kpi label={d.mode==="factorial"?"Максимальный главный эффект":"Диапазон выбранного отклика"} value={d.mode==="factorial"?fmt(overview.leader?.effect):overview.observedRange?overview.observedRange.map(v=>fmt(v)).join(" … "):"—"} note={overview.leader?overview.leaderTies.map(factorName).join(", "):"Наблюдаемые значения; не граница применимости"}/>:null}
 <Kpi label="Выигрыш М4 по RMSE" value={overview.positiveGain+" / "+overview.validGain} note="Точки с положительной парной разностью / оцениваемые"/>
 {d.mode==="factorial"?<Kpi label="Наибольшее взаимодействие" value={fmt(overview.interaction?.effect)} note={overview.interaction?.factors.map(factorName).join(" × ")||"Не определено"}/>:null}
 {d.mode==="factorial"?<Kpi label="Главные эффекты с p Холма ≤ 0,05" value={!d.partial?overview.significant+" / "+main.filter(x=>finite(x.pHolm)).length:"—"} note="Для выбранных области и отклика; интервалы без поправки"/>:null}
 <Kpi label="Наибольший наблюдаемый выигрыш" value={fmt(overview.best?.mean)} note={overview.best?label(overview.best.point)+" · n="+overview.best.n:"Нет пар"}/>
 <Kpi label="Проверено контрастов" value={d.multipleTesting?d.multipleTesting.tested+" / "+d.multipleTesting.planned:"—"} note="Вся запланированная семья"/>
 <Kpi label="RMSE М4 в выбранной точке" value={fmt(m4At?.rmse_to_truth??m4At?.conditional_rmse)} note={label(selectedPoint)+" · условно по принятым оценкам"}/>
 <Kpi label="Покрытие М4" value={fmt(m4At?.decision_coverage)} note={label(selectedPoint)+" · доля всех тактов"}/>
 <Kpi label="Полнота / FPR" value={fmt(isoAt?.recall)+" / "+fmt(isoAt?.fpr)} note={"Общий контроллер · "+label(selectedPoint)}/>
 <Kpi label="Разделимость доверия" value={fmt(trustAt?.trust_separation)} note={"Общие активные такты атаки · "+label(selectedPoint)}/>
 <Kpi label="Задержка / цензурировано" value={fmt(isoAt?.delay)+" / "+fmt(isoAt?.censored)} note="Такты среди выявленных / среднее число невыявленных"/>
 <Kpi label="Рациональная конфигурация" value="Не определена" note="Требуется P2 и заданные ограничения"/>
 </div><div className="e1s-export"><button type="button" onClick={()=>save("e1-sensitivity-panel.json",JSON.stringify(panelExport(d,scope,selected,a,b,selectedPoint,{trustUnit,gainUnit,abMetric,abContrast}),null,2),"application/json;charset=utf-8")}>Экспорт аналитики JSON</button><button type="button" onClick={()=>save("e1-sensitivity-full.json",JSON.stringify(d,null,2),"application/json;charset=utf-8")}>Экспорт полного эксперимента JSON</button></div>
 </Panel>
 {mode==="one_factor"?<div className="e1s-pair-grid" data-testid="e1-sensitivity-response-pair">
 <Panel title="Однофакторная чувствительность" subtitle={factorName(d.sweep_factor||"n_byzantine")+" · "+METRIC_NAMES[selected]+" · 95% ДИ Стьюдента; пунктир — номинал"}>
 {d.sweep_inactive?<p className="r27-note">Фактор не влияет непосредственно на выбранную отключённую ветвь модели. Наблюдаемые различия не являются доказательством эффекта.</p>:null}
 <Lines compact title="Кривые однофакторной чувствительности" points={sweepPoints} series={primarySeries} nominal={d.sweep_nominal} referenceZero={scope===PAIR} xLabel={factorName(d.sweep_factor||"n_byzantine")}/>
 <details><summary>Численные результаты и интервалы</summary><StatTable rows={statsRows} metric={selected} keyName={key} pointLabel={label} companion={companion}/></details></Panel>
 {gainPanel}
 </div>:mode==="factorial"?<>
 <Panel title="Главные эффекты факторов" subtitle="Диаграмма Торнадо; ранжирование по |E|, интервалы Уэлча–Саттертуэйта; * — p Холма ≤ 0,05">
 <p data-factorial-ready={main.filter(x=>x.estimable&&finite(x.effect)).length} data-factorial-total={main.length} className="r27-note">{d.designMetadata?.inferenceLimit}</p>
 <Forest title="Диаграмма Торнадо" bar rows={main.map(e=>({id:e.factor,label:factorName(e.factor)+" ("+fmt(e.low_value)+"→"+fmt(e.high_value)+")",value:e.effect,low:e.ci95_low,high:e.ci95_high,significant:e.holmReject05,inactive:e.status==="inactive_factor",note:statuses[e.status]}))}/><p className="r27-note">Цвет показывает знак контраста, не полезность изменения. Сравнение эффектов корректно только для одного отклика и заданных диапазонов.</p>
 </Panel>
 <Panel title="Матрица взаимодействий факторов" subtitle="Все 15 пар; выберите ячейку. Знак относится к контрасту выбранного отклика, не к качеству метода.">
 <Matrix matrix={matrix} a={a} b={b} onPair={(x,y)=>setPair([x,y])}/></Panel>
 <Panel title="График взаимодействия выбранной пары" subtitle="Средние по остальным факторам с равными весами ячеек; наблюдаемые уровни, не непрерывная поверхность.">
 <div className="action-controls"><select aria-label="Первый фактор взаимодействия" value={a||""} onChange={e=>setPair([e.target.value,b])}>{factors.map(f=><option key={f} value={f}>{factorName(f)}</option>)}</select><select aria-label="Второй фактор взаимодействия" value={b||""} onChange={e=>setPair([a,e.target.value])}>{factors.filter(f=>f!==a).map(f=><option key={f} value={f}>{factorName(f)}</option>)}</select></div>
 <Lines title="График взаимодействия" points={interactionPoints} series={interactionSeries} xLabel={factorName(a)}/>
 <p className="r27-note">Для дробного плана сохраняется смешение с взаимодействиями высших порядков; интервалы точек описательные, не скорректированы.</p>
 </Panel>
 <Panel title="Карта преимущества М4 относительно М3" subtitle="Парный RMSE М3 − М4; положительное — преимущество М4. Маргинализация по остальным факторам.">
 <select aria-label="Единица выигрыша М4" value={gainUnit} onChange={e=>setGainUnit(e.target.value)}><option value="absolute">Абсолютный RMSE М3 − М4</option><option value="relative">Относительный выигрыш, %</option></select><GainMap cells={gainMarginal} a={a} b={b} relative={gainUnit==="relative"}/> <p className="r27-note">Относительный выигрыш: 100 × разность / RMSE М3 по совпадающим парам и равным весам ячеек. При нулевой базе не определён; отдельный интервал для отношения не вычисляется.</p><p className="r27-note">Отображены только четыре фактически исследованные комбинации выбранных уровней. Это не карта f × b, если число усечений не варьировалось, и не подтверждённая область превосходства.</p>
 </Panel>
 <Panel title="Интервальные оценки главных эффектов" subtitle="Полный численный архив выбранного отклика; интервалы без поправки на множественность."><details><summary>Раскрыть таблицу главных эффектов</summary><EffectTable rows={main}/></details><details><summary>Раскрыть все 15 двухфакторных контрастов</summary><EffectTable rows={interactions}/></details><details><summary>Фактический план и численные результаты</summary><p>Ранг {d.designMetadata?.rank} / {d.designMetadata?.columns}; {d.designMetadata?.points} точек. {d.designMetadata?.amplitude_semantics}</p><StatTable rows={statsRows} metric={selected} keyName={key} pointLabel={label} companion={companion}/></details></Panel>
 </>:<>
 <Panel title="Абляционный эксперимент: режим атаки × управляющая изоляция" subtitle="Четыре режима; сравнение методов на общей конфигурации">
 <select aria-label="Показатель абляционной диаграммы" value={abMetric} onChange={e=>setAbMetric(e.target.value)}>{["conditional_rmse","unconditional_correct","decision_coverage","attack_on_correct","attack_off_correct"].map(m=><option key={m} value={m}>{METRIC_NAMES[m]}</option>)}</select>
 <Bars title="Сравнение четырёх методов в абляции" points={abRows.map(r=>({label:armNames[r.arm],values:r[abMetric]}))} series={METHODS.map(m=>({key:m,label:short(m),color:COLORS[m]}))}/>
 <details><summary>Численные результаты абляции</summary><div className="table-wrap large"><table><thead><tr><th>Режим</th><th>Метод</th><th>R</th><th>Правильность</th><th>При атаке</th><th>В паузах</th><th>Покрытие</th><th>RMSE</th></tr></thead><tbody>{(d.ablation_rows||[]).map((r,i)=><tr key={i}><td>{armNames[r.arm_id]}</td><td>{short(r.method)}</td><td>{r.runs}</td>{["unconditional_correct","attack_on_correct","attack_off_correct","decision_coverage","conditional_rmse"].map(m=><td key={m}>{fmt(r[m])}</td>)}</tr>)}</tbody></table></div></details>
 </Panel>
 <Panel title="Абляционные контрасты" subtitle="A − B; * — p Холма ≤ 0,05. Bootstrap-интервалы без поправки; sign-flip предполагает обменность знаков.">
 <select aria-label="Показатель абляционных контрастов" value={abContrast} onChange={e=>setAbContrast(e.target.value)}><option value="probability_correct">Правильность</option><option value="decision_coverage">Покрытие</option></select>
 <Forest title="Абляционные контрасты" rows={abComparisons.map((r,i)=>({id:i,label:armNames[r.armA]+" "+short(r.methodA)+" − "+armNames[r.armB]+" "+short(r.methodB),value:r.difference_mean,low:r.ci95_low,high:r.ci95_high,significant:r.holmReject05,note:"n="+r.n_pairs+"; p Холма="+fmt(r.pHolm)}))}/>
 <details><summary>Все численные абляционные контрасты</summary><div className="table-wrap large"><table><thead><tr><th>Режим A</th><th>Режим B</th><th>Методы</th><th>Показатель</th><th>Пар</th><th>Разность</th><th>95% ДИ</th><th>p Холма</th></tr></thead><tbody>{(d.ablation_contrasts||[]).map((r,i)=><tr key={i}><td>{armNames[r.armA]}</td><td>{armNames[r.armB]}</td><td>{short(r.methodA)} − {short(r.methodB)}</td><td>{METRIC_NAMES[r.metric]}</td><td>{r.n_pairs}</td><td>{fmt(r.difference_mean)}</td><td>{interval(r.ci95_low,r.ci95_high)}</td><td>{fmt(r.pHolm)}</td></tr>)}</tbody></table></div></details></Panel>
 </>}
 {mode==="ablation"?gainPanel:null}
 <div className="e1s-pair-grid" data-testid="e1-sensitivity-diagnostics-pair">
 <Panel title="Распределение оценок доверия" subtitle="Post-evidence оценки изоляции на общих активных тактах атаки; только прогоны, где обе группы представлены.">
 <label>Экспериментальная точка<select aria-label="Точка диагностики доверия и изоляции" value={String(selectedPoint??"")} onChange={e=>setPoint(pointIds.find(v=>String(v)===e.target.value))}>{pointIds.map(p=><option key={p} value={String(p)}>{label(p)}{pointSettings(d,p)?" · "+pointSettings(d,p):""}</option>)}</select></label>
 <label>Единица распределения<select aria-label="Единица распределения доверия" value={trustUnit} onChange={e=>setTrustUnit(e.target.value)}><option value="agent">Оценки агент–такт, равный вес прогонов</option><option value="run">Средние оценки по прогонам</option></select></label>
 {hist?.n?<Bars compact title="Распределение оценок доверия" points={hist.bins.map(r=>({label:r.label,values:{honest:trustUnit==="agent"?r.honest:r.honest/hist.n,bad:trustUnit==="agent"?r.bad:r.bad/hist.n}}))} series={[{key:"honest",label:"Корректные",color:seriesColors.honest},{key:"bad",label:"Нарушители",color:seriesColors.bad}]}/>:<Empty>Нет прогонов с обеими сопоставимыми группами.</Empty>}
 <p className="r27-note">Валидных прогонов с обеими группами: {hist?.n??0} / {hist?.completed??0}; сопоставимых тактов: {hist?.comparableTicks??0}. {trustUnit==="agent"?("Агент–тактов: корректных "+(hist?.honestAgentTicks??0)+", нарушителей "+(hist?.badAgentTicks??0)+". Высота — средняя доля оценок в интервале внутри прогона; всем прогонам равный вес. Агент–такты не независимы. "):"Высота — доля прогонных средних. "}Интервалы [l, u), последний включает 1.</p>
 </Panel>
 <Panel title="Диагностика ошибок изоляции" subtitle="Один результат общего контроллера на точку, не четыре агрегатора.">
 <Bars compact title="Полнота и FPR по экспериментальным точкам" points={(mode==="factorial"?iso.filter(r=>r.point===selectedPoint):iso).map(r=>({label:label(r.point),values:{recall:r.recall,fpr:r.fpr}}))} series={[{key:"recall",label:"Полнота",color:seriesColors.recall},{key:"fpr",label:"FPR",color:seriesColors.fpr}]}/>
 <div className="kpi-grid four e1s-diagnostic-kpis"><Kpi label="Полнота" value={fmt(isoAt?.recall)} note={"Валидных прогонов: "+(isoAt?.recall_n??0)}/><Kpi label="FPR" value={fmt(isoAt?.fpr)} note={"Валидных прогонов: "+(isoAt?.fpr_n??0)}/><Kpi label="Задержка выявленных" value={fmt(isoAt?.delay)} note={"Валидных прогонов: "+(isoAt?.delay_n??0)+"; такты"}/><Kpi label="Не выявлены к концу" value={fmt(isoAt?.censored)} note="Среднее число цензурированных нарушителей"/></div>
 <p className="r27-note">Доля пропусков (FNR) в выбранной точке: {finite(isoAt?.recall)?fmt(1-isoAt.recall):"—"}. Задержка условна по выявленным; не заменяет анализ выживаемости. Доля тактов с предпосылками усечения: {fmt(isoAt?.trim)}; сохранённые корректные агенты: {fmt(isoAt?.preserved)}.</p>
 <details><summary>Численные результаты контроллера</summary><div className="table-wrap large"><table><thead><tr><th>Точка</th><th>R</th><th>Полнота</th><th>FPR</th><th>Задержка</th><th>Цензурировано</th><th>Сохранено корректных</th></tr></thead><tbody>{iso.map(r=><tr key={r.point}><td>{label(r.point)}</td><td>{r.runs}</td>{["recall","fpr","delay","censored","preserved"].map(k=><td key={k}>{fmt(r[k])}</td>)}</tr>)}</tbody></table></div></details>
 </Panel>
 </div>
 <Panel title="Интерпретация результатов" subtitle="Автоматические описательные выводы; без утверждений о новизне или доказанной универсальной робастности.">
 <ul>{overview.statements.map((s,i)=><li key={i}>{overview.leaderTies.reduce((v,f)=>v.replace(f,factorName(f)),s)}</li>)}</ul>
 <details><summary>Паспорт и ограничения модели</summary>{Object.entries(d.sensitivityPassport||{}).map(([k,v])=><p key={k}>{String(v)}</p>)}{d.design?.disclaimer?<p>{d.design.disclaimer}</p>:null}</details>
 </Panel>
 </>}
 </div>;
}

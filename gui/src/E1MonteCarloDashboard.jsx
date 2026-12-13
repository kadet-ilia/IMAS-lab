import React,{useMemo,useState,useId} from "react";
import {ExperimentPanel as Panel,ExperimentKpi as Kpi} from "./ExperimentLayout.jsx";
import {TRUST_METHOD_DEFINITIONS as METHODS} from "./trustMethods.js";
import {formatE1Effect as fmt} from "./e1MonteCarlo.js";
import "./e1MonteCarloDashboard.css";

const finite=Number.isFinite;
const percent=v=>finite(v)?fmt(100*v)+"%":"—";
const code=id=>METHODS.find(m=>m.id===id)?.number||id;
const color=id=>METHODS.find(m=>m.id===id)?.color||"#334155";
const labels={rmse_to_truth:"RMSE",mae_to_truth:"MAE",bias:"Bias",probability_correct:"Доля правильных оценок",probability_incorrect:"Доля ошибочных оценок",decision_coverage:"Покрытие",abstention_probability:"Доля отказов",accuracy_accepted:"Условная точность",p95_abs_error:"P95 абсолютной ошибки",es95_abs_error:"ES95 абсолютной ошибки",consensus_error:"Ошибка относительно медианы корректных",rmse:"RMSE",mae:"MAE",correct:"Доля правильных оценок",incorrect:"Доля ошибочных оценок",coverage:"Покрытие",abstention:"Доля отказов"};
const metricKeys=["rmse_to_truth","mae_to_truth","bias","probability_correct","probability_incorrect","decision_coverage","abstention_probability","accuracy_accepted","p95_abs_error","es95_abs_error"];
const phaseKeys=["rmse","mae","bias","probability_correct","probability_incorrect","decision_coverage","abstention_probability","accuracy_accepted"];
const groupColors={honest:"#15836c",bad:"#bd514a"};
const domain=(values,includeZero=false)=>{
 let lo=Infinity,hi=-Infinity;
 for(const v of values)if(finite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v);}
 if(includeZero){lo=Math.min(lo,0);hi=Math.max(hi,0);}
 if(!finite(lo)||!finite(hi))return [0,1];
 const pad=hi===lo?Math.max(Math.abs(lo)*.05,1e-8):(hi-lo)*.055;
 return [lo-pad,hi+pad];
};
const fixedDomain=(metric,values)=>/probability|coverage|accuracy|abstention/.test(metric)?domain([...values,0,1]):domain(values,true);
const normDomain=(d)=>d[0]===d[1]?[d[0]-.5,d[1]+.5]:d;
const ticks=(lo,hi,n=5)=>Array.from({length:n},(_,i)=>lo+(hi-lo)*i/(n-1));
const axisFmt=(v)=>Math.abs(v)<1e-14?"0":fmt(v);
const intFmt=v=>String(Math.round(v));
function Select({label,value,onChange,options}){
 return <label className="e1mc-control">{label}<select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>;
}
function Note({children}){return <p className="r27-note e1mc-note">{children}</p>;}
function Table({headers,rows,empty="Нет данных"}){
 return <div className="table-wrap large"><table><thead><tr>{headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v??"—"}</td>)}</tr>):<tr><td colSpan={headers.length}>{empty}</td></tr>}</tbody></table></div>;
}
function pathLine(points,x,y){
 let d="",started=false;for(const [a,b] of points){if(!finite(a)||!finite(b)){started=false;continue;}d+=(started?"L":"M")+x(a).toFixed(2)+" "+y(b).toFixed(2)+" ";started=true;}return d;
}
function bandPath(points,x,y){
 let d="",segment=[];
 const flush=()=>{if(!segment.length)return;d+="M"+segment.map(([a,l,h])=>x(a).toFixed(2)+" "+y(h).toFixed(2)).join(" L")+" L"+segment.slice().reverse().map(([a,l])=>x(a).toFixed(2)+" "+y(l).toFixed(2)).join(" L")+" Z ";segment=[];};
 for(const p of points){if(p.every(finite))segment.push(p);else flush();}flush();return d;
}
function Plot({title,series=[],bands=[],points=[],xd,yd,xLabel="Такт",yLabel="",xTicks,yTicks,xFormatter=axisFmt,phases=[],refs=[],cursor=null,diagonal=false,height=265}){
 const id=useId().replace(/:/g,""),W=720,H=height,L=83,R=23,T=35,B=H-62;
 const [xmin,xmax]=normDomain(xd),[ymin,ymax]=normDomain(yd);
 const X=v=>L+(v-xmin)/(xmax-xmin)*(W-L-R),Y=v=>B-(v-ymin)/(ymax-ymin)*(B-T);
 const legends=[...series.map(s=>({label:s.label,color:s.color,dash:s.dash})),...points.map(s=>({label:s.label,color:s.color})),...refs.map(s=>({label:s.label,color:s.color||"#64748b",dash:"5 3"}))].filter(s=>s.label);
 const any=series.some(s=>s.data.some(p=>p.every(finite)))||points.some(s=>s.data.some(p=>p.every(finite)));
 const effectiveTicks=xTicks??ticks(xmin,xmax,5);
 return <svg className="e1mc-svg" viewBox={"0 0 "+W+" "+H} role="img" aria-label={title} xmlns="http://www.w3.org/2000/svg"><title>{title}</title><defs><clipPath id={id}><rect x={L} y={T} width={W-L-R} height={B-T}/></clipPath></defs>
 <rect width={W} height={H} fill="#ffffff"/><text x={L} y="18" fontSize="13" fontWeight="600" fill="#24374c">{title}</text><text x="12" y="26" fill="#526477" fontSize="10">{yLabel}</text>
 {(yTicks??ticks(ymin,ymax)).map((v,i)=><g key={i}><line x1={L} x2={W-R} y1={Y(v)} y2={Y(v)} stroke="#e1e7ee"/><text x={L-8} y={Y(v)+4} textAnchor="end" fontSize="11" fill="#526477">{axisFmt(v)}</text></g>)}
 {effectiveTicks.map((v,i)=><g key={i}><line x1={X(v)} x2={X(v)} y1={T} y2={B} stroke="#edf0f4"/><text x={X(v)} y={B+15} textAnchor="middle" fill="#526477" fontSize="10">{xFormatter(v)}</text></g>)}
 <g clipPath={"url(#"+id+")"}>
 {phases.filter(p=>p.end>=xmin&&p.start<=xmax).map(p=><rect key={p.start} x={X(Math.max(xmin,p.start-.5))} y={T} width={Math.max(1,X(Math.min(xmax,p.end+.5))-X(Math.max(xmin,p.start-.5)))} height={B-T} fill="#f3b4ad" fillOpacity=".25"><title>Активное воздействие: {p.start}–{p.end}</title></rect>)}
 {bands.map((s,i)=><path key={i} d={bandPath(s.data,X,Y)} fill={s.color} fillOpacity={s.opacity??.16} stroke="none"/>)}
 {refs.filter(s=>finite(s.value)).map((s,i)=><line key={i} x1={L} x2={W-R} y1={Y(s.value)} y2={Y(s.value)} stroke={s.color||"#64748b"} strokeDasharray="5 3" strokeWidth="1.2"/>)}
 {diagonal&&<line x1={X(Math.max(xmin,ymin))} y1={Y(Math.max(xmin,ymin))} x2={X(Math.min(xmax,ymax))} y2={Y(Math.min(xmax,ymax))} stroke="#64748b" strokeDasharray="5 3"/>}
 {series.map((s,i)=><g key={i}><path d={pathLine(s.data,X,Y)} fill="none" stroke={s.color} strokeWidth={s.width||1.8} strokeDasharray={s.dash}/>{s.data.length===1&&s.data[0].every(finite)&&<circle cx={X(s.data[0][0])} cy={Y(s.data[0][1])} r="3" fill={s.color}/>}</g>)}
 {points.map((s,i)=><g key={i}>{s.data.length<=600?s.data.filter(p=>p.every(finite)).map((p,j)=><circle key={j} cx={X(p[0])} cy={Y(p[1])} r="2.6" fill={s.color} fillOpacity=".72"><title>{fmt(p[0])}; {fmt(p[1])}</title></circle>):<path d={s.data.filter(p=>p.every(finite)).map(([a,b])=>"M"+X(a).toFixed(2)+" "+Y(b).toFixed(2)+"h.01").join(" ")} stroke={s.color} strokeWidth="3" strokeLinecap="round" strokeOpacity=".65"/>}</g>)}
 {finite(cursor)&&<line x1={X(cursor)} x2={X(cursor)} y1={T} y2={B} stroke="#475569" strokeDasharray="3 3"/>}
 </g><path d={"M"+L+" "+T+"V"+B+"H"+(W-R)} stroke="#8292a4" fill="none"/>
 {!any&&<text x={(L+W-R)/2} y={(T+B)/2} textAnchor="middle" fill="#7b8793" fontSize="12">Нет определённых наблюдений</text>}
 <text x={(L+W-R)/2} y={B+29} textAnchor="middle" fontSize="11" fill="#526477">{xLabel}</text>
 {legends.map((s,i)=><g key={i} transform={"translate("+(L+(i%4)*154)+" "+(H-20+Math.floor(i/4)*11)+")"}><line x1="0" x2="16" y1="0" y2="0" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash}/><text x="20" y="4" fill="#34465a" fontSize="10">{s.label}</text></g>)}
 </svg>;
}
function IntervalPlot({title,rows,zero=false,axisLabel="",minHeight=175}){
 const W=720,H=Math.max(minHeight,76+rows.length*39),L=102,R=125,T=32,B=H-32;
 const values=rows.flatMap(r=>[r.value,r.low,r.high]),[lo,hi]=domain(values,zero),X=v=>L+(v-lo)/(hi-lo)*(W-L-R);
 return <svg className="e1mc-svg" viewBox={"0 0 "+W+" "+H} role="img" aria-label={title}><title>{title}</title><rect width={W} height={H} fill="#fff"/><text x={L} y="18" fill="#24374c" fontSize="13" fontWeight="600">{title}</text>
 {ticks(lo,hi).map((v,i)=><g key={i}><line x1={X(v)} x2={X(v)} y1={T} y2={B} stroke="#e1e7ee"/><text x={X(v)} y={B+14} textAnchor="middle" fill="#526477" fontSize="10">{axisFmt(v)}</text></g>)}
 {zero&&<line x1={X(0)} x2={X(0)} y1={T} y2={B} stroke="#475569" strokeDasharray="4 3"/>}
 {rows.map((r,i)=>{const y=T+20+i*39;return <g key={i}><text x={L-9} y={y+4} textAnchor="end" fill="#34465a" fontSize="12">{r.label}</text>{finite(r.value)?<g>{finite(r.low)&&finite(r.high)&&<g><line x1={X(r.low)} x2={X(r.high)} y1={y} y2={y} stroke={r.color} strokeWidth="2"/>{[r.low,r.high].map((v,j)=><line key={j} x1={X(v)} x2={X(v)} y1={y-5} y2={y+5} stroke={r.color} strokeWidth="1.5"/>)}</g>}<circle cx={X(r.value)} cy={y} r="4.3" fill={r.color} data-effect={r.value} data-n={r.n}><title>{fmt(r.value)}; [{fmt(r.low)}; {fmt(r.high)}]; n={r.n}</title></circle></g>:null}<text x={W-R+12} y={y+4} fill="#34465a" fontSize="11">{fmt(r.value)} (n={r.n??"—"})</text></g>;})}
 <path d={"M"+L+" "+B+"H"+(W-R)} stroke="#8292a4"/><text x={(L+W-R)/2} y={H-3} textAnchor="middle" fill="#526477" fontSize="10">{axisLabel}</text></svg>;
}
function BoxPlot({dist,title}){
 const W=720,H=238,L=84,R=60,T=30,B=H-40,rows=dist?.methods||[],[lo,hi]=domain(rows.flatMap(r=>[r.min,r.max])),X=v=>L+(v-lo)/(hi-lo)*(W-L-R);
 return <svg className="e1mc-svg" viewBox={"0 0 "+W+" "+H} role="img" aria-label={title}><title>{title}</title><rect width={W} height={H} fill="#fff"/><text x={L} y="18" fill="#24374c" fontSize="13" fontWeight="600">{title}</text>{ticks(lo,hi).map((v,i)=><g key={i}><line x1={X(v)} x2={X(v)} y1={T} y2={B} stroke="#e1e7ee"/><text x={X(v)} y={B+15} textAnchor="middle" fontSize="11" fill="#526477">{axisFmt(v)}</text></g>)}
 {rows.map((r,i)=>{const y=T+20+i*39,col=color(r.method);return <g key={r.method}><text x={L-9} y={y+4} textAnchor="end" fontSize="12" fill="#34465a">{code(r.method)}</text><text x={W-R+8} y={y+4} fontSize="10" fill="#526477">n={r.n}</text>{r.n>0&&<g><line x1={X(r.min)} x2={X(r.max)} y1={y} y2={y} stroke={col}/><line x1={X(r.min)} x2={X(r.min)} y1={y-7} y2={y+7} stroke={col}/><line x1={X(r.max)} x2={X(r.max)} y1={y-7} y2={y+7} stroke={col}/><rect x={X(r.q25)} y={y-10} width={Math.max(1,X(r.q75)-X(r.q25))} height="20" fill={col} fillOpacity=".2" stroke={col}/><line x1={X(r.median)} x2={X(r.median)} y1={y-12} y2={y+12} stroke={col} strokeWidth="2"/>{[r.q05,r.q95].map((v,j)=><line key={j} x1={X(v)} x2={X(v)} y1={y-4} y2={y+4} stroke={col} strokeWidth="2"/>)}<title>{code(r.method)}: P5 {fmt(r.q05)}; медиана {fmt(r.median)}; P95 {fmt(r.q95)}</title></g>}</g>;})}
 <text x={L} y={H-5} fill="#526477" fontSize="10">Усы min–max; засечки P5/P95; прямоугольник P25–P75; линия — медиана</text></svg>;
}
function OutcomePlot({rows}){
 const W=720,H=195,L=75,R=35,span=W-L-R,parts=[["probability_correct_mean","#15836c","Правильные"],["probability_incorrect_mean","#bd514a","Ошибочные"],["abstention_probability_mean","#8996a6","Отказы"]];
 return <svg className="e1mc-svg" viewBox={"0 0 "+W+" "+H} role="img" aria-label="Исходы коллективного оценивания"><title>Исходы коллективного оценивания</title><rect width={W} height={H} fill="#fff"/>{rows.map((r,i)=>{let x=L;return <g key={r.method}><text x={L-10} y={28+i*31} textAnchor="end" fontSize="12" fill="#34465a">{code(r.method)}</text>{parts.every(([k])=>finite(r[k]))&&parts.map(([k,c,l])=>{const left=x,w=span*r[k];x+=w;return <g key={k}><rect x={left} y={13+i*31} width={Math.max(0,w)} height="22" fill={c}><title>{l}: {percent(r[k])}</title></rect>{w>55&&<text x={left+w/2} y={28+i*31} textAnchor="middle" fill="#fff" fontSize="10">{percent(r[k])}</text>}</g>;})}</g>;})}
 {[0,.25,.5,.75,1].map(v=><text key={v} x={L+span*v} y="153" textAnchor="middle" fontSize="10" fill="#526477">{Math.round(v*100)}%</text>)}{parts.map(([,c,l],i)=><g key={l} transform={"translate("+(L+i*160)+" 176)"}><rect width="12" height="9" fill={c}/><text x="17" y="9" fontSize="11" fill="#34465a">{l}</text></g>)}</svg>;
}
const rowInterval=(r,key)=>({label:code(r.method),color:color(r.method),value:r[key+"_mean"],low:finite(r[key+"_mean"])&&finite(r[key+"_ci95"])?r[key+"_mean"]-r[key+"_ci95"]:null,high:finite(r[key+"_mean"])&&finite(r[key+"_ci95"])?r[key+"_mean"]+r[key+"_ci95"]:null,n:r[key+"_n"]});
const effectInterval=r=>({label:code(r.baseline)+"–M4",color:color(r.baseline),value:r.benefit_mean,low:r.benefit_ci_low,high:r.benefit_ci_high,n:r.n_pairs});
function effectStatus(r,partial){
 if(partial)return "Неполная серия; подтверждающий вывод недопустим";
 if(!r||r.n_pairs<2||!finite(r.benefit_ci_low)||!finite(r.benefit_ci_high))return "Недостаточно валидных пар";
 if(r.degenerate)return "Вырожденная выборка; эквивалентность не установлена";
 if(r.benefit_ci_low>0)return "Описательный ДИ выше нуля; требуется проверка предпосылок и практической значимости";
 if(r.benefit_ci_high<0)return "Описательный ДИ ниже нуля; преимущество M4 не установлено";
 return "ДИ включает ноль; преимущество M4 не установлено";
}
const csv=rows=>{
 if(!rows.length)return "";
 const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))].filter(k=>rows.some(r=>r[k]===null||["number","string","boolean"].includes(typeof r[k])));
 const esc=v=>'"'+String(v??"").replaceAll('"','""')+'"';
 return "\uFEFF"+[keys.map(esc).join(";"),...rows.map(r=>keys.map(k=>esc(r[k])).join(";"))].join("\r\n");
};
export default function E1MonteCarloDashboard({data,onRun,running,download}){
 const [metric,setMetric]=useState("rmse_to_truth"),[bandMode,setBandMode]=useState("quantile"),[effectMetric,setEffectMetric]=useState("rmse_to_truth"),[distMetric,setDistMetric]=useState("rmse_to_truth"),[trustField,setTrustField]=useState("rep"),[convergence,setConvergence]=useState("delta"),[phaseMetric,setPhaseMetric]=useState("rmse"),[phasePage,setPhasePage]=useState(0),[range,setRange]=useState([1,null]),[cursor,setCursor]=useState(1);
 const rows=data?.summary||[],mc=data?.monte_carlo_audit,analytics=data?.analytical_panel,config=data?.configuration||{},T=config.n_steps||1;
 const start=Math.min(Math.max(1,range[0]),T),end=Math.max(start,Math.min(T,range[1]??T)),step=Math.min(end,Math.max(start,cursor));
 const selectedTrajectory=useMemo(()=>(data?.trajectory_statistics||[]).filter(r=>r.step>=start&&r.step<=end),[data,start,end]);
 const tickRows=useMemo(()=>(analytics?.ticks||[]).filter(r=>r.step>=start&&r.step<=end),[analytics,start,end]);
 const selected=analytics?.ticks?.find(r=>r.step===step);
 const effects=data?.bootstrap_comparisons||[],primary=effects.find(r=>r.primary),proposed=rows.find(r=>r.method==="proposed_robust"),shared=mc?.shared_summary||{};
 const phases=mc?.attack_phases||[],xd=[start,end],xTicks=[...new Set(ticks(start,end,5).map(Math.round))],timeProps={xd,xTicks,xFormatter:intFmt,phases,cursor:step};
 const trajectoryDomain=useMemo(()=>domain(selectedTrajectory.flatMap(r=>[r.truth,...(r.tolerance_band||[]),...METHODS.flatMap(m=>[r[m.id+"_mean"],r[m.id+"_median"],...(r[m.id+(bandMode==="quantile"?"_band90":bandMode==="mean_ci"?"_mean_ci95":"_band2")]||[])])])),[selectedTrajectory,bandMode]);
 const comparisonRows=rows.map(r=>rowInterval(r,metric));
 const dist=analytics?.distributions?.find(d=>d.metric===distMetric);
 const ecdfDomain=domain((dist?.methods||[]).flatMap(r=>[r.min,r.max]));
 const ecdfSeries=(dist?.methods||[]).map(r=>{let last=0;const points=r.n?[[ecdfDomain[0],0]]:[];for(const p of r.ecdf){points.push([p.x,last],[p.x,p.p]);last=p.p;}if(r.n)points.push([ecdfDomain[1],1]);return {label:code(r.method),color:color(r.method),data:points};});
 const pairs=analytics?.paired_rmse||[],pairDomain=domain(pairs.flatMap(r=>[r.m3,r.m4]),true);
 const prefix=analytics?.convergence||[],prefixValues=prefix.flatMap(r=>{const v=r[convergence];return [v.mean,finite(v.mean)&&finite(v.ci95)?v.mean-v.ci95:null,finite(v.mean)&&finite(v.ci95)?v.mean+v.ci95:null];});
 const allPhases=mc?.phases||[],pageSize=12,actualPage=Math.min(phasePage,Math.max(0,Math.ceil(allPhases.length/pageSize)-1)),phaseSlice=allPhases.slice(actualPage*pageSize,(actualPage+1)*pageSize);
 const firstActive=allPhases.find(p=>p.active)?.start??null,lastActive=allPhases.filter(p=>p.active).at(-1)?.end??null;
 const phaseData=phaseSlice.map((p,i)=>({...p,index:actualPage*pageSize+i+1,kind:p.active?"Воздействие":firstActive===null?"Без воздействия":p.end<firstActive?"До атаки":p.start>lastActive?"После атаки":"Пауза"}));
 const saveJson=(filename,value)=>download(filename,JSON.stringify(value),"application/json;charset=utf-8");
 const meanOf=(k)=>shared[k]?.mean;
 const trustSeries=[["honest","Корректные"],["bad","Нарушители"]].map(([k,label])=>({label,color:groupColors[k],data:tickRows.map(r=>[r.step,r.groups[trustField+"_"+k].mean])}));
 const trustBands=[["honest","Корректные"],["bad","Нарушители"]].map(([k])=>({color:groupColors[k],data:tickRows.map(r=>{const g=r.groups[trustField+"_"+k];return [r.step,g.q05,g.q95];})}));
 const [rawRun,setRawRun]=useState("");
 const archive=analytics?.primary_archive,archiveRun=archive?.runs?.find(r=>String(r.run)===rawRun)||archive?.runs?.[0];
 function exportRun(){
  if(!archiveRun)return;const cols=archiveRun.columns,n=cols.step.length,header=["run",...archive.fields];
  const body=Array.from({length:n},(_,i)=>[archiveRun.run,...archive.fields.map(k=>cols[k][i]??"")].join(";")).join("\r\n");
  download("e1_mc_run_"+archiveRun.run+".csv","\uFEFF"+header.join(";")+"\r\n"+body,"text/csv;charset=utf-8");
 }
 return <div className="tab-stack e1mc-dashboard"><div className="tab-action"><div><h2>Серия Монте-Карло</h2><p>Цель: статистическая оценка точности, дополнительного эффекта доверительных весов и общей политики изоляции. Четыре агрегатора на общих входных реализациях.</p></div><button className="secondary-button" onClick={onRun} disabled={running}>Выполнить серию</button></div>
 {data?.partial&&<div className="partial-banner">Расчёт остановлен: {data.completed_runs} из {data.requested_runs} прогонов. Данные описательные; повторный запуск с теми же параметрами продолжает серию.</div>}
 {!rows.length?<div className="empty">Запустите серию для построения аналитической панели.</div>:!analytics||!mc?<div className="empty">Результат сохранён старой версией. Выполните серию повторно для получения полной аналитики.</div>:<>
 <div className="e1mc-grid" data-layout="passport-hypothesis">
 <Panel title="Паспорт экспериментального исследования E1" subtitle="Параметры фактически выполненной серии, а не текущие настройки боковой панели">
 <Plot title="Фактический профиль воздействия" series={[{label:"Интенсивность",color:"#bd514a",data:(data.trajectory_statistics||[]).map(r=>[r.step,r.attack_intensity])}]} xd={[1,T]} yd={domain((data.trajectory_statistics||[]).map(r=>r.attack_intensity),true)} xTicks={[...new Set(ticks(1,T).map(Math.round))]} xFormatter={intFmt} yLabel="Интенсивность" phases={phases} height={220}/>
 <div className="e1mc-passport">{[["Модель",config.trust_model_id],["Версия",config.modelVersion],["Сценарий",data.scenario],["Seed",config.seed],["N / f / Sybil",config.n_agents+" / "+config.n_byzantine+" / "+config.n_sybil_agents],["T / R",config.n_steps+" / "+data.requested_runs],["Завершено",data.completed_runs+" / "+data.requested_runs],["Усечение b / δ",fmt(config.trim_each_side)+" / "+fmt(config.correctness_tolerance)],["Эталон / радиус",fmt(config.desired_action)+" / "+fmt(config.clip_radius)],["Изоляция",config.isolation_enabled?"включена":"выключена"],["Порог / k",fmt(config.isolation_threshold)+" / "+fmt(config.isolation_patience)],["Транспорт",config.network_enabled?config.network_topology:"без ограничений"],["Пары M3–M4",primary?.n_pairs??"—"],["Фазы воздействия",phases.length],["Схема панели",analytics.schemaVersion],["Полнота телеметрии",analytics.telemetry_complete?"полная":"неполная"]].map(([l,v])=><div key={l}><span>{l}</span><strong>{v??"—"}</strong></div>)}</div>
 <Note>Общий механизм доверия, допуска и изоляции для M1–M4. T2 — синтетическое скалярное свидетельство; не валидация полной модели статьи. Условия усечения до проекции выполняются на {mc.robustness.guaranteed} из {mc.robustness.total} прогонных тактов; не выполнены: {mc.robustness.not_guaranteed}; не оценены: {mc.robustness.unavailable}.</Note>
 </Panel>
 <Panel title="Основная научная гипотеза: M3 против M4" subtitle="Парное уменьшение RMSE; положительное значение в пользу M4"><IntervalPlot title="Основной контраст RMSE M3−M4" rows={primary?[effectInterval(primary)]:[]} minHeight={220} zero axisLabel="Абсолютное снижение RMSE"/><p className="e1mc-conclusion">{effectStatus(primary,data.partial)}.</p><Note>95% bootstrap ДИ: [{fmt(primary?.benefit_ci_low)}; {fmt(primary?.benefit_ci_high)}]; p={fmt(primary?.p_value)}. Sign-flip условен по обменности знаков. Практическая значимость не задана; равнозначность методов не выводится.</Note></Panel>
 </div>
 <div className="kpi-grid four"><Kpi label="RMSE M4" value={fmt(proposed?.rmse_to_truth_mean)} note={"Валидных прогонов: "+(proposed?.rmse_to_truth_n??"—")} tone="teal"/><Kpi label="Правильные оценки M4" value={percent(proposed?.probability_correct_mean)} note={"Покрытие "+percent(proposed?.decision_coverage_mean)}/><Kpi label="Основной эффект M3−M4" value={fmt(primary?.benefit_mean)} note={"Относительно M3: "+percent(primary?.benefit_relative)}/><Kpi label="Валидные пары M3–M4" value={primary?.n_pairs??"—"} note={"Завершено R="+data.completed_runs}/></div>
 <div className="e1mc-grid">
 <Panel title="Сравнительная результативность методов" subtitle="Среднее по прогонам и нормальный 95% ДИ среднего" headerAside={<Select label="Показатель сравнения E1" value={metric} onChange={setMetric} options={metricKeys.map(k=>[k,labels[k]])}/>}><IntervalPlot title={labels[metric]+" — M1–M4"} rows={comparisonRows} zero axisLabel="Значение показателя"/><Note>ДИ не отображается при n&lt;2; нормальная аппроксимация может быть неточной при малом R и выходить за диапазон вероятности.</Note></Panel>
 <Panel title="Исходы коллективного оценивания" subtitle="Безусловные доли на полном горизонте"><OutcomePlot rows={rows}/><Note>Правильные + ошибочные + отказы = 1. Условная RMSE рассчитывается только по сформированным оценкам.</Note></Panel>
 </div>
 <Panel title="Статистические результаты" subtitle="Агрегаторы; n у каждой условной метрики">
 <Table headers={["Метод","RMSE (n)","MAE","Bias","Pправ.","Pошиб.","Отказы","Покрытие","Усл. точность (n)","P95","ES95"]} rows={rows.map(r=>[code(r.method),fmt(r.rmse_to_truth_mean)+" ("+r.rmse_to_truth_n+")",fmt(r.mae_to_truth_mean),fmt(r.bias_mean),percent(r.probability_correct_mean),percent(r.probability_incorrect_mean),percent(r.abstention_probability_mean),percent(r.decision_coverage_mean),percent(r.accuracy_accepted_mean)+" ("+r.accuracy_accepted_n+")",fmt(r.p95_abs_error_mean),fmt(r.es95_abs_error_mean)])}/><Note>P95/ES95 — среднее прогонных хвостовых оценок по принятым значениям; не объединённая выборка тактов. Верхняя масса 5% взвешивается дробно. Малое число принятых тактов ограничивает устойчивость оценок хвоста.</Note>
 </Panel>
 <Panel title="Межпрогонная динамика коллективного решения" subtitle="Общие оси и диапазон для четырёх методов"><div className="e1mc-controls">
 <label className="e1mc-control">Начальный такт<input aria-label="Начальный такт Монте-Карло" type="number" min="1" max={end} value={start} onChange={e=>setRange([Math.min(end,Math.max(1,Number(e.target.value)||1)),end])}/></label>
 <label className="e1mc-control">Конечный такт<input aria-label="Конечный такт Монте-Карло" type="number" min={start} max={T} value={end} onChange={e=>setRange([start,Math.max(start,Math.min(T,Number(e.target.value)||T))])}/></label>
 <label className="e1mc-control">Выбранный такт<input aria-label="Выбранный такт Монте-Карло" type="range" min={start} max={end} value={step} onChange={e=>setCursor(Number(e.target.value))}/><span>{step}</span></label>
 <Select label="Статистическая область Монте-Карло" value={bandMode} onChange={setBandMode} options={[["quantile","Медиана · P25–P75 / P5–P95"],["sigma","Среднее · ±1σ / ±2σ"],["mean_ci","Среднее · 95% ДИ среднего"]]}/>
 <button type="button" className="secondary-button" onClick={()=>{setRange([1,null]);setCursor(1);}}>Весь горизонт</button></div><Note>Красные области — активное запланированное воздействие; зелёная — допустимое отклонение. Вертикальный курсор и оси X/Y синхронизированы. Квантильные и σ-области описывают разброс, не неопределённость среднего.</Note></Panel>
 <div className="e1mc-grid">{METHODS.map(m=>{
 const key=m.id,center=bandMode==="quantile"?"median":"mean",outer=bandMode==="quantile"?"band90":bandMode==="sigma"?"band2":"mean_ci95",inner=bandMode==="quantile"?"band50":bandMode==="sigma"?"band1":null;
 const band=k=>({color:m.color,data:selectedTrajectory.map(r=>[r.step,...(r[key+"_"+k]||[null,null])])});
 return <Panel key={key} title={m.number+" — динамика коллективной оценки"} subtitle={m.short}><Plot title={m.number+" · "+(bandMode==="quantile"?"медиана и квантили":bandMode==="sigma"?"среднее и σ":"среднее и 95% ДИ")} series={[{label:m.number,color:m.color,data:selectedTrajectory.map(r=>[r.step,r[key+"_"+center]])},{label:"Эталон",color:"#64748b",dash:"5 3",data:selectedTrajectory.map(r=>[r.step,r.truth])}]} bands={[{color:"#15836c",opacity:.10,data:selectedTrajectory.map(r=>[r.step,...r.tolerance_band])},band(outer),...(inner?[{...band(inner),opacity:.23}]:[])]} yd={trajectoryDomain} yLabel="Оценка" {...timeProps}/></Panel>;})}</div>
 <Panel title="Данные выбранного такта" subtitle={"t="+step+"; независимые реализации R="+(selected?.run_count??"—")}><Table headers={["Метод","Выдано оценок","RMSE","Bias","Покрытие","Правильные","Ошибочные","Отказы"]} rows={METHODS.map(m=>{const s=selected?.methods[m.id];return [m.number,s?.n,fmt(s?.rmse),fmt(s?.bias),percent(s?.coverage),percent(s?.correct),percent(s?.incorrect),percent(s?.abstention)];})}/></Panel>
 <div className="e1mc-grid">{[["rmse","RMSE на такте"],["bias","Систематическая ошибка (Bias)"],["coverage","Динамика покрытия"],["incorrect","Динамика частоты ошибок"]].map(([key,title])=>{
 const series=METHODS.map(m=>({label:m.number,color:m.color,data:tickRows.map(r=>[r.step,r.methods[m.id][key]])})),yd=key==="coverage"||key==="incorrect"?[0,1]:domain(series.flatMap(s=>s.data.map(p=>p[1])),true);
 return <Panel key={key} title={title} subtitle={key==="rmse"?"Корень средней квадратичной ошибки по принятым оценкам всех прогонов":key==="bias"?"Средняя знаковая ошибка по принятым оценкам":"Безусловная доля от числа завершённых прогонов"}><Plot title={title} series={series} yd={yd} yLabel={labels[key]||key} {...timeProps}/></Panel>;})}</div>
 <div className="e1mc-grid" data-layout="trust-forest">
 <Panel title="Ансамблевая динамика доверия" subtitle="Среднее и P5–P95 групповых средних по независимым прогонам" headerAside={<Select label="Индекс доверия E1" value={trustField} onChange={setTrustField} options={[["rep","Репутация до свидетельства"],["isolation","Индекс изоляции после свидетельства"]]}/>}><Plot title={trustField==="rep"?"Репутация до свидетельства":"Индекс управляющей изоляции"} series={trustSeries} bands={trustBands} yd={[0,1]} refs={trustField==="isolation"?[{label:"Порог изоляции",value:config.isolation_threshold,color:"#a16207"}]:[]} yLabel="Доверие" {...timeProps}/><Note>Когорты — активные до изоляции агенты. Истинные метки известны только в моделировании. При отсутствии активных нарушителей значение не определено; изменение состава когорты влияет на среднее. Порог применяется к постериорному индексу, а не к репутации T1.</Note><Table headers={["Класс (выбранный такт)","Среднее число активных","Средний индекс","Валидных прогонов"]} rows={["honest","bad"].map(k=>[k==="honest"?"Корректные":"Нарушители",fmt(selected?.groups[k+"_n"]?.mean),fmt(selected?.groups[trustField+"_"+k]?.mean),selected?.groups[trustField+"_"+k]?.n])}/></Panel>
 <Panel title="Forest plot парных эффектов" subtitle="Положительный эффект — в пользу M4, нескорректированные 95% bootstrap ДИ" headerAside={<Select label="Показатель парных эффектов E1" value={effectMetric} onChange={setEffectMetric} options={["rmse_to_truth","mae_to_truth","probability_correct","consensus_error"].map(k=>[k,labels[k]])}/>}><IntervalPlot title={labels[effectMetric]+" · парные эффекты"} rows={effects.filter(r=>r.metric===effectMetric).map(effectInterval)} zero axisLabel="Абсолютный эффект"/><Note>Разные метрики не смешиваются на одной оси. Основной контраст имеет отдельный масштаб. Bootstrap-доля не является вероятностью истинного превосходства.</Note></Panel>
 </div>
 <div className="e1mc-grid"><Panel title="Качество изоляции: накопленные частоты" subtitle="Общая политика, не сравнение агрегаторов"><Plot title="Накопленные TPR и FPR" series={[{label:"TPR",color:"#15836c",data:tickRows.map(r=>[r.step,r.isolation.tpr.mean])},{label:"FPR",color:"#bd514a",data:tickRows.map(r=>[r.step,r.isolation.fpr.mean])},{label:"Активные корректные",color:"#6788ae",data:tickRows.map(r=>[r.step,r.isolation.honest_retained.mean])}]} yd={[0,1]} yLabel="Доля" {...timeProps}/><Note>TPR — выявленные после индивидуальной возможности атаки / доступные для оценки; FPR — когда-либо ложно изолированные корректные / все корректные. До появления возможности атаки TPR не определена.</Note></Panel>
 <Panel title="Состав активного контура" subtitle="Среднее число агентов по завершённым прогонам"><Plot title="Активные и доступные агенты" series={[["active_honest","Активные корректные","#15836c"],["active_bad","Активные нарушители","#bd514a"],["honest_available","Допущенные корректные","#6788ae"],["bad_available","Допущенные нарушители","#a16207"]].map(([key,label,c])=>({label,color:c,data:tickRows.map(r=>[r.step,r.groups[key].mean])}))} yd={[0,Math.max(1,(config.n_agents||0)+(config.n_sybil_agents||0))]} yLabel="Агенты" {...timeProps}/><Note>Активность измеряется после изоляции, доступность — до изоляции текущего такта, при формировании коллективной оценки.</Note></Panel></div>
 <Panel title="Общие показатели доверия и изоляции" subtitle="Единая статистика по независимым прогонам"><Table headers={["Показатель","Среднее","95% ДИ среднего (полуширина)","n"]} rows={[["detection_rate","Полнота выявления"],["false_honest_rate","Доля ложно изолированных корректных"],["false_honest_count","Ложно изолированные корректные"],["premature_byzantine_isolations","Преждевременные изоляции нарушителей"],["attack_eligible_count","Нарушители с возможностью атаки"],["detected_count","Выявленные нарушители"],["right_censored_count","Необнаруженные нарушители"],["mean_detection_delay_steps","Задержка обнаружения (такты, только выявленные)"],["delivery_ratio","Доля доставки"],["preserved_functionality","Доля активных корректных в конце"]].map(([k,l])=>[l,fmt(meanOf(k)),fmt(shared[k]?.ci95),shared[k]?.n])}/><Note>Задержка условная по выявленным. Необнаруженные не заменяются нулевой задержкой. Анализ времени до события с цензурированием относится к следующему этапу.</Note></Panel>
 <Panel title="Парные bootstrap-интервалы различий методов" subtitle="Основной контраст и 11 вторичных сравнений; p Холма для вторичных гипотез"><Table headers={["Метрика","Контраст","Пар / R","Эффект","Относительный","95% bootstrap ДИ","p","p Холма","Интерпретация"]} rows={effects.map(r=>[(r.primary?"Основной: ":"")+labels[r.metric],code(r.baseline)+"–M4",r.n_pairs+" / "+r.n_completed,fmt(r.benefit_mean),percent(r.benefit_relative),"["+fmt(r.benefit_ci_low)+"; "+fmt(r.benefit_ci_high)+"]",fmt(r.p_value),r.primary?"—":fmt(r.p_adjusted),effectStatus(r,data.partial)])}/></Panel>
 <Panel title="Распределения результатов прогонов" subtitle="Один показатель и общая шкала для всех методов" headerAside={<Select label="Показатель распределений E1" value={distMetric} onChange={setDistMetric} options={metricKeys.map(k=>[k,labels[k]])}/>}><Note>Каждое наблюдение — одна независимая реализация. Условные показатели не определяются для прогонов без оценок.</Note></Panel>
 <div className="e1mc-grid"><Panel title="Совместные диаграммы размаха" subtitle={labels[distMetric]}><BoxPlot dist={dist} title={labels[distMetric]+" · Boxplot"}/></Panel><Panel title="Эмпирические функции распределения" subtitle="ECDF: доля валидных прогонов со значением не выше x"><Plot title={labels[distMetric]+" · ECDF"} series={ecdfSeries} xd={ecdfDomain} yd={[0,1]} xLabel={labels[distMetric]} yLabel="F(x)"/></Panel></div>
 <div className="e1mc-grid"><Panel title="Парная диаграмма рассеяния M3 и M4" subtitle="Каждая точка — одна общая реализация; ниже диагонали M4 точнее"><Plot title="RMSE M3 против RMSE M4" points={[{label:"Валидные пары",color:"#547fae",data:pairs.map(p=>[p.m3,p.m4])}]} xd={pairDomain} yd={pairDomain} xLabel="RMSE M3" yLabel="RMSE M4" diagonal/></Panel>
 <Panel title="Парные разности RMSE" subtitle="Положительная разность означает меньшую ошибку M4"><Plot title="RMSE M3 − RMSE M4 по реализациям" points={[{label:"Разность",color:"#547fae",data:pairs.map(p=>[p.run,p.delta])}]} xd={domain(pairs.map(p=>p.run))} yd={domain(pairs.map(p=>p.delta),true)} refs={[{label:"Нулевой эффект",value:0}]} xLabel="Индекс прогона (с 0)" yLabel="Δ RMSE" xFormatter={intFmt}/></Panel></div>
 <div className="e1mc-grid" data-layout="convergence-phases">
 <Panel title="Сходимость статистических оценок Монте-Карло" subtitle="Накопленная оценка в порядке индексов завершённых прогонов" headerAside={<Select label="Показатель сходимости E1" value={convergence} onChange={setConvergence} options={[["delta","Парная разность RMSE M3−M4"],...METHODS.map(m=>[m.id,"RMSE "+m.number])]}/>}><Plot title={convergence==="delta"?"Накопленный парный эффект":"Накопленная RMSE "+code(convergence)} series={[{label:"Среднее",color:"#547fae",data:prefix.map(r=>[r.completed,r[convergence].mean])}]} bands={[{color:"#547fae",data:prefix.map(r=>{const v=r[convergence];return [r.completed,finite(v.ci95)?v.mean-v.ci95:null,finite(v.ci95)?v.mean+v.ci95:null];})}]} xd={[1,Math.max(1,prefix.length)]} yd={domain(prefixValues,convergence==="delta")} xLabel="Завершённые реализации" xFormatter={intFmt} yLabel="RMSE / Δ" refs={convergence==="delta"?[{label:"Нулевой эффект",value:0}]:[]}/><Note>Валидных наблюдений в последней точке: {prefix.at(-1)?.[convergence]?.n??"—"}. Префиксные 95% нормальные интервалы не являются доверительной последовательностью и не обосновывают остановку по наблюдаемому эффекту.</Note></Panel>
 <Panel title="Сравнение фактических фаз воздействия" subtitle="Средние прогонных показателей по смежным фазам; R=число завершённых реализаций" headerAside={<Select label="Показатель фаз E1" value={phaseMetric} onChange={setPhaseMetric} options={phaseKeys.map(k=>[k,labels[k]])}/>}><div className="e1mc-controls"><button type="button" disabled={actualPage===0} onClick={()=>setPhasePage(actualPage-1)}>Предыдущие фазы</button><span>Фазы {phaseData[0]?.index??0}–{phaseData.at(-1)?.index??0} из {allPhases.length}</span><button type="button" disabled={(actualPage+1)*pageSize>=allPhases.length} onClick={()=>setPhasePage(actualPage+1)}>Следующие фазы</button></div>
 <Plot title={labels[phaseMetric]+" по фазам"} points={METHODS.map((m,i)=>({label:m.number,color:m.color,data:phaseData.map(p=>[p.index+(i-1.5)*.11,p.methods.find(v=>v.method===m.id)?.metrics[phaseMetric]?.mean])}))} xd={[Math.max(.5,(phaseData[0]?.index??1)-.5),(phaseData.at(-1)?.index??1)+.5]} yd={fixedDomain(phaseMetric,phaseData.flatMap(p=>p.methods.map(m=>m.metrics[phaseMetric]?.mean)))} xTicks={phaseData.map(p=>p.index)} xFormatter={intFmt} xLabel="Номер фактической фазы" yLabel={labels[phaseMetric]} phases={phaseData.filter(p=>p.active).map(p=>({start:p.index,end:p.index}))}/>
 <Table headers={["Фаза","Режим","Такты","Интенсивность","Метод",labels[phaseMetric],"95% ДИ (полуширина)","n"]} rows={phaseData.flatMap(p=>p.methods.map(m=>[p.index,p.kind,p.start+"–"+p.end,p.intensity===null?fmt(p.intensity_min)+"–"+fmt(p.intensity_max):fmt(p.intensity),code(m.method),fmt(m.metrics[phaseMetric]?.mean),fmt(m.metrics[phaseMetric]?.ci95),m.metrics[phaseMetric]?.n]))}/><Note>Пагинация не меняет статистику. Полный набор фаз включён в JSON. Показатель RMSE по фазе условен по выданным оценкам.</Note></Panel>
 </div>
 <Panel title="Первичные результаты и экспорт" subtitle="Без округления; сохраняются все завершённые реализации и полная статистика"><div className="e1mc-controls"><button type="button" onClick={()=>saveJson("e1_mc_full.json",data)}>Полный JSON E1</button><button type="button" onClick={()=>download("e1_mc_runs.csv",csv(data.runs||[]),"text/csv;charset=utf-8")}>Прогонные метрики CSV</button><button type="button" disabled={!archive} onClick={()=>saveJson("e1_mc_primary.json",archive)}>Первичные траектории JSON</button><Select label="Прогон для экспорта" value={String(archiveRun?.run??"")} onChange={setRawRun} options={(archive?.runs||[]).map(r=>[String(r.run),"Прогон "+r.run])}/><button type="button" disabled={!archiveRun} onClick={exportRun}>Траектория прогона CSV</button></div><Note>Аудит данных панели: {data.panel_integrity?.valid?"пройден":"не подтверждён"}. Проверено прогонов: {data.panel_integrity?.checked_runs??"—"}. Архив содержит {archive?.runs?.length??0} завершённых скалярных траекторий: оценки M1–M4, эталон, фактическую интенсивность, групповые индексы и счётчики изоляции. Полные исходные матрицы наблюдений и отдельные предложения не включены. При больших R×T архив может существенно увеличить объём памяти и IndexedDB. Каждый график и таблица также доступны через кнопку «Сохранить» и глобальный выбор объекта (SVG/PNG, CSV для таблиц).</Note></Panel>
 </>}</div>;
}

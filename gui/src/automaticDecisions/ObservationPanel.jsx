import React,{useEffect,useState} from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {methodShortLabel} from "./generalResults.js";
import {Legend} from "./GeneralAnalytics.jsx";
const f=(v,d=4)=>Number.isFinite(v)?v.toLocaleString("ru-RU",{maximumFractionDigits:d}):"—";
const pct=v=>Number.isFinite(v)?f(v*100,3)+"%":"—";
export function useObservation(config,record,active,fixture,request){
 const {series,method,point,rep}=active;
 const enabled=record&&rep!==null&&method!==null;
 const key=enabled?JSON.stringify([series,method,point,record.unit,request]):null;
 const [state,setState]=useState(null);
 useEffect(()=>{
  if(!key){setState(null);return;}
  const w=new Worker(new URL("./observationWorker.js",import.meta.url),{type:"module"});
  let live=true;
  w.onmessage=({data})=>{if(live)setState({key,...data});w.terminate();};
  w.onerror=e=>{if(live)setState({key,error:e.message||"Ошибка вычислительного потока"});w.terminate();};
  const validationCounts=series==="validation"&&config.mode==="article"?fixture?.records?.find(r=>r.s===record.unit.s&&r.rep===record.unit.rep&&r.m===record.unit.m&&!r.sensitivity)?.validation:null;
  w.postMessage({config,record,request:{table:series,method,point,...request},validationCounts});
  return ()=>{live=false;w.terminate();};
 },[key,record,config,fixture]);
 return key&&state?.key===key?state:key?{pending:true}:null;
}
const MODES=[["likely","Наиболее вероятное"],["boundary","Ближайшее к порогу"],["escalated","Наибольшая масса эскалации"],["miss","Наибольшая масса пропуска"],["false","Наибольшая масса ложного реагирования"],["disagree","Расхождение с M6"],["index","По индексу конфигурации"]];
const action=s=>s.action===null?"Случайный допуск "+pct(s.admissionProbability):["Наблюдение","Реагирование","Оператор"][s.action];
export function ObservationControls({request,setRequest,state,active}){
 const [draft,setDraft]=useState("0");
 useEffect(()=>{if(request.mode==="index")setDraft(String(request.index));},[request.mode,request.index]);
 if(active.rep===null||active.method===null)return <p className="r27-note">Для карты и исследования конкретного наблюдения выберите отдельную калибровку.</p>;
 const data=state?.result;
 return <div className="e2a-observation-controls"><label>Наблюдение<select aria-label="Тип наблюдения" value={request.mode} onChange={e=>setRequest({mode:e.target.value,index:Number(draft)})}>{MODES.filter(([key])=>key!=="disagree"||active.method!==6&&active.methods.includes(6)).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>{request.mode==="index"?<form onSubmit={e=>{e.preventDefault();setRequest({mode:"index",index:Number(draft)});}}><label>Индекс (с 0)<input aria-label="Индекс наблюдения" type="number" min="0" max={data?data.size-1:undefined} step="1" required value={draft} onChange={e=>setDraft(e.target.value)}/></label><button type="submit">Показать</button></form>:null}{state?.pending?<p role="status">Восстановление решения из первичных частот…</p>:state?.error?<p role="alert">{state.error}</p>:data&&!data.sample?<p role="status">Наблюдение указанного типа отсутствует. Выберите другой тип.</p>:null}</div>;
}
export function ObservationMap({state,setRequest}){
 const data=state?.result;
 if(!data)return null;
 const {bins,cells,sample}=data,max=Math.max(...cells.map(c=>c.mass),1e-15),step=260/bins,x=v=>55+260*v,y=v=>285-260*v;
 return <ExperimentPanel title="Карта пространства решений" subtitle={"S"+data.scenario+" · M"+data.method+" · калибровка "+(data.rep+1)+" · "+data.size.toLocaleString("ru-RU")+" конфигураций"} className="e2a-observation-map"><svg className="e2a-chart e2a-map" viewBox="0 0 390 330" role="img" aria-label="Карта апостериорных интервалов"><path d="M55 285 V25 H315 Z" fill="#8795a7" fillOpacity=".07" stroke="#8795a7" strokeOpacity=".5"/>{cells.map(c=>{const categories=[c.observe,c.respond,c.escalate],winner=categories.indexOf(Math.max(...categories)),color=["#4979b8","#159477","#d68a36"][winner];return <rect key={c.x+":"+c.y} x={x(c.x/bins)} y={y((c.y+1)/bins)} width={step} height={step} fill={color} fillOpacity={.15+.85*Math.sqrt(c.mass/max)} stroke="none" role="button" tabIndex={0} aria-label={"Ячейка "+c.x+", "+c.y+"; масса "+pct(c.mass)} onClick={()=>setRequest({mode:"index",index:c.representative})} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setRequest({mode:"index",index:c.representative});}}}><title>Масса {pct(c.mass)}; наблюдение {pct(c.observe)}; реагирование {pct(c.respond)}; оператор {pct(c.escalate)}; конфигураций {c.count}</title></rect>})}<line x1={x(data.threshold)} x2={x(data.threshold)} y1="25" y2="285" stroke="#7955a8" strokeDasharray="4 3"/><line x1="55" x2="315" y1={y(data.threshold)} y2={y(data.threshold)} stroke="#7955a8" strokeDasharray="4 3"/>{sample?<circle cx={x(sample.lo)} cy={y(sample.hi)} r="5" stroke="#111827" fill="white" strokeWidth="2" pointerEvents="none"/>:null}{[0,.25,.5,.75,1].map(v=><g key={v}><text x={x(v)} y="302" textAnchor="middle">{f(v,2)}</text><text x="47" y={y(v)+4} textAnchor="end">{f(v,2)}</text></g>)}<text x="185" y="321" textAnchor="middle">p⁻</text><text transform="translate(15 155) rotate(-90)" textAnchor="middle">p⁺</text></svg><Legend parts={[{label:"Наблюдение",color:"#4979b8"},{label:"Реагирование",color:"#159477"},{label:"Оператор",color:"#d68a36"}]}/><p className="r27-note">Ячейки 24×24: цвет — преобладающая масса решения, насыщенность — относительная масса наблюдений. Щелчок выбирает наиболее вероятную конфигурацию ячейки. Пунктир — порог предпочтения, не полная граница допуска. Суммарная автоматизация {pct(data.totals[1])}; эскалация {pct(data.totals[2])}.</p>{sample?<><p>Наблюдение № {sample.index} · масса {pct(sample.mass)} · {sample.reason}. Истинная вероятность (только синтетическая проверка): {pct(sample.truePosterior)}.</p><div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Метод</th><th>p⁻</th><th>p⁺</th><th>W₀</th><th>W₁</th><th>P(допуск)</th><th>Решение</th></tr></thead><tbody>{data.comparison.map(s=><tr key={s.method} className={s.method===data.method?"e2a-selected":undefined}><th>{methodShortLabel(s.method)}</th><td>{f(s.lo)}</td><td>{f(s.hi)}</td><td>{f(s.risk0)}</td><td>{f(s.risk1)}</td><td>{pct(s.admissionProbability)}</td><td>{action(s)}{s.action===null?" → "+["наблюдение","реагирование"][s.automaticAction]:""}</td></tr>)}</tbody></table></div><div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Калибровочные групповые правдоподобия P(k|m,X)</th>{sample.pairs.map((_,i)=><th key={i}>Группа {i+1}</th>)}</tr></thead><tbody>{sample.groupLikelihoods.map((row,i)=><tr key={i}><th>X={i}</th>{row.map((v,j)=><td key={j}>{f(v,6)}</td>)}</tr>)}</tbody></table></div><p className="r27-note">Правдоподобия вычислены по эмпирическому групповому закону при фиксированном числе сообщений; не являются индивидуальными оценками агента или полным правдоподобием каждой альтернативной модели.</p></>:null}</ExperimentPanel>;
}

import React,{useState} from "react"
import {ExperimentPanel} from "./ExperimentLayout.jsx"
import {temporalGrid} from "./e3Risk.mjs"
import {solve} from "./temporalE3.mjs"
import {temporalPassport} from "./metricPassport.js"
import {auditTemporal} from "./researchStatisticalAudit.js"

const defaults={edges:"01 12 23 02 34",P:"",start:"0",K:4,p:50,cut:10}
const fmt=x=>(100*x).toLocaleString("ru-RU",{maximumFractionDigits:4})
const label={above:"Порог достигнут",below:"Ниже порога",unknown:"Недостаточно сведений"}
export function TemporalE3({download}){
 const [form,set]=useState(defaults),[out,show]=useState(null),[error,fail]=useState("")
 function edit(k,v){set({...form,[k]:v});show(null);fail("")}
 function run(){
  try{
   if(!/^\d\d(\s+\d\d)*$/.test(form.edges.trim())||!/^\d+$/.test(form.start)||[form.K,form.p,form.cut].some(x=>x===""))throw Error("Проверьте сообщения, очаги и числовые поля")
   const edges=form.edges.trim().split(/\s+/).map(x=>[...x].map(Number))
   if(edges.length>7)throw Error("В интерактивном режиме доступно до семи сообщений")
   const c={n:1+Math.max(...edges.flat()),edges,start:[...form.start].map(Number),K:+form.K,P:form.P.trim()?form.P.trim().split(/\s+/):[]}
   const x=solve(c,+form.cut,+form.p)
   show({grid:temporalGrid(c,+form.cut,+form.p),protocol:c,pPercent:+form.p,tauPercent:+form.cut,result:x,audit:auditTemporal(x),passport:temporalPassport})
   fail("")
  }catch(e){fail(e.message);show(null)}
 }
 const x=out?.result
 return <ExperimentPanel title="Временной граф · Границы риска" subtitle="Точный расчёт по всем допустимым порядкам. Боковая панель управляет синхронным контрольным экспериментом ниже.">
  <p>Журнал обмена содержит до семи сообщений. Риск – вероятность поражения как минимум K агентов к концу обмена. При риске от τ включительно нужна проверка. Код 02 означает передачу от агента 0 к агенту 2. Нумерация сообщений начинается с 0. В поле порядка 32 означает, что сообщение 3 произошло раньше сообщения 2. Разделяйте пары пробелами.</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(210px,100%),1fr))",gap:12,marginBlock:16}}>
  {Object.entries({edges:"Сообщения",P:"Известный порядок",start:"Очаги (цифры подряд)",K:"Поражённых для тревоги K",p:"Передача нарушения, %",cut:"Порог риска τ, %"}).map(([k,name])=>
   <label key={k}>{name}<input style={{display:"block",width:"100%",padding:8,borderRadius:6,border:"1px solid currentColor",background:"transparent",color:"inherit"}} type={typeof defaults[k]==="number"?"number":"text"} value={form[k]} onChange={e=>edit(k,e.target.value)}/></label>)}
  </div>
  <div className="r27-result-tools"><button type="button" onClick={run}>Рассчитать границы</button>
  <button type="button" onClick={()=>{set(defaults);show(null);fail("")}}>Исходный пример</button>
  {out&&<button type="button" onClick={()=>download("e3-temporal.json",JSON.stringify(out,null,2),"application/json")}>Скачать расчёт JSON</button>}</div>
  {error&&<p role="alert">{error}</p>}
  {x&&<div aria-live="polite">
   <h3>{label[x.status]} · {fmt(x.L)}–{fmt(x.H)}%</h3>
   <p>Ширина интервала {fmt(x.W)} п.п. Порог достигнут в {x.yes} из {x.total} порядков. Частота порядков не является вероятностью реализации угрозы.</p>
   <p>Чтобы риск при любом допустимом порядке сообщений был строго ниже {form.cut} %, {out.grid.minimum===null?"ни одно из проверенных значений η не подходит.":"минимальное снижение вероятности передачи нарушения на сетке составляет "+fmt(out.grid.minimum)+" %."}</p>
   <details><summary>Все 21 значение η и границы риска</summary><table className="r27-table"><thead><tr><th>Снижение η</th><th>Минимальный риск</th><th>Максимальный риск</th></tr></thead><tbody>{out.grid.curve.map(r=><tr key={r.defense}><td>{fmt(r.defense)} %</td><td>{fmt(r.L)} %</td><td>{fmt(r.H)} %</td></tr>)}</tbody></table></details>
   <p>Минимум при {x.low} · Максимум при {x.high}</p>
   <p>Обязательные сравнения из {x.U.length} неизвестных пар – {Object.keys(x.witnesses).join(", ")||"не требуются"}.</p>
   {Object.entries(x.witnesses).map(([pair,w])=><div key={pair}>Пара {pair} · {w.join(" ↔ ")}</div>)}
  </div>}
 </ExperimentPanel>
}

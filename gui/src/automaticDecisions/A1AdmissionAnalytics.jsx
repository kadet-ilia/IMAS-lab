import React,{useState} from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {candidateDiagnostics,signedMargin} from "./a1Analytics.js";
import "./a1Analytics.css";
const fmt=(v,prob=false)=>Number.isFinite(v)?(prob?100*v:v).toLocaleString("ru-RU",{maximumFractionDigits:6})+(prob?" п.п.":""):"—";
export function MarginValue({bound,target,direction,usable,prob=true}){
 const value=signedMargin(bound,target,direction,usable);
 return <span data-margin={value===null?"":value} className={value===null?"":value>=0?"a1-margin-pos":"a1-margin-neg"}>{fmt(value,prob)}</span>;
}
export default function AdmissionAnalytics({config,row,record,complete,integrity}){
 const [page,setPage]=useState(0),d=integrity?candidateDiagnostics(config,row,record):null;
 if(!d)return null;
 const pages=Math.ceil(d.rows.length/25),current=Math.min(page,pages-1),slice=d.rows.slice(current*25,current*25+25);
 return <ExperimentPanel researchRole="support" title="Карта причин неподтверждения допуска" subtitle={(complete?"":"Предварительно · ")+d.scope}><div data-testid="a1-admission-map">
 <p>Кандидатов / порогов: {d.total}. Допущено нативным критерием: {d.nativePass??"—"}. Численные пороги выполнены без выявленной несовместимости: {d.rows.filter(r=>r.status==="pass").length}. Несовместимость: {d.incompatible}; другие условия: {d.otherGate}; неопределённые: {d.unknown}.</p>
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Ограничение</th><th>Не удовлетворено</th><th>Нет границы</th></tr></thead><tbody>{d.totals.map(t=><tr key={t.id}><th>{t.label}</th><td><div className="a1-effects-bar"><span style={{width:100*t.fail/d.total+"%",background:"#bf4850"}}/></div>{t.fail} / {d.total}</td><td>{t.unknown}</td></tr>)}</tbody></table></div>
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Кандидат / порог</th>{d.requirements.map(r=><th key={r.id}>{r.label}</th>)}<th>Нативный допуск</th></tr></thead><tbody>{slice.map(r=><tr key={r.id}><th>{r.id}{r.selected?" · выбран":""}</th>{r.cells.map((c,i)=><td key={c.id} className="a1-gate" data-gate={c.status} title={c.status==="pass"?"Численный порог выполнен":c.status==="fail"?"Численный порог не выполнен":"Граница отсутствует"}>{fmt(c.margin,d.requirements[i].prob)}</td>)}<td>{r.native===null?"—":r.native?"да":"нет"}</td></tr>)}</tbody></table></div>
 {pages>1?<div className="r27-result-tools"><button type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Предыдущие</button><span>{current+1} / {pages}</span><button type="button" disabled={current+1===pages} onClick={()=>setPage(current+1)}>Следующие</button></div>:null}
 <p className="r27-note">Положительный запас — численное выполнение порога; отрицательный — его неподтверждение этой границей. Причины могут пересекаться, суммы столбцов не являются числом отказов. Карта относится к кандидатам конечного семейства, а не к отдельным запросам или эксплуатационной гарантии. Нативный допуск не заменяется пересчётом по неполному набору условий.</p>
 </div></ExperimentPanel>;
}

import React,{useState} from "react";
import {decisionLedger,validMatrix} from "./a1Analytics.js";
import "./a1Analytics.css";
const fmt=(v,d=6)=>Number.isFinite(v)?v.toLocaleString("ru-RU",{maximumFractionDigits:d}):"—";
const pct=v=>Number.isFinite(v)?fmt(100*v,5)+" %":"—";
export function DecisionView({matrix,counts,config,kind="estimate",expectedLoss,coverage,showLoss=true}){
 const [requested,setRequested]=useState("mass");
 const rawCounts=validMatrix(counts)&&counts.flat().every(Number.isSafeInteger);
 const mode=requested==="counts"&&!rawCounts?"mass":requested;
 const data=decisionLedger(matrix,config,{kind,expectedLoss,coverage});
 if(!data)return <p className="r27-note">Матрица недоступна: отсутствуют совместные массы или нарушена проверяемая нормировка / декомпозиция. Недостающие ячейки не восстанавливаются произвольно.</p>;
 const p=config.prior,denom=x=>kind==="empirical"?data.matrix[x].reduce((s,v)=>s+v,0):x?p:1-p;
 const title=kind==="exact"?"Точные совместные вероятности":kind==="empirical"?"Эмпирические частоты независимого теста":"Оценки совместных масс (в том числе взвешенные)";
 return <div data-testid="a1-decision-view" data-kind={kind}>
 <label className="field"><span>Представление матрицы</span><select aria-label="Представление матрицы решений" value={mode} onChange={e=>setRequested(e.target.value)}><option value="mass">Безусловная масса</option>{rawCounts?<option value="counts">Сырые частоты генераций</option>:null}<option value="conditional">{kind==="empirical"?"Условно по эмпирическому классу":"Условно по классу (известный prior)"}</option></select></label>
 <div className="r27-table-scroll"><table className="e2-decision-matrix"><thead><tr><th>Истинное состояние</th><th>a0: наблюдение</th><th>a1: реагирование</th><th>a2: оператор</th></tr></thead><tbody>{data.matrix.map((r,x)=><tr key={x}><th>{x?"Угроза":"Нет угрозы"}</th>{r.map((v,j)=>{const z=mode==="counts"?counts[x][j]:mode==="conditional"?Number.isFinite(denom(x))&&denom(x)>0?v/denom(x):null:v;return <td key={j} data-mass={v} data-outcome={j===2?"operator":x===j?"correct":"error"}>{mode==="counts"?fmt(z,0):pct(z)}</td>;})}</tr>)}</tbody></table></div>
 <p className="r27-note">{title}. Сумма масс: {fmt(data.total)}; сумма автоматических ячеек: {pct(data.automatic)}. Эскалация не означает правильное решение оператора. {kind==="estimate"?"Оценки не самонормируются; сумма может отличаться от 1. В E2.49 автоматизация оценена как 1−оценка эскалации, а не сумма автоматических ячеек.":""} {kind==="empirical"?"Условные частоты делятся на наблюдаемую массу соответствующего класса.":""}</p>
 {showLoss?<LossView data={data}/>:null}
 </div>;
}
export function LossView({data}){
 const total=data.loss;
 return <div data-testid="a1-loss-ledger"><strong>Декомпозиция потерь, усл. ед. / запрос</strong>
 <div className="a1-lossbar" role="img" aria-label="Структура ожидаемых потерь">{data.parts.map(p=><span key={p.key} style={{width:total>0?100*p.value/total+"%":"0%",background:p.color}} title={p.name+": "+fmt(p.value)}/>)}</div>
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Компонент</th><th>Вклад</th><th>Доля потерь</th></tr></thead><tbody>{data.parts.map(p=><tr key={p.key}><th><span className="a1-swatch" style={{background:p.color}}/>{p.name}</th><td>{fmt(p.value)}</td><td>{total>0?pct(p.value/total):"—"}</td></tr>)}</tbody></table></div>
 <p>Суммарные потери: {fmt(total)}. {data.lossResidual!==null?"Разность с исходным показателем: "+fmt(data.lossResidual,10)+".":""}</p>
 {data.lossResidual!==null&&Math.abs(data.lossResidual)>1e-8*Math.max(1,Math.abs(total))?<p className="r27-note">Декомпозиция не совпадает с исходной оценкой потерь. Сохранены оба значения; требуется проверка контекста оценивания.</p>:null}
 {data.coverageResidual!==null&&Math.abs(data.coverageResidual)>1e-8?<p className="r27-note">Сумма автоматических ячеек отличается от исходной оценки автоматизации на {fmt(100*data.coverageResidual,8)} п.п.; оценки сохранены без подгонки.</p>:null}
 </div>;
}

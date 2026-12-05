import React,{useState} from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {ResearchDisclosure} from "./ResearchPresentation.jsx";
import {pairEffects,scenarioEffects,mcQuality} from "./a1Analytics.js";
import "./a1Analytics.css";
const f=(v,d=6)=>Number.isFinite(v)?v.toLocaleString("ru-RU",{maximumFractionDigits:d}):"—";
const pp=v=>Number.isFinite(v)?f(100*v,5)+" п.п.":"—";
const pct=v=>Number.isFinite(v)?f(100*v,4)+" %":"—";
const effectLabel={unavailable:"Нет сопоставимых данных",oracle:"Идеализированный эталон",advantage:"Положительный интервальный эффект",disadvantage:"Отрицательный интервальный эффект",unresolved:"Интервал включает 0",descriptive:"Только описательная разность"};
function CountBar({effect:e}){
 return e?<><div className="a1-effects-bar" role="img" aria-label={e.better+" лучше, "+e.tied+" равны, "+e.worse+" хуже"}>{[[e.better,"#159477"],[e.tied,"#8795a7"],[e.worse,"#bf4850"]].map(([n,color])=><span key={color} style={{width:100*n/e.n+"%",background:color}}/>)}</div><small>{e.better} / {e.tied} / {e.worse}</small></>:<>—</>;
}
export function MatchedEffects({raw,contrasts,scenario}){
 const rows=contrasts.flatMap(r=>{const e=pairEffects(raw,scenario,r.baseline,{requireEqual:true});return e&&e.n===r.reps?[{...r,e}]:[];});
 if(!rows.length)return null;
 return <div data-testid="a1-matched-effects"><div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Альтернатива</th><th>Пар</th><th>ΔR</th><th>Относительный эффект</th><th>max |Δγ|</th><th>Диапазон ΔR</th><th>Лучше / равно / хуже</th></tr></thead><tbody>{rows.map(({baseline,e})=><tr key={baseline}><th>M{baseline}</th><td>{e.n}</td><td>{f(e.lossDelta)}</td><td>{pct(e.relativeLoss)}</td><td>{pp(e.maxCoverageGap)}</td><td>[{f(e.min)}; {f(e.max)}]</td><td><CountBar effect={e}/></td></tr>)}</tbody></table></div><p className="r27-note">ΔR = R(альтернатива) − R(M6). Относительный эффект — отношение средней парной разности к средним потерям альтернативы; при нулевом знаменателе отсутствует. Счётчик пар описательный, равенство с допуском 1e-12. Отрицательные пары — наблюдаемые контрпримеры, не самостоятельный статистический тест.</p></div>;
}
export function ScenarioEffectsPanel({result,active,complete}){
 const [requested,setRequested]=useState(3),series=active.series==="paired"?"matched":active.series,raw=result?.raw?.[series]??[];
 if(!["fixed","matched","validation"].includes(series)||!raw.length)return null;
 const ids=[...new Set(raw.map(r=>r.method).filter(v=>Number.isFinite(v)&&v!==6))].sort((a,b)=>a-b),baseline=ids.includes(requested)?requested:ids[0];
 if(baseline===undefined)return null;
 const rows=scenarioEffects(raw,result.tables?.paired??[],baseline,{series,complete,rep:active.rep});
 return <ExperimentPanel researchRole="support" title="Межсценарные эффекты и контрпримеры" subtitle="Сравнение M6 с одной альтернативой внутри каждого сценария"><div data-testid="a1-scenario-effects">
 <label className="field"><span>Базовый метод</span><select aria-label="Базовый метод межсценарного сравнения" value={baseline} onChange={e=>setRequested(+e.target.value)}>{ids.map(id=><option key={id} value={id}>M{id}{id===10?" — эталон":""}</option>)}</select></label>
 {!complete?<p>Итоговые парные эффекты доступны после завершения плана.</p>:<><p>{active.rep===null?"Все калибровки":"Одна выбранная калибровка"}; {rows.filter(r=>r.effect).length} / {rows.length} сценариев сопоставимы. {baseline===10?"Эталон M10 не входит в число эксплуатационных альтернатив.":"Положительный ΔR означает меньшие потери M6."}</p>
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Сценарий</th><th>Пар</th><th>Δγ</th><th>ΔR</th><th>ДИ ΔR</th><th>Лучше / равно / хуже</th><th>Интерпретация</th></tr></thead><tbody>{rows.map(r=><tr key={r.scenario}><th>S{r.scenario}</th><td>{r.effect?.n??"—"}</td><td>{pp(r.effect?.coverageDelta)}</td><td>{f(r.effect?.lossDelta)}</td><td>{r.lower===null?"—":"["+f(r.lower)+"; "+f(r.upper)+"]"}</td><td><CountBar effect={r.effect}/></td><td>{effectLabel[r.status]}</td></tr>)}</tbody></table></div>
 <p>Сценариев с отрицательной средней разностью потерь: {rows.filter(r=>r.effect&&r.effect.lossDelta< -1e-12).length}; с отдельными отрицательными парами: {rows.filter(r=>r.effect?.worse>0).length}. {series==="matched"?"ДИ относятся к исходному семейству Бонферрони, если они рассчитаны.":series==="validation"?"Выравнивание на независимой выборке не гарантирует равную автоматизацию на тестовом законе.":"Сравнение фиксированных политик не выравнивает автоматизацию."}</p>
 <p className="r27-note">Сценарии не объединяются в средний эффект без заданных весов. Нет ДИ — нет статистического утверждения о превосходстве. Число сценариев не является размером случайной выборки из реальной эксплуатации.</p></>}
 </div></ExperimentPanel>;
}
export function MCQualityPanel({rows,metric,complete,label}){
 const quality=mcQuality(rows,metric),prob=metric!=="loss",format=v=>prob?pp(v):f(v),max=Math.max(0,...quality.map(r=>r.rmse??0));
 if(!quality.length)return null;
 return <ExperimentPanel researchRole="support" title="Точность оценивания отдельно от качества решений" subtitle={(complete?"":"Предварительно · ")+label+" · по завершённым калибровкам"}><div data-testid="a1-mc-quality">
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Политика / алгоритм</th><th>Определённых / всего</th><th>Средняя оценка</th><th>Средняя оценка в парах*</th><th>Средний эталон*</th><th>Пар с эталоном</th><th>Средняя ошибка</th><th>MAE</th><th>RMSE</th><th>Средняя SE</th><th>Средняя ширина ДИ</th><th>Эталон внутри ДИ</th></tr></thead><tbody>{quality.map((r,i)=><tr key={i}><th>M{r.method} / {r.algorithm}</th><td>{r.n}/{r.reps}</td><td>{prob?pct(r.estimateMean):f(r.estimateMean)}</td><td>{prob?pct(r.pairedEstimateMean):f(r.pairedEstimateMean)}</td><td>{prob?pct(r.exactMean):f(r.exactMean)}</td><td>{r.nExact}</td><td>{format(r.meanError)}</td><td>{format(r.mae)}</td><td>{format(r.rmse)}</td><td>{format(r.meanSE)} (n={r.nSE})</td><td>{format(r.meanWidth)} (n={r.nInterval})</td><td>{r.covered===null?"—":r.covered+"/"+r.nChecked}</td></tr>)}</tbody></table></div>
 <div aria-label="Сравнение RMSE оценивателей">{quality.filter(r=>Number.isFinite(r.rmse)).map((r,i)=><div className="e2a-stack-row" key={i}><span>M{r.method} / {r.algorithm}</span><div className="a1-effects-bar"><span style={{width:max>0?100*r.rmse/max+"%":"0%",background:"#4979b8"}}/></div><span>{format(r.rmse)}</span></div>)}</div>
 <p className="r27-note">* Оценка в парах и эталон усредняются только по парным строкам с доступным эталоном. Средняя ошибка, MAE и RMSE рассчитаны на этих же парах; это описательные характеристики, не теоретическая дисперсия и не доказательство несмещённости. Эталон внутри ДИ — число совпадений по доступным интервалам, не доказанная частота покрытия. Для n=1 RMSE равен модулю ошибки. Сравнение точности не означает преимущество решающей политики и не уравнивает вычислительную работу.</p>
 </div></ExperimentPanel>;
}

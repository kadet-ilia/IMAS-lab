import React,{useEffect,useRef,useState} from "react";
import {T3_WORKBENCH_DEFAULTS} from "./trustT3/workbench.js";
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,CartesianGrid,Tooltip,Legend} from "recharts";
import "./trustT3Workbench.css";
const pct=x=>Number.isFinite(x)?(100*x).toFixed(2)+" %":"—";
const num=x=>Number.isFinite(x)?x.toFixed(5):"—";
export default function TrustT3Workbench({navigation}){
 const [p,setP]=useState({...T3_WORKBENCH_DEFAULTS}),[result,setResult]=useState(null),[running,setRunning]=useState(false),[error,setError]=useState("");
 const ref=useRef(null);
 useEffect(()=>()=>{ref.current?.terminate();ref.current=null;},[]);
 const stop=()=>{ref.current?.terminate();ref.current=null;setRunning(false);};
 const change=(key,value)=>{setP(x=>({...x,[key]:value}));setResult(null);setError("");};
 const start=()=>{
  if(ref.current)return;
  setResult(null);setError("");setRunning(true);
  try{
   const w=new Worker(new URL("./trustT3/workbench.worker.js",import.meta.url),{type:"module"});ref.current=w;
   const finish=()=>{w.terminate();if(ref.current===w){ref.current=null;setRunning(false);}};
   w.onmessage=({data})=>{if(ref.current!==w)return;if(data?.ok===true)setResult(data.result);else setError(data?.error??"Ошибка вычислительного потока");finish();};
   w.onerror=()=>{if(ref.current!==w)return;setError("Ошибка запуска вычислительного потока T3");finish();};
   w.postMessage(p);
  }catch(e){stop();setError(String(e?.message??e));}
 };
 const exportJSON=()=>{if(!result)return;const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="imas-t3-experiment.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const fields=[["n","Число агентов",3,160],["actualFaults","Число нарушителей в генераторе",0,159],["badBound","Проектная верхняя граница нарушителей",0,79],["horizon","Горизонт, такты",100,300],["seed","Начальное значение генератора",0,2147483647]];
 return <main className="content t3-workbench">{navigation}<h1>Модель доверия T3</h1><p>Экспериментальная последовательная квалификация и робастное коллективное решение. Отдельный расчёт: результаты T1 и T2, их кэш и научные паспорта не изменяются.</p>
 <div className="t3-notice">Синтетическое моделирование. Контекстные границы не прошли эксплуатационную калибровку. Эксперимент не является разрешением на автоматическое принятие решений.</div>
 <div className="t3-fields">{fields.map(([key,label,min,max])=><label key={key}>{label}<input data-testid={`t3-${key}`} aria-label={label} type="number" min={min} max={max} step="1" value={p[key]} disabled={running} onChange={e=>change(key,e.target.value===""?"":Number(e.target.value))}/></label>)}
 <label>Сценарий<select data-testid="t3-scenario" aria-label="Сценарий" value={p.scenario} disabled={running} onChange={e=>change("scenario",e.target.value)}><option value="collusion">Сговор</option><option value="dynamic">Динамический</option><option value="on_off">Периодическое воздействие</option><option value="static_bias">Постоянное смещение</option><option value="subtle_bias">Малое смещение</option></select></label>
 <label>Детектор<select data-testid="t3-detector" aria-label="Детектор" value={p.detector} disabled={running} onChange={e=>change("detector",e.target.value)}><option value="fixed">Фиксированный CUSUM</option><option value="cusum">Контекстный CUSUM (исследование)</option><option value="eprocess">Контекстный e-процесс (исследование)</option></select></label>
 <label>Статистика детектора<select data-testid="t3-contextStatistic" aria-label="Статистика детектора" value={p.contextStatistic} disabled={running} onChange={e=>change("contextStatistic",e.target.value)}><option value="median">Групповая медиана</option><option value="boundedMean">Средняя с учётом границы нарушителей</option><option value="sparseMean">Средняя с консервативной обработкой пропусков</option></select></label>
 <label>Подтверждения восстановления<input data-testid="t3-restartGoodTicks" type="number" min="1" max={p.horizon} step="1" value={p.restartGoodTicks} disabled={running} onChange={e=>change("restartGoodTicks",Number(e.target.value))}/></label>
 <label>Вероятность потери сообщения (0–1)<input data-testid="t3-messageLoss" type="number" min="0" max="1" step=".01" value={p.messageLoss} disabled={running} onChange={e=>change("messageLoss",Number(e.target.value))}/></label>
 <label className="t3-check"><input data-testid="t3-partitionStress" type="checkbox" checked={p.partitionStress} disabled={running} onChange={e=>change("partitionStress",e.target.checked)}/>Фрагментация сети на тактах 41–100</label>
 <label className="t3-check"><input data-testid="t3-restartUnqualified" type="checkbox" checked={p.restartUnqualified} disabled={running} onChange={e=>change("restartUnqualified",e.target.checked)}/>Повторная квалификация после ранней деградации</label>
 <label className="t3-check"><input data-testid="t3-contextUncertain" type="checkbox" checked={p.contextUncertain} disabled={running} onChange={e=>change("contextUncertain",e.target.checked)}/>Заранее объявленная неопределённость контекста (номинальный или деградированный)</label>
 <label className="t3-check"><input data-testid="t3-contextStress" type="checkbox" checked={p.contextStress} disabled={running} onChange={e=>change("contextStress",e.target.checked)}/>Общая деградация качества на тактах 41–100</label></div>
 {p.contextStatistic==="sparseMean"?<div className="t3-notice">При неполной связи верхнее дополнение используется только в детекторе, нижняя медиана — только для допуска. Требуется фиксированное различное происхождение групп и обоснованный контекст.</div>:null}
 {p.contextStatistic==="boundedMean"?<div className="t3-notice">Средняя требует полный фиксированный состав различных групп наблюдателей, контекстный детектор и обоснованную нижнюю границу. Пропуски не дают права на допуск.</div>:null}
 {p.actualFaults>p.badBound?<div className="t3-notice">Проектная граница ниже фактического числа нарушителей: стресс-режим, гарантия полного усечения не применяется.</div>:null}
 <div className="t3-actions"><button type="button" className="primary-small" disabled={running} onClick={start}>Запустить T3</button><button type="button" disabled={!running} onClick={stop}>Остановить T3</button><button type="button" disabled={!result||running} onClick={exportJSON}>Экспорт JSON</button><span role="status">{running?"Выполняется":result?"Расчёт завершён":"Готов к запуску"}</span></div>
 {error?<div role="alert" className="error-banner">{error}</div>:null}
 {result?<><h2>Показатели полного горизонта</h2><div className="t3-table"><table><thead><tr><th>Метод</th><th>Доступность</th><th>Правильные решения</th><th>RMSE (принятые)</th><th>Обнаружение</th><th>Ложный карантин</th></tr></thead><tbody>{result.rows.map(r=><tr key={r.method}><th>{({proposed_robust:"M4",m5_full:"M5, полное усечение",m5_partial:"M5, частичное усечение"})[r.method]}</th><td>{pct(r.decision_coverage)}</td><td>{pct(r.probability_correct)}</td><td>{num(r.rmse_to_truth)}</td><td>{pct(r.detection_rate)}</td><td>{r.false_honest_count}</td></tr>)}</tbody></table></div>
 <p>M5 с частичным усечением — исследовательский контроль, не обладает гарантией полного усечения. Пропущенные решения не заменяются нулём.</p><h2>Траектория коллективного решения</h2><div className="t3-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={result.trajectory}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="step"/><YAxis domain={["auto","auto"]}/><Tooltip/><Legend/><Line type="linear" dataKey="truth" name="Эталон" stroke="#64748b" dot={false} isAnimationActive={false}/><Line type="linear" dataKey="m5_full" name="M5, полное усечение" stroke="#2563eb" dot={false} connectNulls={false} isAnimationActive={false}/><Line type="linear" dataKey="proposed_robust" name="M4" stroke="#b45309" dot={false} connectNulls={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
 <h2>Состояние допуска агентов</h2><div className="t3-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={result.trajectory}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="step"/><YAxis allowDecimals={false}/><Tooltip/><Legend/><Line dataKey="honest_admitted" name="Штатные, допущены" stroke="#2563eb" dot={false} isAnimationActive={false}/><Line dataKey="byzantine_admitted" name="Нарушители, допущены" stroke="#b45309" dot={false} isAnimationActive={false}/><Line dataKey="honest_quarantined" name="Штатные, карантин" stroke="#64748b" dot={false} isAnimationActive={false}/><Line dataKey="byzantine_quarantined" name="Нарушители, карантин" stroke="#b91c1c" dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
 <details><summary>Паспорт эксперимента</summary><pre>{JSON.stringify(result.passport,null,2)}</pre></details></>:null}</main>;
}

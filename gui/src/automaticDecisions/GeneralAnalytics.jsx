import {METHOD_COLORS,decisionMatrix} from "./presentationCatalog.js";
import {DecisionView} from "./A1DecisionView.jsx";
import {MatchedEffects,ScenarioEffectsPanel} from "./A1EffectPanels.jsx";
import {MarginValue} from "./A1AdmissionAnalytics.jsx";
import {coverageEvidence} from "./a1Correctness.js";
import {matchedPair,orderedInterval} from "./a1Correctness.js";
import React from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {methodShortLabel} from "./generalResults.js";
import {FRACTION_METRICS,methodDistributions,pointDistributions,scopedRows,decisionBreakdown,lossBreakdown,paretoRows} from "./generalAnalytics.js";
import "./generalAnalytics.css";
import {COMPARISON_METRICS} from "./e2HelpCatalog.js";
const f=(v,d=4)=>Number.isFinite(v)?v.toLocaleString("ru-RU",{maximumFractionDigits:d}):"—";
const pct=v=>Number.isFinite(v)?f(v*100,3)+"%":"—";
const display=(v,metric)=>FRACTION_METRICS.has(metric)?pct(v):f(v);
const colors=METHOD_COLORS;
const empty=<p className="r27-note">Нет сопоставимых данных в выбранном контексте.</p>;
export function KpiDetails({items}){
 return <details className="e2a-details"><summary>Дополнительные показатели эффективности, безопасности и доказательности</summary><dl className="e2a-metrics">{items.map(([label,value,note,k])=><div key={label}><dt>{label}</dt><dd>{k==="pp"?(Number.isFinite(value)?f(value*100)+" п.п.":"—"):display(value,k)}</dd><small>{note}</small></div>)}</dl></details>;
}
export function Legend({parts}){return <div className="e2a-legend">{parts.map(p=><span key={p.key||p.label}><i style={{background:p.color}}/>{p.label}</span>)}</div>;}
function Stacks({rows,config,cost,loss=false}){
 const data=rows.map(r=>({r,parts:loss?lossBreakdown(r,config,cost):decisionBreakdown(r)})).filter(x=>x.parts);
 const max=loss?Math.max(...data.map(x=>x.r.loss),1e-12):1;
 return data.length?<><div className="e2a-stack-list">{data.map(({r,parts})=><div className="e2a-stack-row" key={r.method}><strong>{methodShortLabel(r.method)}</strong><div className="e2a-stack-track">{parts.map(p=><span key={p.key} style={{width:100*p.value/max+"%",background:p.color}} title={p.label+": "+(loss?f(p.value):pct(p.value))}/>)}</div><span>{loss?f(r.loss):pct(r.coverage)+" авто"}</span></div>)}</div><Legend parts={data[0].parts}/><details className="e2a-details"><summary>Точные значения</summary><div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Метод</th>{data[0].parts.map(p=><th key={p.key}>{p.label}</th>)}</tr></thead><tbody>{data.map(({r,parts})=><tr key={r.method}><th>{methodShortLabel(r.method)}</th>{parts.map(p=><td key={p.key}>{loss?f(p.value):pct(p.value)}</td>)}</tr>)}</tbody></table></div></details></>:empty;
}
export function Forest({rows,alpha}){
 const data=rows.filter(r=>Number.isFinite(r.difference));
 if(!data.length)return empty;
 const range=Math.max(1e-9,...data.flatMap(r=>[Math.abs(r.difference),Number.isFinite(r.lower)?Math.abs(r.lower):0,Number.isFinite(r.upper)?Math.abs(r.upper):0]))*1.12,x=v=>320+v/range*220,h=64+data.length*28;
 return <><svg className="e2a-chart" viewBox={"0 0 640 "+h} role="img" aria-label="Интервальный график парных разностей потерь"><text x="90" y="16">В пользу альтернативы</text><text x="390" y="16">В пользу M6</text><line x1="320" x2="320" y1="25" y2={h-28} stroke="#8795a7" strokeDasharray="4 3"/>{data.map((r,i)=>{const y=35+i*28,has=orderedInterval(r.lower,r.upper),color=has&&r.lower>0?"#159477":has&&r.upper<0?"#4979b8":"#8795a7";return <g key={r.scenario+":"+r.baseline}><text x="4" y={y+4}>S{r.scenario} / M{r.baseline}</text>{has?<><line x1={x(r.lower)} x2={x(r.upper)} y1={y} y2={y} stroke={color} strokeWidth="2"/>{[r.lower,r.upper].map((v,j)=><line key={j} x1={x(v)} x2={x(v)} y1={y-4} y2={y+4} stroke={color}/>)}</>:null}<circle cx={x(r.difference)} cy={y} r="4" fill={has?color:"none"} stroke={color}/><text x="635" y={y+4} textAnchor="end">{f(r.difference,5)}</text><title>{f(r.difference,8)}; ДИ [{f(r.lower,8)}; {f(r.upper,8)}]; n={r.reps}; max |Δγ|={f(r.maxCoverageGap,10)}</title></g>})}{[-range,0,range].map(v=><text key={v} x={x(v)} y={h-8} textAnchor="middle">{f(v,5)}</text>)}</svg><p className="r27-note">R(альтернатива) − R(M6). Семейный уровень {pct(1-alpha)}, поправка Бонферрони исходной серии; пустой маркер — ДИ не вычислен. Фильтрация сценария не меняет семейство контрастов. Только идентичные повторности и совпадающая автоматизация (допуск 1e-8).</p></>;
}
function BoxPlot({rows,metric,alpha}){
 const data=methodDistributions(rows,metric,alpha);
 if(!data.length)return empty;
 const min=Math.min(...data.map(r=>r.min)),max=Math.max(...data.map(r=>r.max)),span=Math.max(1e-9,max-min),x=v=>95+(v-min)/span*415,h=50+data.length*30;
 return <><svg className="e2a-chart" viewBox={"0 0 640 "+h} role="img" aria-label="Распределение по калибровкам">{data.map((r,i)=>{const y=20+i*30,c=colors[r.method]||"#4979b8";return <g key={r.method}><text x="5" y={y+4}>{methodShortLabel(r.method)}</text><line x1={x(r.min)} x2={x(r.max)} y1={y} y2={y} stroke={c}/><rect x={x(r.q1)} y={y-8} width={Math.max(0,x(r.q3)-x(r.q1))} height="16" stroke={c} fill={c} fillOpacity=".18"/><line x1={x(r.median)} x2={x(r.median)} y1={y-9} y2={y+9} stroke={c} strokeWidth="2"/><circle cx={x(r.mean)} cy={y} r="3" fill={c}/><text x="635" y={y+4} textAnchor="end">n={r.n}</text><title>min {display(r.min,metric)}; Q1 {display(r.q1,metric)}; median {display(r.median,metric)}; Q3 {display(r.q3,metric)}; max {display(r.max,metric)}</title></g>})}<text x="95" y={h-5}>{display(min,metric)}</text><text x="510" y={h-5} textAnchor="end">{display(max,metric)}</text></svg><p className="r27-note">Коробка Q1–Q3, черта — медиана, точка — среднее, усы — min/max. Для условных ошибок показано распределение определённых отношений отдельных калибровок, не объединённая оценка.</p></>;
}
function Intervals({rows,axis,metric,alpha,complete=true}){
 const data=pointDistributions(rows,axis,metric,alpha).map(r=>complete?r:{...r,lower:null,upper:null});
 if(!data.length)return empty;
 const points=[...new Set(data.map(r=>r.point))],methods=[...new Set(data.map(r=>r.method))],lo=Math.min(...data.map(r=>r.lower??r.mean)),hi=Math.max(...data.map(r=>r.upper??r.mean)),span=Math.max(1e-9,hi-lo),ys=v=>190-(v-lo)/span*155,xs=p=>68+(points.length===1?.5:(p-points[0])/(points.at(-1)-points[0]))*510;
 return <><svg viewBox="0 0 640 230" className="e2a-chart" role="img" aria-label={complete?"Средние и точечные доверительные интервалы":"Предварительные средние без доверительных интервалов"}><line x1="60" x2="600" y1="190" y2="190" stroke="#8795a7"/>{[lo,(lo+hi)/2,hi].map((v,i)=><g key={i}><line x1="60" x2="600" y1={ys(v)} y2={ys(v)} stroke="#8795a7" strokeOpacity=".2"/><text x="55" y={ys(v)+4} textAnchor="end">{display(v,metric)}</text></g>)}{points.map((p,i)=><text key={p} x={xs(p)} y={213+i%2*12} textAnchor="middle">{f(p,3)}</text>)}{methods.map(m=>{const a=data.filter(r=>r.method===m),c=colors[m];return <g key={m}><polyline points={a.map(r=>xs(r.point)+","+ys(r.mean)).join(" ")} stroke={c} strokeWidth="1.5" fill="none"/>{a.map(r=><g key={r.point}>{r.lower!==null?<line x1={xs(r.point)} x2={xs(r.point)} y1={ys(r.lower)} y2={ys(r.upper)} stroke={c} strokeWidth="2"/>:null}<circle cx={xs(r.point)} cy={ys(r.mean)} r="3" fill={c}/><title>M{m}; n={r.n}; среднее {display(r.mean,metric)}; ДИ [{display(r.lower,metric)}; {display(r.upper,metric)}]</title></g>)}</g>})}</svg><Legend parts={methods.map(m=>({label:"M"+m,color:colors[m]}))}/><p className="r27-note">{complete?<>Точечные приближённые ДИ среднего Стьюдента ({pct(1-alpha)}), без поправки на множественность и без интерпретации как гарантии политики. При n=1 только среднее; границы ДИ не обрезаются до [0,1].</>:"Показаны предварительные средние по завершённым единицам; ДИ доступны после полного расчёта плана."}</p></>;
}
// Keep the target and every method (including the oracle) inside the same linear scale.
function coverageAxis(points,target){
 const values=points.map(r=>r.coverage);
 if(Number.isFinite(target))values.push(target);
 const min=Math.min(...values),max=Math.max(...values);
 const pad=Math.max((max-min)*.08,min===max ? .025 : .00005);
 const left=Math.max(0,min-pad),right=Math.min(1,max+pad);
 const rough=(right-left)/6,unit=10**Math.floor(Math.log10(rough));
 const step=([1,2,2.5,5].find(n=>n*unit>=rough)??10)*unit;
 const lo=Math.max(0,Math.floor(left/step)*step),hi=Math.min(1,Math.ceil(right/step)*step);
 const count=Math.round((hi-lo)/step);
 return {x:v=>67+(v-lo)/(hi-lo)*525,ticks:Array.from({length:count+1},(_,i)=>lo+i*step)};
}
// Reserve space for annotations without moving coincident observations.
function methodLabels(points,x,y){
 const markers=points.map(r=>({px:x(r.coverage),py:y(r.loss)}));
 const placed=[];
 for(const {px,py} of markers){
  const slots=[];
  for(const dy of [0,-19,19,-38,38,-57,57,-76,76]){
   for(const dx of [21,-21,50,-50]){
    const cx=px+dx,cy=py+dy;
    if(cx<82||cx>616||cy<34||cy>200)continue;
    if(markers.some(m=>Math.abs(m.px-cx)<20&&Math.abs(m.py-cy)<13))continue;
    if(placed.some(m=>Math.abs(m.cx-cx)<30&&Math.abs(m.cy-cy)<18))continue;
    slots.push({cx,cy,distance:Math.hypot(dx,dy)});
   }
  }
  placed.push(slots.sort((a,b)=>a.distance-b.distance)[0]??{cx:px+20,cy:py-12});
 }
 return placed;
}
function Pareto({raw,rows,target,complete}){
 const {points,comparable}=paretoRows(raw,rows,target,complete);
 if(!points.length)return empty;
 const {x,ticks}=coverageAxis(points,target);
 const min=Math.min(...points.map(r=>r.loss)),max=Math.max(...points.map(r=>r.loss)),pad=Math.max(1e-6,(max-min)*.12),lo=Math.max(0,min-pad),hi=max+pad,y=v=>205-(v-lo)/(hi-lo)*175,front=points.filter(r=>r.frontier).sort((a,b)=>a.coverage-b.coverage||a.loss-b.loss);
 const labels=methodLabels(points,x,y);
 return <><div className="e2a-pareto-scroll"><svg className="e2a-chart e2a-pareto" viewBox="0 0 640 260" role="img" aria-label="Автоматизация и потери, фронт Парето">
  <line x1="67" x2="592" y1="205" y2="205" stroke="#8795a7"/>
  {ticks.map(v=><g key={v}><line x1={x(v)} x2={x(v)} y1="30" y2="205" stroke="#8795a7" strokeOpacity=".15"/><text x={x(v)} y="227" textAnchor="middle">{pct(v)}</text></g>)}
  {[lo,(lo+hi)/2,hi].map(v=><text key={v} x="61" y={y(v)+4} textAnchor="end">{f(v,3)}</text>)}
  {Number.isFinite(target)&&<><line x1={x(target)} x2={x(target)} y1="30" y2="205" stroke="#7955a8" strokeDasharray="4 3"/><text x={x(target)} y="17" textAnchor="middle">Цель γ {pct(target)}</text></>}
  {points.map((r,i)=>{
   const px=x(r.coverage),py=y(r.loss),{cx,cy,distance}=labels[i];
   return <g key={r.method}>
    {distance>21&&<line x1={px} y1={py} x2={cx+Math.sign(px-cx)*13} y2={cy} stroke={colors[r.method]} strokeOpacity=".65"/>}
    {r.oracle?<rect x={px-4} y={py-4} width="8" height="8" stroke={colors[r.method]} fill="none"/>:<circle cx={px} cy={py} r={r.frontier?5:3.5} fill={colors[r.method]}/>}
    <text x={cx} y={cy+4} textAnchor="middle">M{r.method}</text>
    <title>M{r.method}: γ {pct(r.coverage)}; R {f(r.loss)}; {r.oracle?"идеализированный эталон":!comparable?"фронт не определён":r.frontier?"недоминируемый":"не на фронте"}</title>
   </g>;
  })}
  <text x="330" y="249" textAnchor="middle">Доля автоматизации</text><text transform="translate(12 118) rotate(-90)" textAnchor="middle">Потери, усл. ед.</text>
 </svg></div><p className="r27-note">{comparable?"Недоминируемые точки: "+(front.map(r=>"M"+r.method).join(", ")||"—"):!complete?"Предварительные точки; итоговый фронт до завершения плана не определяется.":"Фронт не строится: наборы калибровок несопоставимы."} M10 исключён из фронта. Показаны дискретные точки, промежуточные решения не предполагаются. Цель относится к фактической автоматизации; диаграмма не подтверждает безопасность или сертифицируемость.</p></>;
}
function Bounds({active,config}){
 const c=active.certificate,k=active.kpi;if(!c||!k)return empty;
 const prefix=c.status!=="conditional_on_calibration_event"||c.calibrationIncluded!==c.count?"Номинальная ":active.rep===null?"Средняя условная ":"Условная ";
 const data=[["Фактическая автоматизация",k.coverage,"#4979b8"],["Номинальная автоматизация",c.nominal,"#8795a7"],[prefix+"исходная нижняя граница",c.lower,"#7955a8"],[prefix+"уточнённая нижняя граница",c.lower_tight,"#8795a7"]];
 return <><div className="e2a-stack-list">{data.map(([label,value,color])=><div className="e2a-bound" key={label}><span>{label}</span><strong>{pct(value)}</strong><div className="e2a-stack-track">{Number.isFinite(value)?<span style={{width:100*value+"%",background:color}}/>:<span className="e2-no-value" aria-label="Нет оценки"/>}<i style={{left:config.target*100+"%"}} title={"Цель "+pct(config.target)}/></div></div>)}</div><p className="r27-note">{c.status==="not_claimed"?"Стресс-сценарий: нижние границы только номинальные.":active.rep===null?"Средние условные границы не являются совместной гарантией.":c.calibrationIncluded===1?"Условный сертификат при выполнении предпосылок.":"Событие калибровки не выполнено; граница только номинальная."} Цель {pct(config.target)}. Независимая диагностика отсутствует.</p></>;
}
function DecisionMatrix({row,config,cost}){
 return <DecisionView key={row.method+":"+row.scenario+":"+row.rep} matrix={decisionMatrix(row)} config={{...config,c:cost,prior:row.threat_prior}} kind="exact" expectedLoss={row.loss} coverage={row.coverage} showLoss={false}/>;
}
export function AnalysisPanels({result,active,config,metric,complete=true}){
 const title=value=>complete?value:"Предварительно · "+value;
 const raw=scopedRows(result,active),summary=active.displayRows.filter(r=>r.scenario===active.scenario&&(!active.pointKey||r[active.pointKey]===active.point));
 const rows=summary.filter(r=>Number.isFinite(r.coverage)&&Number.isFinite(r.method));
 const sweep=active.pointKey?scopedRows(result,active,{allPoints:true}):[];
 const paired=complete&&active.rep===null&&["matched","paired"].includes(active.series)?(result.tables.paired||[]).filter(r=>r.scenario===active.scenario).flatMap(r=>{const p=matchedPair(result.raw.matched||[],r.scenario,r.baseline);return p&&p.n===r.reps?[{...r,maxCoverageGap:p.maxCoverageGap}]:[];}):[];
 return <div className="e2a-grid" data-testid="e2-analysis" data-e2-complete={String(complete)}>
 {rows.length?<><ExperimentPanel researchRole="primary" title={title("Автоматизация — потери")} subtitle="Фактический фронт Парето · выбранная серия"><Pareto raw={raw} rows={rows} target={config.target} complete={complete}/></ExperimentPanel>{active.kpi?<ExperimentPanel researchRole="support" title={title("Матрица решений 2 × 3")} subtitle="Выбранный метод и контекст"><DecisionMatrix row={active.kpi} config={config} cost={active.pointKey==="cost"?active.point:config.c}/></ExperimentPanel>:null}<ExperimentPanel title={title("Структура решений")} subtitle="Все запросы · выбранный сценарий и точка"><Stacks rows={rows} config={config}/></ExperimentPanel><ExperimentPanel title={title("Декомпозиция ожидаемых потерь")} subtitle="Условные единицы на запрос"><Stacks rows={rows} config={config} cost={active.pointKey==="cost"?active.point:config.c} loss/></ExperimentPanel><ExperimentPanel title={title("Разброс по калибровкам")} subtitle={(COMPARISON_METRICS[metric]?.label||metric)+" · выбранный сценарий"}><BoxPlot rows={raw} metric={metric} alpha={config.alpha}/></ExperimentPanel></>:null}
 {active.certificate?<ExperimentPanel researchRole="support" title={title("Автоматизация и нижние границы")} subtitle="Выбранная политика и точка"><Bounds active={active} config={config}/><p>Запас условной автоматизации: <MarginValue bound={coverageEvidence(active,{complete,integrity:true}).value} target={config.target} direction="lower" usable={complete}/>. При отсутствии применимой индивидуальной границы запас не определён.</p></ExperimentPanel>:null}
 {paired.length?<ExperimentPanel researchRole="support" title={title("Парные разности потерь")} subtitle={"S"+active.scenario+" · все повторности matched (не отдельная калибровка)"}><Forest rows={paired} alpha={config.alpha}/><MatchedEffects raw={result.raw.matched??[]} contrasts={paired} scenario={active.scenario}/></ExperimentPanel>:null}
 <ScenarioEffectsPanel result={result} active={active} complete={complete}/>
 {sweep.length?<><ExperimentPanel title={complete?"Средняя автоматизация и ДИ":"Предварительная средняя автоматизация"} subtitle="Все точки параметра, выбранный сценарий"><Intervals rows={sweep} axis={active.pointKey} metric="coverage" alpha={config.alpha} complete={complete}/></ExperimentPanel><ExperimentPanel title={complete?"Средние потери и ДИ":"Предварительные средние потери"} subtitle="Все точки параметра, выбранный сценарий"><Intervals rows={sweep} axis={active.pointKey} metric="loss" alpha={config.alpha} complete={complete}/></ExperimentPanel></>:null}
 </div>;
}

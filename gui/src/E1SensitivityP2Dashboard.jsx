import React,{useState} from "react";
import {ExperimentPanel as Panel,ExperimentKpi as Kpi} from "./ExperimentLayout.jsx";
import {ResponsiveContainer,LineChart,Line,BarChart,Bar,CartesianGrid,XAxis,YAxis,Tooltip,Legend,ReferenceLine,ErrorBar} from "recharts";
import {P2_MODES,P2_NAMES,defaultP2Protocol} from "./e1SensitivityP2.js";
import {sweepDefinitions,validateConfig} from "./trustEngine.js";
const finite=Number.isFinite,fmt=v=>finite(v)?Number(v.toPrecision(6)).toLocaleString("ru-RU",{maximumSignificantDigits:6}):"—";
const interval=(l,h)=>finite(l)&&finite(h)?fmt(l)+" … "+fmt(h):"—";
const names={n_byzantine:"Число нарушителей f",trim_each_side:"Число усечений b",isolation_threshold:"Порог изоляции",trust_window_steps:"Окно доверия",forgetting_factor:"Сохранение свидетельств",attack_intensity_multiplier:"Множитель смещения",honest_noise_sigma:"СКО шума",t2_lambda:"Память T2",t2_alpha:"Вес прямого доверия T2",rmse:"RMSE М4",coverage:"Покрытие М4",fpr:"FPR",recall:"Полнота",gain:"RMSE М3 − М4",response:"Выбранный отклик",weight_without_trim:"Вес без усечения",weight_with_trim:"Вес с усечением",trim_without_weight:"Усечение без веса",trim_with_weight:"Усечение с весом",interaction:"Взаимодействие",total:"М1 − М4"};
const name=id=>names[id]||id;
const colors=["#2672ff","#079b91","#d18a31","#123a63","#a05f94","#bf6040"];
const download=(file,value)=>{const u=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json;charset=utf-8"}));const a=document.createElement("a");a.href=u;a.download=file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);};
export function SensitivityModeOptions(){return <><option value="one_factor">Однофакторный анализ</option><option value="factorial">Многофакторный план</option><option value="ablation">Абляция on–off / изоляция</option>{P2_MODES.map(m=><option key={m} value={m}>{P2_NAMES[m]}</option>)}</>;}
const noteStyle={fontSize:12,fill:"#34465a"};
function GridMap({p,metric,selected,setSelected}){
 const axes=p.protocol.factors.map(f=>f.id),levels=p.protocol.levels;
 if(!levels)return null;
 const [xs,ys]=levels,W=880,H=Math.max(300,100+ys.length*42),L=100,T=25,R=30,B=65,dx=(W-L-R)/xs.length,dy=(H-T-B)/ys.length;
 const vals=p.grid.map(x=>x.stats[metric]?.mean).filter(finite),lo=vals.length?Math.min(...vals):0,hi=vals.length?Math.max(...vals):1;
 const color=v=>!finite(v)?"#e9edf1":metric==="gain"?(v<0?"#e7b5a3":v>0?"#9acdc4":"#f4f6f7"):`rgba(38,114,255,${hi===lo?.25:.12+.7*(v-lo)/(hi-lo)})`;
 return <svg className="e1s-svg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Дискретная поверхность отклика">
 {xs.map((x,i)=><text key={i} x={L+dx*(i+.5)} y={H-B+18} textAnchor="middle" {...noteStyle}>{fmt(x)}</text>)}
 {ys.map((y,i)=><text key={i} x={L-8} y={T+dy*(ys.length-i-.5)+4} textAnchor="end" {...noteStyle}>{fmt(y)}</text>)}
 {p.grid.map(row=>{const x=L+xs.indexOf(row.values[axes[0]])*dx,y=T+(ys.length-1-ys.indexOf(row.values[axes[1]]))*dy,v=row.stats[metric]?.mean;return <g key={row.index} data-p2-grid-cell={row.index} role="button" tabIndex={0} aria-label={"Точка "+(row.index+1)+": "+fmt(v)} onClick={()=>setSelected(row.index)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelected(row.index);}}}>
 <title>{JSON.stringify(row.values)+"; "+name(metric)+": "+fmt(v)+"; ДИ "+interval(row.stats[metric]?.low,row.stats[metric]?.high)+"; R="+row.completed+"; "+(row.feasible===true?"наблюдаемая допустимость":row.feasible===false?"не соответствует":"не определено")}</title>
 <rect x={x+1} y={y+1} width={dx-3} height={dy-3} rx="3" fill={color(v)} stroke={row.index===selected?"#172c40":p.pareto.includes(row.index)?"#079b91":"#dce4ed"} strokeWidth={row.index===selected||p.pareto.includes(row.index)?3:1}/>
 <text x={x+dx/2} y={y+dy/2+4} textAnchor="middle" fontSize={xs.length>9?9:12} fill="#172c40">{fmt(v)}</text></g>})}
 <text x={(L+W-R)/2} y={H-8} textAnchor="middle" {...noteStyle}>{name(axes[0])}</text><text x="15" y={H/2} transform={`rotate(-90 15 ${H/2})`} textAnchor="middle" {...noteStyle}>{name(axes[1])}</text>
 </svg>;
}
function Curve({rows,x,y,title,step=false}){
 if(!rows.length)return <p className="r27-note">Нет определённых наблюдений.</p>;
 return <ResponsiveContainer width="100%" height={280}><LineChart data={rows} margin={{top:12,right:18,left:8,bottom:12}}><CartesianGrid strokeDasharray="3 3"/><XAxis type="number" dataKey={x} domain={["dataMin","dataMax"]}/><YAxis domain={[0,1]} tickFormatter={v=>fmt(v)}/><Tooltip formatter={v=>fmt(v)}/><Line name={title} type={step?"stepAfter":"linear"} dataKey={y} stroke="#123a63" dot={false} connectNulls={false} isAnimationActive={false}/></LineChart></ResponsiveContainer>;
}
const statRow=(k,v)=><tr key={k}><td>{name(k)}</td><td>{fmt(v.mean)}</td><td>{interval(v.low,v.high)}</td><td>{v.n}</td></tr>;
export default function E1SensitivityP2Dashboard({data,mode,setMode,onRun,running,config,options,setOptions}){
 const [point,setPoint]=useState(0),[metric,setMetric]=useState("response");
 const raw=options.p2Texts?.[mode]??JSON.stringify(defaultP2Protocol(config,mode),null,2);
 const p=data?.mode===mode?data.p2:null,selected=p?.grid.find(x=>x.index===point)||p?.grid[0],g=p?.global;
 let definitions={};try{definitions=sweepDefinitions(validateConfig(config));}catch{}
 const update=value=>setOptions(prev=>({...prev,p2Texts:{...prev.p2Texts,[mode]:value}}));
 const indices=(g?.indices||[]).map(x=>({...x,label:name(x.factor),firstError:finite(x.first)&&finite(g.intervals?.find(v=>v.factor===x.factor)?.first_low)?[Math.max(0,x.first-g.intervals.find(v=>v.factor===x.factor).first_low),Math.max(0,g.intervals.find(v=>v.factor===x.factor).first_high-x.first)]:null,totalError:finite(x.total)&&finite(g.intervals?.find(v=>v.factor===x.factor)?.total_low)?[Math.max(0,x.total-g.intervals.find(v=>v.factor===x.factor).total_low),Math.max(0,g.intervals.find(v=>v.factor===x.factor).total_high-x.total)]:null}));
 const convergence=(g?.convergence||[]).map(x=>({blocks:x.blocks,...Object.fromEntries(x.indices.map(r=>[r.factor,g.kind==="morris"?r.mu_star:r.total]))}));
 return <div className="tab-stack e1s-dashboard" data-testid="e1-sensitivity-p2">
 <div className="tab-action sensitivity-action"><div><h2>Расширение и научная приёмка E1</h2><p>Многоточечные планы, глобальная чувствительность и независимая контрольная серия.</p></div><div className="action-controls"><select aria-label="Режим чувствительности" value={mode} onChange={e=>setMode(e.target.value)}><SensitivityModeOptions/></select><button type="button" className="secondary-button" disabled={running} onClick={()=>onRun(mode)}>Выполнить</button></div></div>
 <Panel title="Протокол P2" subtitle="Задайте диапазоны, число независимых повторов и критерии до запуска. Значения по умолчанию иллюстративные, не нормативные.">
 <label>Протокол (JSON)<textarea aria-label="Протокол P2 JSON" rows={17} value={raw} disabled={running} onChange={e=>update(e.target.value)}/></label>
 <button type="button" disabled={running} onClick={()=>update(JSON.stringify(defaultP2Protocol(config,mode),null,2))}>Восстановить протокол</button>
 <details><summary>Допустимые факторы и ограничения</summary><p>Два фактора для сетки; 2–6 для Морриса и Соболя. Для Соболя repeats — чётное, независимые половины. blocks — 4…512; repeats — 2…100; уровней сетки 3…15. Для контрольной серии candidates — фиксированные точки, discoverySeed — поисковый seed, отличный от текущего seed.</p><div className="table-wrap e1s-table"><table><thead><tr><th>id</th><th>Минимум</th><th>Максимум</th><th>Тип</th></tr></thead><tbody>{Object.entries(definitions).map(([k,v])=><tr key={k}><td>{k}</td><td>{fmt(v.lo)}</td><td>{fmt(v.hi)}</td><td>{v.integer?"Целый":"Вещественный"}</td></tr>)}</tbody></table></div><p>scope: идентификатор М1–М4, shared_controller или m3_minus_m4. metric: probability_correct, decision_coverage, rmse_to_truth, mae_to_truth, attack_rmse; для контроллера detection_rate, false_honest_rate, trust_separation.</p></details>
 </Panel>
 {!p?<p className="empty">Запустите эксперимент P2.</p>:<>
 {data.partial?<div className="partial-banner">Частичная серия: выводы и контрольная приёмка не подтверждены.</div>:null}
 <Panel title="Научные результаты P2" subtitle={"Сценарий "+data.scenario+"; модель "+data.configuration.trust_model+"; "+p.protocol.scope+" / "+p.protocol.metric}>
 <div className="kpi-grid four"><Kpi label="Прогоны" value={data.completed_tasks+" / "+data.requested_tasks} note="Фактически выполнено"/>
 <Kpi label="Точки плана" value={p.grid.length} note="Запланированные сочетания"/>
 <Kpi label={g?"Полные блоки":"Наблюдаемо допустимые точки"} value={g?g.completedBlocks+" / "+g.plannedBlocks:p.grid.filter(x=>x.feasible===true).length} note="Не доказательство универсальной допустимости"/>
 <Kpi label={mode==="confirm_p2"?"Контрольная приёмка":"Парето (по сетке)"} value={mode==="confirm_p2"?p.acceptance.confirmed.length:p.pareto.length} note={mode==="confirm_p2"?"Односторонние одновременные границы":"Только исследованные точки"}/>
 </div><button type="button" onClick={()=>download("e1-sensitivity-p2-full.json",data)}>Экспорт полного P2 JSON</button>
 <button type="button" onClick={()=>download("e1-sensitivity-p2-selected.json",{schema:p.schema,configuration:data.configuration,scenario:data.scenario,protocol:p.protocol,partial:data.partial,point:selected,global:g,acceptance:p.acceptance,pareto:p.pareto})}>Экспорт аналитики P2 JSON</button>
 </Panel>
 {mode==="grid_p2"?<Panel title="Дискретная поверхность отклика" subtitle="Только рассчитанные узлы. Цвет не обозначает доказанную область робастности. Зелёная рамка — наблюдаемо допустимая Парето-точка.">
 <select aria-label="Отклик поверхности P2" value={metric} onChange={e=>setMetric(e.target.value)}>{["response","rmse","gain","coverage","fpr","recall"].map(k=><option key={k} value={k}>{name(k)}</option>)}</select>
 <GridMap p={p} metric={metric} selected={selected?.index} setSelected={setPoint}/>
 </Panel>:null}
 {g?<><Panel title={g.kind==="morris"?"Элементарные эффекты Морриса":"Индексы Соболя условного среднего"} subtitle={g.kind==="morris"?"μ*, σ и подписанный μ; шум конечного числа повторов входит в вариацию.":"S₁ и Sₜ; независимые половины повторов; оценки не обрезаются до [0,1]."}>
 <ResponsiveContainer width="100%" height={340}><BarChart data={indices} margin={{top:12,right:18,left:5,bottom:45}}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="label" angle={-15} textAnchor="end" interval={0}/><YAxis/><ReferenceLine y={0} stroke="#68798b"/><Tooltip formatter={v=>fmt(v)}/><Legend/>{g.kind==="morris"?<><Bar dataKey="mu_star" name="μ*" fill={colors[0]}/><Bar dataKey="sigma" name="σ" fill={colors[1]}/><Bar dataKey="mu" name="μ" fill={colors[2]}/></>:<><Bar dataKey="first" name="S₁" fill={colors[0]}/><Bar dataKey="total" name="Sₜ" fill={colors[1]}/></>}</BarChart></ResponsiveContainer>
 {g.kind==="sobol"?<p className="r27-note">Дисперсия условного среднего: {fmt(g.variance)}; средняя оценка шумовой дисперсии полусреднего: {fmt(g.noiseOfHalfMean)}. При неположительной оценке дисперсии индексы не определены.</p>:null}
 <details><summary>Численные индексы и интервалы</summary><div className="table-wrap e1s-table"><table><thead><tr><th>Фактор</th>{g.kind==="morris"?<><th>μ</th><th>μ*</th><th>σ</th><th>ДИ μ*</th></>:<><th>S₁</th><th>ДИ S₁</th><th>Sₜ</th><th>ДИ Sₜ</th><th>Валидные bootstrap</th></>}</tr></thead><tbody>{indices.map(x=>{const it=g.intervals?.find(v=>v.factor===x.factor);return <tr key={x.factor}><td>{name(x.factor)}</td>{g.kind==="morris"?<><td>{fmt(x.mu)}</td><td>{fmt(x.mu_star)}</td><td>{fmt(x.sigma)}</td><td>{interval(x.mu_star_interval?.low,x.mu_star_interval?.high)}</td></>:<><td>{fmt(x.first)}</td><td>{interval(it?.first_low,it?.first_high)}</td><td>{fmt(x.total)}</td><td>{interval(it?.total_low,it?.total_high)}</td><td>{it?.valid??0}</td></>}</tr>})}</tbody></table></div></details><p className="r27-note">{g.limitation}</p></Panel>
 <Panel title="Сходимость глобальных оценок" subtitle="Префиксы одного плана, не независимые проверки; визуальная диагностика, не автоматический критерий сходимости."><ResponsiveContainer width="100%" height={300}><LineChart data={convergence}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="blocks" type="number"/><YAxis/><Tooltip formatter={v=>fmt(v)}/><Legend/>{p.protocol.factors.map((f,i)=><Line key={f.id} dataKey={f.id} name={name(f.id)} stroke={colors[i]} connectNulls={false} isAnimationActive={false}/>)}</LineChart></ResponsiveContainer></Panel></>:null}
 {selected?<><Panel title="Выбранная точка и декомпозиция" subtitle="Все эффекты оператора — парные разности условных RMSE, при общем контроллере.">
 <label>Точка<select aria-label="Точка P2" value={selected.index} onChange={e=>setPoint(Number(e.target.value))}>{p.grid.map(x=><option key={x.index} value={x.index}>{x.index+1}. {Object.entries(x.values).map(([k,v])=>name(k)+"="+fmt(v)).join("; ")}</option>)}</select></label>
 <div className="table-wrap e1s-table"><table><thead><tr><th>Показатель</th><th>Среднее</th><th>95% ДИ</th><th>Валидных R</th></tr></thead><tbody>{Object.entries(selected.stats).map(([k,v])=>statRow(k,v))}</tbody></table></div>
 <ResponsiveContainer width="100%" height={320}><BarChart layout="vertical" data={Object.entries(selected.decomposition).map(([k,v])=>({label:name(k),value:v.mean,error:finite(v.low)&&finite(v.high)?[v.mean-v.low,v.high-v.mean]:null}))}><CartesianGrid strokeDasharray="3 3"/><XAxis type="number"/><YAxis type="category" dataKey="label" width={175}/><ReferenceLine x={0} stroke="#68798b"/><Tooltip formatter={v=>fmt(v)}/><Bar dataKey="value" name="Парный контраст RMSE" fill="#079b91"><ErrorBar dataKey="error" direction="x"/></Bar></BarChart></ResponsiveContainer>
 <p className="r27-note">Положительный эффект — уменьшение RMSE. Декомпозиция относится к оператору, а не к полному причинному эффекту контроллера.</p></Panel>
 <Panel title="ROC и PR доверия" subtitle="10 интервалов оценок; низкое доверие означает нарушителя. Агент–такты зависимы, AUC и AP описательные.">
 <div className="kpi-grid four"><Kpi label="ROC-AUC" value={fmt(selected.roc.auc)} note="Трапеции по бинированным порогам"/><Kpi label="Average precision" value={fmt(selected.roc.ap)} note="Ступенчатая PR-оценка"/><Kpi label="Доля нарушителей" value={fmt(selected.roc.prevalence)} note="Среди наблюдений"/><Kpi label="Агент–такты" value={selected.roc.honest+" / "+selected.roc.bad} note="Корректные / нарушители"/></div>
 <p>ROC: FPR → TPR</p><Curve rows={selected.roc.curve} x="fpr" y="tpr" title="TPR"/>
 <p>PR: полнота → точность</p><Curve rows={selected.roc.curve} x="tpr" y="precision" title="Precision" step/>
 </Panel>
 <Panel title="Время до обнаружения с цензурированием" subtitle="Каплан–Майер от первой возможности атаки; событие — первая последующая изоляция.">
 <div className="kpi-grid four"><Kpi label="Выявлено / под риском" value={selected.survival.events+" / "+selected.survival.n} note="Идентичности"/><Kpi label="Правое цензурирование" value={selected.survival.censored} note="Не выявлены к горизонту"/><Kpi label="Медиана задержки" value={fmt(selected.survival.median)} note="Такты; — если не достигнута"/><Kpi label="Ограниченное среднее RMST" value={fmt(selected.survival.rmst)} note={"τ="+fmt(selected.survival.tau)+"; ДИ "+interval(selected.survival.rmst_low,selected.survival.rmst_high)}/></div>
 <Curve rows={selected.survival.curve} x="time" y="survival" title="S(t): ещё не выявлен" step/>
 <details><summary>Таблица рисков и событий</summary><div className="table-wrap e1s-table"><table><thead><tr><th>Задержка</th><th>Под риском</th><th>События</th><th>Цензурировано</th><th>S(t)</th></tr></thead><tbody>{selected.survival.curve.map(x=><tr key={x.time}><td>{x.time}</td><td>{x.atRisk}</td><td>{x.events}</td><td>{x.censored}</td><td>{fmt(x.survival)}</td></tr>)}</tbody></table></div></details>
 <p className="r27-note">Кривая описательная; агенты одного прогона зависимы. RMST при достаточном числе кластеров имеет bootstrap-интервал по целым прогонам, не по агентам.</p></Panel>
 <Panel title="Достаточность повторов и критерии приёмки" subtitle="Заданные пользователем критерии; поиск и контроль раздельны. Оценка числа повторов пилотная, не гарантия мощности.">
 <div className="table-wrap e1s-table"><table><thead><tr><th>Отклик</th><th>Направление</th><th>Порог</th><th>Среднее</th><th>Односторонняя граница</th><th>Оценка R</th><th>Точность достигнута</th></tr></thead><tbody>{selected.requirements.map(x=><tr key={x.metric}><td>{name(x.metric)}</td><td>{x.direction==="max"?"≤":"≥"}</td><td>{fmt(x.limit)}</td><td>{fmt(selected.stats[x.metric].mean)}</td><td>{mode==="confirm_p2"?fmt(x.bound):"—"}</td><td>{fmt(selected.precision[x.metric])}</td><td>{selected.sufficient[x.metric]===null?"Не оценено":selected.sufficient[x.metric]?"Да":"Нет"}</td></tr>)}</tbody></table></div>
 <p>Наблюдаемая допустимость: {selected.feasible===null?"не определена":selected.feasible?"да":"нет"}. Контрольная приёмка: {mode==="confirm_p2"?selected.confirmed?"пройдена внутри модели":"не подтверждена":"не выполнялась"}.</p><p className="r27-note">{p.acceptance.limitation}. {p.acceptance.freshness}.</p>
 </Panel></>:null}
 <Panel title="Полный численный архив и Парето"><details><summary>Все точки плана</summary><div className="table-wrap large"><table><thead><tr><th>Точка</th><th>Факторы</th><th>R</th><th>RMSE</th><th>Покрытие</th><th>FPR</th><th>Recall</th><th>Выигрыш</th><th>Допустимость</th><th>Парето</th></tr></thead><tbody>{p.grid.map(x=><tr key={x.index}><td>{x.index+1}</td><td>{Object.entries(x.values).map(([k,v])=>k+"="+fmt(v)).join("; ")}</td><td>{x.completed}</td>{["rmse","coverage","fpr","recall","gain"].map(k=><td key={k}>{fmt(x.stats[k].mean)}</td>)}<td>{x.feasible===null?"—":x.feasible?"Да":"Нет"}</td><td>{p.pareto.includes(x.index)?"Да":"—"}</td></tr>)}</tbody></table></div></details>
 <p className="r27-note">Границы применимости относятся к исследованным дискретным условиям, а не к непроверенным точкам. Внешняя валидность и научная новизна требуют независимых данных и проверки литературы.</p></Panel>
 </>}
 </div>;
}

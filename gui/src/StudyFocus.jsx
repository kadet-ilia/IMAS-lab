import {BlockHelp} from "./BlockHelp.jsx";
import React, {useState} from "react";
import {CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";

const number = n => Number.isFinite(n) ? n.toLocaleString("ru-RU",{maximumFractionDigits:3}) : "—";
const pct = n => Number.isFinite(n) ? number(n*100)+" %" : "—";
const colors = ["var(--wb-critical)","var(--wb-warning)","var(--wb-accent)"];
const unique = values => [...new Set(values)];

function Focus({title, subtitle, children, control}) {
  return <section className="study-focus">
    <div className="focus-heading"><h2>{title}<BlockHelp title={title}/></h2>{control}</div>
    <p>{subtitle}</p>{children}
  </section>;
}

function BarRow({label, value, max=1, display=number(value), color="var(--wb-accent)"}) {
  return <div className="focus-bar">
    <span>{label}</span>
    <div aria-hidden="true"><i style={{width:Math.min(100,100*(value||0)/(max||1))+"%",background:color}}/></div>
    <b>{display}</b>
  </div>;
}

export function DecisionFocus({active, config, result, complete, onMethod}) {
  const total=config.groups.reduce((x,y)=>x+y,0);
  if(!result) return <Focus title="E2 · Автоматические решения" subtitle="Состав информационных групп до расчёта. После запуска здесь появятся доля автоматических решений и потери.">
    {config.groups.map((n,i)=><BarRow key={i} label={"Группа "+(i+1)} value={n} max={total} display={n+" из "+total}/>)}
  </Focus>;
  const rows=active.comparison.filter(r=>r.scenario===active.scenario);
  if(!rows.length) return null;
  const max=Math.max(...rows.map(r=>r.loss).filter(Number.isFinite),0);
  return <Focus title={"E2 · Сценарий S"+active.scenario} subtitle={(complete?"":"Предварительно · ")+(active.rep===null?"Средние по калибровкам":"Калибровка "+(active.rep+1))+" · Выберите метод для просмотра его показателей"}>
    <div className="decision-head"><span>Метод</span><span>Автоматизация</span><span>Потери на запрос · до {number(max)}</span></div>
    {rows.map(r=><button type="button" className="decision-row" key={r.method} aria-pressed={r.method===active.method}
      onClick={()=>onMethod(r.method)}><b>M{r.method}</b>
      <BarRow value={r.coverage} display={pct(r.coverage)}/>
      <BarRow value={r.loss} max={max} color="var(--wb-critical)"/>
    </button>)}
  </Focus>;
}

function Setup({id,c}) {
  const plans={
    probgraph:["Доля поражённых агентов","Сравнение четырёх сценариев для 21 значения η.",
      [["Вероятность связи",pct(c.edgeProbability)],["Базовая вероятность передачи",pct(c.spread)],["Опасная доля поражённых",pct(c.criticalFraction)],["Снижение вероятности передачи","0–100 %, шаг 5 п.п."]]],
    petri:["E4 · Проверка достижимости","Поиск пути к опасной маркировке в пределах заданного горизонта.",
      [["Агентов",c.agents],["Задержка обнаружения",c.detectionDelay+" такт."],["Изоляция",+c.isolationPolicy===0?"Необязательная":"Приоритетная"],["Предел состояний",number(c.stateLimit)]]],
    cascade:["E5 · Каскадный ущерб","Восемь источников начальной компрометации. Для каждого сравниваются два режима сдерживания.",
      [["Передача без защиты",pct(c.spread)],["Передача с защитой",pct(c.spread*(1-c.defenseFactor))],["Масштаб ущерба",number(c.lossScale)],["Хвост потерь для ES95","Худшие 5 %"]]],
    misinformation:["E6 · Нарушение коллективного решения","От нуля до трёх скомпрометированных агентов. Сравнение среднего, взвешивания и усечения.",
      [["Вероятность передачи",pct(c.spread)],["Цена ошибки",number(c.costWrong)],["Цена отказа",number(c.costRefuse)],["Порог решения",number(c.threshold)]]]
  };
  const [title,subtitle,fields]=plans[id];
  return <Focus title={title} subtitle={subtitle}>
    <dl>{fields.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    <p>Параметры модели · Расчёт ещё не выполнен</p>
  </Focus>;
}

function Spread({rows,config}) {
  const [choice,choose]=useState(0);
  const scenarios=unique(rows.map(r=>r.scenario));
  const group=rows.filter(r=>r.scenario===scenarios[choice]);
  const index=group.findIndex(r=>r.belowLimit);
  const positions=index>1?[0,index-1,index]:[0,index===1?1:10,20];
  const series=group.length===21?positions.map(i=>group[i]):group;
  const points=Array.from({length:config.steps+1},(_,t)=>({tick:t,...series.map(r=>r["t"+t])}));
  return <Focus title="Доля поражённых агентов" subtitle="Линии показывают среднюю долю поражённых по тактам для трёх значений η. Коэффициент η задаёт снижение вероятности передачи нарушения по связи. В легенде указана итоговая доля поражённых.">
    <select aria-label="Сценарий распространения" value={choice} onChange={e=>choose(+e.target.value)}>
      {scenarios.map((s,i)=><option key={s} value={i}>{s}</option>)}
    </select>
    <div className="spread-chart"><ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{top:12,right:14,left:-6,bottom:0}}>
        <CartesianGrid vertical={false} stroke="var(--wb-border)"/>
        <XAxis dataKey="tick" stroke="var(--wb-secondary)" fontSize={12}/>
        <YAxis tickFormatter={pct} domain={[0,1]} stroke="var(--wb-secondary)" fontSize={12}/>
        <ReferenceLine y={config.criticalFraction} stroke="var(--wb-secondary)" strokeDasharray="5 5"/>
        <Tooltip formatter={pct} labelFormatter={v=>"Такт "+v} contentStyle={{background:"var(--wb-surface)",borderColor:"var(--wb-border)"}}/>
        {series.map((r,i)=><Line key={r.method} dataKey={String(i)} name={r.method} stroke={colors[i]} strokeWidth={2.5} dot={false} isAnimationActive={false}/>)}
      </LineChart>
    </ResponsiveContainer></div>
    <div className="spread-legend" aria-label="Легенда графика">
      {series.map((r,i)=><div key={r.method}>
        <i style={{borderColor:colors[i]}} aria-hidden="true"/>
        <span>{r.method}</span>
        <strong>{pct(r.expectedFraction)}</strong>
      </div>)}
      <div><i className="spread-threshold" aria-hidden="true"/><span>Пунктир – порог опасного состояния в отдельном прогоне</span><strong>{pct(config.criticalFraction)}</strong></div>
    </div>
  </Focus>;
}

function Markings({result}) {
  const reachable=result.verdict==="reachable";
  const peak=Math.max(...result.statesByTime);
  const exhausted=result.verdict==="unreachable_within_bound";
  return <Focus title="E4 · Поиск по маркировкам" subtitle={"Обработано маркировок по тактам · Всего "+number(result.processed)+" из "+number(result.enqueued)+" зарегистрированных"}>
    <strong style={{color:reachable?colors[0]:exhausted?colors[2]:colors[1]}}>
      {reachable?"Найден путь к опасной маркировке":exhausted?"Недостижимо на заданном горизонте":"Поиск не завершён · Недостижимость не доказана"}
    </strong>
    <div className="focus-scroll">{result.statesByTime.map((n,t)=><BarRow key={t} label={"Такт "+t} value={n} max={peak}/>)}</div>
  </Focus>;
}

function Cascade({rows}) {
  const [key,setKey]=useState("expectedDamage");
  const max=Math.max(...rows.map(r=>r[key]));
  return <Focus title="E5 · Ущерб по источникам" subtitle="Условные единицы · Общая шкала для обоих режимов"
    control={<select aria-label="Вид ущерба" value={key} onChange={e=>setKey(e.target.value)}>
      <option value="expectedDamage">Средний ущерб</option><option value="excessDamage">Каскадный ущерб</option><option value="es95">ES95</option>
    </select>}>
    <div className="focus-legend"><span style={{color:colors[0]}}>Без сдерживания</span><span style={{color:colors[2]}}>С защитой</span></div>
    {unique(rows.map(r=>r.scenario)).map(s=>{
      const pair=rows.filter(r=>r.scenario===s);
      return <div className="damage-pair" key={s}><b>{s.split(" ").at(-1)}</b>
        {pair.map((r,i)=><BarRow key={r.method} label={r.method} value={r[key]} max={max} color={colors[i*2]}/>)}</div>;
    })}
  </Focus>;
}

function Decisions({rows}) {
  const [count,setCount]=useState(2);
  return <Focus title="E6 · Исходы решений" subtitle="Доли исходов по методу · Риск учитывает цены ошибки и отказа">
    <label>Скомпрометировано агентов　<select aria-label="Число скомпрометированных" value={count} onChange={e=>setCount(+e.target.value)}>
      {unique(rows.map(r=>r.compromised)).map(n=><option key={n}>{n}</option>)}</select></label>
    {rows.filter(r=>r.compromised===count).map(r=><div className="outcome" key={r.method}>
      <div><b>{r.method}</b><span>Риск {number(r.risk)}</span></div>
      <div className="outcome-strip">{[r.correctProbability,r.abstentionProbability,r.wrongProbability].map((v,i)=><i key={i} style={{width:v*100+"%",background:colors[2-i]}}/>)}</div>
      <div className="focus-legend">{["Верно","Отказ","Ошибка"].map((name,i)=><span style={{color:colors[2-i]}} key={name}>{name} {pct([r.correctProbability,r.abstentionProbability,r.wrongProbability][i])}</span>)}</div>
    </div>)}
  </Focus>;
}

export function StudyFocus({studyId,config,result}) {
  if(!result) return <Setup id={studyId} c={config}/>;
  if(studyId==="petri") return <Markings result={result}/>;
  if(studyId==="probgraph") return <Spread rows={result.rows} config={result.config}/>;
  if(studyId==="cascade") return <Cascade rows={result.rows}/>;
  return <Decisions rows={result.rows}/>;
}

import AdaptiveP2Panel from "./DynamicsAdaptiveP2Panel.jsx";
import React from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
import {DYN_SCENARIOS} from "./dynamicsP2.js";
const fmt=v=>typeof v==="number"&&Number.isFinite(v)?v.toFixed(5):v==null?"—":String(v);
function Table({rows,keys}){return <div className="r27-table-scroll"><table className="r27-table"><thead><tr>{keys.map(([k,n])=><th key={k}>{n}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{keys.map(([k])=><td key={k}>{fmt(r[k])}</td>)}</tr>)}</tbody></table></div>;}
export default function DynamicsP2Panel({config:c,result,records,download}){
 const p=result.dynamicsP2;if(!p)return null;
 const policies=result.dynamics.verifiedPolicies??[],events=records.map(r=>({rep:r.unit.rep,shift:r.unit.shift,changes:r.changePoints.length,alarms:r.alarms.length,gates:r.gates.length,accepted:r.gates.filter(g=>g.accepted).length,decay:r.decay}));
 const gates=records.flatMap(r=>r.gates.map(g=>({rep:r.unit.rep,shift:r.unit.shift,at:g.at,attempt:g.attempt,accepted:g.accepted,...g.bound})));
 return <ExperimentPanel researchRole="table" title="P2 — синтетические сценарии и протокол гипотез" subtitle={DYN_SCENARIOS.find(x=>x[0]===c.dynScenario)?.[1]}>
 <p className="r27-note">Серия: {p.complete?"полная":"неполная"}. Проверка первичных журналов: {p.integrity?"согласованы":"не подтверждена"}. Научная и эксплуатационная приемка не заявляются. Оракульная масса нарушения — доля автоматических действий с истинным условным риском выше цены эскалации в известном синтетическом режиме, не доступный в эксплуатации показатель.</p>
 <p className="r27-note">Аудит P0: {result.dynamics.auditSchema??"архив без новой проверки"}. Не прошедшие сверку показатели не отображаются как проверенные. Сверка журнала не доказывает устойчивость всей ИМАС.</p><Table rows={policies} keys={[["policy","Политика"],["shift","Сдвиг"],["reps","Повторы"],["loss","Потери"],["coverage","Автоматизация"],["fn","FN"],["fp","FP"],["violation","Масса нарушения"]]}/>
 <h4>Парные гипотезы (односторонний знаковый тест, Holm)</h4>
 <Table rows={p.hypotheses} keys={[["shift","Сдвиг"],["policy","Политика"],["n","План"],["observed","Наблюдения"],["gain","Средний выигрыш"],["positive","Положительных"],["p","p"],["adjusted","p Holm"],["reject","H0 отвергнута"]]}/>
 <p className="r27-note">H0: P(выигрыш&gt;0)≤1/2 для фиксированной синтетической конфигурации. Нулевые эффекты считаются неуспехами. Для произвольно выбранной в интерфейсе серии анализ разведочный. Не отвергнутая H0 не означает равенство политик.</p>
 <h4>Первичная тревога и обнаружение в первом изменившемся режиме</h4><Table rows={p.detection??[]} keys={[["shift","Сдвиг"],["n","План"],["falseAlarms","Предсигналы / ложные тревоги"],["falseAlarmUpper","Верхняя граница"],["detected","Обнаружено в первом режиме"],["notDetected","Не обнаружено в первом режиме"],["delayN","N задержек"],["powerLower","Нижняя граница мощности"],["conditionalDelay","Задержка при обнаружении"]]}/><p className="r27-note">Односторонние поточечные границы Хёффдинга, уровень 0,05 отдельно для каждой оценки. Не одновременная гарантия. Пропущенные эпизоды не заменяются нулевой задержкой.</p><h4>События и контрольные блоки</h4><Table rows={events} keys={[["rep","Повтор"],["shift","Сдвиг"],["changes","Изменения"],["alarms","Сигналы"],["gates","Проверки"],["accepted","Допуски"],["decay","EW λ"]]}/>
 <Table rows={gates} keys={[["rep","Повтор"],["shift","Сдвиг"],["at","Момент"],["attempt","Попытка"],["loss","Верхняя R"],["coverage","Нижняя γ"],["fn","Верхняя FN"],["fp","Верхняя FP"],["accepted","Допуск"]]}/>
 <p className="r27-note">Допуск по четырём границам свежего блока имеет условную интерпретацию при iid; оракульное пятое ограничение не используется для допуска. Полный протокол сохраняется в исходном JSON.</p>
 <button type="button" onClick={()=>download("imas_dynamics_p2.json",JSON.stringify({config:c,protocol:p,dynamics:result.dynamics,records},null,2),"application/json")}>Экспорт протокола P2</button>
 <AdaptiveP2Panel key={JSON.stringify(c)} config={c} download={download}/>
 </ExperimentPanel>;
}

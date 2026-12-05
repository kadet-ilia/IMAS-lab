import React,{useState} from "react";
import {ExperimentPanel,ExperimentKpi} from "../ExperimentLayout.jsx";
import {ResearchDisclosure} from "./ResearchPresentation.jsx";
import {policyEvidence,policyRowKey} from "./a1Correctness.js";

const fmt=(v,prob=false)=>Number.isFinite(v)?(prob?100*v:v).toLocaleString("ru-RU",{maximumFractionDigits:5})+(prob?" %":""):"—";
const candidateCriteria={
 conditional_robust:"Поточечный робастный риск",
 bayesian_predictive:"Байесовский предиктивный риск",
 posterior_credible:"Апостериорная область",
 marginal_expected_risk:"Маргинальное ожидание автоматического вклада (CRC)",
 pac_mean_risk:"Средний автоматический вклад (PAC)",
 pac_bernstein:"Средний автоматический вклад (Бернштейн)",
 pac_combined:"Комбинированная частотная граница среднего вклада"
};
export default function A1PolicyPanel({config,rows,records,complete,integrity}){
 const [selection,setSelection]=useState("");
 const options=rows.filter(r=>r&&typeof r.policy==="string"&&Number.isSafeInteger(r.rep));
 const validKeys=new Set(options.map(policyRowKey));
 const row=options.find(r=>policyRowKey(r)===selection)??options[0];
 if(!row)return null;
 const unique=validKeys.size===options.length;
 const record=records.find(r=>r.unit?.rep===row.rep);
 const evidence=policyEvidence(row,record,complete,integrity&&unique);
 const mass=["alternatives","riskBounds"].includes(config.experiment);
 const display=evidence.status==="invalid"?{}:row;
 const usable=evidence.status==="conditional";
 const limits=mass?[]:[
  ["FN | X=1",display.fn,display.fnUpper,config.safeFN,"upper"],
  ["FP | X=0",display.fp,display.fpUpper,config.safeFP,"upper"],
  ["Автоматизация",display.coverage,display.coverageLower,config.safeCoverage,"lower"],
  ...(config.experiment==="jointSafe"?[
   ["Сквозной FN",display.endFN,display.endFNUpper,config.jcEndFN,"upper"],
   ["Сквозной FP",display.endFP,display.endFPUpper,config.jcEndFP,"upper"],
   ["Отказы",display.failed,display.failureUpper,config.jcFail,"upper"],
   ["Совокупные потери",display.total,display.totalUpper,config.jcRisk,"upper"]
  ]:[])
 ];
 const name=r=>r.policy+" · R"+(r.rep+1)+(Number.isSafeInteger(r.epoch)?" · эпоха "+(r.epoch+1):"");
 return <section data-testid="a1-policy-panel" data-status={evidence.status}>
 <ExperimentPanel researchRole="context" title="Политика и область применимости" subtitle={complete?"Завершённая серия":"Предварительная серия"}>
 <label className="field"><span>Политика, калибровка и эпоха</span><select aria-label="Политика, калибровка и эпоха A1" value={policyRowKey(row)} onChange={e=>setSelection(e.target.value)}>{options.map((r,i)=><option key={i} value={policyRowKey(r)}>{name(r)}</option>)}</select></label>
 <p data-testid="a1-policy-evidence"><strong>{evidence.label}</strong>. Отсутствие кандидата не является доказательством невозможности. Сравнение отдельных политик не устанавливает эксплуатационный допуск.</p>
 {mass?<p>Критерий политики: {candidateCriteria[row.guarantee]??"не указан"}. CRC, PAC, апостериорные и поточечные границы не взаимозаменяемы.</p>:<p>Границы относятся к указанной политике и повтору. M13 проверяет только условные ошибки; выполнение третьего ограничения проверяется отдельно. Сквозные показатели имеют смысл только в постановках, где они определены.</p>}
 </ExperimentPanel>
 <div className="kpi-grid r27-research-kpis">
 {[
 ["Автоматизация",display.coverage,true,"Все запросы"],
 ["Ожидаемые потери",display.loss,false,"Усл. ед. / запрос"],
 [mass?"Безусловная масса FN":"Пропуск при наличии угрозы",mass?display.miss:display.fn,true,mass?"P(X=1,A=a0)":"P(A=a0 | X=1)"],
 [mass?"Безусловная масса FP":"Ложное реагирование при отсутствии угрозы",mass?display.false:display.fp,true,mass?"P(X=0,A=a1)":"P(A=a1 | X=0)"],
 [mass?"Автоматический вклад в потери":"Нижняя граница автоматизации",mass?display.autoRisk:usable?display.coverageLower:null,!mass,mass?"Усл. ед. / все запросы; эскалация ноль":evidence.label],
 [mass?"Потери среди автоматических решений":"Верхняя граница потерь",mass?display.conditionalAutoRisk:usable?display.lossUpper:null,false,mass?"Усл. ед. / автоматический запрос":evidence.label]
 ].map(([label,v,prob,note])=><ExperimentKpi key={label} label={label} value={fmt(v,prob)} note={note}/>)}
 </div>
 {limits.length?<ExperimentPanel researchRole="primary" title="Проверка требований выбранной политики" subtitle="Фактические значения и условные границы не взаимозаменяемы">
 <div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Требование</th><th>Факт</th><th>Граница</th><th>Порог</th><th>Статус проверки</th></tr></thead><tbody>{limits.map(([label,actual,bound,target,direction])=>{const prob=label!=="Совокупные потери",known=usable&&Number.isFinite(bound)&&Number.isFinite(target),met=known&&(direction==="upper"?bound<=target:bound>=target);return <tr key={label}><th>{label}</th><td>{fmt(actual,prob)}</td><td>{fmt(bound,prob)}</td><td>{fmt(target,prob)}</td><td>{known?met?"Граница удовлетворяет порогу":"Граница не подтверждает порог":"Не подтверждено"}</td></tr>;})}</tbody></table></div>
 <p className="r27-note">Границы при неустановленной применимости или незавершённой серии являются только диагностическими. Отдельное выполнение порогов не устанавливает новую совместную гарантию.</p></ExperimentPanel>:null}
 <ResearchDisclosure title="Сравнительная таблица политик и повторностей"><div className="r27-table-scroll"><table className="r27-table"><thead><tr><th>Политика / повтор</th><th>Автоматизация</th><th>Потери</th><th>{mass?"Масса FN":"FN | X=1"}</th><th>{mass?"Масса FP":"FP | X=0"}</th><th>Статус</th></tr></thead><tbody>{options.map((r,i)=>{const e=policyEvidence(r,records.find(v=>v.unit?.rep===r.rep),complete,integrity&&unique);const v=e.status==="invalid"?{}:r;return <tr key={i}><th>{name(r)}</th><td>{fmt(v.coverage,true)}</td><td>{fmt(v.loss)}</td><td>{fmt(mass?v.miss:v.fn,true)}</td><td>{fmt(mass?v.false:v.fp,true)}</td><td>{e.label}</td></tr>;})}</tbody></table></div></ResearchDisclosure>
 </section>;
}

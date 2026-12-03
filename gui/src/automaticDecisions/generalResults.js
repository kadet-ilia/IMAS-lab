import {aggregate,METHODS} from "./kernel.js";
import {deriveMetrics} from "./statistics.js";

// Persistent research IDs are not ordinal display indices. Extended methods
// remain in the catalog but are never injected into the article experiment.
const definitions=[
 [3,"Независимое байесовское объединение","article"],
 [4,"Точечная групповая модель","article"],
 [6,"Структурно-вероятностная интервальная модель","article"],
 [7,"Поточечный минимакс","article"],
 [8,"Бета-биномиальная модель","article"],
 [9,"Робастная покомпонентная модель","article"],
 [10,"Эталон с известным истинным законом","oracle"],
 [11,"Параметрическая модель смеси","article"],
 [13,"Метод M13 (расширенная постановка E2)","extended"],
 [14,"Метод M14 (расширенная постановка E2)","extended"],
 [15,"Совместное управление ИМАС и СМО","extended"]
];
export const METHOD_CATALOG=Object.freeze([...METHODS,...definitions.filter(x=>x[2]==="extended").map(x=>x[0])].map((id,i)=>{
 const [,name,scope]=definitions.find(x=>x[0]===id);
 return Object.freeze({id,name,scope,ordinal:i+1});
}));
export function methodLabel(id){
 const m=METHOD_CATALOG.find(x=>x.id===id);
 return m?m.ordinal+". M"+id+" — "+m.name:"M"+id;
}
export function methodShortLabel(id){const m=METHOD_CATALOG.find(x=>x.id===id);return m?m.ordinal+". M"+id:"M"+id;}
const unique=(rows,key)=>[...new Set(rows.map(r=>r[key]).filter(Number.isFinite))].sort((a,b)=>a-b);
const select=(options,wanted,preferred)=>options.includes(wanted)?wanted:options.includes(preferred)?preferred:options[0]??null;
const match=(r,key,value)=>value==null||r[key]===value;
const SCOPED=["fixed","matched","validation","validity","cost","sensitivity"];
export function resolveGeneralContext(result,records,selection,config){
 const {series,scenario:wantedScenario,method:wantedMethod,rep:wantedRep,point:wantedPoint}=selection;
 const raw=result?.raw?.[series]||[], table=result?.tables?.[series]||[];
 const source=series==="paired"?table:raw;
 const scenarios=unique(source,"scenario"),scenario=select(scenarios,wantedScenario,config.scenario);
 const byScenario=source.filter(r=>match(r,"scenario",scenario));
 const methods=SCOPED.includes(series)?unique(byScenario,"method"):[];
 const method=select(methods,wantedMethod,6);
 const byMethod=byScenario.filter(r=>match(r,"method",method));
 const pointKey=series==="cost"?"cost":series==="sensitivity"?"n":null;
 const points=pointKey?unique(byMethod,pointKey):[];
 const point=pointKey?select(points,wantedPoint,pointKey==="cost"?config.c:config.m):null;
 const byPoint=byMethod.filter(r=>!pointKey||match(r,pointKey,point));
 const reps=unique(byPoint,"rep"),rep=reps.includes(wantedRep)?wantedRep:null;
 const selected=byPoint.filter(r=>match(r,"rep",rep));
 const kpi=SCOPED.includes(series)&&selected.length?rep===null?deriveMetrics(aggregate(selected,[])[0]):selected[0]:null;
 const displayRows=rep===null?table:raw.filter(r=>r.rep===rep);
 // Comparison matrix covers all scenarios/methods within the chosen series and repeat.
 const comparison=["fixed","matched","validation"].includes(series)?displayRows:[];
 const peer=(id)=>{
  const rows=byScenario.filter(r=>r.method===id&&match(r,"rep",rep)&&(!pointKey||match(r,pointKey,point)));
  if(!rows.length||rows.length!==selected.length||rows.some(r=>!selected.some(s=>s.rep===r.rep)))return null;
  return deriveMetrics(aggregate(rows,[])[0]);
 };
 const m3=kpi?peer(3):null,m10=kpi?peer(10):null;
 const effects=kpi?{loss_reduction_vs_m3:m3?m3.loss-kpi.loss:null,coverage_delta_vs_m3:m3?kpi.coverage-m3.coverage:null,loss_gap_vs_m10:m10?kpi.loss-m10.loss:null}:null;
 const matchingRecords=(records||[]).filter(r=>r.rows?.[series]?.some(v=>match(v,"scenario",scenario)&&match(v,"method",method)&&match(v,"rep",rep)&&(!pointKey||match(v,pointKey,point))));
 const sample=rep===null?null:matchingRecords.flatMap(r=>r.samples||[]).find(s=>s.table===series&&s.scenario===scenario&&s.method===method&&s.rep===rep&&(!pointKey||s[pointKey]===point))||null;
 // Certificates attach only to the same M6 policy, never to a different
 // escalation cost or an unrelated method/series. No field evidence is implied.
 const eligible=method===6&&["fixed","matched","validation","validity","sensitivity"].includes(series);
 const certs=eligible?matchingRecords.map(r=>r.certificateContext):[];
 let certificate=null;
 if(certs.length){
  const complete=certs.length===selected.length&&certs.every(x=>x&&Number.isFinite(x.lower_tight));
  const applicable=complete&&certs.every(x=>x.assumptionsByDesign===true&&x.certificateApplicable==="conditional_on_calibration_event");
  const mean=key=>complete&&certs.every(x=>Number.isFinite(x[key]))?certs.reduce((sum,x)=>sum+x[key],0)/certs.length:null;
  certificate={status:applicable?"conditional_on_calibration_event":"not_claimed",diagnosticStatus:"not_tested",count:certs.length,lower:mean("lower"),lower_tight:mean("lower_tight"),nominal:mean("nominal"),posterior_mass:mean("posterior_mass"),width:mean("width"),risk_violation_mass:mean("risk_violation_mass"),calibrationIncluded:complete?certs.filter(x=>x.calibration_included===1).length:null,targetCount:applicable?certs.filter(x=>x.lower_tight>=config.target).length:null,verifiedTargetCount:applicable?certs.filter(x=>x.calibration_included===1&&x.lower_tight>=config.target).length:null,alpha:config.alpha};
 }
 return {series,scenario,method,rep,point,pointKey,scenarios,methods,points,reps,kpi,certificate,sample,effects,displayRows,comparison};
}

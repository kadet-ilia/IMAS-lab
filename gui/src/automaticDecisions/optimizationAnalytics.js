// P1: read-only analytics. No selection, calibration or confidence budget changes.
import {METHOD_CATALOG,methodLabel} from "./methodCatalog.js";
export const OPT_ANALYTICS_SCHEMA="optimization-p1-1";
const finite=Number.isFinite,mean=a=>a.length&&a.every(finite)?a.reduce((s,v)=>s+v,0)/a.length:null;
const unique=a=>[...new Set(a)];
export const METRICS={upperRisk:"Верхняя граница потерь",tight:"Нижняя граница автоматизации",fnUpper:"Верхняя FN",fpUpper:"Верхняя FP",cost:"Проектные затраты",coverage:"Достигнутая автоматизация",robustRadius:"Достаточный TV-радиус",loss:"Точные синтетические потери",testLoss:"Независимый тест: потери",stressLoss:"Стресс: потери",dependence:"Остаточная CMI",dist:"Расстояние разбиений",agents:"Агенты"};
export const STATUS={feasible:"Допустим по модельным границам",not_certified:"Допустимость не подтверждена",not_evaluated:"Не рассчитано",incomplete:"Неполная серия",oracle:"Недоступный эталон",no_certified_candidate:"Нет подтверждённого кандидата",invalid_records:"Некорректные записи",exact_finite_bound_objective:"Точный минимум конечного критерия",bounded_by_exact_reference:"Сравнено с точным эталоном",best_found:"Лучшее найденное",missing:"Нет данных",certificate_admitted:"Валидационный сертификат выполнен",certificate_unattainable:"Недостижимо данной конструкцией сертификата",insufficient_calibration:"Недостаточно данных калибровки",insufficient_validation_class:"Нет наблюдений одного из классов в валидации",unmodelled_requirements:"Требуемое свойство не моделируется",no_certified_candidate_in_finite_library:"Нет подтверждённого кандидата в полной конечной библиотеке",no_certified_candidate_in_archive:"Нет подтверждённого кандидата в исследованном архиве",complete:"Серия завершена"};
export const RATE=new Set(["tight","fnUpper","fpUpper","coverage","fn","fp","testCoverage","testTight","testFN","testFP","testFNUpper","testFPUpper","robustRadius","stressCoverage","stressFN","stressFP","dist"]);
export const methodName=methodLabel;
export const candidateLabel=r=>r.partition??r.candidate??(finite(r.B)&&finite(r.n)?r.B+" × "+r.n:r.id??"—");
const byRisk=(a,b)=>a.upperRisk-b.upperRisk||a.cost-b.cost||String(a.id).localeCompare(String(b.id));
export function constraintRows(c,r){
 const q=[["risk","Потери","upperRisk",c.riskLimit,"max"],["coverage","Автоматизация","tight",c.requiredCoverage,"min"],["FN","Условная FN","fnUpper",c.optFNMax,"max"],["FP","Условная FP","fpUpper",c.optFPMax,"max"],["cost","Проектные затраты","cost",c.optCostMax,"max"]];
 return q.map(([key,label,metric,limit,direction])=>{const value=r?.[metric],margin=finite(value)&&finite(limit)?(direction==="max"?limit-value:value-limit):null;return {key,label,metric,limit,direction,value:finite(value)?value:null,margin,status:!finite(margin)?"missing":margin< -1e-12?"not_certified":"feasible"};});
}
export function eligible(r){return r?.status==="feasible"&&r.method!==10&&finite(r.upperRisk)&&finite(r.tight)&&finite(r.cost);}
export function frontier(rows){
 const a=rows.filter(eligible);
 return a.filter(r=>!a.some(q=>q!==r&&q.cost<=r.cost&&q.upperRisk<=r.upperRisk&&q.tight>=r.tight&&(q.cost<r.cost||q.upperRisk<r.upperRisk||q.tight>r.tight)));
}
// Common minimum coverage and maximum budget, NOT matched achieved coverage.
// Filtering is only on already admissible frozen candidates, no new certificate.
export function compareMethods(rows,coverage,budget,methods){
 return methods.map(method=>{
  const all=rows.filter(r=>r.method===method),pool=all.filter(r=>eligible(r)&&r.tight>=coverage&&r.cost<=budget).sort(byRisk),best=pool[0];
  return {method,label:methodName(method),status:method===10?"oracle":best?"feasible":all.length?all.every(r=>r.status==="not_evaluated")?"not_evaluated":"not_certified":"missing",id:best?.id??null,upperRisk:best?.upperRisk??null,tight:best?.tight??null,cost:best?.cost??null,robustRadius:best?.robustRadius??null,count:pool.length};
 });
}
export function requirementCurve(rows,methods,budget,minimum){
 const xs=unique([minimum,1,...rows.filter(eligible).filter(r=>r.cost<=budget&&r.tight>=minimum).map(r=>r.tight)]).sort((a,b)=>a-b);
 return xs.map(x=>({x,...Object.fromEntries(compareMethods(rows,x,budget,methods).map(r=>["m"+r.method,r.upperRisk]))}));
}
export function budgetCurve(rows,methods,coverage,maximum){
 const xs=unique([0,maximum,...rows.filter(eligible).filter(r=>r.tight>=coverage&&r.cost<=maximum).map(r=>r.cost)]).sort((a,b)=>a-b);
 return xs.map(x=>({x,...Object.fromEntries(compareMethods(rows,coverage,x,methods).map(r=>["m"+r.method,r.upperRisk]))}));
}
// Strictly matched achieved synthetic coverage at an identical physical design,
// exact calculations only. No interpolation or policy tuning on the test law.
export function matchedAchieved(rows,tolerance=1e-8){
 const groups=new Map();
 for(const r of rows.filter(eligible)){
  if(r.algorithm!=="exact"||!finite(r.coverage)||!finite(r.loss))continue;
  const k=String(r.id).split(":").slice(0,-1).join(":");
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);
 }
 const out=[];
 for(const [design,group] of groups)for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
  const a=group[i],b=group[j];if(a.method===b.method||a.cost!==b.cost||Math.abs(a.coverage-b.coverage)>tolerance)continue;
  out.push({id:a.id+"|"+b.id,design,methodA:a.method,methodB:b.method,coverageA:a.coverage,coverageB:b.coverage,cost:a.cost,lossA:a.loss,lossB:b.loss,delta:b.loss-a.loss,scope:"exact_synthetic_equal_mean_coverage_same_design"});
 }
 return out;
}
export function preferenceCells(c,rows){
 const out=[];for(let B=c.groupsMin;B<=c.groupsMax;B++)for(let n=c.agentsMin;n<=c.agentsMax;n++){
  const local=rows.filter(r=>r.B===B&&r.n===n&&r.method!==10),best=local.filter(eligible).sort(byRisk)[0];
  const full=c.optMethods.filter(m=>m!==10).every(m=>local.some(r=>r.method===m&&!["incomplete","not_evaluated","missing"].includes(r.status)));
  out.push({B,n,id:best?.id??null,method:best?.method??null,upperRisk:best?.upperRisk??null,tight:best?.tight??null,status:!local.length?"missing":!full?"incomplete":best?"feasible":"not_certified",complete:full});
 }return out;
}
export function gridCells(c,rows,method){
 const lookup=new Map(rows.filter(r=>r.method===method).map(r=>[r.B+":"+r.n,r]));
 const out=[];
 for(let B=c.groupsMin;B<=c.groupsMax;B++)for(let n=c.agentsMin;n<=c.agentsMax;n++){
  const r=lookup.get(B+":"+n);
  out.push({B,n,id:r?.id??null,status:r?.status??"missing",upperRisk:r?.upperRisk??null,tight:r?.tight??null,fnUpper:r?.fnUpper??null,fpUpper:r?.fpUpper??null,cost:r?.cost??null,robustRadius:r?.robustRadius??null,coverage:r?.coverage??null,loss:r?.loss??null,testLoss:r?.testLoss??null,stressLoss:r?.stressLoss??null,agents:r?.agents??null});
 }
 return out;
}
export function parsePartition(p){
 if(typeof p!=="string"||!p.trim())return [];
 const groups=p.split("|").map(g=>g.split(",").map(x=>Number(x.trim())));
 return groups.flat().every(x=>Number.isSafeInteger(x)&&x>0)&&unique(groups.flat()).length===groups.flat().length?groups:[];
}
export function cmiMatrix(graph,partition){
 const g=parsePartition(partition),by=new Map();g.forEach((v,i)=>v.forEach(x=>by.set(x,i)));
 if(!graph||!Number.isInteger(graph.N)||graph.N!==by.size)return [];
 const edges=new Map(graph.edges.map(e=>[(e.i+1)+":"+(e.j+1),e.cmi]));
 return Array.from({length:graph.N},(_,i)=>Array.from({length:graph.N},(_,j)=>({i:i+1,j:j+1,value:i===j?null:edges.get((Math.min(i,j)+1)+":"+(Math.max(i,j)+1))??null,between:by.get(i+1)!==by.get(j+1)})));
}
export function buildOptimizationAnalytics(c,result,records,complete=false){
 const structural=c.experiment==="structure",staticMode=["grid","heterogeneous"].includes(c.experiment),raw=result.rows??[],o=result.optimization??{};
 const rows=staticMode?raw.map(r=>({...r,label:candidateLabel(r)+" · M"+r.method})):structural?(result.aux??[]).map(r=>({...r,id:"R"+r.rep+":"+r.id,label:"Повтор "+(r.rep+1)+" · "+r.partition})):raw;
 const repeats=structural?records.map(r=>({rep:r.unit.rep,...r.optimization,searchMs:r.searchMs,gain:r.gain,benchmark:r.benchmark??null,evolution:r.evolution??null,searchComparison:r.searchComparison??[],graph:r.cmiGraph??null,summary:r.summary??[],diagnostics:r.diagnostics??[]})).sort((a,b)=>a.rep-b.rep):[];
 const methods=staticMode?METHOD_CATALOG.filter(m=>c.optMethods.includes(m.id)).map(m=>m.id):[6];
 const valid=rows.filter(eligible),costMax=rows.some(r=>finite(r.cost))?Math.max(...rows.map(r=>r.cost).filter(finite)):0;
 const best=staticMode&&o.bestId!=null?rows.find(r=>r.id===o.bestId)??null:null;
 const resultComplete=!!complete&&o.complete===true&&(structural?repeats.length===c.structReps:raw.length===records.length/c.optReps*c.optMethods.length&&raw.every(r=>r.reps===c.optReps));
 const counts=Object.fromEntries(unique(rows.map(r=>r.status)).map(k=>[k,rows.filter(r=>r.status===k).length]));
 const effects=staticMode?rows.map(r=>({id:r.id,label:r.label,method:r.method,status:r.status,mean:r.testGain??null,lo:r.testGainLow??null,hi:r.testGainHigh??null,reps:r.reps,scope:"independent_test_paired_replicate_means"})):repeats.map(r=>({id:"R"+r.rep,label:"Повтор "+(r.rep+1),mean:r.gain?.mean??null,lo:r.gain?.lo??null,hi:r.gain?.hi??null,scope:"independent_test_paired_hoeffding"}));
 const conclusions=[
  !resultComplete?"Серия не завершена или целостность плана не подтверждена; итоговая рекомендация не установлена.":staticMode?best?"Выбран "+best.label+" по критерию P0 среди подтверждённых кандидатов.":"В исследованной библиотеке подтверждённый кандидат не найден; невозможность решения не доказана.":"Выбор выполняется отдельно в каждой повторности; единого разбиения для всех калибровок не утверждается.",
  "Границы условны по заявленной модели. Нулевой разрыв конечной задачи не равен нулевому разрыву истинного риска.",
  "M10 — недоступный эталон. Синтетический тест и стресс не участвуют в выборе. Предметная и эксплуатационная безопасность не установлены."
 ];
 return {schema:OPT_ANALYTICS_SCHEMA,mode:c.experiment,structural,staticMode,rows,repeats,methods,counts,costMax,best,bestId:o.bestId??null,objective:o.objective??null,objectiveGap:o.objectiveGap??null,trueRiskGap:o.trueRiskGap??null,status:o.status??null,complete:resultComplete,fullSearch:o.fullSearch===true,baseline:o.baseline??null,validCount:valid.length,effects,conclusions,plannedRepeats:structural?c.structReps:c.optReps,selectedRepeats:repeats.filter(r=>r.bestId!=null).length,matched:staticMode?matchedAchieved(rows):[],preference:c.experiment==="grid"?preferenceCells(c,rows):[],passport:{seed:c.seed??null,alpha:c.alpha??null,units:records.map(r=>({unit:r.unit,seed:r.seed??null,testSeed:r.testSeed??null,nomSeed:r.nomSeed??null,alphaSelection:r.alphaSelection??null,alphaCal:r.alphaCal??null,alphaMC:r.alphaMC??null,alphaTest:r.alphaTest??null,split:r.split??null,ms:r.ms??null}))},operationalApproval:false};
}
export function viewRows(a,rep,method){
 return a.rows.filter(r=>(!a.structural||r.rep===rep)&&(method==="all"||String(r.method)===String(method)));
}
export function selectOptimization(a,rep,method,wanted){
 const rows=viewRows(a,rep,method),reference=a.structural?a.repeats.find(r=>r.rep===rep):null;
 const recommended=a.structural&&reference?.bestId!=null?"R"+rep+":"+reference.bestId:a.bestId;
 const selected=rows.find(r=>r.id===wanted)??rows.find(r=>r.id===recommended)??rows[0]??null;
 return {rows,selected,recommended,reference,front:rows.filter(r=>r.pareto===true&&eligible(r))};
}
// These are distinct frozen research scopes, not a pooled method ranking.
export const RELATED_EVIDENCE=[
 {id:"E2.26",title:"Экономический допуск реконфигурации",source:"E2_STRUCTURE_ECONOMICS_ACCEPTANCE.md",status:"Программная приёмка ограниченной постановки",metrics:"0 / 356 предложений в пилоте",limit:"Отсутствие допуска не доказывает невозможность выгодной реконфигурации."},
 {id:"E2.45",title:"Безопасная динамическая структура",source:"E2_SAFE_STRUCTURE_PILOT_REPORT.md",status:"Пилот; независимая приёмка открыта",metrics:"101 экономический допуск; 71 с выполненными предпосылками на всём горизонте",limit:"30 допусков вне полной области предпосылок; не универсальное преимущество."},
 {id:"E2.46",title:"Робастное получение информации",source:"E2_ROBUST_VOI_REPORT.md",status:"Частичная независимая проверка",metrics:"5120 калибровок; 2236 строгих улучшений прямоугольной оценки, 2884 равенства",limit:"Не превосходство по истинным потерям; 261 стрессовый прогон с нарушениями вне событийной области."},
 {id:"E2.47",title:"Длинногоризонтная POMDP",source:"E2_LONG_POMDP_REPORT.md",status:"Принят в конечной постановке",metrics:"Средний разрыв 0,07940129 → 0,03443088 при 100 → 800 узлах",limit:"38 из 128 конфигураций с разрывом более 0,01; время не уравнено."},
 {id:"E2.48",title:"Совместное управление ИМАС и СМО",source:"E2_ROBUST_JOINT_QUEUE_REPORT.md",status:"Принят в конечной постановке",metrics:"45 допустимо / 69 доказанно недопустимо / 14 не разрешено",limit:"До 3 заявок, H≤6, два фиксированных закона; не статический метод."}
];
export const EVIDENCE_REF="61e445a9dddd78179d4a2b1f58863de9efd4db0a";

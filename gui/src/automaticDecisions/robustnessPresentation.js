// ROB-P1: view-only projections of existing E2 evidence. No new certificates.
export const ROBUST_VIEW_SCHEMA="robustness-view-2";
const finite=Number.isFinite, mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
export const VIEW_METRICS=["loss","coverage","fn","fp","violation"];
const labels={loss:"R",coverage:"γ",fn:"FN",fp:"FP",violation:"Pviol"};
export const formatMetric=(v,k,digits=4)=>finite(v)?(k==="loss"?v:100*v).toLocaleString("ru-RU",{maximumFractionDigits:digits})+(k==="loss"?"":" %"):"—";
export const formatNumber=v=>finite(v)?v.toLocaleString("ru-RU",{maximumFractionDigits:4}):"—";
export const displayStatus=(p,field="status")=>!p||p.status==="missing"?"missing":p.status==="not_planned"?"not_planned":p.method===10||p.policyScope==="oracle_recomputed"||p.id==="M10"?"oracle_excluded":p[field]??"unknown";
export function scientificConclusion({point,criteria=[],criterionSummary,radius,statistical=false}){
 const status=displayStatus(point,statistical?"simultaneousStatus":"status"),summary=criterionSummary??{},names=a=>(a??[]).map(k=>labels[k]??k).join(", ");
 const evidenceScope=statistical?"Одновременные границы среднего по независимым калибровкам":"Наблюдаемые повторы; для MC учитываются границы оценивания";
 if(status==="oracle_excluded")return {status,evidenceScope,lines:["M10 — эталон с известным тестовым законом; эксплуатационные выводы и сертификат не формируются."],operationalApproval:false};
 if(status==="missing")return {status,evidenceScope,lines:["Для выбранной точки нет расчётных данных."],operationalApproval:false};
 const lines=[status==="admissible"?"Все требования в указанной области оценки выполнены.":status==="violated"?"Установлено нарушение как минимум одного требования в указанной области оценки.":"Выполнение всех требований не установлено."];
 const pass=criteria.filter(v=>v.status==="admissible").map(v=>v.metric),fail=criteria.filter(v=>v.status==="violated").map(v=>v.metric),unknown=criteria.filter(v=>!["admissible","violated"].includes(v.status)).map(v=>v.metric);
 if(pass.length)lines.push("Выполнены: "+names(pass)+".");
 if(fail.length)lines.push("Нарушены: "+names(fail)+".");
 if(unknown.length)lines.push("Не установлены: "+names(unknown)+".");
 if(finite(summary.minSlack)&&summary.limiting?.length)lines.push("Минимальный нормированный запас "+formatNumber(summary.minSlack)+"; ограничивает "+names(summary.limiting)+".");
 if(point.complete!==true)lines.push("Серия неполная; положительная совокупная гарантия не выводится.");
 const scope=point.certificateScope;
 if(scope==="conditional_pointwise")lines.push("Условная поточечная применимость при исходных предпосылках; не гарантия всех пяти критериев.");
 else if(scope==="synthetic_membership_only")lines.push("Установлено лишь синтетическое членство в области неопределённости.");
 else lines.push("Применимость условной гарантии: "+({not_applicable:"не применима",not_claimed:"не заявлена",unknown:"не установлена"}[scope]??"не установлена")+".");
 const prefix=statistical?radius?.simultaneousCubePrefix:radius?.empiricalPrefix;
 if(finite(prefix))lines.push("Префикс допустимых узлов η = "+formatNumber(prefix)+"; не непрерывная гарантия.");
 return {status,evidenceScope,lines,operationalApproval:false};
}
export function chartProfile(profile,metric){
 return profile.map(p=>{const lo=p[metric+"Low"],hi=p[metric+"High"],ok=p.complete===true&&finite(lo)&&finite(hi)&&lo<=hi&&(!finite(p[metric+"N"])||p[metric+"N"]===p.plannedReps);
 return {...p,value:finite(p[metric])?p[metric]:null,ciLow:ok?lo:null,ciHigh:ok?hi:null,ciBand:ok?[lo,hi]:null};});
}
// Lower-only intervals are intentionally distinct from an absent or exact upper bound.
export function radiusView(rows){
 return rows.filter(r=>r.method!==10&&r.policyScope!=="oracle_recomputed").map(r=>{
  const lo=r.lower??r.certifiedTVLower,hi=r.upper;
  const valid=finite(lo)&&lo>=0&&lo<=1,upper=valid&&finite(hi)&&hi>=lo&&hi<=1?hi:null;
  return {...r,lower:valid?lo:null,upper,gap:upper===null?null:upper-lo,scope:r.scope??r.certificateStatus??r.status};
 });
}
export function pairedDegradation(rows,baseline){
 const base=new Map(baseline.map(r=>[r.rep,r]));
 return rows.filter(r=>base.has(r.rep)&&finite(r.loss)&&finite(r.coverage)&&finite(base.get(r.rep).loss)&&finite(base.get(r.rep).coverage)).map(r=>({rep:r.rep,deltaLoss:r.loss-base.get(r.rep).loss,deltaCoverage:r.coverage-base.get(r.rep).coverage}));
}
// P2 joint corners are paired by calibration index, not independent points.
// The cell means have the same planned repeat IDs only in a complete cell.
export function p2Degradation(points,metric="loss"){
 const b=points.find(p=>p.case===0);
 return points.filter(p=>p.complete&&b?.complete&&finite(p[metric])&&finite(b[metric])&&finite(p.coverage)&&finite(b.coverage)).map(p=>({case:p.case,values:p.values,deltaLoss:p[metric]-b[metric],deltaCoverage:p.coverage-b.coverage,scope:"difference_of_complete_paired_cell_means_descriptive"}));
}
export function p2Coordinates(caseId,levels,dimensions){
 let i=Number(caseId);if(!Number.isInteger(i)||i<0||i>=levels**dimensions)return null;
 return Array.from({length:dimensions},()=>{const v=i%levels;i=Math.floor(i/levels);return v/(levels-1);});
}
export function p2CaseId(values,levels){
 if(!Array.isArray(values)||values.some(v=>!finite(v)||v<0||v>1||Math.abs(v*(levels-1)-Math.round(v*(levels-1)))>1e-9))return null;
 return values.reduce((s,v,i)=>s+Math.round(v*(levels-1))*levels**i,0);
}
export function p2Profile(points,levels,coordinates,axis){
 if(!coordinates)return [];
 return Array.from({length:levels},(_,i)=>{const x=i/(levels-1),values=coordinates.map((v,j)=>j===axis?x:v),id=p2CaseId(values,levels),p=points.find(v=>v.case===id);
 const row={...p,x,case:id,status:p?.status??"missing"};
 for(const b of p?.bounds??[]){row[b.metric+"Low"]=b.low;row[b.metric+"High"]=b.high;row[b.metric+"N"]=b.n;}
 row.plannedReps=p?.complete?p.reps:undefined;
 return row;});
}
// Same actual calibration repeat and matched coverage, not equal execution cost.
export function matchedEffects(rows,expected){
 const ref=new Map(rows.filter(r=>r.method===6).map(r=>[r.rep,r])),ids=[...new Set(rows.filter(r=>r.method!==10).map(r=>r.method))];
 return ids.map(method=>{
  const a=rows.filter(r=>r.method===method),pairs=a.filter(r=>{const b=ref.get(r.rep);return b&&finite(r.loss)&&finite(b.loss)&&finite(r.coverage)&&finite(b.coverage)&&finite(r.target)&&finite(b.target)&&Math.abs(r.target-b.target)<=1e-8&&Math.abs(r.coverage-r.target)<=1e-8&&Math.abs(b.coverage-b.target)<=1e-8;});
  const unique=new Set(pairs.map(r=>r.rep)),complete=pairs.length===expected&&unique.size===expected;
  return {method,n:unique.size,planned:expected,complete,loss:complete?mean(pairs.map(r=>r.loss)):null,coverage:complete?mean(pairs.map(r=>r.coverage)):null,deltaLoss:complete?mean(pairs.map(r=>r.loss-ref.get(r.rep).loss)):null,scope:"retrospective_test_mass_diagnostic_not_operational_ranking"};
 });
}
export function monitorView(record){
 return (record?.trace??[]).map(v=>({epoch:v.epoch,phase:v.phase,active:v.active===true?1:v.active===false?0:null,nextActive:v.nextActive===true?1:v.nextActive===false?0:null,certified:v.gate?.certified===true?1:v.gate?.certified===false?0:null,event:v.event,loss:v.deployedTruth?.loss??null,coverage:v.deployedTruth?.coverage??null,alarm:v.gate?.observedViolation??null}));
}

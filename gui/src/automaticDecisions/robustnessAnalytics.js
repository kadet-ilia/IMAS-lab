// P1 is a projection of P0 records; no decision rules or new confidence claims.
import {METHOD_CATALOG} from "./generalResults.js";
import {marginThresholds} from "./robustnessResults.js";
import {sensitivityStats,pairedContrast} from "./sensitivityResults.js";
export const ROBUST_ANALYTICS_SCHEMA="robustness-p1-1";
export const STRESS_LABELS={drift:"Сдвиг закона",cross:"Межгрупповая зависимость",mnar:"Информативные пропуски (MNAR)",nonexchangeable:"Необменность",biasedMask:"Смещённая маска",contamination:"Загрязнение калибровки",dependenceRobust:"Остаточная зависимость (TV)"};
export const METRIC_LABELS={loss:"Ожидаемые потери",coverage:"Автоматизация",fn:"Условный FN",fp:"Условный FP",violation:"Масса нарушения риска",violationGivenAuto:"Нарушения среди автоматических",unsafePreference:"Масса нарушения предпочтения",posteriorMass:"Покрытие истинного posterior",width:"Средняя ширина posterior",correctAuto:"Правильная автоматизация",autoError:"Ошибки среди автоматических",actualTV:"Фактическая TV",calibrationTVMax:"TV загрязнения калибровки",fitCalibrationTVMax:"TV использованной калибровки",actualTVMax:"Максимальная TV по классам",minRiskMargin:"Минимальный запас риска",meanRiskMargin:"Средний запас риска",minPrefMargin:"Минимальный запас предпочтения",meanPrefMargin:"Средний запас предпочтения",lossRelative:"Относительное изменение потерь",tight:"Применимая нижняя граница",upperRisk:"Применимая верхняя граница"};
export const CRITERIA=[["loss","robustRiskMax","max"],["coverage","robustCoverageMin","min"],["fn","robustFNMax","max"],["fp","robustFPMax","max"],["violation","robustViolationMax","max"]];
export const STATUS_LABELS={admissible:"Допустимо",violated:"Нарушено",unknown:"Не установлено",missing:"Нет расчёта",not_planned:"Не предусмотрено"};
export const SCOPE_LABELS={conditional_pointwise:"Условно, поточечно",synthetic_membership_only:"Синтетическое членство",not_applicable:"Не применимо",not_claimed:"Не заявлено",unknown:"Не установлено"};
export const MODE_LABELS={fixed:"Фиксированная",recalibrated:"Перекалибровка",oracle_recomputed:"Оракул (пересчитывается)",unknown:"Не установлено"};
const finite=Number.isFinite,mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null,unique=a=>[...new Set(a)],xsOf=c=>Array.from({length:c.levels},(_,i)=>i/(c.levels-1)),stressOf=c=>c.stress==="all"?Object.keys(STRESS_LABELS).filter(k=>k!=="dependenceRobust"):[c.stress];
export const policyKey=r=>JSON.stringify([r.variantId??"M"+r.method,r.policyMode??r.policyScope??"unknown"]);
export const policyName=r=>{const m=METHOD_CATALOG.find(v=>v.id===r.method);return (r.variantId??("M"+r.method))+" · "+(r.variantId?(r.policy??r.variantId):m?.name??"")+" / "+(MODE_LABELS[r.policyScope==="oracle_recomputed"?"oracle_recomputed":r.policyMode??r.policyScope]??"Не установлено");};
export const policyShort=r=>(r.variantId??"M"+r.method)+(r.method===10&&!r.variantId?" / эталон":r.policyMode==="recalibrated"?" / перекал.":" / фикс.");
export const isProbability=k=>!["loss","upperRisk","nominalUpperRisk","minRiskMargin","meanRiskMargin"].includes(k);
export function rawRows(records){
 return records.flatMap(r=>(r.robustComparison??r.summary??[]).map(v=>({...v,stress:r.unit.stress??"dependenceRobust",x:r.unit.x,rep:r.unit.rep,policyMode:v.policyMode??v.policyScope??"unknown"})));
}
export function pointCriteria(c,rows){
 return CRITERIA.map(([metric,limitKey,direction])=>{
  const limit=c[limitKey],expected=c.reps,used=rows.map(r=>({value:r[metric],conservative:r.criteriaBounds?.[metric]??(r.evaluation==="mc"?null:r[metric]),optimistic:r.criteriaOptimistic?.[metric]??(r.evaluation==="mc"?null:r[metric])}));
  const bad=(v)=>finite(v)&&finite(limit)&&(direction==="min"?v<limit-1e-12:v>limit+1e-12);
  const worse=a=>a.length?(direction==="min"?Math.min(...a):Math.max(...a)):null;
  const conservative=worse(used.map(v=>v.conservative).filter(finite)),observed=worse(used.map(v=>v.value).filter(finite));
  const fail=used.some(v=>bad(v.optimistic)),all=rows.length===expected&&used.every(v=>finite(v.conservative)&&!bad(v.conservative))&&finite(limit);
  return {metric,limit,direction,observed,conservative,status:fail?"violated":all?"admissible":rows.length?"unknown":"missing",reps:rows.length,plannedReps:expected,slack:finite(conservative)&&finite(limit)?(direction==="min"?conservative-limit:limit-conservative):null};
 });
}
export function paretoAt(points){
 const candidates=points.filter(v=>v.complete&&finite(v.loss)&&finite(v.coverage)&&v.method!==10);
 return points.map(v=>({...v,pareto:candidates.includes(v)?!candidates.some(q=>q!==v&&q.loss<=v.loss&&q.coverage>=v.coverage&&(q.loss<v.loss||q.coverage>v.coverage)):null,paretoScope:"descriptive_same_stress_eta_not_equal_information_budget"}));
}
export function buildRobustnessAnalytics(c,result,records){
 const raw=rawRows(records),points=(result.comparison??[]).map(r=>({...r,key:policyKey(r),label:policyName(r),short:policyShort(r)})),radii=(result.radii??[]).map(r=>({...r,key:policyKey(r)}));
 const stresses=stressOf(c),xs=xsOf(c);
 const planned=c.stress==="dependenceRobust"?[]:stresses.flatMap(stress=>METHOD_CATALOG.filter(m=>m.scope!=="extended").flatMap(m=>(stress==="contamination"?["fixed","recalibrated"]:["fixed"]).map(policyMode=>({stress,method:m.id,policyMode,policyScope:m.id===10?"oracle_recomputed":policyMode}))));
 const catalog=[...new Map([...planned,...points].map(r=>[JSON.stringify([r.stress,policyKey(r)]),{...r,key:policyKey(r)}])).values()];
 const keys=unique(catalog.map(r=>r.key)),lookup=new Map(points.map(r=>[JSON.stringify([r.stress,r.x,r.key]),r])),rawMap=new Map();
 for(const r of raw){const k=JSON.stringify([r.stress,r.x,policyKey(r)]);if(!rawMap.has(k))rawMap.set(k,[]);rawMap.get(k).push(r);}
 const matrix=[];
 for(const stress of stresses)for(const x of xs)for(const key of keys){
  const [id,mode]=JSON.parse(key);
  if(!catalog.some(v=>v.stress===stress&&v.key===key)){matrix.push({stress,x,key,id,policyMode:mode,status:"not_planned",scope:"not_claimed",complete:false,reps:0,plannedReps:0,criteria:[]});continue;}
  const p=lookup.get(JSON.stringify([stress,x,key])),a=rawMap.get(JSON.stringify([stress,x,key]))??[];
  matrix.push({stress,x,key,id,policyMode:mode,status:p?.status??"missing",scope:p?.certificateScope??"unknown",complete:p?.complete??false,reps:p?.reps??0,plannedReps:c.reps,loss:p?.loss??null,coverage:p?.coverage??null,limiting:p?.limiting??null,criteria:pointCriteria(c,a)});
 }
 const transitions=[],margins=[],hidden=[],variantModes=new Map(points.filter(p=>p.variantId).map(p=>[p.variantId,p.policyMode])),contrastLookup=new Map((result.contrasts??[]).map(v=>{const key=policyKey({...v,policyMode:v.policyMode??variantModes.get(v.variantId)});return [JSON.stringify([v.stress,v.x,key,v.metric,v.kind]),v];}));
 for(const p of points){
  const a=rawMap.get(JSON.stringify([p.stress,p.x,p.key]))??[],mat=a.filter(r=>Array.isArray(r.transitionMatrix)&&r.transitionMatrix.length===3&&r.transitionMatrix.every(v=>Array.isArray(v)&&v.length===3&&v.every(finite))),scopes=unique(mat.map(r=>r.transitionScope));
  if(mat.length&&scopes.length===1){const matrix=Array.from({length:3},(_,i)=>Array.from({length:3},(_,j)=>mean(mat.map(r=>r.transitionMatrix[i][j]))));transitions.push({stress:p.stress,x:p.x,key:p.key,scope:scopes[0],matrix,switchMass:matrix.flat().reduce((s,v,i)=>s+(i%4?v:0),0),reps:mat.length,complete:mat.length===c.reps});}
  const thresholds=marginThresholds(Math.max(c.b,c.f,c.d,c.c));
  for(let i=0;i<thresholds.length;i++){const vals=a.map(r=>r.slackMass?.[i]).filter(finite);if(vals.length)margins.push({stress:p.stress,x:p.x,key:p.key,tau:thresholds[i],mass:mean(vals),reps:vals.length,complete:vals.length===c.reps});}
  const loss=contrastLookup.get(JSON.stringify([p.stress,p.x,p.key,"loss","point_minus_baseline"])),cov=contrastLookup.get(JSON.stringify([p.stress,p.x,p.key,"coverage","point_minus_baseline"]));
  if(loss&&cov)hidden.push({stress:p.stress,x:p.x,key:p.key,deltaLoss:loss.effect,deltaCoverage:cov.effect,complete:p.complete&&loss.complete&&cov.complete,scope:"paired_mean_descriptive",status:p.status});
 }
 const contrasts=(result.contrasts??[]).map(v=>({...v,key:policyKey({...v,policyMode:v.policyMode??variantModes.get(v.variantId)})}));
 // Within-point paired contrasts in the TV series: R1 reference, never a claim of equal budgets.
 if(c.stress==="dependenceRobust")for(const p of points.filter(v=>v.variantId!=="M6-R1")){
  const a=rawMap.get(JSON.stringify([p.stress,p.x,p.key]))??[],ref=raw.filter(v=>v.variantId==="M6-R1"&&v.x===p.x),byRep=new Map(ref.map(v=>[v.rep,v]));
  for(const metric of ["loss","coverage","fn","fp","violation"]){const s=pairedContrast(a.map(v=>finite(v[metric])&&finite(byRep.get(v.rep)?.[metric])?v[metric]-byRep.get(v.rep)[metric]:null),c.alpha);if(s.n)contrasts.push({stress:p.stress,x:p.x,key:p.key,variantId:p.variantId,metric,kind:"variant_minus_R1",...s,complete:s.n===c.reps});}
 }
 return {schema:ROBUST_ANALYTICS_SCHEMA,stresses,xs,catalog,points,radii,matrix,transitions,margins,hidden,contrasts,raw,scope:"synthetic_pointwise_descriptive"};
}
export function selectRobustness(a,wanted={}){
 const stress=a.stresses.includes(wanted.stress)?wanted.stress:a.points[0]?.stress??a.stresses[0],available=a.points.filter(p=>p.stress===stress),keys=unique(a.catalog.filter(p=>p.stress===stress).map(p=>p.key)),key=keys.includes(wanted.key)?wanted.key:keys.find(k=>JSON.parse(k)[0]==="M6"&&JSON.parse(k)[1]==="fixed")??keys.find(k=>JSON.parse(k)[0]==="M6-R2")??keys.find(k=>JSON.parse(k)[0]==="M6")??keys[0];
 const profile=a.xs.map(x=>available.find(p=>p.key===key&&p.x===x)??{x,key,stress,status:"missing",complete:false});
 const x=a.xs.includes(wanted.x)?wanted.x:profile.filter(p=>p.complete).at(-1)?.x??profile.find(p=>p.status!=="missing")?.x??a.xs[0],point=profile.find(p=>p.x===x),radius=a.radii.find(r=>r.key===key&&r.stress===stress),raw=a.raw.filter(r=>r.stress===stress&&r.x===x&&policyKey(r)===key).sort((a,b)=>a.rep-b.rep);
 return {stress,key,x,keys,profile,point,radius,raw,criteria:a.matrix.find(v=>v.stress===stress&&v.key===key&&v.x===x)?.criteria??[],pareto:paretoAt(available.filter(p=>p.x===x)),transition:a.transitions.find(v=>v.stress===stress&&v.key===key&&v.x===x),margins:a.margins.filter(v=>v.stress===stress&&v.key===key&&v.x===x),hidden:a.hidden.filter(v=>v.stress===stress&&v.key===key)};
}
export function graphEvidence(record){
 const g=record?.graph;if(!g?.tree)return null;
 const {tree,laws}=g;
 return {nodes:tree.parent.map((_,i)=>({id:i+1})),edges:tree.order.slice(1).map(i=>({parent:tree.parent[i]+1,child:i+1,weight:tree.weights[i][tree.parent[i]],minN0:Math.min(...laws[0].edgeN[i]),minN1:Math.min(...laws[1].edgeN[i]),maxRadius0:Math.max(...laws[0].edgeRadius[i]),maxRadius1:Math.max(...laws[1].edgeRadius[i])})),discoveryN:g.discoveryN,fitN:g.fitN,auditN:g.auditN,scope:record.scope};
}

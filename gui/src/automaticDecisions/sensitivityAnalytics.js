// E2 sensitivity P1: derived analytical views; no changes to article kernel.
import {pairedContrast,sensitivityMetrics,SENSITIVITY_METRICS} from "./sensitivityResults.js";
import {finiteMean,metricComplete,validLimits,uniqueRepeatIds} from "./sensitivityScientific.js";
export const ANALYTICS_VERSION="sensitivity-p1-1";
export const AXES={prior:"Вероятность угрозы π",c:"Цена эскалации c",m:"Объём калибровки M",rhoScale:"Множитель корреляции",drop:"Доля пропусков δ"};
export const PRIMARY=["loss","coverage","fn","fp","correctAuto","autoError","violation","tight","upperRisk"];
export const LABELS={loss:"Ожидаемые потери",coverage:"Автоматизация",fn:"Условный пропуск FN",fp:"Условное ложное реагирование FP",correctAuto:"Правильная автоматизация",autoError:"Ошибки среди автоматических решений",violation:"Масса нарушения риска",tight:"Условная нижняя граница автоматизации",upperRisk:"Условная верхняя граница потерь"};
const finite=Number.isFinite,avg=finiteMean;
const key=u=>JSON.stringify([u.axis??null,u.x??null,u.y??null,u.family??null]);
const group=records=>{const m=new Map();for(const r of records){const k=key(r.unit);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;};
const val=(r,id,k)=>r?.comparison?.find(v=>v.method===id)?.[k];
const byRep=a=>{const m=new Map(),duplicates=new Set();for(const r of a){const i=r.unit.rep;if(m.has(i))duplicates.add(i);m.set(i,r);}for(const i of duplicates)m.delete(i);return m;};
const unique=a=>[...new Set(a)];
export function finiteSensitivity(a,b,method,metric,factor,from,to,alpha,plannedN){
 const m=byRep(a),pairs=[...byRep(b).values()].flatMap(r=>{const x=val(m.get(r.unit.rep),method,metric),y=val(r,method,metric);return finite(x)&&finite(y)?[[x,y]]:[];});
 const base=avg(pairs.map(v=>v[0])),effect=pairedContrast(pairs.map(([x,y])=>y-x),alpha),dx=to-from;
 const slope=dx!==0?pairedContrast(pairs.map(([x,y])=>(y-x)/dx),alpha):null;
 // Elasticity of paired means, not mean of ratios. Undefined at zero baseline.
 const elasticity=dx!==0&&from!==0&&finite(base)&&base!==0&&finite(effect.effect)?effect.effect*from/(base*dx):null;
 return {method,metric,factor,from,to,base,endpoint:avg(pairs.map(v=>v[1])),...effect,slope:slope?.effect??null,slopeLow:slope?.low??null,slopeHigh:slope?.high??null,elasticity,plannedN,complete:effect.n===plannedN&&uniqueRepeatIds(a,plannedN)&&uniqueRepeatIds(b,plannedN)};
}
export function thresholdBrackets(rows,metric,threshold){
 const a=rows.slice().sort((x,y)=>x.x-y.x),out=[];
 if(!finite(threshold))return out;
 for(let i=0;i<a.length;i++){const r=a[i],l=a[i-1];if(!metricComplete(r,metric))continue;
  const v=r[metric]-threshold;
  if(v===0)out.push({from:r.x,to:r.x,kind:"sample_equals"});
  if(l&&metricComplete(l,metric)&&l.x!==r.x&&(l[metric]-threshold)*v<0)out.push({from:l.x,to:r.x,kind:"sample_sign_change"});
 }return out;
}
export function criticalCost(c){return c.b*c.f/(c.b+c.f-c.d);}
export function pointStatus(records,id,limits,expected){
 if(records.length!==expected||!records.length||records.some(r=>r.unit)&&!uniqueRepeatIds(records,expected))return "incomplete";
 const a=records.map(r=>r.comparison?.find(v=>v.method===id));if(a.some(v=>!v))return "not_evaluated";
 const {coverage,loss,fn,fp}=limits;
 if(!validLimits(limits))return "not_evaluated";
 if(a.some(v=>!["coverage","loss","fn","fp"].every(k=>finite(v[k]))))return "not_evaluated";
 if(a.some(v=>v.coverage<coverage||v.loss>loss||v.fn>fn||v.fp>fp))return "observed_violation";
 // FN/FP are exact synthetic test evaluations, not certified in the base model.
 if(a.every(v=>v.certificateScope==="conditional_pointwise"&&finite(v.tight)&&finite(v.upperRisk)&&v.tight>=coverage&&v.upperRisk<=loss))return "conditional_coverage_loss";
 return "empirical_only";
}
export function buildSensitivityAnalytics(c,records,planned){
 const groups=group(records),plan=group(planned.map(unit=>({unit}))),expected=k=>plan.get(k)?.length??0,ids=unique(records.flatMap(r=>(r.comparison??[]).map(v=>v.method))).sort((a,b)=>a-b);
 const effects=[],points=[],matched=[],switching=[];
 if(!["grid","two","families","tornado"].includes(c.experiment))return {version:ANALYTICS_VERSION,effects,points,matched,switching};
 if(!planned.length)return {version:ANALYTICS_VERSION,effects,points,matched,switching};
 const baseUnit=planned[0],base=groups.get(key(baseUnit))??[];
 for(const [k,p] of plan){
  const a=groups.get(k)??[],u=p[0].unit,n=expected(k),loc={axis:u.axis??null,x:u.x??null,y:u.y??null,family:u.family??null};
  points.push({...loc,reps:a.length,plannedReps:n,complete:uniqueRepeatIds(a,n)});
  for(const id of ids){
   const v=a.flatMap(r=>{const row=r.analytical?.matched?.find(t=>t.method===id),m6=r.analytical?.matched?.find(t=>t.method===6);return row&&m6?[{row:sensitivityMetrics(row,r.modelConfig.prior),m6:sensitivityMetrics(m6,r.modelConfig.prior)}]:[];});
   if(v.length)matched.push({...loc,method:id,n:v.length,plannedN:n,complete:v.length===n&&uniqueRepeatIds(a,n),coverage:avg(v.map(t=>t.row.coverage)),loss:avg(v.map(t=>t.row.loss)),fn:avg(v.map(t=>t.row.fn)),fp:avg(v.map(t=>t.row.fp)),...pairedContrast(v.map(t=>t.row.loss-t.m6.loss),c.alpha),scope:"synthetic_test_mass_diagnostic"});
  }
  const sw=a.map(r=>r.analytical?.switching).filter(Boolean);
  if(sw.length)switching.push({...loc,n:sw.length,plannedN:n,complete:sw.length===n&&uniqueRepeatIds(a,n),mass:avg(sw.map(v=>v.mass)),matrix:Array.from({length:3},(_,i)=>Array.from({length:3},(_,j)=>avg(sw.map(v=>v.matrix[i][j])))),reference:"planned_baseline_law"});
  if(c.experiment==="tornado"&&u.axis!=="base"){
   for(const id of ids)for(const metric of PRIMARY)effects.push({...finiteSensitivity(base,a,id,metric,u.axis,c[u.axis],u.x,c.alpha,n),...loc,kind:"endpoint"});
  }
  if(c.experiment==="grid"||c.experiment==="two"){
   const axes=c.experiment==="two"?[["x",c.factor],["y",c.factor2]]:[["x",c.factor]];
   for(const [coord,factor] of axes){
    const prev=[...plan.values()].map(v=>v[0].unit).filter(v=>v[coord]<u[coord]&&(coord==="x"?v.y===u.y:v.x===u.x)).sort((v,w)=>w[coord]-v[coord])[0];
    if(!prev)continue;
    for(const id of ids)for(const metric of PRIMARY)effects.push({...finiteSensitivity(groups.get(key(prev))??[],a,id,metric,factor,prev[coord],u[coord],c.alpha,n),...loc,kind:"adjacent"});
   }
  }
 }
 return {version:ANALYTICS_VERSION,effects,points,matched,switching,criticalCost:criticalCost(c)};
}
export function tornadoRows(effects,method,metric){
 const a=effects.filter(v=>v.kind==="endpoint"&&v.method===method&&v.metric===metric),axes=unique(a.map(v=>v.factor));
 return axes.map(factor=>{const v=a.filter(r=>r.factor===factor).sort((x,y)=>x.to-y.to),l=v[0],h=v.at(-1);return {factor,low:l?.effect??null,high:h?.effect??null,from:l?.to,to:h?.to,base:l?.from,complete:v.length===2&&v.every(r=>r.complete),magnitude:Math.max(...v.map(r=>finite(r.effect)?Math.abs(r.effect):0))};}).sort((x,y)=>y.magnitude-x.magnitude);
}
export function globalMatrix(rows,method,kind){return Object.keys(AXES).filter(f=>rows.some(r=>r.factor===f)).map(factor=>({factor,cells:PRIMARY.map(metric=>({metric,value:rows.find(r=>r.method===method&&r.factor===factor&&r.metric===metric)?.[kind]??null}))}));}
export function statuses(c,records,planned,method,limits){const g=group(records),p=group(planned.map(unit=>({unit})));return [...p].map(([k,a])=>({...a[0].unit,status:pointStatus(g.get(k)??[],method,limits,a.length)}));}

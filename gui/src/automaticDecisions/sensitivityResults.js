// E2 sensitivity P0: additive result schema, no change to frozen article data.
import {studentCritical} from "./statistics.js";
import {certificateScope,uniqueRepeatIds} from "./sensitivityScientific.js";
import {METHOD_CATALOG} from "./methodCatalog.js";
import {conditionalRatio as ratio,binaryConditionalMetrics,correctAutomation} from "./metricCatalog.js";
export const SENSITIVITY_SCHEMA="sensitivity-p0-1";
export const SENSITIVITY_METRICS=["coverage","loss","miss","false","fn","fp","correctAuto","autoError","violation","tight","upperRisk"];
export const GLOBAL_METRICS=["coverage","loss","fn","fp","correctAuto","autoError","violation","tight"];
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const finite=Number.isFinite;
export function sensitivityMetrics(r,prior){
 const {fn,fp,autoError}=binaryConditionalMetrics(r,prior);
 return {...r,fn,fp,correctAuto:correctAutomation(r,"clippedResidual"),autoError};
}
export function sensitivityStats(values,alpha){
 const a=values.filter(finite),n=a.length;
 if(!n)return {mean:null,sd:null,lo:null,hi:null,n:0};
 const m=mean(a),sd=n>1?Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(n-1)):null,h=sd===null?null:studentCritical(alpha,n-1)*sd/Math.sqrt(n);
 return {mean:m,sd,lo:h===null?null:m-h,hi:h===null?null:m+h,n};
}
export function decorateSensitivity(r,model){
 const c=model.config,primary=sensitivityMetrics({...r,true_positive:model.comparison?.find(v=>v.method===6)?.true_positive,true_negative:model.comparison?.find(v=>v.method===6)?.true_negative},c.prior);
 const scope=model.assumptionsValid?"conditional_pointwise":"not_applicable";
 const comparison=(model.comparison||[]).map(v=>{
  const m=METHOD_CATALOG.find(x=>x.id===v.method);
  return {...sensitivityMetrics(v,c.prior),ordinal:m?.ordinal??null,scope:m?.scope??null,
   family:v.method===6||v.method===7?c.family:v.method===9?"box":null,
   nominalLower:v.method===6?model.lower:null,nominalTight:v.method===6?model.tight:null,nominalUpperRisk:v.method===6?model.upperRisk:null,
   tight:v.method===6&&model.assumptionsValid?model.tight:null,upperRisk:v.method===6&&model.assumptionsValid?model.upperRisk:null,
   certificateScope:v.method===6?scope:"not_claimed"};
 });
 return {...primary,certificateScope:scope,nominalLower:model.lower,nominalTight:model.tight,nominalUpperRisk:model.upperRisk,
  lower:model.assumptionsValid?model.lower:null,tight:model.assumptionsValid?model.tight:null,upperRisk:model.assumptionsValid?model.upperRisk:null,comparison};
}
function metricStats(row,a,alpha,metrics=SENSITIVITY_METRICS){
 for(const k of metrics){const s=sensitivityStats(a.map(v=>v[k]),alpha);Object.assign(row,{[k]:s.mean,[k+"SD"]:s.sd,[k+"Low"]:s.lo,[k+"High"]:s.hi,[k+"N"]:s.n});}
 return row;
}
const pointKey=u=>JSON.stringify([u.x,u.y??null,u.family??null]);
function groupPoints(records){
 const groups=new Map();
 for(const r of records){const k=pointKey(r.unit);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 return groups;
}
const byRep=a=>{const m=new Map(),duplicates=new Set();for(const r of a){const i=r.unit.rep;if(m.has(i))duplicates.add(i);m.set(i,r);}for(const i of duplicates)m.delete(i);return m;};
const methodAt=(r,id)=>r?.comparison?.find(v=>v.method===id);
export function pairedContrast(samples,alpha){
 const s=sensitivityStats(samples,alpha);
 return {effect:s.mean,sd:s.sd,low:s.lo,high:s.hi,n:s.n,interval:s.n>1?"pointwise_student_approx":"not_estimated"};
}
export function sensitivityComparison(c,records,planned){
 const groups=groupPoints(records),comparison=[],contrasts=[];
 const expected=new Map();
 for(const u of planned){const k=pointKey(u);expected.set(k,(expected.get(k)||0)+1);}
 const ids=[...new Set(records.flatMap(r=>(r.comparison||[]).map(v=>v.method)))].sort((a,b)=>a-b);
 const baselineKey=pointKey(planned[0]||{}),base=byRep(groups.get(baselineKey)||[]);
 for(const [key,a] of groups){
  const u=a[0].unit,point={x:u.x,y:u.y??null,family:u.family??null},reps=byRep(a);
  for(const id of ids){
   const vals=a.map(r=>methodAt(r,id)).filter(Boolean);if(!vals.length)continue;
   const s=vals[0],row=metricStats({...point,method:id,ordinal:s.ordinal,scope:s.scope,modelFamily:s.family,reps:vals.length,plannedReps:expected.get(key)??null,complete:vals.length===expected.get(key)&&uniqueRepeatIds(a,expected.get(key)),certificateScope:certificateScope(vals)},vals,c.alpha,[...SENSITIVITY_METRICS,"nominalLower","nominalTight","nominalUpperRisk"]);
   comparison.push(row);
   for(const metric of SENSITIVITY_METRICS){
    // Within-point alternative minus M6, same primary counts and test law.
    if(id!==6){
     const ds=[...reps.values()].map(r=>{const x=methodAt(r,id)?.[metric],y=methodAt(r,6)?.[metric];return finite(x)&&finite(y)?x-y:null;});
     const v=pairedContrast(ds,c.alpha);
     if(v.n)contrasts.push({...point,method:id,metric,kind:"method_minus_M6",...v,plannedN:expected.get(key),complete:v.n===expected.get(key)});
    }
    const ds=[...reps].map(([rep,r])=>{const x=methodAt(r,id)?.[metric],y=methodAt(base.get(rep),id)?.[metric];return finite(x)&&finite(y)?x-y:null;});
    const v=pairedContrast(ds,c.alpha);
    if(v.n)contrasts.push({...point,method:id,metric,kind:"point_minus_baseline",...v,plannedN:expected.get(key),complete:v.n===expected.get(key)});
    if(c.experiment==="two"){
     const x0=planned[0].x,y0=planned[0].y;
     const b=byRep(groups.get(pointKey({x:x0,y:u.y}))||[]),d=byRep(groups.get(pointKey({x:u.x,y:y0}))||[]);
     const ds=[...reps].map(([rep,r])=>{const v=[r,b.get(rep),d.get(rep),base.get(rep)].map(t=>methodAt(t,id)?.[metric]);return v.every(finite)?v[0]-v[1]-v[2]+v[3]:null;});
     const s=pairedContrast(ds,c.alpha);
     if(s.n)contrasts.push({...point,method:id,metric,kind:"interaction",...s,plannedN:expected.get(key),complete:s.n===expected.get(key)});
    }
   }
  }
 }
 return {comparison,contrasts,baseline:planned[0]?{x:planned[0].x,y:planned[0].y??null,family:planned[0].family??null}:null};
}
export function globalSensitivity(c,records){
 const names=["prior","c","rhoScale","drop"],rows=[],sobol=c.experiment==="sobol",tags=["A","B",...names];
 const groups=new Map();
 for(const r of records){const i=r.unit.i;if(!groups.has(i))groups.set(i,[]);groups.get(i).push(r);}
 const blocks=Array.from({length:c.sobolN},(_,i)=>groups.get(i)??[]).filter(a=>{
  if(sobol)return a.length===tags.length&&tags.every(t=>a.filter(r=>r.unit.tag===t).length===1);
  const t=a.slice().sort((x,y)=>x.unit.step-y.unit.step);
  return t.length===5&&t.every((r,i)=>r.unit.step===i)&&names.every(k=>t.slice(1).filter(r=>r.unit.tag===k&&finite(r.unit.delta)&&r.unit.delta!==0).length===1);
 });
 const ids=[...new Set(records.flatMap(r=>(r.comparison||[]).map(v=>v.method)))].sort((a,b)=>a-b);
 for(const id of ids)for(const metric of GLOBAL_METRICS){
  const get=r=>methodAt(r,id)?.[metric];
  if(!records.some(r=>finite(get(r))))continue; // entirely unavailable metric; no fabricated result
  const valid=blocks.filter(a=>a.every(r=>finite(get(r))));
  // Deleting blocks on which an output is undefined changes the input law.
  const usable=valid.length===blocks.length&&valid.length>=2;
  const complete=usable&&valid.length===c.sobolN&&records.length===c.sobolN*(sobol?6:5);
  const status=valid.length!==blocks.length?"undefined_metric_on_design":!usable?"insufficient_blocks":complete?"exploratory_complete":"exploratory_partial";
  const common={method:id,metric,N:valid.length,plannedN:c.sobolN,structuralN:blocks.length,complete,scope:"fixed_calibration_seed",status};
  if(sobol){
   const a=usable?valid.map(t=>get(t.find(r=>r.unit.tag==="A"))):[],b=usable?valid.map(t=>get(t.find(r=>r.unit.tag==="B"))):[],all=[...a,...b],m=usable?mean(all):null,v=usable?mean(all.map(x=>(x-m)**2)):null;
   for(const factor of names){const ab=usable?valid.map(t=>get(t.find(r=>r.unit.tag===factor))):[];rows.push({...common,factor,variance:v,first:finite(v)&&v>1e-20?1-mean(ab.map((x,i)=>(b[i]-x)**2))/(2*v):null,total:finite(v)&&v>1e-20?mean(ab.map((x,i)=>(a[i]-x)**2))/(2*v):null,status:usable&&v<=1e-20?"zero_variance":status});}
  }else for(const factor of names){
   const effects=usable?valid.map(t=>{const tr=t.slice().sort((a,b)=>a.unit.step-b.unit.step),j=tr.findIndex((r,i)=>i>0&&r.unit.tag===factor);return (get(tr[j])-get(tr[j-1]))/tr[j].unit.delta;}):[];
   const s=sensitivityStats(effects,c.alpha);
   rows.push({...common,factor,mu:s.mean,muStar:effects.length?mean(effects.map(Math.abs)):null,sigma:s.sd});
  }
 }
 return rows;
}

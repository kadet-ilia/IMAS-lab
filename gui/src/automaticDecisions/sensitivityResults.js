// E2 sensitivity P0: additive result schema, no change to frozen article data.
import {studentCritical} from "./statistics.js";
import {METHOD_CATALOG} from "./generalResults.js";
export const SENSITIVITY_SCHEMA="sensitivity-p0-1";
export const SENSITIVITY_METRICS=["coverage","loss","miss","false","fn","fp","correctAuto","autoError","violation","tight","upperRisk"];
export const GLOBAL_METRICS=["coverage","loss","fn","fp","correctAuto","autoError","violation","tight"];
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const ratio=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&y>0?x/y:null;
const finite=Number.isFinite;
export function sensitivityMetrics(r,prior){
 const correctAuto=finite(r.true_positive)&&finite(r.true_negative)?r.true_positive+r.true_negative:finite(r.coverage)&&finite(r.miss)&&finite(r.false)?Math.max(0,r.coverage-r.miss-r.false):null;
 return {...r,fn:ratio(r.miss,prior),fp:ratio(r.false,1-prior),correctAuto,autoError:ratio(finite(r.miss)&&finite(r.false)?r.miss+r.false:null,r.coverage)};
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
const byRep=a=>new Map(a.map(r=>[r.unit.rep,r]));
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
   const s=vals[0],row=metricStats({...point,method:id,ordinal:s.ordinal,scope:s.scope,modelFamily:s.family,reps:vals.length,plannedReps:expected.get(key)??null,complete:vals.length===expected.get(key),certificateScope:s.certificateScope},vals,c.alpha,[...SENSITIVITY_METRICS,"nominalLower","nominalTight","nominalUpperRisk"]);
   comparison.push(row);
   for(const metric of SENSITIVITY_METRICS){
    // Within-point alternative minus M6, same primary counts and test law.
    if(id!==6){
     const ds=a.map(r=>{const x=methodAt(r,id)?.[metric],y=methodAt(r,6)?.[metric];return finite(x)&&finite(y)?x-y:null;});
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
 const names=["prior","c","rhoScale","drop"],lookup=new Map(records.map(r=>[r.unit.i+":"+r.unit.tag,r])),rows=[];
 const ids=[...new Set(records.flatMap(r=>(r.comparison||[]).map(v=>v.method)))].sort((a,b)=>a-b);
 for(const id of ids)for(const metric of GLOBAL_METRICS){
  const get=r=>methodAt(r,id)?.[metric];
  if(c.experiment==="sobol"){
   const blocks=Array.from({length:c.sobolN},(_,i)=>i).filter(i=>["A","B",...names].every(k=>finite(get(lookup.get(i+":"+k)))));
   if(blocks.length<2)continue;
   const a=blocks.map(i=>get(lookup.get(i+":A"))),b=blocks.map(i=>get(lookup.get(i+":B"))),all=[...a,...b],m=mean(all),v=mean(all.map(x=>(x-m)**2));
   for(const factor of names){const ab=blocks.map(i=>get(lookup.get(i+":"+factor)));rows.push({method:id,metric,factor,N:blocks.length,plannedN:c.sobolN,complete:blocks.length===c.sobolN,variance:v,first:v>1e-20?1-mean(ab.map((x,i)=>(b[i]-x)**2))/(2*v):null,total:v>1e-20?mean(ab.map((x,i)=>(a[i]-x)**2))/(2*v):null,scope:"fixed_calibration_seed"});}
  }else{
   for(const factor of names){const effects=[];
    for(let i=0;i<c.sobolN;i++){const tr=records.filter(r=>r.unit.i===i).sort((a,b)=>a.unit.step-b.unit.step);if(tr.length!==5||!tr.every(r=>finite(get(r))))continue;const j=tr.findIndex(r=>r.unit.tag===factor);if(j>0&&tr[j].unit.delta)effects.push((get(tr[j])-get(tr[j-1]))/tr[j].unit.delta);}
    if(effects.length){const s=sensitivityStats(effects,c.alpha);rows.push({method:id,metric,factor,N:s.n,plannedN:c.sobolN,complete:s.n===c.sobolN,mu:s.mean,muStar:mean(effects.map(Math.abs)),sigma:s.sd,scope:"fixed_calibration_seed"});}
   }
  }
 }
 return rows;
}

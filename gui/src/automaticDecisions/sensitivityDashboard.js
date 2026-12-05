// E2 A2 P1: derived diagnostics only; never alters an estimator or a policy.
import {finiteMean,uniqueRepeatIds,validLimits,metricComplete} from "./sensitivityScientific.js";
import {pairedContrast} from "./sensitivityResults.js";
import {METHODS} from "./kernel.js";
export const DASHBOARD_SCHEMA="a2-dashboard-p1-2";
export const CORE=["loss","coverage","fn","fp"];
const finite=Number.isFinite,eps=1e-10,ids=METHODS.filter(id=>id!==10);
export const locKey=u=>JSON.stringify([u.axis??null,u.x??null,u.y??null,u.family??null]);
export const p2Key=u=>JSON.stringify([u.scenario??null,u.m??null,u.profile??null,u.i??u.point??null]);
export function margins(row,limits){
 if(!validLimits(limits)||!row)return Object.fromEntries(CORE.map(k=>[k,null]));
 return Object.fromEntries(CORE.map(k=>[k,finite(row[k])?(k==="coverage"?row[k]-limits[k]:limits[k]-row[k]):null]));
}
function minimum(a){return a.length&&a.every(finite)?Math.min(...a):null;}
export function lossParts(row,c){
 if(!row||!c||![row.miss,row.false,row.true_positive,row.coverage,row.loss,c.b,c.f,c.d,c.c].every(finite))return null;
 const parts={miss:c.b*row.miss,false:c.f*row.false,response:c.d*row.true_positive,escalation:c.c*(1-row.coverage)};
 const total=Object.values(parts).reduce((s,v)=>s+v,0);
 if(!finite(total)||Math.abs(total-row.loss)>eps*Math.max(1,Math.abs(row.loss)))return null;
 return {...parts,total};
}
function pointRows(records,expected,limits,c){
 if(!uniqueRepeatIds(records,expected))return {status:"incomplete",methods:[],candidates:[]};
 const candidates=METHODS.map(method=>{
  const a=records.map(r=>{const v=(r.comparison??[]).filter(x=>x.method===method);return v.length===1?v[0]:null;});
  const defined=a.every(Boolean)&&a.every(r=>CORE.every(k=>finite(r[k])));
  const ms=a.map(r=>margins(r,limits));
  const worst=Object.fromEntries(CORE.map(k=>[k,minimum(ms.map(r=>r[k]))]));
  const conditional={coverage:minimum(a.map(r=>r?.certificateScope==="conditional_pointwise"&&finite(r.tight)&&validLimits(limits)?r.tight-limits.coverage:null)),loss:minimum(a.map(r=>r?.certificateScope==="conditional_pointwise"&&finite(r.upperRisk)&&validLimits(limits)?limits.loss-r.upperRisk:null))};
  const parts=a.map((r,i)=>lossParts(r,records[i].modelConfig??c));
  const cost=parts.every(Boolean)?Object.fromEntries(["miss","false","response","escalation","total"].map(k=>[k,finiteMean(parts.map(v=>v[k]))])):null;
  return {method,defined,meanLoss:defined?finiteMean(a.map(r=>r.loss)):null,worst,conditional,cost,admissible:defined&&validLimits(limits)&&CORE.every(k=>finite(worst[k])&&worst[k]>=0)};
 });
 const available=candidates.filter(r=>ids.includes(r.method)&&r.defined),feasible=available.filter(r=>r.admissible),full=available.length===ids.length&&validLimits(limits);
 const best=feasible.length?Math.min(...feasible.map(r=>r.meanLoss)):null;
 return {status:!validLimits(limits)?"not_evaluated":feasible.length?(full?"empirical_all_repeats":"partial_candidates"):(full?"no_candidate":"not_evaluated"),methods:feasible.filter(r=>Math.abs(r.meanLoss-best)<=eps).map(r=>r.method),best,evaluated:available.length,plannedMethods:ids.length,candidates};
}
export function localDashboard(c,records,planned,limits){
 const groups=new Map(),plan=new Map();
 for(const r of records){const k=locKey(r.unit);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 for(const u of planned){const k=locKey(u);if(!plan.has(k))plan.set(k,[]);plan.get(k).push(u);}
 return [...plan].map(([key,a])=>({axis:a[0].axis??null,x:a[0].x??null,y:a[0].y??null,family:a[0].family??null,plannedRepeats:a.length,...pointRows(groups.get(key)??[],a.length,limits,c)}));
}
// Classify adjacent tested points; do not bridge missing or undefined points.
export function transitions(rows,method,metric){
 const a=rows.slice().sort((x,y)=>x.x-y.x),out=[];
 const v=r=>r.candidates?.find(x=>x.method===method)?.worst[metric]??null;
 for(let i=1;i<a.length;i++){const l=a[i-1],r=a[i],x=v(l),y=v(r);if(!finite(x)||!finite(y)||l.x===r.x)continue;
  if((x>=0)!==(y>=0))out.push({metric,from:l.x,to:r.x,direction:x>=0?"violation":"reentry",fromMargin:x,toMargin:y});
 }return out;
}
export function responseProfiles(points,comparison,method){
 const lookup=new Map(comparison.filter(r=>r.method===method).map(r=>[locKey(r),r]));
 return points.map(p=>{const r=lookup.get(locKey(p)),row={x:p.x,y:p.y,family:p.family};
  for(const k of CORE){const ok=metricComplete(r,k);row[k]=ok?r[k]:null;row[k+"Low"]=ok&&finite(r[k+"Low"])?r[k+"Low"]:null;row[k+"High"]=ok&&finite(r[k+"High"])?r[k+"High"]:null;}return row;
 });
}
export function pairMatrix(factors,rows){
 return factors.map(a=>({factor:a,cells:factors.map(b=>{if(a===b)return {factor:b,diagonal:true,value:null,low:null,high:null};
  const r=rows.find(q=>(q.factor1===a&&q.factor2===b)||(q.factor1===b&&q.factor2===a));
  return {factor:b,value:finite(r?.second)?r.second:null,low:finite(r?.secondLow)?r.secondLow:null,high:finite(r?.secondHigh)?r.secondHigh:null,complete:r?.complete===true};
 })}));
}
export function switchDiagnostics(row){
 const m=row?.matrix;
 if(!row?.complete||!Array.isArray(m)||m.length!==3||!m.every(r=>Array.isArray(r)&&r.length===3&&r.every(x=>finite(x)&&x>=-eps)))return null;
 const total=m.flat().reduce((s,v)=>s+v,0),mass=m.flat().reduce((s,v,i)=>s+(i%4?v:0),0);
 if(Math.abs(total-1)>eps||!finite(row.mass)||Math.abs(mass-row.mass)>eps)return null;
 return {mass,unchanged:m[0][0]+m[1][1]+m[2][2],toOperator:m[0][2]+m[1][2],fromOperator:m[2][0]+m[2][1],responseToObserve:m[1][0],observeToResponse:m[0][1],matrix:m};
}
export function aggregateInteractions(rows,alpha,expected){
 const g=new Map();
 for(const r of rows){const key=JSON.stringify([r.policy,r.metric,r.m??null]);if(!g.has(key))g.set(key,[]);g.get(key).push(r);}
 return [...g.values()].map(a=>{
  const valid=a.filter(r=>[r.contrast,r.structural,r.switching].every(finite)&&Math.abs(r.contrast-r.structural-r.switching)<=eps*Math.max(1,Math.abs(r.contrast)));
  const unique=new Set(valid.map(r=>r.rep)),complete=valid.length===expected&&unique.size===expected&&valid.every(r=>Number.isInteger(r.rep)&&r.rep>=0&&r.rep<expected);
  const stats=Object.fromEntries(["contrast","structural","switching"].map(k=>[k,pairedContrast(complete?valid.map(r=>r[k]):[],alpha)]));
  const signs={negative:0,zero:0,positive:0};
  const signOf=r=>["positive","negative","zero"].includes(r.sign)?r.sign:r.contrast>0?"positive":r.contrast<0?"negative":"zero";
  for(const r of valid)signs[signOf(r)]++;
  // Exact sign is taken from source when available; the count is descriptive.
  return {policy:a[0].policy,metric:a[0].metric,m:a[0].m??null,n:valid.length,plannedN:expected,complete,stats,signs,counterexamples:valid.filter(r=>signOf(r)==="positive").map(r=>({rep:r.rep,contrast:r.contrast,structural:r.structural,switching:r.switching,sign:r.sign}))};
 });
}
export function p2Domain(planned,domains){
 const by=new Map();for(const r of domains){const k=p2Key(r);if(!by.has(k))by.set(k,[]);by.get(k).push(r);}
 return planned.map(u=>{const a=by.get(p2Key(u))??[],loc=u.scenario?{scenario:u.scenario,m:u.m}:{profile:u.profile,point:u.i,values:u.points[0].values};return {...loc,...(a.length===1?{...a[0],values:loc.values??null}:{status:"not_evaluated",methods:[],loss:null,evaluatedMethods:0,plannedMethods:ids.length})};});
}
export function patternRegistry(report,prospective){
 // The retrospective split and prospective freeze discover rules on different
 // populations. Their numeric IDs are local to each family; never join by ID
 // across families, even if the visible labels happen to match.
 const historical=(report?.rules??[]).map(r=>{
  const exceptions=(r.exceptions??[]).map(x=>({...x,source:"held_out"}));
  return {id:r.id,family:"retrospective",conditions:r.conditions,discovery:r.discovery,confirmation:r.confirmation??null,fresh:null,pHolm:null,status:r.status??"not_evaluated",exceptions,opposite:exceptions.filter(x=>x.kind==="opposite").length,scope:"Descriptive split; not independent prospective validation"};
 });
 const fresh=(prospective?.fresh?.rules??[]).map(r=>{
  const target=prospective?.targeted?.rules?.find(x=>x.id===r.id);
  const exceptions=[...(r.exceptions??[]).map(x=>({...x,source:"fresh_iid"})),...(target?.exceptions??[]).map(x=>({...x,source:"targeted"}))];
  return {id:r.id,family:"prospective",conditions:r.conditions,discovery:r.discovery,confirmation:null,fresh:r.confirmation??null,pHolm:r.pHolm??null,status:r.significant?"prospective_support":"prospective_not_established",exceptions,opposite:exceptions.filter(x=>x.kind==="opposite").length,scope:"Rule success fraction in frozen family; not a universal theorem"};
 });
 return [...historical,...fresh];
}
export function gridInteractionEvidence(points,contrasts,method,metric){
 const a=contrasts.filter(r=>r.kind==="interaction"&&r.method===method&&r.metric===metric),map=new Map(a.map(r=>[locKey(r),r]));
 const rows=points.map(p=>{const r=map.get(locKey(p));return {x:p.x,y:p.y,effect:r?.complete&&finite(r.effect)?r.effect:null,low:r?.complete&&finite(r.low)?r.low:null,high:r?.complete&&finite(r.high)?r.high:null,n:r?.n??0,plannedN:r?.plannedN??p.plannedRepeats,complete:r?.complete===true};});
 const counts={negative:0,zero:0,positive:0,undefined:0};for(const r of rows)counts[!finite(r.effect)?"undefined":r.effect>eps?"positive":r.effect< -eps?"negative":"zero"]++;
 return {counts,rows,counterexamples:rows.filter(r=>finite(r.effect)&&r.effect>eps),scope:"paired_mean_contrast_relative_to_planned_baseline",signTolerance:eps};
}

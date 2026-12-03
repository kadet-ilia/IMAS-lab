import {traceMetric} from "./trustTraceDiagnostics.js";
import {TRUST_METHOD_IDS} from "./trustMethods.js";

const finite=Number.isFinite;
const sum=a=>a.reduce((s,x)=>s+x,0);
const avg=a=>a.length?sum(a)/a.length:null;
const ratio=(a,b)=>b>0?a/b:null;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const ANALYTICS_SCHEMA=1;

// Bounded matrix/point snapshots, not interpolated. Scalar series are complete.
export function snapshotSteps(n,t,budget=500000){
 const count=Math.max(2,Math.min(t,500,Math.floor(budget/Math.max(1,n*n))));
 if(t===1)return [1];
 return [...new Set(Array.from({length:count},(_,i)=>1+Math.floor(i*(t-1)/(count-1))))];
}
export function aggregationTrace(values,rep,available,bad,c,details=false){
 const ids=values.map((_,i)=>i).filter(i=>available[i]&&finite(values[i]));
 const n=ids.length;
 const base={available:n,retained:0,bad_before:ids.filter(i=>bad[i]).length,bad_after:0,honest_removed:0,bad_removed:0,weight_bad_before:null,weight_bad_after:null,weight_fallback:false,effective_n:null,center:null,clip_low:null,clip_high:null,k:null,m3_before_projection:null,m4_before_projection:null,m3:null,m4:null};
 if(!n)return {...base,...(details?{points:[]}: {})};
 const sorted=ids.map(i=>values[i]).sort((a,b)=>a-b);
 const mid=(n-1)/2,index=Math.floor(mid),center=sorted[index]+(sorted[Math.min(index+1,n-1)]-sorted[index])*(mid-index);
 const lo=center-c.clip_radius,hi=center+c.clip_radius;
 const points=ids.map(i=>({agent:i+1,byzantine:bad[i],raw:values[i],clipped:clamp(values[i],lo,hi),weight:Math.max(rep[i],c.minimum_weight)}));
 const order=[...points].sort((a,b)=>a.clipped-b.clipped||a.agent-b.agent),k=Math.min(c.trim_each_side,Math.floor((n-1)/2));
 const keep=order.slice(k,n-k),kept=new Set(keep.map(p=>p.agent));
 // Exact same order, fallback and projection as the estimator.
 const total=sum(keep.map(p=>p.weight)),fallback=total<=1e-15,den=fallback?keep.length:total;
 const m3=avg(keep.map(p=>p.clipped)),m4=fallback?m3:sum(keep.map(p=>p.clipped*p.weight))/total;
 const normalized=p=>fallback?1/den:p.weight/den;
 const before=sum(points.map(p=>p.weight));
 const out={...base,retained:keep.length,bad_after:keep.filter(p=>p.byzantine).length,
  bad_removed:points.filter(p=>p.byzantine&&!kept.has(p.agent)).length,
  honest_removed:points.filter(p=>!p.byzantine&&!kept.has(p.agent)).length,
  weight_bad_before:ratio(sum(points.filter(p=>p.byzantine).map(p=>p.weight)),before),
  weight_bad_after:sum(keep.filter(p=>p.byzantine).map(normalized)),weight_fallback:fallback,
  effective_n:1/sum(keep.map(p=>normalized(p)**2)),center,clip_low:lo,clip_high:hi,k,
  m3_before_projection:m3,m4_before_projection:m4,
  m3:clamp(m3,c.safe_action_min,c.safe_action_max),m4:clamp(m4,c.safe_action_min,c.safe_action_max)};
 if(details)out.points=order.map(p=>({...p,retained:kept.has(p.agent),normalized_weight:kept.has(p.agent)?normalized(p):0,contribution:kept.has(p.agent)?p.clipped*normalized(p):0}));
 return out;
}
export function trustSeparation(rows,field){
 // Offline class labels; dormant/isolated identities excluded by caller's
 // timing-specific eligibility filter. AUC counts tied pairs as one half.
 const h=rows.filter(r=>!r.byzantine&&finite(r[field])).map(r=>r[field]);
 const b=rows.filter(r=>r.byzantine&&finite(r[field])).map(r=>r[field]);
 // Mann–Whitney rank count, O(n log n), exact tie convention.
 const ordered=[...h.map(v=>({v,h:1})),...b.map(v=>({v,h:0}))].sort((a,b)=>a.v-b.v);
 let wins=0,ties=0,previousBad=0;
 for(let i=0;i<ordered.length;){let j=i+1;while(j<ordered.length&&ordered[j].v===ordered[i].v)j++;
  let nh=0;for(let k=i;k<j;k++)nh+=ordered[k].h;
  const nb=j-i-nh;wins+=nh*previousBad;ties+=nh*nb;previousBad+=nb;i=j;}
 const pairs=h.length*b.length;
 return {honest_n:h.length,bad_n:b.length,honest_mean:avg(h),bad_mean:avg(b),
  mean_gap:pairs?avg(h)-avg(b):null,strict_gap:pairs?Math.min(...h)-Math.max(...b):null,
  auc:pairs?(wins+.5*ties)/pairs:null,misrank:pairs?(pairs-wins-.5*ties)/pairs:null};
}
export function phaseMetrics(series,tolerance){
 // Adjacent equal intensity segments; never merge noncontiguous intervals.
 const phases=[];
 for(const s of series){
  const prev=phases.at(-1);
  if(prev&&prev.intensity===s.attack_intensity)prev.rows.push(s);
  else phases.push({intensity:s.attack_intensity,rows:[s]});
 }
 return phases.map(({intensity,rows})=>({start:rows[0].step,end:rows.at(-1).step,intensity,
  methods:TRUST_METHOD_IDS.map(m=>traceMetric(rows,m,tolerance))}));
}
export function pairedEffect(series,tolerance){
 const both=series.filter(s=>finite(s.trimmed_unweighted)&&finite(s.proposed_robust));
 const m3=traceMetric(both,"trimmed_unweighted",tolerance),m4=traceMetric(both,"proposed_robust",tolerance);
 return {paired_steps:both.length,delta:both.length?m3.rmse-m4.rmse:null,
  relative:both.length&&m3.rmse>0?(m3.rmse-m4.rmse)/m3.rmse:null,
  improved:both.filter(s=>Math.abs(s.trimmed_unweighted-s.truth)>Math.abs(s.proposed_robust-s.truth)).length,
  worsened:both.filter(s=>Math.abs(s.trimmed_unweighted-s.truth)<Math.abs(s.proposed_robust-s.truth)).length};
}
export function detectionTimeline(series,audit,events,agents){
 const byId=new Map(agents.map(a=>[a.agent,a]));
 const detected=new Map(),opportunity=new Map(),falseAt=new Map();
 for(const r of audit.records){if(r.attack_opportunity_step!=null)opportunity.set(r.attack_opportunity_step,(opportunity.get(r.attack_opportunity_step)||0)+1);
  if(r.detected){const t=r.attack_opportunity_step+r.delay_steps;detected.set(t,(detected.get(t)||0)+1);}}
 for(const e of events){if(byId.get(e.agent)?.byzantine===false&&!falseAt.has(e.agent))falseAt.set(e.agent,e.step);}
 const fpByStep=new Map();for(const t of falseAt.values())fpByStep.set(t,(fpByStep.get(t)||0)+1);
 let tp=0,eligible=0,fp=0;
 return series.map(s=>{tp+=detected.get(s.step)||0;eligible+=opportunity.get(s.step)||0;fp+=fpByStep.get(s.step)||0;
  return {step:s.step,tp,fn:eligible-tp,fp,tn:audit.honest_count-fp,eligible,tpr:ratio(tp,eligible),fpr:ratio(fp,audit.honest_count)};});
}
export function errorSeries(series){
 return series.map(s=>{
  const out={step:s.step,attack_intensity:s.attack_intensity};
  for(const m of TRUST_METHOD_IDS){out[m]=finite(s[m])?Math.abs(s[m]-s.truth):null;out[m+"_relative"]=finite(s[m])&&s.truth!==0?Math.abs(s[m]-s.truth)/Math.abs(s.truth):null;}
  out.delta=finite(out.trimmed_unweighted)&&finite(out.proposed_robust)?out.trimmed_unweighted-out.proposed_robust:null;
  return out;
 });
}

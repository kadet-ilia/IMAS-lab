import {TRUST_METHOD_IDS as METHODS} from "./trustMethods.js";
import {summarizeSample} from "./e1MonteCarlo.js";
export const E1_PANEL_SCHEMA=1;
const finite=Number.isFinite;
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const sorted=a=>a.filter(finite).sort((a,b)=>a-b);
const q=(a,p)=>{if(!a.length)return null;const t=(a.length-1)*p,i=Math.floor(t);return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(t-i);};
const frac=(a,b)=>b>0?a/b:null;
export const E1_GROUP_FIELDS=Object.freeze(["rep_honest","rep_bad","isolation_honest","isolation_bad","honest_n","bad_n","tp","fp","eligible","honest_total","active_honest","active_bad","honest_available","bad_available"]);
export const E1_DISTRIBUTION_METRICS=Object.freeze(["rmse_to_truth","mae_to_truth","bias","probability_correct","probability_incorrect","decision_coverage","abstention_probability","accuracy_accepted","p95_abs_error","es95_abs_error"]);
// Pre-evidence reputation and post-evidence isolation index, both over
// the same active-before cohort. Labels are simulation-only, never input to decisions.
export function groupTelemetry({rep,newScores,running,active,eligible,bad,isolatedAt,firstAttackIsolationAt,attackOpportunity,step,robustness}){
 let h=0,b=0,rh=0,rb=0,sh=0,sb=0,tp=0,fp=0,exposed=0,ht=0,ah=0,ab=0;
 for(let i=0;i<bad.length;i++){
  if(bad[i]){
   if(running[i]){b++;rb+=rep[i];sb+=newScores[i];}
   if(attackOpportunity[i]!==null&&attackOpportunity[i]<=step){exposed++;if(firstAttackIsolationAt[i]!==null&&firstAttackIsolationAt[i]<=step)tp++;}
   if(eligible[i]&&active[i])ab++;
  }else{
   ht++;if(running[i]){h++;rh+=rep[i];sh+=newScores[i];}
   if(isolatedAt[i]!==null&&isolatedAt[i]<=step)fp++;
   if(eligible[i]&&active[i])ah++;
  }
 }
 return {rep_honest:frac(rh,h),rep_bad:frac(rb,b),isolation_honest:frac(sh,h),isolation_bad:frac(sb,b),honest_n:h,bad_n:b,
  tp,fp,eligible:exposed,honest_total:ht,active_honest:ah,active_bad:ab,honest_available:robustness.honest_available,bad_available:robustness.byzantine_available};
}
export function absoluteTail(errors){
 const a=sorted(errors),n=a.length;
 if(!n)return {p95_abs_error:null,es95_abs_error:null,max_abs_error:null,tail_accepted_n:0};
 // Empirical upper 5% mass with fractional boundary weight.
 const mass=.05*n,k=Math.floor(mass),remainder=mass-k;
 let tail=0;for(let i=0;i<k;i++)tail+=a[n-1-i];
 if(remainder>0)tail+=remainder*a[n-1-k];
 return {p95_abs_error:q(a,.95),es95_abs_error:tail/mass,max_abs_error:a[n-1],tail_accepted_n:n};
}
function sampleBands(values){
 const a=sorted(values),s=summarizeSample(a);
 return {...s,median:q(a,.5),q05:q(a,.05),q25:q(a,.25),q75:q(a,.75),q95:q(a,.95)};
}
export function tickAnalytics(paths,c){
 if(!paths.length)return [];
 const R=paths.length,T=paths[0].length,result=[];
 for(let t=0;t<T;t++){
  const steps=paths.map(p=>p[t]),row={step:steps[0].step,attack_intensity:steps[0].attack_intensity,run_count:R,methods:{},groups:{},isolation:{}};
  for(const method of METHODS){
   const errors=steps.filter(s=>finite(s[method])).map(s=>s[method]-s.truth);
   const n=errors.length,correct=errors.filter(e=>Math.abs(e)<=c.correctness_tolerance).length;
   row.methods[method]={rmse:n?Math.sqrt(avg(errors.map(e=>e*e))):null,bias:avg(errors),coverage:n/R,correct:correct/R,incorrect:(n-correct)/R,abstention:(R-n)/R,n};
  }
  for(const field of E1_GROUP_FIELDS)row.groups[field]=sampleBands(steps.map(s=>s.mc?.[field]));
  const rate=(a,b)=>sampleBands(steps.map(s=>s.mc?frac(s.mc[a],s.mc[b]):null));
  row.isolation={tpr:rate("tp","eligible"),fpr:rate("fp","honest_total"),honest_retained:rate("active_honest","honest_total")};
  result.push(row);
 }return result;
}
export function pairedRows(rows,metric="rmse_to_truth"){
 const byRun=new Map();for(const r of rows){const pair=byRun.get(r.run)||{};pair[r.method]=r[metric];byRun.set(r.run,pair);}
 return [...byRun].sort((a,b)=>a[0]-b[0]).filter(([,p])=>finite(p.trimmed_unweighted)&&finite(p.proposed_robust))
  .map(([run,p])=>({run,m3:p.trimmed_unweighted,m4:p.proposed_robust,delta:p.trimmed_unweighted-p.proposed_robust}));
}
export function empiricalDistributions(rows){
 return E1_DISTRIBUTION_METRICS.map(metric=>({metric,methods:METHODS.map(method=>{
  const values=sorted(rows.filter(r=>r.method===method).map(r=>r[metric]));
  const n=values.length,ecdf=[];for(let i=0;i<n;){let j=i+1;while(j<n&&values[j]===values[i])j++;ecdf.push({x:values[i],p:j/n});i=j;}
  return {method,n,min:values[0]??null,max:values.at(-1)??null,q05:q(values,.05),q25:q(values,.25),median:q(values,.5),q75:q(values,.75),q95:q(values,.95),ecdf};
 })}));
}
export function convergenceRows(rows){
 const byRun=new Map();for(const r of rows){const m=byRun.get(r.run)||{};m[r.method]=r.rmse_to_truth;byRun.set(r.run,m);}
 const keys=[...METHODS,"delta"],stats=Object.fromEntries(keys.map(k=>[k,{n:0,mean:0,m2:0}]));
 return [...byRun].sort((a,b)=>a[0]-b[0]).map(([run,m],i)=>{
  const row={completed:i+1,run};
  for(const k of keys){
   const value=k==="delta"?(finite(m.trimmed_unweighted)&&finite(m.proposed_robust)?m.trimmed_unweighted-m.proposed_robust:null):m[k],a=stats[k];
   if(finite(value)){a.n++;const d=value-a.mean;a.mean+=d/a.n;a.m2+=d*(value-a.mean);}
   const ci=a.n>1?1.959963984540054*Math.sqrt(Math.max(0,a.m2/(a.n-1))/a.n):null;
   row[k]={n:a.n,mean:a.n?a.mean:null,ci95:ci};
  }return row;
 });
}
// Scalar primary archive, deliberately separate from the full agent matrices.
// Every completed run is retained. The archive is column-oriented and contains
// only fields actually used by panel computations, not invented or imputed values.
export function primaryArchive(completed){
 const fields=["step","truth","attack_intensity",...METHODS,...E1_GROUP_FIELDS,"conditional_trim_guarantee"];
 const runs=completed.map(task=>{
  const path=task.trajectory||[],cols=Object.fromEntries(fields.map(k=>[k,[]]));
  for(const s of path)for(const k of fields){
   const v=k==="conditional_trim_guarantee"?s.robustness?.[k]:E1_GROUP_FIELDS.includes(k)?s.mc?.[k]:s[k];
   cols[k].push(typeof v==="boolean"||finite(v)?v:null);
  }
  return {run:task.rows[0]?.run??null,columns:cols};
 });
 return {schemaVersion:1,fields,runs,scope:"scalar step-level inputs to E1 panel; no observation matrices or original proposal vectors"};
}
export function buildE1Panel(completed,rows,c){
 const paths=completed.map(t=>t.trajectory),telemetry=paths.every(p=>p.every(s=>s.mc!==undefined));
 return {schemaVersion:E1_PANEL_SCHEMA,telemetry_complete:telemetry,ticks:tickAnalytics(paths,c),
  distributions:empiricalDistributions(rows),paired_rmse:pairedRows(rows),convergence:convergenceRows(rows),
  primary_archive:{...primaryArchive(completed),configuration:c,scenario:rows[0]?.scenario??null,model_version:rows[0]?.modelVersion??null},
  semantics:{tick_rmse:"root of mean squared errors over accepted runs at each tick; not mean of run RMSE",trust:"mean of per-run active-before group means; quantile bands across runs; no dormant/isolated identities in cohort",isolation:"cumulative unique first detections after opportunity; false honest isolations ever; mean of valid run rates",convergence:"prefix normal intervals are descriptive, not confidence sequences; run IDs sorted; missing pairs not imputed",tail:"per-run empirical P95 and upper 5% mass of accepted absolute errors; mean of per-run values; small tail unstable"}};
}

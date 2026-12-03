export function robustnessStep(values,available,bad,k){
 const ids=values.map((_,i)=>i).filter(i=>available[i]&&Number.isFinite(values[i]));
 const n=ids.length,f=ids.filter(i=>bad[i]).length,ke=n?Math.min(k,Math.floor((n-1)/2)):null;
 return {available_count:n,byzantine_available:f,honest_available:n-f,effective_trim_each_side:ke,
  honest_majority:n? n>2*f:null,sufficient_trim:n?ke>=f:null,nonempty_remainder:n?n>2*ke:false,
  retained_count:n?n-2*ke:0,conditional_trim_guarantee:n?n>2*f&&ke>=f&&n>2*ke:null};
}

export function isolationAudit(agents,series,configuration){
 const end=series.at(-1)?.step??0;
 const attackTicks=series.filter(s=>s.attack_active===1).map(s=>s.step);
 const first=attackTicks[0]??null,firstSybil=attackTicks.find(step=>step>=configuration.sybil_activation_step)??null;
 const honest=agents.filter(a=>!a.byzantine),bad=agents.filter(a=>a.byzantine);
 const records=bad.map(a=>{
  const onset=a.sybil?firstSybil:first;
  const detected=onset!==null&&Number.isInteger(a.first_attack_isolation_at)&&a.first_attack_isolation_at>=onset;
  return {agent:a.agent,attack_opportunity_step:onset,detected,delay_steps:detected?a.first_attack_isolation_at-onset:null,
   right_censored:onset!==null&&!detected,observation_steps:onset===null?null:end-onset,
   premature_isolation:a.isolated_at!==null&&(onset===null||a.isolated_at<onset)};
 });
 const eligible=records.filter(a=>a.attack_opportunity_step!==null),found=eligible.filter(a=>a.detected);
 const fp=honest.filter(a=>a.isolated_at!==null).length;
 return {first_attack_step:first,attack_eligible_count:eligible.length,total_byzantine:bad.length,
  detected_count:found.length,undetected_count:eligible.length-found.length,unexposed_count:bad.length-eligible.length,
  detection_rate:eligible.length?found.length/eligible.length:null,
  mean_detection_delay_steps:found.length?found.reduce((s,a)=>s+a.delay_steps,0)/found.length:null,
  all_detected_delay_steps:eligible.length&&found.length===eligible.length?Math.max(...found.map(a=>a.attack_opportunity_step+a.delay_steps))-first:null,
  right_censored_count:eligible.length-found.length,premature_byzantine_count:records.filter(a=>a.premature_isolation).length,
  honest_count:honest.length,false_honest_count:fp,false_honest_rate:honest.length?fp/honest.length:null,
  isolated_current:agents.filter(a=>!a.active&&a.isolated_at!==null).length,
  honest_active_final:honest.filter(a=>a.active).length,
  records};
}

export function traceMetric(series,method,tolerance){
 const v=series.filter(s=>Number.isFinite(s[method]));
 const e=v.map(s=>s[method]-s.truth),n=series.length;
 const correct=e.filter(x=>Math.abs(x)<=tolerance).length;
 const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 return {method,step_count:n,accepted_steps:v.length,correct_steps:correct,
  probability_correct:n?correct/n:null,decision_coverage:n?v.length/n:null,
  abstention_probability:n?1-v.length/n:null,accuracy_accepted:v.length?correct/v.length:null,
  mae:avg(e.map(Math.abs)),rmse:e.length?Math.sqrt(avg(e.map(x=>x*x))):null,bias:avg(e)};
}

export function auditTrace(result,methods,accumulatorRows=[]){
 const issues=[],check=(v,k)=>{if(!v)issues.push(k)},near=(a,b)=>a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));
 const c=result.configuration;
 for(const m of methods){
  const expected=traceMetric(result.series,m,c.correctness_tolerance),actual=result.metrics.find(x=>x.method===m);
  check(Boolean(actual),"missing_method:"+m);
  if(actual)for(const k of Object.keys(expected).filter(k=>k!=="method"))check(near(actual[k],expected[k]),m+":"+k);
  const original=accumulatorRows.find(x=>x.method===m);
  if(accumulatorRows.length){check(Boolean(original),"missing_accumulator:"+m);if(original){for(const [k,source] of Object.entries({rmse:"rmse_to_truth",mae:"mae_to_truth",bias:"bias",probability_correct:"probability_correct",decision_coverage:"decision_coverage",abstention_probability:"abstention_probability",accuracy_accepted:"accuracy_accepted"}))check(near(actual?.[k],original[source]),m+":accumulator:"+k);}}
 }
 for(const s of result.series){
  check(s.attack_active===Number(s.attack_intensity>0),"attack:"+s.step);
  const r=s.robustness;
  check(Boolean(r),"robustness:"+s.step);
  if(r){const n=r.available_count,f=r.byzantine_available,k=n?Math.min(c.trim_each_side,Math.floor((n-1)/2)):null;
   check(n===s.available_agents&&r.honest_available+f===n&&Number.isInteger(f)&&f>=0&&f<=n&&r.effective_trim_each_side===k&&r.retained_count===(n?n-2*k:0)&&r.honest_majority===(n?n>2*f:null)&&r.sufficient_trim===(n?k>=f:null)&&r.nonempty_remainder===(n?n>2*k:false)&&r.conditional_trim_guarantee===(n?n>2*f&&k>=f&&n>2*k:null),"trim:"+s.step);
  }
 }
 const d=isolationAudit(result.agents,result.series,c);
 for(const k of Object.keys(d).filter(k=>k!=="records"))check(near(result.isolation_audit[k],d[k]),"isolation:"+k);
 return {valid:issues.length===0,issues};
}

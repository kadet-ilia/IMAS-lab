// ROB-P0: scientific presentation contract. No changes to the decision rules.
export const ROBUST_METHODOLOGY_SCHEMA="robustness-methodology-1";
export const ROBUST_DEFAULTS=Object.freeze({robustRiskMax:.8,robustCoverageMin:.3,robustFNMax:.1,robustFPMax:.1,robustViolationMax:.01});
export const CRITERIA=Object.freeze([["loss","robustRiskMax","max"],["coverage","robustCoverageMin","min"],["fn","robustFNMax","max"],["fp","robustFPMax","max"],["violation","robustViolationMax","max"]].map(Object.freeze));
const finite=Number.isFinite,TOL=1e-12;
export const METRIC_SEMANTICS=Object.freeze({
 loss:{unit:"cost/request",denominator:"all"},
 coverage:{unit:"probability",denominator:"all"},
 fn:{unit:"probability",denominator:"threat"},
 fp:{unit:"probability",denominator:"no_threat"},
 violation:{unit:"probability",denominator:"all"},
 autoError:{unit:"probability",denominator:"automatic"},
 violationGivenAuto:{unit:"probability",denominator:"automatic"}
});
export const criterionLimit=(c,k)=>c[k]??ROBUST_DEFAULTS[k];
export const validMetric=(k,v)=>finite(v)&&v>=-TOL&&(k==="loss"||v<=1+TOL);
const validLimit=(k,v)=>finite(v)&&v>=0&&(k==="loss"||v<=1);
const bad=(v,t,d)=>d==="min"?v<t-TOL:v>t+TOL;
export function criterionStatus(c,row){
 const failed=[],missing=[];
 for(const [k,l,d] of CRITERIA){const v=row[k],t=criterionLimit(c,l);
  if(!validMetric(k,v)||!validLimit(k,t))missing.push(k);
  else if(bad(v,t,d))failed.push(k);
 }
 return {status:failed.length?"violated":missing.length?"unknown":"admissible",failed,missing};
}
// A positive margin is a conservative reserve, not a weighted score.
// Loss is normalized by the configured maximum one-request loss; probabilities by 1.
export function criterionEvidence(c,k,observed,conservative,optimistic,complete){
 const [,l,d]=CRITERIA.find(v=>v[0]===k),limit=criterionLimit(c,l),scale=k==="loss"?Math.max(c.b,c.f,c.d,c.c):1;
 const valid=v=>validMetric(k,v)&&validLimit(k,limit);
 const slack=complete&&valid(conservative)?(d==="min"?conservative-limit:limit-conservative):null;
 return {metric:k,limit,direction:d,observed:validMetric(k,observed)?observed:null,conservative:complete&&valid(conservative)?conservative:null,optimistic:valid(optimistic)?optimistic:null,slack,scale:finite(scale)&&scale>0?scale:null,normalizedSlack:finite(slack)&&finite(scale)&&scale>0?slack/scale:null,
 status:valid(optimistic)&&bad(optimistic,limit,d)?"violated":complete&&valid(conservative)&&!bad(conservative,limit,d)?"admissible":"unknown"};
}
export function summarizeCriterionEvidence(rows){
 const all=CRITERIA.every(([k])=>rows.filter(r=>r.metric===k).length===1)&&rows.length===CRITERIA.length;
 const full=all&&rows.every(r=>finite(r.normalizedSlack));
 const minSlack=full?Math.min(...rows.map(r=>r.normalizedSlack)):null;
 return {status:rows.some(r=>r.status==="violated")?"violated":all&&rows.every(r=>r.status==="admissible")?"admissible":"unknown",
 minSlack,limiting:full?rows.filter(r=>Math.abs(r.normalizedSlack-minSlack)<=TOL).map(r=>r.metric):[],failed:rows.filter(r=>r.status==="violated").map(r=>r.metric),unknown:rows.filter(r=>r.status!=="admissible"&&r.status!=="violated").map(r=>r.metric),scaleScope:"max_request_cost_or_unit_probability"};
}
// Partial plans are legitimate. Duplicates or off-plan records are not additional independent repeats.
export function unitKey(u){
 return JSON.stringify([u.kind??null,u.stress??null,u.x??null,u.case??null,u.family??null,u.rep??null]);
}
export function assertPlannedRecords(records,plan){
 const keys=new Set(plan.map(unitKey)),seen=new Set();
 if(keys.size!==plan.length)throw Error("Robustness: duplicate planned unit");
 for(const r of records){const k=unitKey(r.unit);if(!keys.has(k)||seen.has(k))throw Error("Robustness: duplicate or off-plan result "+k);seen.add(k);
  for(const rows of [r.robustComparison,r.summary]){
   if(!Array.isArray(rows))continue;
   const ids=rows.map(v=>JSON.stringify([v.variantId??v.method,v.policyMode??v.policyScope??null]));
   if(new Set(ids).size!==ids.length)throw Error("Robustness: duplicate policy result "+k);
  }
 }
}
// A valid per-policy assumption does not certify a partial aggregate.
export function aggregateCertificateScope(rows,expected,claimed=true){
 if(!claimed)return "not_claimed";
 if(rows.some(r=>r.certificateScope==="not_applicable"))return "not_applicable";
 if(rows.length!==expected||!expected)return "unknown";
 if(rows.every(r=>r.certificateScope==="conditional_pointwise"))return "conditional_pointwise";
 if(rows.every(r=>["conditional_pointwise","synthetic_membership_only"].includes(r.certificateScope)))return "synthetic_membership_only";
 if(rows.every(r=>r.certificateScope==="not_claimed"))return "not_claimed";
 return "unknown";
}
// Prefix only on the discrete, fully observed nested grid; never interpolate.
export function cubeBoundary(points,levels,dimensions,field){
 let prefix=null,firstViolation=null,firstUnknown=null;
 for(let k=0;k<levels;k++){
  const h=k/(levels-1),required=points.filter(v=>v.values.every(x=>x<=h+TOL));
  if(required.some(v=>v[field]==="violated")){firstViolation=h;break;}
  if(required.length!==(k+1)**dimensions||required.some(v=>v[field]!=="admissible"||!v.complete)){firstUnknown=h;break;}
  prefix=h;
 }
 return {prefix,firstViolation,firstUnknown,scope:"discrete_nested_grid_only"};
}

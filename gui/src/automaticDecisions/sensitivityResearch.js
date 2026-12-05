// E2 A2 P2: research diagnostics. No policy or published estimator is replaced.
export const RESEARCH_SCHEMA="e2-a2-research-p2-1";
const finite=Number.isFinite,eps=1e-10,core=["loss","coverage","fn","fp"],methods=[3,4,6,7,8,9,11];
export function quantileSorted(a,p){if(!a.length)return null;const k=p*(a.length-1),i=Math.floor(k);return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(k-i);}
export function interval(values,requested,alpha){
 const a=values.filter(finite).sort((x,y)=>x-y),valid=a.length;
 if(!Number.isInteger(requested)||requested<1||!(alpha>0&&alpha<1)||valid<Math.ceil(.9*requested)||requested*alpha/2<1)return {low:null,high:null,valid,requested};
 return {low:quantileSorted(a,alpha/2),high:quantileSorted(a,1-alpha/2),valid,requested};
}
// Paired resampling of the same block indices; family = all d(d-1)/2 differences
// for ONE method/metric/profile. Bonferroni percentile intervals are approximate.
export function rankEvidence(point,samples,alpha,requested){
 const d=point.length,pairs=d*(d-1)/2,ok=point.every(finite)&&d>=2;
 const valid=samples.filter(a=>a.length===d&&a.every(finite)),top=Array(d).fill(0);
 for(const a of valid){const mx=Math.max(...a),w=a.map((v,i)=>Math.abs(v-mx)<=eps?i:-1).filter(i=>i>=0);for(const i of w)top[i]+=1/w.length;}
 const comparisons=[];
 for(let i=0;i<d;i++)for(let j=i+1;j<d;j++){
  const z=interval(valid.map(a=>a[i]-a[j]),requested,alpha/Math.max(1,pairs));if(!ok){z.low=null;z.high=null;}
  comparisons.push({i,j,delta:ok?point[i]-point[j]:null,...z});
 }
 const leader=ok&&valid.length>=Math.ceil(.9*requested)&&point.filter(v=>Math.abs(v-Math.max(...point))<=eps).length===1?point.indexOf(Math.max(...point)):null;
 const separated=leader!==null&&comparisons.filter(r=>r.i===leader||r.j===leader).every(r=>r.i===leader?finite(r.low)&&r.low>0:finite(r.high)&&r.high<0);
 return {comparisons,topShares:top.map(v=>ok&&valid.length>=Math.ceil(.9*requested)&&valid.length?v/valid.length:null),valid:valid.length,requested,alpha,familySize:pairs,leader:separated?leader:null,status:!ok||valid.length<Math.ceil(.9*requested)?"undefined":requested*alpha/(2*Math.max(1,pairs))<1?"insufficient_tail_resolution":separated?"separated_approx":"not_separated",scope:"paired_block_percentile_bonferroni_within_method_metric_profile"};
}
export function profileDifferences(a,b,alpha,requested){
 if(a.point.length!==b.point.length||a.samples.length!==b.samples.length)throw Error("Unaligned profile bootstrap");
 return a.point.map((v,i)=>{const defined=finite(v)&&finite(b.point[i]),z=interval(a.samples.map((s,j)=>finite(s[i])&&finite(b.samples[j][i])?b.samples[j][i]-s[i]:null),requested,alpha/a.point.length);if(!defined){z.low=null;z.high=null;}return {i,delta:defined?b.point[i]-v:null,...z,scope:"paired_common_latent_blocks_bonferroni_within_method_metric"};});
}
export function rankAgreement(a,b){
 if(!a.length||a.length!==b.length||!a.every(finite)||!b.every(finite))return {tau:null,topOverlap:null,concordant:0,discordant:0,ties:0};
 let concordant=0,discordant=0,ties=0,ta=0,tb=0;
 for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
  const x=Math.abs(a[i]-a[j])<=eps?0:Math.sign(a[i]-a[j]),y=Math.abs(b[i]-b[j])<=eps?0:Math.sign(b[i]-b[j]);
  if(x*y>0)concordant++;else if(x*y<0)discordant++;else{ties++;if(!x&&y)ta++;if(x&&!y)tb++;}
 }
 const den=Math.sqrt((concordant+discordant+ta)*(concordant+discordant+tb)),A=a.map((v,i)=>Math.abs(v-Math.max(...a))<=eps?i:-1).filter(i=>i>=0),B=b.map((v,i)=>Math.abs(v-Math.max(...b))<=eps?i:-1).filter(i=>i>=0);
 return {tau:den?(concordant-discordant)/den:null,topOverlap:A.filter(i=>B.includes(i)).length/new Set([...A,...B]).size,concordant,discordant,ties};
}
const key=u=>JSON.stringify([u.scenario??null,u.m??null,u.profile??null,u.i??u.point??null]);
const avg=a=>a.length&&a.every(finite)?a.reduce((s,v)=>s+v,0)/a.length:null;
const margin=(v,k,l)=>finite(v)&&finite(l[k])?(k==="coverage"?v-l[k]:l[k]-v):null;
export function domainEvidence(plan,records,R,limits){
 const groups=new Map();for(const r of records){const k=key(r.unit);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 const points=plan.map(u=>{
  const a=groups.get(key(u))??[],loc=u.scenario?{scenario:u.scenario,m:u.m}:{profile:u.profile,point:u.i,values:u.points[0].values};
  const tag=u.scenario?"scenario":"point",p=a.length===1?a[0].points.filter(v=>v.tag===tag).sort((x,y)=>x.rep-y.rep):[];
  const valid=p.length===R&&p.every((r,i)=>r.rep===i),candidates=methods.map(method=>{
   const z=valid?p.map(r=>{const s=r.comparison.filter(v=>v.method===method);return s.length===1?s[0]:null;}):[];
   const mean={},worst={};for(const k of core){const v=z.map(r=>margin(r?.[k],k,limits));mean[k]=avg(v);worst[k]=v.length&&v.every(finite)?Math.min(...v):null;}
   const defined=valid&&core.every(k=>finite(mean[k])&&finite(worst[k]));
   return {method,defined,mean,worst,meanPass:defined?core.every(k=>mean[k]>=0):null,allPass:defined?core.every(k=>worst[k]>=0):null,meanLoss:defined?avg(z.map(r=>r.loss)):null};
  });
  const choose=k=>{const v=candidates.filter(r=>r[k]===true),best=v.length?Math.min(...v.map(r=>r.meanLoss)):null;return v.filter(r=>Math.abs(r.meanLoss-best)<=eps).map(r=>r.method);};
  return {...loc,complete:valid,allMethodsDefined:candidates.every(r=>r.defined),meanMethods:choose("meanPass"),allMethods:choose("allPass"),candidates};
 });
 const profiles=[...new Set(points.map(r=>r.scenario?"S"+r.scenario:r.profile))].map(profile=>{
  const a=points.filter(r=>(r.scenario?"S"+r.scenario:r.profile)===profile);
  const byMethod=methods.map(method=>{const v=a.map(r=>r.candidates.find(x=>x.method===method));return {method,planned:v.length,defined:v.filter(x=>x.defined).length,meanPass:v.filter(x=>x.meanPass===true).length,allPass:v.filter(x=>x.allPass===true).length,meanOnly:v.filter(x=>x.meanPass===true&&x.allPass===false).length};});
  const meanOnly=a.filter(r=>r.allMethodsDefined&&r.meanMethods.length&&!r.allMethods.length).length;
  return {profile,planned:a.length,complete:a.filter(r=>r.complete).length,allMethodsDefined:a.filter(r=>r.allMethodsDefined).length,meanFeasible:a.filter(r=>r.meanMethods.length).length,allFeasible:a.filter(r=>r.allMethods.length).length,meanOnly,byMethod};
 });
 return {points,profiles,scope:"finite_plan_counts_not_probability",criterion:"means_and_all_repeats_separate",limits};
}
export function compareDomains(a,b){
 const map=new Map(b.points.map(p=>[key(p),p]));
 return a.points.map(p=>{const q=map.get(key(p));return {key:key(p),defined:p.allMethodsDefined&&q?.allMethodsDefined===true,discoveryMean:p.meanMethods,confirmationMean:q?.meanMethods??[],discoveryAll:p.allMethods,confirmationAll:q?.allMethods??[],sameMean:p.allMethodsDefined&&q?.allMethodsDefined===true?JSON.stringify(p.meanMethods)===JSON.stringify(q.meanMethods):null,sameAll:p.allMethodsDefined&&q?.allMethodsDefined===true?JSON.stringify(p.allMethods)===JSON.stringify(q.allMethods):null};});
}
// Discovery-only challenge selection: closest absolute constraint margin for the
// chosen method; prioritize actual violations on ties. No confirmation outcomes.
export function challengePoints(domain,method,n){
 const pools=core.map(metric=>domain.points.flatMap(p=>{const r=p.candidates.find(v=>v.method===method);if(!r?.defined)return [];return [{key:key(p),values:p.values??null,scenario:p.scenario??null,m:p.m??null,metric,distance:Math.abs(r.worst[metric]),violated:r.worst[metric]<0}];}).sort((a,b)=>a.distance-b.distance||Number(b.violated)-Number(a.violated)||a.key.localeCompare(b.key)));
 const picked=new Map();let progress=true;while(picked.size<n&&progress){progress=false;for(const pool of pools){while(pool.length&&picked.has(pool[0].key))pool.shift();if(pool.length&&picked.size<n){const p=pool.shift();picked.set(p.key,p);progress=true;}}}return [...picked.values()];
}

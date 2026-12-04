// E1 P2: explicit experimental designs; independent block is the inference unit.
import {TRUST_METHOD_IDS as METHODS} from "./trustMethods.js";
import {CONTROLLER,PAIR,studentCritical95} from "./e1SensitivityP0.js";
export const P2_SCHEMA="e1-sensitivity-p2-1";
const finite=Number.isFinite,seq=n=>Array.from({length:n},(_,i)=>i),avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const sd=a=>{if(a.length<2)return null;if(a.every(x=>x===a[0]))return 0;const m=avg(a);return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(a.length-1));};
const integer=(v,l,h,k)=>{if(!Number.isInteger(v)||v<l||v>h)throw Error(k+": "+l+".."+h);return v;};
const uniform=seed=>{let s=seed|0||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296;};};
const hash=(...args)=>{let h=0x9e3779b9;for(const x of args){h=Math.imul(h^(x|0),0x85ebca6b);h^=h>>>13;}return h||1;};
const quantile=(a,p)=>{const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p,k=Math.floor(i);return s[k]+(s[Math.min(k+1,s.length-1)]-s[k])*(i-k);};
const ci=a=>{const m=avg(a),s=sd(a),h=s>0?studentCritical95(a.length-1)*s/Math.sqrt(a.length):null;return {mean:m,n:a.length,sd:s,low:h===null?null:m-h,high:h===null?null:m+h};};
export const P2_MODES=["grid_p2","morris_p2","sobol_p2","confirm_p2"];
export const P2_NAMES={grid_p2:"Сетка параметров / f × b",morris_p2:"Глобальный скрининг Морриса",sobol_p2:"Глобальные индексы Соболя",confirm_p2:"Независимая контрольная серия"};
export function defaultP2Protocol(c,mode){
 const max=Math.floor((c.n_agents-1)/2);
 const factors=[{id:"n_byzantine",lo:0,hi:Math.min(max,Math.max(1,c.n_byzantine*2))},{id:"trim_each_side",lo:0,hi:Math.min(max,Math.max(1,c.trim_each_side*2))}];
 return {factors,repeats:4,blocks:16,levels:5,bootstrap:199,scope:"proposed_robust",metric:"probability_correct",limits:{rmse:.25,coverage:.95,fpr:.05,recall:.8,halfwidth:.03,gainMin:null},...(mode==="confirm_p2"?{discoverySeed:null,candidates:[Object.fromEntries(factors.map(f=>[f.id,c[f.id]]))]}:{})};
}
export function makeP2Plan(c,scenario,payload,definitions,apply,validate){
 const mode=payload.sensitivity_mode,p=payload.p2??{};
 if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).some(k=>!["factors","repeats","blocks","levels","axisValues","bootstrap","scope","metric","limits","discoverySeed","candidates"].includes(k)))throw Error("P2: неизвестное поле протокола");
 const r=integer(p.repeats??4,2,mode==="confirm_p2"?10000:100,"repeats"),blocks=integer(p.blocks??16,4,512,"blocks"),boot=integer(p.bootstrap??199,99,999,"bootstrap");
 const defaultFactors=[{id:"n_byzantine",lo:0,hi:Math.min(definitions.n_byzantine.hi,Math.max(1,c.n_byzantine*2))},{id:"trim_each_side",lo:0,hi:Math.min(definitions.trim_each_side.hi,Math.max(1,c.trim_each_side*2))}];
 const factors=p.factors??defaultFactors;
 if(!Array.isArray(factors)||factors.length<2||factors.length>6||new Set(factors.map(f=>f.id)).size!==factors.length)throw Error("P2: 2–6 различных факторов");
 for(const f of factors){if(!f||typeof f!=="object"||Object.keys(f).some(k=>!["id","lo","hi"].includes(k)))throw Error("P2: неправильное описание фактора");const d=definitions[f.id];if(!d||!finite(f.lo)||!finite(f.hi)||f.lo>=f.hi||f.lo<d.lo||f.hi>d.hi||d.integer&&(!Number.isInteger(f.lo)||!Number.isInteger(f.hi)))throw Error("P2: недопустимые границы "+f.id);}
 const metric=p.metric??"probability_correct",scope=p.scope??"proposed_robust";
 if(!["probability_correct","decision_coverage","rmse_to_truth","mae_to_truth","attack_rmse","detection_rate","false_honest_rate","trust_separation"].includes(metric)||![...METHODS,CONTROLLER,PAIR].includes(scope))throw Error("P2: неизвестный отклик");
 if((scope===CONTROLLER)!==["detection_rate","false_honest_rate","trust_separation"].includes(metric)||scope===PAIR&&!["probability_correct","decision_coverage","rmse_to_truth","mae_to_truth","attack_rmse"].includes(metric))throw Error("P2: несовместимые область и отклик");
 const limits={rmse:p.limits?.rmse??.25,coverage:p.limits?.coverage??.95,fpr:p.limits?.fpr??.05,recall:p.limits?.recall??.8,halfwidth:p.limits?.halfwidth??.03,gainMin:p.limits?.gainMin??null};
 if(p.limits!==undefined&&(!p.limits||typeof p.limits!=="object"||Array.isArray(p.limits)||Object.keys(p.limits).some(k=>!(k in limits)))||Object.entries(limits).some(([k,x])=>k==="gainMin"?x!==null&&!finite(x):!finite(x)||x<0)||limits.coverage>1||limits.fpr>1||limits.recall>1||limits.halfwidth<=0)throw Error("P2: недопустимые критерии");
 const maxTasks=Math.floor(Math.min(20000,5e9/(c.n_steps*(c.n_agents+c.n_sybil_agents)**2)));
 const rng=uniform(hash(c.seed,22021)),points=[],tasks=[],seeds=new Map();
 const add=(values,block,role,paired=false)=>{
  if(tasks.length+r>maxTasks)throw Error("P2: превышен лимит вычислительного плана "+maxTasks+" прогонов");
  let settings={...c};for(const [id,v] of Object.entries(values))settings=apply(settings,id,v);
  const index=points.length,point={index,values,block,role};
  points.push(point);
  for(let run=0;run<r;run++){
   const seed=hash(c.seed,22022,paired?block:index,run),key=(paired?block:index)+"/"+run;
   if(seeds.has(seed)&&seeds.get(seed)!==key)throw Error("P2: коллизия seed, измените исходный seed");seeds.set(seed,key);
   tasks.push({index,run,c:validate({...settings,seed,paired_exogenous_events:paired||c.paired_exogenous_events}),p2Point:point});
  }
 };
 const physical=(f,u)=>definitions[f.id].integer?f.lo+Math.min(f.hi-f.lo,Math.floor(u*(f.hi-f.lo+1))):f.lo+(f.hi-f.lo)*u;
 const draw=()=>Object.fromEntries(factors.map(f=>[f.id,physical(f,rng())]));
 let levels=null;
 if(mode==="grid_p2"){
  if(factors.length!==2)throw Error("Сетка: ровно два фактора");
  levels=factors.map((f,i)=>{
   const count=integer(p.levels??5,3,15,"levels"),raw=p.axisValues?.[i]??seq(count).map(j=>f.lo+(f.hi-f.lo)*j/(count-1));
   if(!Array.isArray(raw)||raw.length<2||raw.length>15||raw.some(x=>!finite(x)||x<f.lo||x>f.hi))throw Error("Сетка: недопустимые уровни");
   if(p.axisValues&&definitions[f.id].integer&&raw.some(x=>!Number.isInteger(x)))throw Error("Сетка: целые уровни");
   return [...new Set(raw.map(x=>definitions[f.id].integer?Math.round(x):x))].sort((a,b)=>a-b);
  });
  for(const x of levels[0])for(const y of levels[1])add({[factors[0].id]:x,[factors[1].id]:y},points.length,"grid");
 }else if(mode==="morris_p2"){
  for(let block=0;block<blocks;block++){
   // Random OAT trajectories on factor-specific four-level grids (discrete
   // factors may have fewer levels). Actual physical normalized step recorded.
   const grids=factors.map(f=>[...new Set(seq(4).map(j=>definitions[f.id].integer?Math.round(f.lo+(f.hi-f.lo)*j/3):f.lo+(f.hi-f.lo)*j/3))]);
   const start={},end={};
   factors.forEach((f,i)=>{const g=grids[i],delta=Math.min(2,g.length-1),a=Math.floor(rng()*(g.length-delta)),b=a+delta,reverse=rng()<.5;start[f.id]=g[reverse?b:a];end[f.id]=g[reverse?a:b];});
   const order=factors.map(f=>f.id);for(let i=order.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
   let current={...start};add(current,block,"start",true);
   for(const id of order){current={...current,[id]:end[id]};add(current,block,id,true);}
  }
 }else if(mode==="sobol_p2"){
  if(r%2)throw Error("Соболь: чётное число повторов для двух независимых групп");
  for(let block=0;block<blocks;block++){const a=draw(),b=draw();add(a,block,"A");add(b,block,"B");for(const f of factors)add({...a,[f.id]:b[f.id]},block,f.id);}
 }else if(mode==="confirm_p2"){
  const candidates=p.candidates;
  if(!Array.isArray(candidates)||!candidates.length||candidates.length>12||!Number.isInteger(p.discoverySeed)||p.discoverySeed< -2147483648||p.discoverySeed>2147483647||p.discoverySeed===c.seed)throw Error("Контроль: 1–12 фиксированных кандидатов, отличный от поискового seed");
  for(const candidate of candidates){if(Object.keys(candidate).sort().join()!==factors.map(f=>f.id).sort().join()||factors.some(f=>!finite(candidate[f.id])||candidate[f.id]<f.lo||candidate[f.id]>f.hi||definitions[f.id].integer&&!Number.isInteger(candidate[f.id])))throw Error("Контроль: недопустимый кандидат");add(candidate,points.length,"confirmation");}
 }else throw Error("P2: неизвестный режим");
 if(tasks.length>20000||tasks.length*c.n_steps*(c.n_agents+c.n_sybil_agents)**2>5e9)throw Error("P2: превышен лимит вычислительного плана");
 return {action:"sensitivity",mode,c,scenario,tasks,total:tasks.length,p2:{schema:P2_SCHEMA,factors,levels,points,repeats:r,blocks,bootstrap:boot,scope,metric,limits,discoverySeed:p.discoverySeed??null,designSeed:c.seed,seedPolicy:"deterministic distinct point/run seeds; Morris matched seeds within trajectory"}};
}
export function rocPr(histograms){
 const h=Array(10).fill(0),b=Array(10).fill(0);
 for(const x of histograms){if(!x)continue;for(let i=0;i<10;i++){h[i]+=x.honest[i];b[i]+=x.bad[i];}}
 const H=h.reduce((s,x)=>s+x,0),B=b.reduce((s,x)=>s+x,0);
 if(!H||!B)return {auc:null,ap:null,curve:[],honest:H,bad:B};
 let tp=0,fp=0,auc=0,ap=0;const curve=[{threshold:0,tpr:0,fpr:0,precision:null}];
 for(let i=0;i<10;i++){const prev=curve.at(-1);tp+=b[i];fp+=h[i];const tpr=tp/B,fpr=fp/H,precision=tp/(tp+fp)||0;auc+=(fpr-prev.fpr)*(tpr+prev.tpr)/2;ap+=(tpr-prev.tpr)*precision;curve.push({threshold:(i+1)/10,tpr,fpr,precision:tp+fp?precision:null});}
 return {auc,ap,curve,honest:H,bad:B,prevalence:B/(B+H),definition:"binned score, lower isolation score indicates attack; pooled dependent agent-ticks, descriptive"};
}
export function rocPrByRun(rows,bootstrap=199,seed=1){
 const hist=rows.map(x=>x.trust_agent_histogram??null),estimate=rocPr(hist),valid=[];
 const comparable=hist.filter(h=>h&&h.honest.some(v=>v>0)&&h.bad.some(v=>v>0)).length;
 if(comparable>=10&&hist.length*bootstrap<=5e6&&finite(estimate.auc)){const rng=uniform(seed);for(let i=0;i<bootstrap;i++){const e=rocPr(resample(hist,rng));if(finite(e.auc)&&finite(e.ap))valid.push(e);}}
 const bounds=k=>valid.length>=.95*bootstrap?[quantile(valid.map(e=>e[k]),.025),quantile(valid.map(e=>e[k]),.975)]:[null,null];
 const [auc_low,auc_high]=bounds("auc"),[ap_low,ap_high]=bounds("ap");
 return {...estimate,auc_low,auc_high,ap_low,ap_high,runClusters:hist.length,comparableRunClusters:comparable,bootstrapValid:valid.length,intervalLimit:"unadjusted cluster bootstrap by independent run; binned score conditional on common active attack ticks"};
}
export function kaplanMeier(records){
 const a=records.filter(x=>x.attack_opportunity_step!==null).map(x=>({time:x.detected?x.delay_steps:x.observation_steps,event:x.detected}));
 if(a.some(x=>!Number.isInteger(x.time)||x.time<0))throw Error("P2 survival: invalid time");
 const counts=new Map();for(const x of a){if(!counts.has(x.time))counts.set(x.time,{events:0,censored:0});counts.get(x.time)[x.event?"events":"censored"]++;}
 const times=[...counts.keys()].sort((x,y)=>x-y);let risk=a.length,s=1;
 const curve=times.map(time=>{const {events,censored}=counts.get(time);const atRisk=risk;s*=1-events/risk;risk-=events+censored;return {time,atRisk,events,censored,survival:s};});
 return {n:a.length,events:a.filter(x=>x.event).length,censored:a.filter(x=>!x.event).length,unexposed:records.length-a.length,premature:records.filter(x=>x.premature_isolation===true).length,median:curve.find(x=>x.survival<=.5)?.time??null,curve,definition:"time from first attack opportunity; tied events before censoring; pooled agent records descriptive, not independent"};
}
function restrictedMean(curve,tau){let last=0,s=1,area=0;for(const x of curve){if(x.time>tau)break;area+=(x.time-last)*s;last=x.time;s=x.survival;}return area+(tau-last)*s;}
export function survivalByRun(rows,bootstrap=199,seed=1){
 const groups=rows.map(x=>x.detection_records||[]),records=groups.flat(),eligible=records.filter(x=>x.attack_opportunity_step!==null),km=kaplanMeier(records);
 const tau=eligible.length?eligible.reduce((m,x)=>Math.min(m,x.observation_steps),Infinity):null;
 const rmst=tau!==null?restrictedMean(km.curve,tau):null;
 const exposedGroups=groups.filter(g=>g.some(x=>x.attack_opportunity_step!==null));
 let valid=[];const affordable=records.length*bootstrap<=5e6;if(exposedGroups.length>=10&&tau>0&&affordable){const rng=uniform(seed);for(let i=0;i<bootstrap;i++){const a=resample(groups,rng).flat(),k=kaplanMeier(a);if(k.n)valid.push(restrictedMean(k.curve,tau));}}
 return {...km,tau,rmst,rmst_low:valid.length>=.95*bootstrap?quantile(valid,.025):null,rmst_high:valid.length>=.95*bootstrap?quantile(valid,.975):null,bootstrapValid:valid.length,bootstrapSkipped:!affordable?"computational_limit":exposedGroups.length<10?"fewer_than_10_exposed_run_clusters":tau<=0?"zero_followup":null,runClusters:groups.length,exposedRunClusters:exposedGroups.length,intervalLimit:"cluster bootstrap by run; descriptive, unadjusted; horizon min potential follow-up"};
}
const cov=(a,b)=>{if(a.length<2)return null;const ma=avg(a),mb=avg(b);return a.reduce((s,x,i)=>s+(x-ma)*(b[i]-mb),0)/(a.length-1);};
export function sobolEstimate(blocks,factors){
 if(blocks.length<2)return null;
 const variance=(cov(blocks.map(x=>x.A[0]),blocks.map(x=>x.A[1]))+cov(blocks.map(x=>x.B[0]),blocks.map(x=>x.B[1])))/2;
 if(!(variance>1e-14))return {variance,indices:factors.map(id=>({factor:id,first:null,total:null}))};
 return {variance,indices:factors.map(id=>({
  factor:id,first:(cov(blocks.map(x=>x.B[0]),blocks.map(x=>x[id][1]))+cov(blocks.map(x=>x.B[1]),blocks.map(x=>x[id][0])))/(2*variance),
  total:avg(blocks.map(x=>(x.A[0]-x[id][0])*(x.A[1]-x[id][1])))/(2*variance)
 }))};
}
const resample=(a,rng)=>seq(a.length).map(()=>a[Math.floor(rng()*a.length)]);
function bootstrapIntervals(blocks,factors,B,seed){
 const rng=uniform(seed),samples=seq(B).map(()=>sobolEstimate(resample(blocks,rng),factors));
 return factors.map((factor,i)=>{const valid=samples.filter(x=>finite(x?.indices[i].first)&&finite(x?.indices[i].total));return {factor,valid:valid.length,first_low:valid.length>=.95*B?quantile(valid.map(x=>x.indices[i].first),.025):null,first_high:valid.length>=.95*B?quantile(valid.map(x=>x.indices[i].first),.975):null,total_low:valid.length>=.95*B?quantile(valid.map(x=>x.indices[i].total),.025):null,total_high:valid.length>=.95*B?quantile(valid.map(x=>x.indices[i].total),.975):null};});
}
export function operatorDecomposition(rows){
 const by=new Map();for(const r of rows){const key=r.design_index+"/"+r.run;if(!by.has(key))by.set(key,{});by.get(key)[r.method]=r.rmse_to_truth;}
 const pairs=[...by.values()].filter(g=>METHODS.every(m=>finite(g[m]))).map(g=>{const [a,b,c,d]=METHODS.map(m=>g[m]);return {weight_without_trim:a-b,weight_with_trim:c-d,trim_without_weight:a-c,trim_with_weight:b-d,interaction:(c-d)-(a-b),total:a-d};});
 return Object.fromEntries(["weight_without_trim","weight_with_trim","trim_without_weight","trim_with_weight","interaction","total"].map(k=>[k,ci(pairs.map(x=>x[k]))]));
}
export function gridSlices(grid,factors,levels,metric="response"){
 if(!levels||factors.length!==2)return [];
 return factors.flatMap((f,i)=>levels[1-i].map(fixed=>{
  const other=factors[1-i].id,points=levels[i].map(x=>{
   const row=grid.find(r=>r.values[f.id]===x&&r.values[other]===fixed),s=row?.stats[metric];
   return {x,mean:s?.mean??null,low:s?.low??null,high:s?.high??null,n:s?.n??0,point:row?.index??null};
  });
  const slopes=points.slice(1).map((b,j)=>{const a=points[j];return {from:a.x,to:b.x,value:finite(a.mean)&&finite(b.mean)?(b.mean-a.mean)/(b.x-a.x):null};});
  const curvature=slopes.slice(1).map((b,j)=>({x:points[j+1].x,value:finite(b.value)&&finite(slopes[j].value)?2*(b.value-slopes[j].value)/(points[j+2].x-points[j].x):null}));
  return {factor:f.id,fixedFactor:other,fixed,points,slopes,curvature,interpretation:"descriptive divided differences between observed nodes; not derivatives or significance"};
 }));
}
export function assembleP2(plan,scoped,partial){
 const p=plan.p2,{metric,scope,repeats:r,points,factors,limits}=p,ids=factors.map(f=>f.id);
 const taskMap=new Map(plan.tasks.map(t=>[t.index+"/"+t.run,t]));
 for(const row of scoped.aggregators){const t=taskMap.get(row.design_index+"/"+row.run);if(!t||row.seed!==t.c.seed||row.block!==t.p2Point.block||row.role!==t.p2Point.role||Object.entries(t.p2Point.values).some(([k,v])=>row["factor_"+k]!==v))throw Error("P2: несовпадение результата с протоколом");}
 const rows=scope===CONTROLLER?scoped.shared:scope===PAIR?scoped.pairs:scoped.aggregators.filter(x=>x.method===scope);
 const by=new Map();for(const row of rows){if(!by.has(row.design_index))by.set(row.design_index,[]);by.get(row.design_index).push(row);}
 const source=point=>(by.get(point.index)||[]).slice().sort((a,b)=>a.run-b.run);
 const values=point=>source(point).map(x=>x[metric]);
 const completeValues=point=>{const a=values(point);return a.length===r&&a.every(finite)?a:null;};
 const indexRows=a=>{const m=new Map();for(const x of a){if(!m.has(x.design_index))m.set(x.design_index,[]);m.get(x.design_index).push(x);}return m;};
 const aggregates=indexRows(scoped.aggregators),shared=indexRows(scoped.shared),pairs=indexRows(scoped.pairs);
 const grid=points.map(point=>{
  const arms=aggregates.get(point.index)||[],rr=arms.filter(x=>x.method==="proposed_robust"),ss=shared.get(point.index)||[],pair=pairs.get(point.index)||[];
  const stat=(a,k)=>ci(a.map(x=>x[k]).filter(finite));
  const stats={rmse:stat(rr,"rmse_to_truth"),coverage:stat(rr,"decision_coverage"),fpr:stat(ss,"false_honest_rate"),recall:stat(ss,"detection_rate"),gain:stat(pair,"rmse_to_truth"),trim:stat(ss,"trim_guarantee_rate"),response:ci(values(point).filter(finite))};
  const exposed=ss.some(x=>x.attack_eligible_count>0);
  const requirements=[["rmse","max",limits.rmse],["coverage","min",limits.coverage],["fpr","max",limits.fpr],...(exposed?[["recall","min",limits.recall]]:[]),...(limits.gainMin!==null?[["gain","min",limits.gainMin]]:[])];
  const defined=requirements.every(([k])=>stats[k].n===r);
  const feasible=defined?requirements.every(([k,dir,l])=>dir==="max"?stats[k].mean<=l:stats[k].mean>=l):null;
  // Conservative, distribution-free simultaneous Hoeffding bounds for bounded
  // run responses. RMSE is bounded by the safe action domain, conditional
  // missingness disqualifies confirmation. No selection on confirmation data.
  const rangeRMSE=Math.max(Math.abs(plan.c.safe_action_min-plan.c.desired_action),Math.abs(plan.c.safe_action_max-plan.c.desired_action));
  const family=points.length*(limits.gainMin===null?4:5),alpha=.05/family;
  const responseRange=k=>k==="rmse"?rangeRMSE:k==="gain"?2*rangeRMSE:1;
  const bound=(k,dir)=>{const st=stats[k],width=responseRange(k)*Math.sqrt(Math.log(1/alpha)/(2*r));if(st.n!==r)return null;const lower=k==="gain"?-rangeRMSE:0,upper=k==="gain"||k==="rmse"?rangeRMSE:1;return dir==="max"?Math.min(upper,st.mean+width):Math.max(lower,st.mean-width);};
  const requiredR=(k,dir,l)=>{const m=stats[k].mean;if(!finite(m))return null;const lower=k==="gain"?-rangeRMSE:0,upper=k==="gain"||k==="rmse"?rangeRMSE:1;if(dir==="max"?l>=upper:l<=lower)return 2;const margin=dir==="max"?l-m:m-l;return margin>0?Math.max(2,Math.ceil(responseRange(k)**2*Math.log(1/alpha)/(2*margin**2))):null;};
  const exposureKnown=ss.length===r&&ss.every(x=>Number.isInteger(x.attack_eligible_count))&&(!exposed||ss.every(x=>x.attack_eligible_count>0));
  const confirmed=plan.mode==="confirm_p2"&&!partial&&defined&&exposureKnown&&requirements.every(([k,dir,l])=>dir==="max"?bound(k,dir)<=l:bound(k,dir)>=l);
  const precision=Object.fromEntries(Object.entries(stats).map(([k,s])=>[k,s.low===null?null:Math.max(2,Math.ceil(s.n*((s.high-s.low)/2/limits.halfwidth)**2))]));
  const sufficient=Object.fromEntries(Object.entries(stats).map(([k,s])=>[k,s.low===null?null:s.n===r&&(s.high-s.low)/2<=limits.halfwidth]));
  const gainStatus=stats.gain.n!==r?"undefined":stats.gain.low===null?"descriptive_only":stats.gain.low>0?"positive_interval":stats.gain.high<0?"negative_interval":"interval_crosses_zero";
  return {...point,stats,exposed,feasible,confirmed,gainStatus,requirements:requirements.map(([k,d,l])=>({metric:k,direction:d,limit:l,bound:bound(k,d),plannedRAtObservedMargin:requiredR(k,d,l)})),precision,sufficient,completed:rr.length,
   roc:plan.mode==="grid_p2"||plan.mode==="confirm_p2"?rocPrByRun(ss,p.bootstrap,hash(plan.c.seed,22025,point.index)):rocPr(ss.map(x=>x.trust_agent_histogram)),survival:plan.mode==="grid_p2"||plan.mode==="confirm_p2"?survivalByRun(ss,p.bootstrap,hash(plan.c.seed,22024,point.index)):kaplanMeier(ss.flatMap(x=>x.detection_records||[])),decomposition:operatorDecomposition(arms)};
 });
 const contextFactors=ids.filter(id=>["n_byzantine","attack_intensity_multiplier","honest_noise_sigma"].includes(id));
 const designFactors=ids.filter(id=>!contextFactors.includes(id));
 const sameContext=(x,y)=>x.exposed===y.exposed&&contextFactors.every(id=>x.values[id]===y.values[id]);
 const eligible=plan.mode==="grid_p2"&&!partial&&designFactors.length?grid.filter(x=>x.feasible===true):[];
 const pareto=eligible.filter(x=>!eligible.some(y=>y!==x&&sameContext(x,y)&&["rmse","fpr"].every(k=>y.stats[k].mean<=x.stats[k].mean)&&y.stats.coverage.mean>=x.stats.coverage.mean&&(!x.exposed||y.stats.recall.mean>=x.stats.recall.mean)&&(["rmse","fpr"].some(k=>y.stats[k].mean<x.stats[k].mean)||y.stats.coverage.mean>x.stats.coverage.mean||x.exposed&&y.stats.recall.mean>x.stats.recall.mean))).map(x=>x.index);
 const robustCandidates=[];
 if(plan.mode==="grid_p2"&&!partial&&designFactors.length){
  const contexts=new Set(grid.map(x=>JSON.stringify(contextFactors.map(id=>x.values[id]))));
  const designs=new Map();for(const x of grid){const key=JSON.stringify(designFactors.map(id=>x.values[id]));if(!designs.has(key))designs.set(key,[]);designs.get(key).push(x);}
  for(const rows of designs.values()){
   const contextCount=new Set(rows.map(x=>JSON.stringify(contextFactors.map(id=>x.values[id])))).size;
   const defined=rows.length===contexts.size&&contextCount===contexts.size&&rows.every(x=>x.feasible!==null);
   const feasible=defined?rows.every(x=>x.feasible):null,valid=rows.filter(x=>x.exposed&&finite(x.stats.recall.mean));
   robustCandidates.push({values:Object.fromEntries(designFactors.map(id=>[id,rows[0].values[id]])),points:rows.map(x=>x.index),contexts:contextCount,expectedContexts:contexts.size,feasible,
    worst:defined?{rmse:Math.max(...rows.map(x=>x.stats.rmse.mean)),fpr:Math.max(...rows.map(x=>x.stats.fpr.mean)),coverage:Math.min(...rows.map(x=>x.stats.coverage.mean)),recall:valid.length?Math.min(...valid.map(x=>x.stats.recall.mean)):null}:null});
  }
  const feasible=robustCandidates.filter(x=>x.feasible===true);
  for(const x of robustCandidates)x.pareto=x.feasible===true&&!feasible.some(y=>y!==x&&y.worst.rmse<=x.worst.rmse&&y.worst.fpr<=x.worst.fpr&&y.worst.coverage>=x.worst.coverage&&(x.worst.recall===null?y.worst.recall===null:y.worst.recall!==null&&y.worst.recall>=x.worst.recall)&&(y.worst.rmse<x.worst.rmse||y.worst.fpr<x.worst.fpr||y.worst.coverage>x.worst.coverage||x.worst.recall!==null&&y.worst.recall>x.worst.recall));
 }
 let global=null;
 if(plan.mode==="morris_p2"){
  const effects=Object.fromEntries(ids.map(id=>[id,[]]));let complete=0;
  for(let block=0;block<p.blocks;block++){const ps=points.filter(x=>x.block===block),vs=ps.map(completeValues);if(vs.some(x=>!x))continue;complete++;
   for(let j=1;j<ps.length;j++){const id=ps[j].role,f=factors.find(x=>x.id===id),delta=(ps[j].values[id]-ps[j-1].values[id])/(f.hi-f.lo);effects[id].push((avg(vs[j])-avg(vs[j-1]))/delta);}
  }
  global={kind:"morris",completedBlocks:complete,plannedBlocks:p.blocks,convergence:complete===p.blocks&&!partial?[...new Set([4,8,16,32,64,128,256,p.blocks].filter(n=>n<=p.blocks))].map(n=>({blocks:n,indices:ids.map(factor=>({factor,mu_star:avg(effects[factor].slice(0,n).map(Math.abs))}))})):[],indices:ids.map(factor=>{const a=effects[factor],absolute=a.map(Math.abs);return {factor,mu:complete===p.blocks&&!partial?avg(a):null,mu_star:complete===p.blocks&&!partial?avg(absolute):null,sigma:complete===p.blocks&&!partial?sd(a):null,n:a.length,mu_star_interval:complete===p.blocks&&!partial?ci(absolute):null};}),raw_effects:effects,limitation:"Morris OAT with actual normalized increments; finite-repeat noise contributes to sigma and mu*"};
 }else if(plan.mode==="sobol_p2"){
  const blocks=[];for(let block=0;block<p.blocks;block++){const ps=points.filter(x=>x.block===block),vs=ps.map(completeValues);if(vs.some(x=>!x))continue;blocks.push(Object.fromEntries(ps.map((x,i)=>[x.role,[avg(vs[i].slice(0,r/2)),avg(vs[i].slice(r/2))]])));}
  // Missing blocks can induce selection bias: do not report an index for incomplete design.
  const e=blocks.length===p.blocks&&!partial?sobolEstimate(blocks,ids):null;
  const noiseOfHalfMean=blocks.length===p.blocks&&!partial?avg(blocks.flatMap(b=>[b.A,b.B].map(x=>(x[0]-x[1])**2/2))):null;
  global={kind:"sobol",completedBlocks:blocks.length,plannedBlocks:p.blocks,convergence:e?[...new Set([4,8,16,32,64,128,256,p.blocks].filter(n=>n<=p.blocks))].map(n=>({blocks:n,...sobolEstimate(blocks.slice(0,n),ids)})):[],variance:e?.variance??null,noiseOfHalfMean,indices:e?.indices??ids.map(factor=>({factor,first:null,total:null})),intervals:e?.variance>1e-14?bootstrapIntervals(blocks,ids,p.bootstrap,hash(plan.c.seed,22023)):[],raw_blocks:blocks,limitation:"independent uniform physical inputs (discrete uniform for integers); conditional-mean variance via independent replicate halves; finite-sample indices not clipped; bootstrap entire independent blocks"};
 }
 if(global)global.precision=global.indices.map(x=>{const it=global.kind==="morris"?x.mu_star_interval:global.intervals.find(v=>v.factor===x.factor);const width=global.kind==="morris"?finite(it?.low)&&finite(it?.high)?(it.high-it.low)/2:null:finite(it?.first_low)&&finite(it?.total_low)?Math.max(it.first_high-it.first_low,it.total_high-it.total_low)/2:null;return {factor:x.factor,halfwidth:width,target:limits.halfwidth,met:width===null?null:width<=limits.halfwidth};});
 const slices=plan.mode==="grid_p2"?Object.fromEntries(["response","rmse","gain","coverage","fpr","recall","trim"].map(metric=>[metric,gridSlices(grid,factors,p.levels,metric)])):null;
 return {schema:P2_SCHEMA,protocol:p,grid,slices,pareto,robustCandidates,paretoContextFactors:contextFactors,paretoDesignFactors:designFactors,global,partial,acceptance:{status:plan.mode==="confirm_p2"&&!partial?"evaluated":"exploratory",confirmed:plan.mode==="confirm_p2"?grid.filter(x=>x.confirmed).map(x=>x.index):[],confirmedAttacked:plan.mode==="confirm_p2"?grid.filter(x=>x.confirmed&&x.exposed).map(x=>x.index):[],baselineOnly:plan.mode==="confirm_p2"?grid.filter(x=>x.confirmed&&!x.exposed).map(x=>x.index):[],freshness:"different declared seed; local ledger checks reused base seed; independence from external prior experiments not certified",limits,limitation:"internal simulation acceptance only; exploratory Pareto on observed means within fixed exogenous strata; no universal boundary; simultaneous Hoeffding one-sided bounds for fixed candidates; recall not applicable if no attack opportunity"}};
}

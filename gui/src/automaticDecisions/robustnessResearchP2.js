// ROB-P2: independent, fixed-plan research. No change to decision rules.
import {BASE,exactExt,calibration,lawsExt,spaceSize,seedFor,loss,groupGeometry,transform,select} from "./extendedModel.js";
import {random} from "./kernel.js";
import {ROBUST_DEFAULTS,criteria,tvBounds,marginThresholds,metricsFor,validateRobustCriteria} from "./robustnessResults.js";
import {RP2_DEFAULTS,RP2_METRICS,exactLinearBounds,robustP2Plan,evaluateRobustP2,summarizeRobustP2} from "./robustnessP2.js";
import {boundedKLInterval,requiredRepeats} from "./robustnessPower.js";
import {auditGate,robustMonitorStudy} from "./robustnessMonitorP2.js";
import {discoverTree,fitGraph,auditGraph,graphBounds,trueGraphModel} from "./graphDependence.js";
import {jointIndex,jointState,jointCalibration,jointLikelihood} from "./jointCalibration.js";
export const ROB_RESEARCH_SCHEMA="robustness-research-2";
const finite=Number.isFinite,seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),clip=v=>Math.max(0,Math.min(1,v));
const limits={loss:"robustRiskMax",coverage:"robustCoverageMin",fn:"robustFNMax",fp:"robustFPMax",violation:"robustViolationMax"};
const Lmax=c=>Math.max(c.b,c.f,c.d,c.c), tol=1e-10;
const assert=(ok,msg)=>{if(!ok)throw Error("ROB-P2: "+msg);};
export const RESEARCH_BASE={...BASE,...ROBUST_DEFAULTS,...RP2_DEFAULTS,groups:[2,2],u:[[.1,.2],[.8,.9]],rho:[.2,.3],m:300,seed:20261206,reps:2,rpLevels:2,stress:"none"};
export const RESEARCH_PROTOCOL=Object.freeze({pilot:{seed:20261206,N:128},confirmation:{seed:20261207,N:2048},factors:["drift","cross","mnar"],methods:[3,6,9],alpha:.05,beta:.2,normalizedMargin:.05,graph:{seed:20261208,reps:24,budgets:[300,2000],etas:[0,.5,1],laws:["chain","quantile"]},prior:{seed:20261209,reps:12,widths:[0,.05,.15],conditionalTV:[0,.01,.05]},monitor:{seed:20261210,reps:4,auditSizes:[20000,200000]},scope:"predeclared_independent_synthetic_campaigns_not_operational_approval"});
// Sufficient N for simultaneous correct certification if every true normalized
// mean is inside its threshold by delta. Hoeffding + union over K one-sided tails.
// Conditional power, not a guarantee of margins or an optional stopping rule.
export function powerPlan(K,alpha,beta,delta){
 assert(Number.isInteger(K)&&K>0&&alpha>0&&alpha<1&&beta>0&&beta<1&&delta>0&&delta<1,"power inputs");
 return {...requiredRepeats(K,alpha,delta/2,.01),sufficientN:Math.ceil((Math.sqrt(Math.log(2*K/alpha))+Math.sqrt(Math.log(K/beta)))**2/(2*delta**2)),K,alpha,beta,delta,scope:"conditional_simultaneous_power_if_all_true_margins_at_least_delta"};
}
// Precision benchmark and attainable true-margin targets are different.
// In particular Pviol <= .01 cannot have a positive margin of .05.
export function criterionPowerPlan(c,K,alpha,beta=.2,target=.05){
 const perMetric=RP2_METRICS.map(metric=>{const scale=metric==="loss"?Lmax(c):1,limit=c[limits[metric]]/scale,room=metric==="coverage"?1-limit:limit;
  const delta=Math.min(target,room/2);return {metric,scale,normalizedLimit:limit,normalizedTargetMargin:delta>0?delta:null,planning:delta>0?powerPlan(K,alpha,beta,delta):null};});
 return {precisionBenchmark:powerPlan(K,alpha,beta,target),perMetric,allCriteriaSufficientN:perMetric.every(v=>v.planning)?Math.max(...perMetric.map(v=>v.planning.sufficientN)):null,scope:"conditional_power_only_if_true_metric_specific_margins_hold"};
}
function meanBounds(c,k,m,n,K,alpha){
 const range=k==="loss"?Lmax(c):1,mu=clip(m/range),a=alpha/2,h=Math.sqrt(Math.log(2*K/a)/(2*n)),kl=boundedKLInterval(mu,n,K,a).map(v=>v*range),hoeffding=[Math.max(0,mu-h)*range,Math.min(1,mu+h)*range],low=Math.max(kl[0],hoeffding[0]),high=Math.min(kl[1],hoeffding[1]),limit=c[limits[k]];
 const status=k==="coverage"?low>=limit?"admissible":high<limit?"violated":"unknown":high<=limit?"admissible":low>limit?"violated":"unknown";
 return {metric:k,mean:m,low,high,limit,status,kl,hoeffding,n};
}
function overall(a){return a.some(v=>v.status==="violated")?"violated":a.every(v=>v.status==="admissible")?"admissible":"unknown";}
// Fixed eight corners; common counts across methods/nodes, independent repeats.
// Alpha split between joint mean family and paired third-order interactions.
export function factorialResearch(c=RESEARCH_BASE,N=RESEARCH_PROTOCOL.confirmation.N){
 assert(Number.isInteger(N)&&N>=1&&N<=10000&&spaceSize(c)<=216,"factorial plan budget");
 const F=RESEARCH_PROTOCOL.factors,ids=RESEARCH_PROTOCOL.methods,nodes=seq(8).map(i=>F.map((_,j)=>(i>>j)&1)),K=8*ids.length*5,J=ids.length*5,alpha=RESEARCH_PROTOCOL.alpha/2;
 const acc=nodes.map(()=>ids.map(()=>RP2_METRICS.map(()=>0))),contrasts=ids.map(()=>RP2_METRICS.map(()=>0)),observed=nodes.map(()=>ids.map(()=>({violated:0,unknown:0,admissible:0})));
 for(let rep=0;rep<N;rep++){
  const conf={...c,stress:"none",eta:0,reps:1,seed:seedFor(c.seed,rep)},counts=calibration(conf,lawsExt(conf).nominal),diff=ids.map(()=>RP2_METRICS.map(()=>0));
  nodes.forEach((v,i)=>{
   const model=exactExt(conf,counts,false,true,{compound:Object.fromEntries(F.map((f,j)=>[f,v[j]]))});
   ids.forEach((id,j)=>{
    const row=metricsFor(model.comparison.find(r=>r.method===id),conf),status=criteria(conf,row).status;
    observed[i][j][status]++;
    RP2_METRICS.forEach((k,m)=>{const a=row[k],range=k==="loss"?Lmax(conf):1;assert(finite(a)&&a>=-tol&&a<=range+tol,"invalid bounded outcome");acc[i][j][m]+=a;diff[j][m]+=(-1)**(3-sum(v))*a;});
   });
  });
  ids.forEach((_,j)=>RP2_METRICS.forEach((_,m)=>contrasts[j][m]+=diff[j][m]));
 }
 const cells=nodes.flatMap((values,i)=>ids.map((method,j)=>{const bounds=RP2_METRICS.map((k,m)=>meanBounds(c,k,acc[i][j][m]/N,N,K,alpha));return {case:i,values,method,complete:true,n:N,status:overall(bounds),observed:observed[i][j],bounds};}));
 const interactions=ids.flatMap((method,j)=>RP2_METRICS.map((metric,m)=>{const scale=metric==="loss"?Lmax(c):1,effect=contrasts[j][m]/N,h=8*scale*Math.sqrt(Math.log(2*J/alpha)/(2*N));return {method,metric,effect,low:Math.max(-4*scale,effect-h),high:Math.min(4*scale,effect+h),n:N,scope:"simultaneous_paired_third_order_hoeffding"};}));
 return {schema:ROB_RESEARCH_SCHEMA,seed:c.seed,N,units:8*N,K,J,alphaTotal:2*alpha,alphaMeans:alpha,alphaInteractions:alpha,factors:F,methods:ids,cells,interactions,regions:ids.map(method=>({method,...admissibleRegion(cells.filter(v=>v.method===method),2,3,"status")})),power:criterionPowerPlan(c,K,alpha/2,.2,.05),scope:"mean_over_iid_calibrations_fixed_plan"};
}
// Maximal anchored boxes on the finite grid, not continuous domains.
export function admissibleRegion(cells,levels,dimensions,field="status"){
 assert(Number.isInteger(levels)&&levels>=2&&levels<=11&&[2,3].includes(dimensions),"grid shape");
 const n=levels**dimensions,coords=i=>seq(dimensions).map(j=>Math.floor(i/levels**j)%levels),nodes=seq(n).map(i=>({case:i,indices:coords(i),values:coords(i).map(v=>v/(levels-1)),status:"missing"})),seen=new Set();
 for(const row of cells){assert(Number.isInteger(row.case)&&row.case>=0&&row.case<n&&!seen.has(row.case),"duplicate/off-grid cell");seen.add(row.case);assert(Array.isArray(row.values)&&row.values.length===dimensions&&row.values.every((v,j)=>Math.abs(v-nodes[row.case].values[j])<tol),"coordinate mismatch");const s=row[field];nodes[row.case].status=s==="violated"?"violated":row.complete===true&&s==="admissible"?"admissible":"unknown";}
 const ok=nodes.filter(p=>nodes.filter(q=>q.indices.every((v,j)=>v<=p.indices[j])).every(q=>q.status==="admissible"));
 const maximal=ok.filter(p=>!ok.some(q=>q!==p&&q.indices.every((v,j)=>v>=p.indices[j])));
 const counts=Object.fromEntries(["admissible","violated","unknown","missing"].map(s=>[s,nodes.filter(v=>v.status===s).length]));
 return {counts,nodes,maximalAnchoredBoxes:maximal.map(v=>v.values),scope:"finite_grid_nodes_only_no_interpolation"};
}
// Fixed policy on complete observed support. Prior changes reweight class laws,
// never refit the action map. Conditional metrics are calculated by class.
export function validateLaw(c,law){
 const p=law?.joint,a=law?.actions;
 assert(Array.isArray(a)&&a.length>0&&a.every(v=>[0,1,2].includes(v))&&Array.isArray(p)&&p.length===2&&p.every(row=>Array.isArray(row)&&row.length===a.length&&row.every(v=>finite(v)&&v>=0)),"malformed full law");
 assert(c.prior>0&&c.prior<1&&Math.abs(sum(p[0])-(1-c.prior))<1e-8&&Math.abs(sum(p[1])-c.prior)<1e-8,"class mass mismatch");
 return p.map((row,x)=>row.map(v=>v/(x?c.prior:1-c.prior)));
}
export function lawMetrics(c,law,prior=c.prior){
 const q=validateLaw(c,law);assert(prior>0&&prior<1,"prior must be interior");
 const r={loss:0,coverage:0,fn:0,fp:0,violation:0,slackMass:marginThresholds(Lmax(c)).map(()=>0)},ts=marginThresholds(Lmax(c));
 for(let i=0;i<law.actions.length;i++){
  const a=law.actions[i],z0=(1-prior)*q[0][i],z1=prior*q[1][i],z=z0+z1,w=z0*loss(c,a,0)+z1*loss(c,a,1);
  r.loss+=w;if(a===2)continue;
  r.coverage+=z;if(a===0)r.fn+=q[1][i];if(a===1)r.fp+=q[0][i];
  if(z>0){const slack=c.c-w/z;if(slack< -1e-10)r.violation+=z;ts.forEach((t,j)=>{if(slack<t+1e-12)r.slackMass[j]+=z;});}
 }
 return r;
}
export function compressedLaw(c,law){
 validateLaw(c,law);
 const e={classAction:[[0,0,0],[0,0,0]],attainable:[false,false,false],representative:[null,null,null]};
 law.actions.forEach((a,i)=>{e.attainable[a]=true;if(e.representative[a]===null)e.representative[a]=i;for(let x=0;x<2;x++)e.classAction[x][a]+=law.joint[x][i];});return e;
}
// Independently bounded TV per conditional law, prior in [lo,hi]. Linear
// extrema are exact: allocate class-wise transport to best attainable action;
// objectives R and gamma are affine in prior, so endpoints suffice.
// Nonlinear violation uses safe P0 TV bound around the original joint law.
export function uncertainPriorBounds(c,law,lo,hi,epsilon=[0,0]){
 assert(finite(lo)&&finite(hi)&&0<lo&&lo<=hi&&hi<1&&epsilon.length===2&&epsilon.every(v=>finite(v)&&v>=0&&v<=1),"prior/conditional TV");
 const q=validateLaw(c,law),actions=law.actions,attainable=[...new Set(actions)],classExtreme=(x,h,r)=>{
  const p=attainable.map(a=>sum(q[x].filter((_,i)=>actions[i]===a))),hs=attainable.map(h),best=Math.max(...hs),donors=p.map((v,i)=>({mass:v,gain:best-hs[i]})).sort((a,b)=>b.gain-a.gain);
  let value=sum(p.map((v,i)=>v*hs[i])),left=r;for(const d of donors){if(d.gain<=0)break;const z=Math.min(left,d.mass);value+=z*d.gain;left-=z;}return value;
 };
 const worstLoss=[0,1].map(x=>classExtreme(x,a=>loss(c,a,x),epsilon[x])),minCov=[0,1].map(x=>-classExtreme(x,a=>a===2?0:-1,epsilon[x])),mix=(v,p)=>(1-p)*v[0]+p*v[1];
 const fn=classExtreme(1,a=>+(a===0),epsilon[1]),fp=classExtreme(0,a=>+(a===1),epsilon[0]);
 const nominal=lawMetrics(c,law),jointTV=Math.min(1,Math.max(...[lo,hi].map(p=>Math.abs(p-c.prior)+mix(epsilon,p))));
 const violation=tvBounds(c,nominal,jointTV).violation;
 const bounds={loss:Math.max(mix(worstLoss,lo),mix(worstLoss,hi)),coverage:Math.min(mix(minCov,lo),mix(minCov,hi)),fn,fp,violation};
 const test=criteria(c,bounds),linearFailures=test.failed.filter(k=>k!=="violation"),nominalWitnesses=[...new Set([lo,hi,...(c.prior>=lo&&c.prior<=hi?[c.prior]:[])])].flatMap(prior=>{const a=criteria(c,lawMetrics(c,law,prior));return a.failed.map(metric=>({prior,metric}));});
 const status=linearFailures.length||nominalWitnesses.length?"violated":test.status==="admissible"?"admissible":"unknown";
 return {lo,hi,conditionalTV:epsilon,jointTVUpper:jointTV,bounds,status,linearFailures,nominalWitnesses,uncertified:test.failed,scope:"fixed_actions_exact_linear_extrema_conservative_nonlinear_prior_interval"};
}
export function priorResearch(c=RESEARCH_BASE,reps=12){
 const rows=[],witnesses=[];
 for(let rep=0;rep<reps;rep++){
  const conf={...c,stress:"none",eta:0,seed:seedFor(c.seed,rep)},m=exactExt(conf,null,false,true,{robustness:true,p2:true,p2Monitor:true}),law=m.p2Evidence.monitorLaw,base=lawMetrics(conf,law);
  const old=metricsFor(m.comparison.find(v=>v.method===6),conf);
  for(const k of RP2_METRICS)assert(Math.abs(old[k]-base[k])<1e-8,"law parity "+k);
  if(rep<3)witnesses.push({rep,law,config:conf,epsilon:.05,bounds:exactLinearBounds(conf,compressedLaw(conf,law),.05)});
  for(const width of RESEARCH_PROTOCOL.prior.widths)for(const e of RESEARCH_PROTOCOL.prior.conditionalTV){
   const lo=Math.max(.000001,conf.prior-width),hi=Math.min(.999999,conf.prior+width),r=uncertainPriorBounds(conf,law,lo,hi,[e,e]);
   for(const p of [lo,conf.prior,hi]){const v=lawMetrics(conf,law,p);for(const k of RP2_METRICS)assert(k==="coverage"?v[k]>=r.bounds[k]-1e-8:v[k]<=r.bounds[k]+1e-8,"prior bound "+k);}
   rows.push({rep,width,epsilon:e,nominal:base,...r});
  }
 }
 return {seed:c.seed,reps,rows,witnesses,scope:"fixed_policy_prior_sensitivity_not_recalibration"};
}
function posterior(c,b){
 const a=(1-c.prior)*b[0][1],d=(1-c.prior)*b[0][0],e=c.prior*b[1][0],f=c.prior*b[1][1];
 return [a+e>0?e/(e+a):0,d+f>0?f/(d+f):1];
}
// Equal number AND identity of complete labelled latent observations, same
// prior, observation channel, test law and alpha split. Graph splits samples;
// joint fit uses the whole sample. Equal CPU time is not claimed.
export function graphJointUnit(c,eta,kind,rep){
 assert(c.m>=60&&spaceSize(c)<=216&&["chain","quantile"].includes(kind),"graph budget");
 const q=lawsExt(c).nominal,shape=q[0].map(v=>v.length),K=prod(shape),states=seq(K).map(i=>jointState(shape,i)),truth=trueGraphModel(q,eta,kind),rng=random(seedFor(c.seed,rep)),rows=[0,1].map(x=>seq(c.m).map(()=>truth.sample(x,rng)));
 const nd=Math.floor(c.m/4),nf=Math.floor(c.m/2),na=c.m-nd-nf,tree=discoverTree(shape,rows.map(r=>r.slice(0,nd))),alpha=c.alpha/2,fit=fitGraph(shape,tree,rows.map(r=>r.slice(nd,nd+nf)),alpha/2),audit=auditGraph(shape,tree,fit,rows.map(r=>r.slice(nd+nf)),alpha/2,truth,q);
 const hist=rows.map(r=>{const h=seq(K).map(()=>0);for(const js of r)h[jointIndex(shape,js)]++;return h;}),joint=jointCalibration(shape,hist,alpha),G=c.groups.map(groupGeometry),T=transform(c,G),obs=G.map(g=>g.pairs.length),p=[[],[]],acts={graph:[],joint:[]},width={graph:0,joint:0},covered={graph:0,joint:0};
 for(let i=0;i<prod(obs);i++){
  const ix=jointState(obs,i),H=T.map((v,g)=>v[ix[g]]),h=states.map(js=>prod(js.map((j,g)=>H[g][j]))),a=[0,1].map(x=>truth.likelihood(x,H)*(x?c.prior:1-c.prior)),z=sum(a);
  p[0].push(a[0]);p[1].push(a[1]);
  const b={graph:posterior(c,fit.map((v,x)=>graphBounds(tree,v,H,audit[x].residualUpper,audit[x]))),joint:posterior(c,joint.map(v=>jointLikelihood(h,v)))};
  for(const method of ["graph","joint"]){const [lo,hi]=b[method];acts[method].push(select(c,lo,hi));width[method]+=z*(hi-lo);if(z>0&&a[1]/z>=lo-tol&&a[1]/z<=hi+tol)covered[method]+=z;}
 }
 const metrics=Object.fromEntries(["graph","joint"].map(method=>[method,{...lawMetrics(c,{joint:p,actions:acts[method]}),width:width[method],posteriorMass:covered[method]}]));
 return {eta,kind,rep,NPerClass:c.m,budget:{discovery:nd,fit:nf,audit:na,joint:c.m,alphaPerProcedure:alpha,sharedSamples:true},metrics,delta:Object.fromEntries([...RP2_METRICS,"width","posteriorMass"].map(k=>[k,metrics.graph[k]-metrics.joint[k]])),scope:"equal_full_label_count_and_identity_not_equal_cpu"};
}
export function graphResearch(c=RESEARCH_BASE,reps=24,budgets=RESEARCH_PROTOCOL.graph.budgets){
 const rows=[];
 for(const m of budgets)for(const kind of RESEARCH_PROTOCOL.graph.laws)for(const eta of RESEARCH_PROTOCOL.graph.etas)for(let rep=0;rep<reps;rep++)rows.push(graphJointUnit({...c,groups:[1,1,1],u:[[.1,.2,.15],[.9,.8,.85]],rho:[0,0,0],m},eta,kind,rep));
 const metrics=[...RP2_METRICS,"width"],K=budgets.length*2*3*metrics.length,summary=[];
 for(const m of budgets)for(const kind of RESEARCH_PROTOCOL.graph.laws)for(const eta of RESEARCH_PROTOCOL.graph.etas){
  const a=rows.filter(v=>v.NPerClass===m&&v.kind===kind&&v.eta===eta);
  summary.push({m,kind,eta,n:a.length,contrasts:metrics.map(metric=>{const range=metric==="loss"?Lmax(c):1,effect=sum(a.map(v=>v.delta[metric]))/a.length,h=2*range*Math.sqrt(Math.log(2*K/.05)/(2*a.length));return {metric,effect,low:Math.max(-range,effect-h),high:Math.min(range,effect+h)};})});
 }
 return {seed:c.seed,reps,K,alpha:.05,rows,summary,scope:"paired_mean_differences_simultaneous_hoeffding"};
}
export function monitorResearch(c=RESEARCH_BASE,reps=4,auditSizes=RESEARCH_PROTOCOL.monitor.auditSizes){
 const rows=[];
 for(const n of auditSizes)for(let rep=0;rep<reps;rep++){
  const conf={...c,reps,rpMonitor:true,rpAuditN:n},record=robustMonitorStudy(conf,{kind:"robustP2Monitor",rep},["drift","mnar"]);
  assert(record.trace.every((v,i)=>i===0?!v.active:v.active===record.trace[i-1].nextActive),"gate delay");
  rows.push({n,rep,trace:record.trace});
 }
 const summary=auditSizes.map(n=>{const a=rows.filter(r=>r.n===n).flatMap(r=>r.trace);return {n,epochs:a.length,admissions:a.filter(v=>v.event==="admit").length,revocations:a.filter(v=>v.event==="revoke").length,certified:a.filter(v=>v.gate.certified).length,observedViolations:a.filter(v=>v.gate.observedViolation).length,falseCertificates:a.filter(v=>v.gate.certified&&v.truthStatus!=="admissible").length};});
 return {seed:c.seed,rows,summary,scope:"strict_thresholds_separate_audit_budgets_no_future_law_guarantee"};
}
// External validation contract. Provenance flags are declared metadata, not
// verified claims. Input records must be disjoint by ID; policy frozen before
// holdout; no inference on the prevalence from stratified audits.
export function externalAudit(c,manifest){
 assert(finite(c.prior)&&c.prior>0&&c.prior<1&&finite(c.alpha)&&c.alpha>0&&c.alpha<1&&[c.b,c.f,c.d,c.c].every(v=>finite(v)&&v>=0)&&c.b>0&&c.f>0&&c.d<c.f&&c.d<c.b,"external config requires explicit prior, losses and alpha");
 validateRobustCriteria(c);
 assert(manifest?.schema==="robustness-external-audit-1"&&typeof manifest.source==="string"&&manifest.source.trim()&&typeof manifest.policySha256==="string"&&/^[a-f0-9]{64}$/.test(manifest.policySha256),"external manifest");
 const {actions,trainingIds,records}=manifest;
 assert(Array.isArray(actions)&&actions.length>0&&actions.every(v=>[0,1,2].includes(v))&&Array.isArray(trainingIds)&&trainingIds.length>0&&Array.isArray(records)&&records.length>0,"external action/record ledger");
 assert(trainingIds.every(v=>typeof v==="string"&&v.length)&&new Set(trainingIds).size===trainingIds.length,"training IDs");
 const seen=new Set(trainingIds),counts=[seq(actions.length).map(()=>0),seq(actions.length).map(()=>0)];
 for(const r of records){assert(typeof r.id==="string"&&r.id.length&&!seen.has(r.id)&&[0,1].includes(r.label)&&Number.isInteger(r.observation)&&r.observation>=0&&r.observation<actions.length,"duplicate/leaked/invalid holdout row");seen.add(r.id);counts[r.label][r.observation]++;}
 assert(counts.every(r=>sum(r)>0)&&manifest.sampling==="iid_class_conditional"&&typeof manifest.priorProvenance==="string"&&manifest.priorProvenance.trim()&&manifest.frozenBeforeHoldout===true,"missing external assumptions");
 const gate=auditGate(c,counts,actions,c.alpha);
 return {source:manifest.source,n:counts.map(sum),gate,scope:"conditional_on_declared_iid_frozen_policy_known_prior",scientificAcceptance:false,operationalApproval:false,externalEvidenceStatus:"requires_independent_provenance_review"};
}

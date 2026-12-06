// P2: finite joint library of physical prefixes, partitions, frozen policies and staff.
// Validation is on the full observation law, without product/exchangeability claims.
import {validateExt,lawsExt,draw,seedFor,loss,optimizationPolicyEvaluator} from "./extendedModel.js";
import {random} from "./kernel.js";
import {originalPartition} from "./groupDiscovery.js";
import {enumeratePartitions,optimizationArchive,fitOptimizationPartition} from "./structureOptimization.js";
import {structureBounds,OPT_DEFAULTS,finiteObjectiveGap} from "./optimizationP0.js";
export const OPT_P2_SCHEMA="optimization-p2-1";
export const P2_METHODS=[3,4,6,7,8,9,11];
export const OPT_P2_DEFAULTS={optP2MinAgents:2,optP2Budget:24,optP2Compare:false,optP2Radii:5,optP2Drift:.1,optP2Cross:.1,optP2MNAR:.1,optP2Bias:.1,optP2Queue:false,optP2StaffMin:1,optP2StaffMax:3,optP2StaffCost:1,optP2Arrival:4,optP2Service:5,optP2Deadline:.25,optP2WaitMax:.1};
const finite=Number.isFinite,seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),clip=x=>Math.max(0,Math.min(1,x)),integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>finite(v)&&v>=a&&v<=b;
export function validateOptP2(raw){
 const c=validateExt({...OPT_DEFAULTS,...OPT_P2_DEFAULTS,...raw,stress:"none",eta:0}),N=sum(c.groups);
 if(!real(c.alpha,1e-8,1-1e-8)||!real(c.optTV,0,1)||!real(c.requiredCoverage,0,1)||!real(c.riskLimit,0,1000)||!real(c.optFNMax,0,1)||!real(c.optFPMax,0,1)||!real(c.optCostMax,0,1e9)||!real(c.agentCost,0,1000)||!real(c.groupCost,0,1000))throw Error("P2: неверные ограничения");
 if(!integer(N,2,12)||!integer(c.optP2MinAgents,2,N)||!integer(c.structMax,Math.max(...c.groups),N)||!["exact","graph","local","nsga2"].includes(c.structSearch)||c.structSearch==="exact"&&N>6||c.family!=="l1")throw Error("P2: L1, 2–12 физических агентов, точный перебор до 6");
 if(!integer(c.structBlock,80,4000)||!integer(c.structTest,100,10000)||!integer(c.structReps,1,30)||!integer(c.optP2Budget,12,128)||!integer(c.optP2Radii,2,11)||!integer(c.structPopulation,12,64)||!integer(c.structGenerations,1,30)||!real(c.structMutation,0,1))throw Error("P2: неверный бюджет поиска или выборок");
 if(!Array.isArray(c.optMethods)||!c.optMethods.length||new Set(c.optMethods).size!==c.optMethods.length||c.optMethods.some(m=>!P2_METHODS.includes(m))||!c.optMethods.includes(6))throw Error("P2: требуется M6, M10 исключён; 7 реализуемых методов");
 for(const k of ["optP2Drift","optP2Cross","optP2MNAR","optP2Bias","optP2WaitMax"])if(!real(c[k],0,1))throw Error("P2: "+k);
 if(typeof c.optP2Compare!=="boolean"||typeof c.optP2Queue!=="boolean"||!integer(c.optP2StaffMin,1,20)||!integer(c.optP2StaffMax,c.optP2StaffMin,20)||!real(c.optP2StaffCost,0,1000)||!real(c.optP2Arrival,0,1e6)||!real(c.optP2Service,1e-6,1e6)||!real(c.optP2Deadline,0,1e6))throw Error("P2: некорректные параметры СМО");
 const K=partitionBudget(c)*c.optMethods.length,staff=c.optP2Queue?c.optP2StaffMax-c.optP2StaffMin+1:1;
 if(K*c.structReps*(3*c.structBlock+2*c.structTest)*N*(c.optP2Compare?4:1)>1.2e8||K*staff>6000||K*staff*c.structReps*(c.optP2Radii+1)>150000)throw Error("P2: превышен вычислительный бюджет");
 return c;
}
function sizes(c){return seq(sum(c.groups)-c.optP2MinAgents+1).map(i=>i+c.optP2MinAgents);}
function partitionBudget(c){return sum(sizes(c).map(n=>sum(c.groups)<=6?enumeratePartitions(n,Math.min(n,c.structMax)).length:c.optP2Budget));}
// Common finite upper budget for all archives; exact reference only N<=6.
export function plannedBounds(c){return {partitions:partitionBudget(c),rules:partitionBudget(c)*c.optMethods.length*(sum(c.groups)>6&&c.optP2Compare?3:1),alphaValidation:c.alpha/(2*c.structReps),alphaTest:c.alpha/(2*c.structReps*(c.optP2Compare?(sum(c.groups)<=6?4:3):1))};}
// Independent synthetic labelled blocks, physical identities preserved.
// Compound stress: first-group class-1 drift, shared count quantile, MNAR
// observation mask, then preferential mask (same number of received bits).
export function physicalSource(c,seed,stress=false){
 const v=stress?{drift:c.optP2Drift,cross:c.optP2Cross,mnar:c.optP2MNAR,bias:c.optP2Bias}:{drift:0,cross:0,mnar:0,bias:0},q=lawsExt(c,{drift:v.drift}).test;
 const F=q.map(row=>row.map(a=>{let s=0;return a.map(z=>s+=z);})),rng=random(seed);
 return time=>{
  const x=+(rng()<c.prior),shared=rng()<v.cross,quantile=rng(),full=[],observed=[];
  for(let g=0;g<c.groups.length;g++){
   const n=c.groups[g],j=draw(F[x][g],shared?quantile:rng()),bits=seq(n).map(i=>+(i<j));
   for(let i=n-1;i>0;i--){const k=Math.floor(rng()*(i+1));[bits[i],bits[k]]=[bits[k],bits[i]];}
   const mask=bits.map(y=>rng()<((1-c.drop)*(1-v.mnar)+v.mnar*(y?.35:.75)));
   if(rng()<v.bias){
    const m=sum(mask.map(Number)),order=seq(n).sort((a,b)=>bits[b]-bits[a]||a-b),keep=new Set(order.slice(0,m));
    mask.forEach((_,i)=>mask[i]=keep.has(i));
   }
   full.push(...bits);observed.push(...bits.map((y,i)=>mask[i]?y:null));
  }
  return {time,x,full,observed};
 };
}
// Conservative coupling union bound for the full physical observation law,
// conditional on X; data processing transfers it to every frozen rule.
export function compoundTV(c){
 const N=sum(c.groups),B=c.groups.length,mask=Math.max(Math.abs(.35-(1-c.drop)),Math.abs(.75-(1-c.drop)))*c.optP2MNAR;
 const drift=Math.min(1,c.groups[0]*Math.abs(c.u[1][0]-.45)*c.optP2Drift);
 return [0,1].map(x=>clip(x*drift+c.optP2Cross+N*mask+B*c.optP2Bias));
}
// Necessary limits of THIS confidence-bound construction, not a proof of
// true infeasibility. Useful when a strict experiment cannot possibly admit.
// Necessary sample sizes for the ideal empirical case, not sufficient conditions.
function sampleNeed(log,margin,vacuous=false){
 return vacuous?1:margin>0?Math.ceil(log/(2*margin*margin)):null;
}
export function certificatePreflight(c){
 const B=plannedBounds(c),K=B.rules,alpha=B.alphaValidation,N=c.structBlock,L=Math.max(c.b,c.f,c.d,c.c),eps=c.optTV,log=Math.log(4*K/alpha);
 const needFN=sampleNeed(log,c.optFNMax-eps,c.optFNMax>=1),needFP=sampleNeed(log,c.optFPMax-eps,c.optFPMax>=1);
 const requiredCoverage=c.optP2Queue?Math.max(c.requiredCoverage,queueCoverage(c,c.optP2StaffMax)):c.requiredCoverage;
 const needCoverage=sampleNeed(log,1-requiredCoverage-eps,requiredCoverage===0),needRisk=sampleNeed(log,L>0?c.riskLimit/L-eps:0,c.riskLimit>=L);
 const minCost=c.agentCost*c.optP2MinAgents+c.groupCost*Math.ceil(c.optP2MinAgents/c.structMax)+(c.optP2Queue?c.optP2StaffMin*c.optP2StaffCost:0);
 const necessaryTotal=[needFN,needFP,needCoverage,needRisk].some(v=>v===null)?null:Math.max(needFN+needFP,needCoverage,needRisk);
 // Gate diagnostics use the same numerical tolerance as the admission gates.
 const possibleClass=(limit,n)=>limit>=1?1:sampleNeed(log,limit-eps+1e-12);
 const f=possibleClass(c.optFNMax),p=possibleClass(c.optFPMax),h=Math.sqrt(log/(2*N)),impossible=[];
 if(clip(1-h-eps)<requiredCoverage-1e-12)impossible.push("coverage");
 if(Math.min(L,L*(h+eps))>c.riskLimit+1e-12)impossible.push("risk");
 if(f===null||f>N)impossible.push("FN");
 if(p===null||p>N)impossible.push("FP");
 if(f!==null&&p!==null&&f+p>N)impossible.push("class_sample_budget");
 if(minCost>c.optCostMax+1e-12)impossible.push("cost");
 const missingRequirements=[["optRequirePointwise","pointwiseSafety"],["optRequireTechnical","technicalSafety"],["optRequireStability","dynamicStability"],["optRequireDeadline","full_response_SLA_not_modelled"]].filter(([k])=>c[k]).map(([,v])=>v);
 return {N,K,alpha,epsilon:eps,requiredCoverage,minCost,necessaryClassN1:needFN,necessaryClassN0:needFP,necessaryCoverageN:needCoverage,necessaryRiskN:needRisk,necessaryTotal,impossible,missingRequirements,scope:"optimistic_necessary_certificate_conditions_not_actual_feasibility"};
}
export function optimizationPreflight(raw){return certificatePreflight(validateOptP2(raw));}
export function certificateCeilings(c,K,alpha,N0,N1){
 if(!integer(K,1,Number.MAX_SAFE_INTEGER)||!real(alpha,Number.MIN_VALUE,1-Number.EPSILON)||!integer(N0,0,Number.MAX_SAFE_INTEGER)||!integer(N1,0,Number.MAX_SAFE_INTEGER)||N0+N1<1)throw Error("Invalid certificate diagnostic counts");
 const n=N0+N1,L=Math.max(c.b,c.f,c.d,c.c),log=Math.log(4*K/alpha),h=n=>Math.sqrt(log/(2*n)),eps=c.optTV;
 const maxCoverage=clip(1-h(n)-eps),minRisk=Math.min(L,L*(h(n)+eps)),minFN=N1?clip(h(N1)+eps):null,minFP=N0?clip(h(N0)+eps):null;
 const impossible=[],missingClasses=[];
 if(maxCoverage<c.requiredCoverage-1e-12)impossible.push("coverage");
 if(minRisk>c.riskLimit+1e-12)impossible.push("risk");
 if(minFN===null){missingClasses.push("X=1");impossible.push("FN");}else if(minFN>c.optFNMax+1e-12)impossible.push("FN");
 if(minFP===null){missingClasses.push("X=0");impossible.push("FP");}else if(minFP>c.optFPMax+1e-12)impossible.push("FP");
 return {N0,N1,N:n,maxCoverage,minRisk,minFN,minFP,impossible,missingClasses,necessaryClassN1:sampleNeed(log,c.optFNMax-eps,c.optFNMax>=1),necessaryClassN0:sampleNeed(log,c.optFPMax-eps,c.optFPMax>=1),scope:"necessary_for_this_certificate_not_actual_feasibility"};
}
function blocks(c,rep){
 const seeds=seq(5).map(i=>seedFor(c.seed,200000+rep*64+i)),n=c.structBlock;
 const rows=(s,N,stress=false)=>{const next=physicalSource(c,s,stress);return seq(N).map(i=>next(i));};
 return {seeds,discovery:rows(seeds[0],n),calibration:rows(seeds[1],n),validation:rows(seeds[2],n),test:rows(seeds[3],c.structTest),stress:rows(seeds[4],c.structTest,true)};
}
function truncate(c,n){let rest=n;const groups=[];for(const g of c.groups){if(rest<=0)break;groups.push(Math.min(rest,g));rest-=g;}return {...c,groups,structMax:Math.min(c.structMax,n)};}
const sliceRows=(rows,n)=>rows.map(r=>({...r,full:r.full.slice(0,n),observed:r.observed.slice(0,n)}));
const partitionLabel=p=>p.map(g=>g.map(i=>i+1).join(",")).join(" | ");
export function observations(model,r){return model.p.map(g=>{let m=0,k=0;for(const j of g){const v=r.observed[j];if(v!==null){m++;k+=v;}}return m*(m+1)/2+k;});}
export function score(c,act,rows){
 const H=[[0,0,0],[0,0,0]],losses=[];for(const r of rows){const a=act(r);H[r.x][a]++;losses.push(loss(c,a,r.x));}
 const N=rows.length,N0=sum(H[0]),N1=sum(H[1]);
 return {N,N0,N1,coverage:1-(H[0][2]+H[1][2])/N,loss:sum(H.map((row,x)=>sum(row.map((count,a)=>count*loss(c,a,x)))))/N,miss:H[1][0]/N,false:H[0][1]/N,fn:N1?H[1][0]/N1:null,fp:N0?H[0][1]/N0:null,hist:H,losses};
}
// M/M/s conditional waiting-time tail. Independent Poisson thinning and
// exponential service are assumed, NOT inferred from the classifier data.
export function queueWait(lambda,mu,s,t){
 const rho=lambda/(s*mu);if(rho>=1)return {stable:false,rho,waitTail:null};
 const a=lambda/mu;let B=1;for(let i=1;i<=s;i++)B=a*B/(i+a*B);
 const C=B/(1-rho+rho*B);return {stable:true,rho,waitTail:C*Math.exp(-(s*mu-lambda)*t)};
}
export function queueCoverage(c,s){
 if(c.optP2Arrival===0)return 0;
 let lo=0,hi=Math.min(c.optP2Arrival,s*c.optP2Service);
 const ok=l=>{const q=queueWait(l,c.optP2Service,s,c.optP2Deadline);return q.stable&&q.waitTail<=c.optP2WaitMax;};
 if(ok(c.optP2Arrival))return 0;
 for(let i=0;i<60;i++){const m=(lo+hi)/2;if(ok(m))lo=m;else hi=m;}
 // Outward rounding: require at least this coverage, then verify explicitly.
 return clip(1-lo/c.optP2Arrival+1e-12);
}
export function rowAt(c,rule,s,epsilon,K,alpha,minQueueCoverage=null){
 const queue=c.optP2Queue,qcov=queue?(minQueueCoverage??queueCoverage(c,s)):null,required=queue?Math.max(c.requiredCoverage,qcov):c.requiredCoverage,cost=rule.projectCost+(queue?s*c.optP2StaffCost:0);
 const b=structureBounds({...c,optTV:epsilon,requiredCoverage:required,optRequireDeadline:false},{...rule.validation,cost},K,alpha);
 const arrival=queue?c.optP2Arrival*(1-b.tight):null,q=queue?queueWait(arrival,c.optP2Service,s,c.optP2Deadline):null;
 const missing=[...b.missing],failed=[...b.failed];
 if(c.optRequireDeadline)missing.push("full_response_SLA_not_modelled");
 if(queue&&(!q.stable||q.waitTail>c.optP2WaitMax))failed.push("queue_wait");
 return {id:rule.id+":S"+s,ruleId:rule.id,method:rule.method,agents:rule.agents,partition:rule.partition,staff:s,cost,upperRisk:b.upperRisk,tight:b.tight,fnUpper:b.fnUpper,fpUpper:b.fpUpper,robustRadius:missing.length?null:b.robustRadius,requiredCoverage:required,queueCoverage:qcov,queueArrival:arrival,queueRho:q?.rho??null,queueWait:q?.waitTail??null,queueStable:q?.stable??null,margins:b.margins,failed,missing,status:failed.length||missing.length?"not_certified":"feasible"};
}
const order=(a,b)=>a.upperRisk-b.upperRisk||a.cost-b.cost||a.id.localeCompare(b.id);
export function p2Front(rows){
 const val=r=>{if(![r.upperRisk,r.tight,r.cost,r.robustRadius].every(finite))throw Error("Missing objective of feasible candidate");return [r.upperRisk,1-r.tight,r.cost,-r.robustRadius];},dominates=(a,b)=>a.every((v,i)=>v<=b[i])&&a.some((v,i)=>v<b[i]);
 // Collapse identical objective vectors internally, restore all tied designs.
 const vectors=new Map();for(const r of rows.filter(v=>v.status==="feasible")){
  const v=val(r),k=JSON.stringify(v);if(!vectors.has(k))vectors.set(k,{v,rows:[]});vectors.get(k).rows.push(r);
 }
 const front=[];for(const e of vectors.values()){
  if(front.some(q=>dominates(q.v,e.v)))continue;
  for(let i=front.length-1;i>=0;i--)if(dominates(e.v,front[i].v))front.splice(i,1);
  front.push(e);
 }
 return front.flatMap(e=>e.rows);
}
export function radiusProfile(c,rules,K,alpha){
 const staff=c.optP2Queue?seq(c.optP2StaffMax-c.optP2StaffMin+1).map(i=>i+c.optP2StaffMin):[0];
 const radii=[...new Set([0,c.optTV,...seq(c.optP2Radii).map(i=>i/(c.optP2Radii-1))])].sort((a,b)=>a-b),qcov=new Map(staff.map(s=>[s,c.optP2Queue?queueCoverage(c,s):null]));
 const baseline=rules.flatMap(r=>staff.map(s=>rowAt(c,r,s,0,K,alpha,qcov.get(s)))).filter(r=>r.status==="feasible").sort(order)[0];
 return radii.map(epsilon=>{
  const rows=rules.flatMap(r=>staff.map(s=>rowAt(c,r,s,epsilon,K,alpha,qcov.get(s)))),best=rows.filter(r=>r.status==="feasible").sort(order)[0]??null;
  return {epsilon,rows,selected:best?.id??null,upperRisk:best?.upperRisk??null,tight:best?.tight??null,cost:best?.cost??null,feasible:rows.filter(r=>r.status==="feasible").length,price:best&&baseline?best.upperRisk-baseline.upperRisk:null,fixedInflation:best?best.upperRisk-rowsAtZero(c,rules,best,K,alpha).upperRisk:null};
 });
}
function rowsAtZero(c,rules,best,K,alpha){return rowAt(c,rules.find(r=>r.id===best.ruleId),best.staff,0,K,alpha);}
export function paired(c,a,b,alpha){const L=Math.max(c.b,c.f,c.d,c.c),N=a.length,mean=sum(a.map((x,i)=>x-b[i]))/N,h=L*Math.sqrt(2*Math.log(2/alpha)/N);return {N,mean,lo:Math.max(-L,mean-h),hi:Math.min(L,mean+h)};}
function epsilonFront(found,exact){
 if(!found.length||!exact.length)return null;
 const val=r=>[r.upperRisk,1-r.tight,r.cost,-(r.robustRadius??0)],vectors=a=>[...new Map(a.map(r=>{const v=val(r);return [JSON.stringify(v),v];})).values()],F=vectors(found),E=vectors(exact),all=[...F,...E],scale=E[0].map((_,i)=>Math.max(1e-12,Math.max(...all.map(v=>v[i]))-Math.min(...all.map(v=>v[i]))));
 return Math.max(...E.map(r=>Math.min(...F.map(q=>Math.max(0,...q.map((v,i)=>(v-r[i])/scale[i]))))));
}
export function jointOptimization(raw,unit={rep:0}){
 const c=validateOptP2(raw),rep=unit.rep??0,t0=performance.now(),N=sum(c.groups),B=plannedBounds(c),preflight=certificatePreflight(c),archives=[],rules=[],actions=new Map(),fullN=N<=6;
 if(!integer(rep,0,c.structReps-1))throw Error("P2: незапланированный повтор");
 const data=blocks(c,rep),N1=data.validation.filter(r=>r.x===1).length,ceilings=certificateCeilings(c,B.rules,B.alphaValidation,data.validation.length-N1,N1);
 if([0,1].some(x=>data.calibration.filter(r=>r.x===x).length<2))return {unit,status:"insufficient_calibration",rules:[],rows:[],front:[],profile:[],selected:null,planned:B,seeds:data.seeds,preflight,ceilings,diagnostic:"insufficient_calibration",fullUniverse:false,gap:null,trueRiskGap:null,stressWithinRadius:null,operationalApproval:false};
 for(const n of sizes(c)){
  const cfg=truncate(c,n),original=originalPartition(cfg.groups),archive=optimizationArchive(cfg,sliceRows(data.discovery,n),original,c.optP2Budget,seedFor(c.seed,200000+rep*64+16+n));
  archives.push({agents:n,count:archive.partitions.length,full:archive.full,evolution:archive.evolution});
  for(const p of archive.partitions){
   const model=fitOptimizationPartition(cfg,p,data.calibration),evaluate=optimizationPolicyEvaluator(model.conf,model.T,model.counts,c.optMethods,model.M);
   const partition=partitionLabel(p);
   for(const method of c.optMethods){
    const id=n+":"+partition+":M"+method,act=r=>evaluate(method,observations(model,r)),v=score(c,act,data.validation);
    const {losses,...validation}=v;
    rules.push({id,agents:n,partition,method,projectCost:c.agentCost*n+c.groupCost*p.length,validation});actions.set(id,act);
   }
  }
 }
 const fullUniverse=fullN&&c.structSearch==="exact";
 if(rules.length>B.rules||fullUniverse&&(rules.length!==B.rules||archives.some(a=>!a.full)))throw Error("P2: inconsistent finite search universe");
 const profile=radiusProfile(c,rules,B.rules,B.alphaValidation),point=profile.find(v=>v.epsilon===c.optTV),rows=point.rows,front=p2Front(rows),best=rows.find(v=>v.id===point.selected)??null;
 const diagnostic=best?"certificate_admitted":ceilings.missingClasses.length?"insufficient_validation_class":preflight.missingRequirements.length?"unmodelled_requirements":preflight.impossible.length||ceilings.impossible.length?"certificate_unattainable":fullUniverse?"no_certified_candidate_in_finite_library":"no_certified_candidate_in_archive";
 if(best&&(preflight.impossible.length||ceilings.impossible.length||preflight.missingRequirements.length))throw Error("P2: inconsistent attainability diagnostic");
 const original=partitionLabel(originalPartition(c.groups)),baselineRule=rules.find(r=>r.agents===N&&r.partition===original&&r.method===6);
 const baseline=baselineRule?score(c,actions.get(baselineRule.id),data.test):null,selected=best?score(c,actions.get(best.ruleId),data.test):null,stress=best?score(c,actions.get(best.ruleId),data.stress):null;
 const strip=r=>r?Object.fromEntries(Object.entries(r).filter(([k])=>k!=="losses")):null,stressTV=compoundTV(c);
 const testBounds=best?rowAt(c,{...rules.find(r=>r.id===best.ruleId),validation:strip(selected)},best.staff,c.optTV,1,B.alphaTest/2):null;
 const utility=sizes(c).map(n=>{const r=rows.filter(r=>r.agents===n&&r.status==="feasible").sort(order)[0];return {agents:n,id:r?.id??null,upperRisk:r?.upperRisk??null,cost:r?.cost??null};});
 utility.forEach((v,i)=>v.marginalGain=i&&finite(v.upperRisk)&&finite(utility[i-1].upperRisk)?utility[i-1].upperRisk-v.upperRisk:null);
 // Optional exact reference is evaluated by the campaign on the identical
 // blocks, never used to change the primary search result.
 return {unit,status:best?(fullUniverse?"exact_finite_bound_objective":"best_found"):"no_certified_candidate",diagnostic,preflight,rules,rows,front,profile:profile.map(({rows,...v})=>v),selected:best,baseline:strip(baseline),test:strip(selected),testBounds,stress:strip(stress),stressTV,stressWithinRadius:Math.max(...stressTV)<=c.optTV,gain:baseline&&selected?paired(c,baseline.losses,selected.losses,B.alphaTest/2):null,utility,archives,ceilings,planned:B,seeds:data.seeds,split:{discovery:c.structBlock,calibration:c.structBlock,validation:c.structBlock,test:c.structTest,stress:c.structTest},fullUniverse,gap:best&&fullUniverse?0:null,trueRiskGap:null,ms:performance.now()-t0,operationalApproval:false};
}
export function compareJoint(c,unit,algorithms=sum(c.groups)<=6?["exact","graph","local","nsga2"]:["graph","local","nsga2"]){
 if(new Set(algorithms).size!==algorithms.length||algorithms.length>4||algorithms.some(a=>!["exact","graph","local","nsga2"].includes(a))||sum(c.groups)>6&&algorithms.includes("exact"))throw Error("P2: недопустимый набор поисков");
 const runs=algorithms.map(structSearch=>({algorithm:structSearch,...jointOptimization({...c,optP2Compare:true,structSearch},unit)})),exact=runs.find(r=>r.algorithm==="exact");
 for(const r of runs){
  r.referenceGap=exact&&r.selected?finiteObjectiveGap(r.selected.upperRisk,exact.selected?.upperRisk??null):null;
  r.epsilon=exact?epsilonFront(r.front,exact.front):null;
  r.exactFrontRecall=exact?.front.length?exact.front.filter(v=>r.front.some(w=>w.id===v.id)).length/exact.front.length:null;
 }
 return runs;
}
export function evaluateJoint(c,unit){
 if(!c.optP2Compare)return jointOptimization(c,unit);
 const all=compareJoint(c,unit),r=all.find(v=>v.algorithm===c.structSearch);
 return {...r,comparison:all.map(v=>({algorithm:v.algorithm,status:v.status,objective:v.selected?.upperRisk??null,selected:v.selected?.id??null,gap:v.referenceGap,epsilon:v.epsilon,exactFrontRecall:v.exactFrontRecall,partitions:sum((v.archives??[]).map(a=>a.count)),rules:v.rules.length,front:v.front.length,ms:v.ms??null,scope:"common_blocks_common_upper_archive_budget_not_equal_cpu"}))};
}
export function summarizeJoint(c,records){
 const countsByRep=new Map();let invalidRecords=0;
 for(const r of records){const rep=r?.unit?.rep;if(!integer(rep,0,c.structReps-1)){invalidRecords++;continue;}countsByRep.set(rep,(countsByRep.get(rep)??0)+1);}
 const duplicateUnits=[...countsByRep.values()].filter(n=>n>1).length,validRecords=records.filter(r=>countsByRep.get(r?.unit?.rep)===1);
 const selected=validRecords.filter(r=>r.selected).map(r=>r.selected),counts=key=>[...new Set(selected.map(r=>r[key]))].map(value=>({value,count:selected.filter(r=>r[key]===value).length})).sort((a,b)=>b.count-a.count||String(a.value).localeCompare(String(b.value))),designs=counts("id"),methods=counts("method"),pairs=selected.length*(selected.length-1)/2;
 const repeatability={completed:validRecords.length,planned:c.structReps,admitted:selected.length,designs,methods,designAgreement:pairs?sum(designs.map(r=>r.count*(r.count-1)/2))/pairs:null,methodAgreement:pairs?sum(methods.map(r=>r.count*(r.count-1)/2))/pairs:null,scope:"descriptive_selected_repetitions_only"};
 const complete=!invalidRecords&&!duplicateUnits&&validRecords.length===c.structReps;
 return {schema:OPT_P2_SCHEMA,complete,status:invalidRecords||duplicateUnits?"invalid_records":complete?"complete":"incomplete",invalidRecords,duplicateUnits,repeatability,rows:validRecords.map(r=>({rep:r.unit.rep,status:r.status,diagnostic:r.diagnostic??null,id:r.selected?.id??null,upperRisk:r.selected?.upperRisk??null,tight:r.selected?.tight??null,fnUpper:r.selected?.fnUpper??null,fpUpper:r.selected?.fpUpper??null,cost:r.selected?.cost??null,agents:r.selected?.agents??null,staff:r.selected?.staff??null,robustRadius:r.selected?.robustRadius??null,queueWait:r.selected?.queueWait??null,loss:r.test?.loss??null,testStatus:r.testBounds?.status??null,stressLoss:r.stress?.loss??null,stressWithinRadius:r.stressWithinRadius??null,gain:r.gain?.mean??null,gainLow:r.gain?.lo??null,gainHigh:r.gain?.hi??null,gap:r.referenceGap??r.gap??null})),aux:validRecords.flatMap(r=>(r.front??[]).map(v=>({...v,rep:r.unit.rep}))),operationalApproval:false};
}

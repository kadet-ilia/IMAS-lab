// E2.6/P0. Finite, prespecified design library; aggregate safety constraints.
// All probability bounds are conditional on the explicitly stated model/event.
import {METHOD_CATALOG} from "./methodCatalog.js";
export const OPT_SCHEMA="optimization-p0-1";
export const OPT_DEFAULTS=Object.freeze({optReps:1,optConfirmN:1000,optCompareSearch:false,optFNMax:.1,optFPMax:.1,optCostMax:1e9,optTV:0,optRequirePointwise:false,optRequireTechnical:false,optRequireStability:false,optRequireDeadline:false,optMethods:[6]});
const finite=Number.isFinite,clip=x=>Math.max(0,Math.min(1,x)),sum=a=>a.reduce((s,v)=>s+v,0);
export const STATIC_METHODS=METHOD_CATALOG.filter(m=>m.scope==="article"||m.scope==="oracle").map(m=>m.id);
export function validateOptimization(c){
 for(const [k,max] of [["optFNMax",1],["optFPMax",1],["optTV",1],["optCostMax",1e9]])if(!finite(c[k])||c[k]<0||c[k]>max)throw Error("Некорректное ограничение: "+k);
 if(!Number.isInteger(c.optConfirmN)||c.optConfirmN<100||c.optConfirmN>10000)throw Error("Некорректный объём независимого теста");
 if(!Number.isInteger(c.optReps)||c.optReps<1||c.optReps>30||!Array.isArray(c.optMethods)||!c.optMethods.length||new Set(c.optMethods).size!==c.optMethods.length||c.optMethods.some(m=>!STATIC_METHODS.includes(m)))throw Error("Некорректный план методов/повторов оптимизации");
 for(const k of ["optRequirePointwise","optRequireTechnical","optRequireStability","optRequireDeadline","optCompareSearch"])if(typeof c[k]!=="boolean")throw Error("Некорректный предикат: "+k);
 if(c.experiment==="structure"&&c.optMethods.some(m=>m!==6))throw Error("Группировка использует M6; сравнение методов — в поиске конфигураций");
 if(["grid","heterogeneous"].includes(c.experiment)&&c.alpha/(4*designCount(c)*c.optReps)<1e-8)throw Error("Бюджет alpha на расчёт ниже поддерживаемого диапазона");
 return c;
}
export function designCount(c){return c.experiment==="heterogeneous"?c.designSpec.length:(c.groupsMax-c.groupsMin+1)*(c.agentsMax-c.agentsMin+1);}
export function candidateKey(u){return u.spec?"H"+u.spec.id:"G"+u.B+":"+u.n;}
export function constraints(c,r){
 const checks=[["risk",r.upperRisk,c.riskLimit,"max"],["coverage",r.tight,c.requiredCoverage,"min"],["FN",r.fnUpper,c.optFNMax,"max"],["FP",r.fpUpper,c.optFPMax,"max"],["cost",r.cost,c.optCostMax,"max"]];
 const margins=Object.fromEntries(checks.map(([k,v,t,d])=>[k,finite(v)?(d==="max"?t-v:v-t):null]));
 const failed=Object.keys(margins).filter(k=>finite(margins[k])&&margins[k]<-1e-12);
 const missing=Object.keys(margins).filter(k=>!finite(margins[k]));
 for(const [req,k] of [["optRequirePointwise","pointwiseSafety"],["optRequireTechnical","technicalSafety"],["optRequireStability","dynamicStability"],["optRequireDeadline","timeliness"]])if(c[req]&&r[k]!=="conditional_model"&&r[k]!=="verified")missing.push(k);
 return {margins,failed,missing,status:r.status==="not_evaluated"?"not_evaluated":r.method===10?"oracle":failed.length||missing.length?"not_certified":"feasible"};
}
// Class-conditional TV radii, fixed prior; additional TV models operational
// shift around the nominal class law, not changes in prior or calibration labels.
export function boundedPolicy(c,r,nom,tv,mc=0,exactCoverageLower=null){
 const L=Math.max(c.b,c.f,c.d,c.c),p=c.prior;
 if(!Array.isArray(tv)||tv.length!==2||tv.some(v=>!finite(v)||v<0||v>1)||!finite(mc)||mc<0||!finite(nom.coverage)||nom.coverage< -1e-10||nom.coverage>1+1e-10||!finite(nom.loss)||nom.loss< -1e-10||nom.loss>L+1e-10||!finite(nom.miss)||nom.miss< -1e-10||nom.miss>(mc>0?1:p)+1e-10||!finite(nom.false)||nom.false< -1e-10||nom.false>(mc>0?1:1-p)+1e-10)throw Error("Invalid nominal policy evidence");
 const weighted=(1-p)*tv[0]+p*tv[1],d=clip(weighted+c.optTV);
 const cov0=clip(nom.coverage-mc-weighted),risk0=Math.min(L,nom.loss+L*(mc+weighted));
 const fn0=clip((nom.miss+mc)/p+tv[1]),fp0=clip((nom.false+mc)/(1-p)+tv[0]);
 const nominalTight=finite(exactCoverageLower)?Math.max(cov0,exactCoverageLower):cov0;
 const pointwiseSafety=c.optTV===0&&(r.method===6||r.method===9&&c.family==="box")?"conditional_model":"not_established";
 const row={...r,nomCoverage:nom.coverage,nomLoss:nom.loss,nominalTight,nominalUpperRisk:risk0,nominalFNUpper:fn0,nominalFPUpper:fp0,tight:clip(nominalTight-c.optTV),upperRisk:Math.min(L,nom.loss+L*(mc+d)),fnUpper:clip(fn0+c.optTV),fpUpper:clip(fp0+c.optTV),fn:finite(r.miss)?clip(r.miss/p):null,fp:finite(r.false)?clip(r.false/(1-p)):null,pointwiseSafety,technicalSafety:"not_modelled",dynamicStability:"not_modelled",timeliness:"not_modelled",certificateScope:"fixed_prior_class_TV_conditional",robustTV:c.optTV};
 const q=constraints(c,row);
 // Sufficient additional class-TV radius, from the four Lipschitz bounds.
 // Saturated constraints impose no restriction; required predicates cannot
 // be extrapolated to positive radius without a separate theorem.
 const rr=[c.requiredCoverage===0?1:nominalTight-c.requiredCoverage,c.riskLimit>=L?1:(c.riskLimit-risk0)/L,c.optFNMax===1?1:c.optFNMax-fn0,c.optFPMax===1?1:c.optFPMax-fp0];
 const baseOK=rr.every(v=>v>=-1e-12)&&finite(r.cost)&&r.cost<=c.optCostMax+1e-12&&!c.optRequireTechnical&&!c.optRequireStability&&!c.optRequireDeadline;
 const radius=baseOK?c.optRequirePointwise?(pointwiseSafety==="conditional_model"?0:null):clip(Math.min(...rr)):null;
 return {...row,...q,robustRadius:radius,calibrationTV:tv.slice(),mcHalfWidth:mc};
}
// A negative gap beyond rounding tolerance contradicts the exact reference.
export function finiteObjectiveGap(found,exact){
 if(found==null)return null;
 if(!finite(found)||!finite(exact)||found<exact-1e-12)throw Error("Inconsistent exact finite objective");
 return Math.max(0,found-exact);
}
export function paretoAdmissible(rows){
 const valid=rows.filter(r=>r.status==="feasible");
 for(const r of rows)r.pareto=r.status==="feasible"&&!valid.some(q=>q!==r&&q.cost<=r.cost&&q.upperRisk<=r.upperRisk&&q.tight>=r.tight&&(q.cost<r.cost||q.upperRisk<r.upperRisk||q.tight>r.tight));
 return valid.filter(r=>r.pareto);
}
const min=a=>a.every(finite)?Math.min(...a):null,max=a=>a.every(finite)?Math.max(...a):null,mean=a=>a.every(finite)?sum(a)/a.length:null;
export function summarizeOptimization(c,records,planned,interval){
 const groups=new Map(),unitKeys=new Set(),dupes=new Set(),expected=new Set(planned.map(u=>candidateKey(u)+":"+(u.rep??0)));let invalid=0,missingPolicies=0;
 for(const r of records){
  if(!r?.unit){invalid++;continue;}
  const k=candidateKey(r.unit)+":"+ (r.unit.rep??0);
  if(!expected.has(k)){invalid++;continue;}if(unitKeys.has(k))dupes.add(k);unitKeys.add(k);
  const methods=new Set();for(const a of r.policies??[r]){
   if(!c.optMethods.includes(a.method)||methods.has(a.method)){invalid++;continue;}methods.add(a.method);
   const id=candidateKey(r.unit)+":"+a.method;
   if(!groups.has(id))groups.set(id,[]);
   groups.get(id).push({...a,rep:r.unit.rep??0,unit:r.unit});
  }
  missingPolicies+=c.optMethods.filter(m=>!methods.has(m)).length;
 }
 const complete=invalid===0&&missingPolicies===0&&dupes.size===0&&unitKeys.size===expected.size&&[...expected].every(k=>unitKeys.has(k));
 const baseline=candidateKey(planned[0])+":6",base=groups.get(baseline)??[];
 const rows=[...groups].map(([id,a])=>{
  const first=a[0],u=first.unit,m=METHOD_CATALOG.find(x=>x.id===first.method),full=a.length===c.optReps&&new Set(a.map(v=>v.rep)).size===c.optReps&&!a.some(v=>dupes.has(candidateKey(v.unit)+":"+v.rep));
  const status=!full?"incomplete":a.some(v=>v.status==="not_evaluated")?"not_evaluated":first.method===10?"oracle":a.every(v=>v.status==="feasible")?"feasible":"not_certified";
  const deltaFor=k=>a.map(v=>{const b=base.find(b=>b.rep===v.rep);return finite(v[k])&&finite(b?.[k])?b[k]-v[k]:null;});
  const exactDelta=deltaFor("loss"),kind=exactDelta.every(finite)?"loss":"testLoss",delta=kind==="loss"?exactDelta:deltaFor(kind),testDelta=deltaFor("testLoss");
  const effect=full&&delta.every(finite)?interval(delta,c.alpha):null,testEffect=full&&testDelta.every(finite)?interval(testDelta,c.alpha):null,baseLoss=mean(a.map(v=>base.find(b=>b.rep===v.rep)?.[kind]));
  return {id,method:first.method,ordinal:m?.ordinal,methodScope:m?.scope,...(u.spec?{candidate:u.spec.name,composition:u.spec.groups.join(", "),B:u.spec.groups.length}:{B:u.B,n:u.n}),agents:first.agents,size:first.size,cost:first.cost,algorithm:first.algorithm,reps:a.length,plannedReps:c.optReps,status,coverage:mean(a.map(v=>v.coverage)),loss:mean(a.map(v=>v.loss)),miss:mean(a.map(v=>v.miss)),false:mean(a.map(v=>v.false)),fn:mean(a.map(v=>v.fn)),fp:mean(a.map(v=>v.fp)),tight:min(a.map(v=>v.tight)),upperRisk:max(a.map(v=>v.upperRisk)),fnUpper:max(a.map(v=>v.fnUpper)),fpUpper:max(a.map(v=>v.fpUpper)),nomCoverage:mean(a.map(v=>v.nomCoverage)),nomLoss:mean(a.map(v=>v.nomLoss)),stressLoss:mean(a.map(v=>v.stressLoss)),stressCoverage:mean(a.map(v=>v.stressCoverage)),stressFN:mean(a.map(v=>v.stressFN)),stressFP:mean(a.map(v=>v.stressFP)),testCoverage:mean(a.map(v=>v.testCoverage)),testLoss:mean(a.map(v=>v.testLoss)),testFN:mean(a.map(v=>v.testFN)),testFP:mean(a.map(v=>v.testFP)),testTight:min(a.map(v=>v.testTight)),testUpperRisk:max(a.map(v=>v.testUpperRisk)),testFNUpper:max(a.map(v=>v.testFNUpper)),testFPUpper:max(a.map(v=>v.testFPUpper)),testStatus:!full?"incomplete":a.every(v=>v.testStatus==="feasible")?"feasible":a.every(v=>v.testStatus==="oracle")?"oracle":a.some(v=>v.testStatus!=null)?"not_certified":null,robustRadius:min(a.map(v=>v.robustRadius)),failed:[...new Set(a.flatMap(v=>v.failed??[]))].join(", "),missing:[...new Set(a.flatMap(v=>v.missing??[]))].join(", "),pointwiseSafety:a.every(v=>v.pointwiseSafety==="conditional_model")?"conditional_model":"not_established",technicalSafety:"not_modelled",dynamicStability:"not_modelled",certificateScope:"fixed_prior_class_TV_conditional",gainScope:effect?(kind==="loss"?"synthetic_exact_paired_repeats":"independent_test_paired_replicate_means"):null,gain:effect?.mean??null,gainLow:effect?.lo??null,gainHigh:effect?.hi??null,testGain:testEffect?.mean??null,testGainLow:testEffect?.lo??null,testGainHigh:testEffect?.hi??null,gainPercent:effect&&baseLoss>0?100*effect.mean/baseLoss:null};
 });
 for(const r of rows){const q=constraints(c,r);r.margins=q.margins;for(const [k,v] of Object.entries(q.margins))r["margin_"+k]=v;}
 const aux=paretoAdmissible(rows).sort((a,b)=>a.cost-b.cost||a.upperRisk-b.upperRisk);
 const provisional=invalid||dupes.size?null:rows.filter(r=>r.status==="feasible").sort((a,b)=>a.upperRisk-b.upperRisk||a.cost-b.cost||a.id.localeCompare(b.id))[0]??null;
 const best=complete?provisional:null;
 const full=complete&&rows.length===designCount(c)*c.optMethods.length&&rows.every(r=>!["not_evaluated","incomplete"].includes(r.status)&& (r.method===10||finite(r.upperRisk)));
 return {rows,aux,optimization:{schema:OPT_SCHEMA,complete,fullSearch:full,bestId:best?.id??null,provisionalBestId:provisional?.id??null,missingPolicies,objective:best?.upperRisk??null,objectiveGap:best&&full?0:null,trueRiskGap:null,invalidRecords:invalid,duplicateUnits:dupes.size,status:invalid||dupes.size?"invalid_records":!complete?"incomplete":!best?"no_certified_candidate":full?"exact_finite_bound_objective":"best_found",baseline,objectiveDefinition:"minimize_max_repetition_upper_risk_bound",intervalScope:"descriptive_pointwise_paired_calibration_repetitions",operationalApproval:false}};
}

// Conditional validation bounds for an arbitrary frozen rule on iid labelled
// rows. Condition on the class counts for FN/FP. Never divide by nominal prior
// in a finite sample. No product/exchangeability assumption for this certificate.
export function structureBounds(c,r,K,alpha){
 const L=Math.max(c.b,c.f,c.d,c.c),N=r.N;
 if(!Number.isInteger(K)||K<1||!finite(alpha)||alpha<=0||alpha>=1||!Number.isInteger(N)||N<1)throw Error("Invalid structure validation budget");
 if(!Number.isInteger(r.N0)||!Number.isInteger(r.N1)||r.N0<0||r.N1<0||r.N0+r.N1!==N)throw Error("Invalid validation class counts");
 if(!finite(L)||L<0||!finite(r.coverage)||r.coverage< -1e-12||r.coverage>1+1e-12||!finite(r.loss)||r.loss< -1e-12||r.loss>L+1e-12)throw Error("Invalid validation metrics");
 for(const [count,value] of [[r.N1,r.fn],[r.N0,r.fp]])if(count>0?(!finite(value)||value< -1e-12||value>1+1e-12):value!=null)throw Error("Invalid conditional error evidence");
 const h=n=>Math.sqrt(Math.log(4*K/alpha)/(2*n)),eps=c.optTV;
 const row={...r,method:6,pointwiseSafety:"not_established",technicalSafety:"not_modelled",dynamicStability:"not_modelled",timeliness:"not_modelled",
  nominalTight:clip(r.coverage-h(N)),nominalUpperRisk:Math.min(L,r.loss+L*h(N)),
  nominalFNUpper:r.N1>0&&finite(r.fn)?clip(r.fn+h(r.N1)):null,nominalFPUpper:r.N0>0&&finite(r.fp)?clip(r.fp+h(r.N0)):null,
  validationAlpha:alpha,validationCandidates:K,validationHalfWidth:h(N),certificateScope:"iid_validation_fixed_prior_class_TV_conditional"};
 Object.assign(row,{tight:clip(row.nominalTight-eps),upperRisk:Math.min(L,row.nominalUpperRisk+L*eps),fnUpper:finite(row.nominalFNUpper)?clip(row.nominalFNUpper+eps):null,fpUpper:finite(row.nominalFPUpper)?clip(row.nominalFPUpper+eps):null});
 const q=constraints(c,row);
 const rr=[c.requiredCoverage===0?1:row.nominalTight-c.requiredCoverage,c.riskLimit>=L?1:(c.riskLimit-row.nominalUpperRisk)/L,c.optFNMax===1?1:finite(row.nominalFNUpper)?c.optFNMax-row.nominalFNUpper:-1,c.optFPMax===1?1:finite(row.nominalFPUpper)?c.optFPMax-row.nominalFPUpper:-1];
 const ok=finite(row.nominalFNUpper)&&finite(row.nominalFPUpper)&&rr.every(v=>v>=-1e-12)&&finite(r.cost)&&r.cost<=c.optCostMax+1e-12&&!c.optRequirePointwise&&!c.optRequireTechnical&&!c.optRequireStability&&!c.optRequireDeadline;
 return {...row,...q,robustRadius:ok?clip(Math.min(...rr)):null};
}

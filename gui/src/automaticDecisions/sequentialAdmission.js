// E2.44: repeated fail-closed admission, observed joint law, delayed random audits.
// Fixed finite attempt budgets; no assertion of stationarity after an undetected change.
import {validateSafe,oneSidedBinomial,technicalAllowed,SAFE_DEFAULTS} from "./safeDecision.js";
import {groupGeometry,spaceSize,point,select,loss,sampler,lawsExt,mixLaw,seedFor} from "./extendedModel.js";
import {random} from "./kernel.js";
import {jointState} from "./jointCalibration.js";
import {featureMonitor} from "./adequacyMonitor.js";
import {pairedDependenceMonitor} from "./dependenceMonitor.js";
import {jointSwapMonitor} from "./jointSwapMonitor.js";
export const ADMISSION_DEFAULTS={admissionTrain:1000,admissionValidation:1200,admissionAttempts:3,admissionAudit:1,admissionRegret:.05,admissionSecond:true,admissionStress:"driftAll",admissionResponse:"legacy",admissionDependence:"full",admissionPartialN:400,admissionPartialTTL:4000,admissionPartialCoverage:.10,admissionPartialMethod:"events",admissionPartialLooks:1,admissionPartialSchedule:"linear",admissionPartialDrift0:0,admissionPartialDriftRate:0,admissionFullFamily:"legacy"};
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),clip=v=>Math.max(0,Math.min(1,v));
const int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h,real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
export function validateAdmission(raw){
 const c=validateSafe({...SAFE_DEFAULTS,...ADMISSION_DEFAULTS,adaptiveReps:1,updateEvery:100,...raw});
 if(!["legacy","strict_grid"].includes(c.admissionFullFamily)||!["legacy","enhanced","tiered","staged"].includes(c.admissionResponse)||!["full","observed"].includes(c.admissionDependence)||spaceSize(c)>216||!int(c.steps,100,20000)||!int(c.updateEvery,1,1000)||!int(c.adaptiveReps,1,30)||!int(c.delay,0,2000)||!int(c.admissionTrain,100,20000)||!int(c.admissionValidation,100,20000)||!int(c.admissionAttempts,1,6)||!real(c.admissionAudit,.05,1)||!real(c.admissionRegret,0,1000)||!real(c.alarmAlpha,1e-6,.5)||!real(c.alpha,1e-6,.5)||!real(c.changeAt,.1,.9)||typeof c.admissionSecond!=="boolean"||!["driftAll","cross","mnar"].includes(c.admissionStress))throw Error("Повторный допуск: до 216 состояний; 1–6 попыток; корректные объёмы и бюджеты");
 if(c.admissionResponse==="staged"&&(!["cells","events"].includes(c.admissionPartialMethod)||!int(c.admissionPartialN,100,c.admissionTrain)||!int(c.admissionPartialLooks,1,8)||!["linear","early","late"].includes(c.admissionPartialSchedule)||!real(c.admissionPartialDrift0,0,1)||!real(c.admissionPartialDriftRate,0,1)||!int(c.admissionPartialTTL,1,20000)||!real(c.admissionPartialCoverage,0,1)))throw Error("Некорректные параметры частичного допуска: блок не больше обучения, положительный срок действия");
 return c;
}
export function boundedRegretAction(c,lo,hi,tol=0){
 const cap=Math.min(c.c,c.safeRiskCap),s=c.b+c.f-c.d;
 const risk=[c.b*hi,c.f+(c.d-c.f)*lo],regret=[Math.max(0,s*hi-c.f),Math.max(0,c.f-s*lo)];
 const valid=[0,1].filter(a=>risk[a]<=cap&&regret[a]<=tol);
 return valid.length?valid.sort((a,b)=>risk[a]-risk[b]||a-b)[0]:2;
}
function index(ix,shape){return ix.reduce((s,v,g)=>s*shape[g]+v,0);}
function hist(rows,S){const a=seq(S).map(()=>0);for(const i of rows){if(!int(i,0,S-1))throw Error("Неверный индекс наблюдения");a[i]++;}return a;}
function posterior(c,l0,h0,l1,h1){
 const pi=c.prior;
 if(h0===0&&h1===0)return [0,1];
 if(h0===0)return [1,1];if(h1===0)return [0,0];
 return [pi*l1/(pi*l1+(1-pi)*h0),pi*h1/(pi*h1+(1-pi)*l0)];
}
// All strict-grid policies are subsets of the pointwise strict action table.
// Candidate construction uses training only. Validation remains independent.
export function strictAdmissionFamily(c,strict,counts,boxes){
 const N=c.admissionTrain,S=strict.length,mass=i=>(1-c.prior)*(counts[0][i]+.5)+c.prior*(counts[1][i]+.5);
 const orders=[0,1].map(a=>seq(S).filter(i=>strict[i]===a).sort((i,j)=>{
  const x=1-a;return (counts[x][i]+.5)/mass(i)-(counts[x][j]+.5)/mass(j)||i-j;
 }));
 const sizes=orders.map((order,a)=>{
  const cap=a===0?c.safeFN:c.safeFP,x=1-a;
  let k=0,total=0;
  for(const i of order){total+=counts[x][i]/N;if(total<=cap)k++;else break;}
  return [...new Set([0,Math.ceil(order.length/2),k,order.length])].sort((a,b)=>a-b);
 });
 const unique=new Map();
 for(const n0 of sizes[0])for(const n1 of sizes[1]){
  const actions=seq(S).map(()=>2);for(const i of orders[0].slice(0,n0))actions[i]=0;for(const i of orders[1].slice(0,n1))actions[i]=1;
  if(actions.every(a=>a===2))continue;
  const name=n0===orders[0].length&&n1===orders[1].length?"strict":"strict_grid_"+n0+"_"+n1;
  unique.set(actions.join(","),{name,tol:null,actions});
 }
 // Preserve a nonempty family even when no automatic action is eligible.
 if(!unique.size)unique.set(strict.join(","),{name:"strict",tol:null,actions:strict.slice()});
 const eligible=seq(S).filter(i=>strict[i]!==2),other=seq(S).filter(i=>strict[i]===2);
 const classUpper=[0,1].map(x=>clip(Math.min(sum(eligible.map(i=>boxes[x][i][1])),1-sum(other.map(i=>boxes[x][i][0])))));
 return {candidates:[...unique.values()],diagnostic:{family:"strict_grid",orders,sizes,eligibleStates:eligible.length,coverageUpper:(1-c.prior)*classUpper[0]+c.prior*classUpper[1],classUpper}};
}
export function fitAdmission(c,train,alpha){
 const S=spaceSize(c),G=c.groups.map(groupGeometry),shape=G.map(g=>g.pairs.length),counts=train.map(v=>hist(v,S));
 if(train.some(v=>v.length!==c.admissionTrain))throw Error("Неполный обучающий блок");
 const level=alpha/(4*S),boxes=counts.map(row=>row.map(k=>oneSidedBinomial(k,c.admissionTrain,level)));
 const specs=[{name:"strict",tol:null},{name:"weak",tol:0},{name:"regret",tol:c.admissionRegret}];
 const intervals=seq(S).map(i=>posterior(c,...boxes[0][i],...boxes[1][i]));
 const delivered=seq(S).map(i=>sum(jointState(shape,i).map((v,g)=>G[g].pairs[v][0])));
 const candidates=specs.map(({name,tol})=>({name,tol,actions:intervals.map(([l,h],i)=>{
  const a=tol===null?select({...c,c:Math.min(c.c,c.safeRiskCap)},l,h):boundedRegretAction(c,l,h,tol);
  return technicalAllowed(c,a,delivered[i])?a:2;
 })}));
 if(c.admissionFullFamily==="strict_grid"){
  const family=strictAdmissionFamily(c,candidates[0].actions,counts,boxes);
  return {counts,boxes,intervals,candidates:family.candidates,strictDiagnostic:family.diagnostic,level,alpha};
 }
 return {counts,boxes,intervals,candidates,level,alpha};
}
// Fixed before each fresh block. Multiple nested looks consume disjoint shares of alpha;
// no independence between nested prefixes is assumed.
export function partialLookSizes(c){
 const first=c.admissionPartialN,last=c.admissionTrain,J=c.admissionPartialLooks??1;
 const mode=c.admissionPartialSchedule??"linear",D=J-1;
 return [...new Set(seq(J).map(j=>J===1?first:first+Math.ceil((last-first)*(mode==="early"?j*j:mode==="late"?2*D*j-j*j:j)/(mode==="linear"?D:D*D))))];
}
// Conditional class-law TV envelope relative to the stationary calibration law.
// The external bound is an assumption, not an estimate from the alarms.
// Maximal integer lifetime for a fixed region; monotone in elapsed requests.
export function partialLifetime(c,option,boxMap){
 const limit=c.admissionPartialTTL??ADMISSION_DEFAULTS.admissionPartialTTL,initial=c.admissionPartialDrift0??0,rate=c.admissionPartialDriftRate??0,cap=Math.min(c.c,c.safeRiskCap),s=c.b+c.f-c.d;
 function at(h){
  const delta=clip(initial+rate*(h-1));
  if(!option.ids.length)return {driftBudget:delta,forecastFPUpper:0,forecastCoverageLower:0,forecastRiskUpper:0,forecastRegretUpper:0,valid:false};
  const fp=clip(option.fpUpper+delta),coverage=clip(option.coverageLower-delta);
  let risk=0,regret=0;
  for(const i of option.ids){
   const b=boxMap.get(i),l1=clip(b[1][0]-delta),h0=clip(b[0][1]+delta),den=c.prior*l1+(1-c.prior)*h0,lo=den>0?c.prior*l1/den:0;
   risk=Math.max(risk,c.f+(c.d-c.f)*lo);regret=Math.max(regret,Math.max(0,c.f-s*lo));
  }
  return {driftBudget:delta,forecastFPUpper:fp,forecastCoverageLower:coverage,forecastRiskUpper:risk,forecastRegretUpper:regret,valid:option.feasible&&fp<=c.safeFP&&coverage>=c.admissionPartialCoverage&&risk<=cap&&regret<=c.admissionRegret};
 }
 let lo=0,hi=limit;
 while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(at(mid).valid)lo=mid;else hi=mid-1;}
 const ttl=lo,forecast=at(Math.max(1,ttl)),base=Math.max(0,option.coverageLower-initial);
 const positive=rate===0?ttl:Math.min(ttl,Math.max(0,Math.floor(base/rate)+1));
 const certifiedVolume=Math.max(0,positive*base-rate*positive*(positive-1)/2);
 const {valid,...bounds}=forecast;
 return {ttl,...bounds,certifiedVolume};
}
export function fitPartialAdmission(c,previous,block,alpha){
 const S=spaceSize(c),N=c.admissionPartialN,G=c.groups.map(groupGeometry),shape=G.map(g=>g.pairs.length);
 if(!Array.isArray(previous)||previous.length!==S||previous.some(a=>![0,1,2].includes(a))||!Array.isArray(block)||block.length!==2||block.some(v=>v.length!==N)||!real(alpha,1e-12,.5))throw Error("Некорректный блок частичного допуска");
 const retained=seq(S).filter(i=>previous[i]===1&&technicalAllowed(c,1,sum(jointState(shape,i).map((v,g)=>G[g].pairs[v][0]))));
 const counts=block.map(row=>hist(row,S)),K=retained.length,method=c.admissionPartialMethod??"events";
 // Predetermined regions depend on the old policy and observation geometry only.
 const ordered=retained.map(i=>{const a=jointState(shape,i).map((v,g)=>G[g].pairs[v]);return {i,pos:sum(a.map(v=>v[1])),neg:sum(a.map(v=>v[0]-v[1]))};}).sort((a,b)=>b.pos-a.pos||a.neg-b.neg||a.i-b.i).map(v=>v.i);
 const regions=method==="events"?Array.from(new Map([...ordered.map((_,j)=>ordered.slice(0,j+1)),...ordered.map(i=>[i])].map(a=>{const b=a.slice().sort((i,j)=>i-j);return [b.join(","),b];})).values()):[];
 const level=alpha/(4*K+(method==="events"?3*regions.length:1)||1);
 const boxes=retained.map(i=>({i,box:counts.map(v=>oneSidedBinomial(v[i],N,level))}));
 const cap=Math.min(c.c,c.safeRiskCap),s=c.b+c.f-c.d;
 for(const z of boxes){
  const [lo,hi]=posterior(c,...z.box[0],...z.box[1]);z.lo=lo;z.hi=hi;z.riskUpper=c.f+(c.d-c.f)*lo;z.regretUpper=Math.max(0,c.f-s*lo);
  z.retained=z.riskUpper<=cap&&z.regretUpper<=c.admissionRegret;
 }
 const safe=boxes.filter(z=>z.retained).map(z=>z.i),boxMap=new Map(boxes.map(z=>[z.i,z.box])),mix=v=>(1-c.prior)*v[0]+c.prior*v[1];
 const eventBounds=regions.map(ids=>{const b=counts.map(row=>oneSidedBinomial(sum(ids.map(i=>row[i])),N,level));return {ids,fpUpper:b[0][1],coverageLower:mix(b.map(v=>v[0]))};});
 const oldFP=K?(method==="events"?eventBounds.find(z=>z.ids.length===K).fpUpper:oneSidedBinomial(sum(retained.map(i=>counts[0][i])),N,level)[1]):0;
 function bound(ids){
  if(!ids.length)return {ids,fpUpper:0,coverageLower:0,feasible:false,cellCoverage:0,cellFP:0};
  const cellFP=Math.min(1,sum(ids.map(i=>boxMap.get(i)[0][1]))),cellCoverage=clip(sum(ids.map(i=>mix(boxMap.get(i).map(v=>v[0])))));
  const set=new Set(ids);let fpUpper=Math.min(oldFP,cellFP),coverageLower=cellCoverage;
  for(const z of eventBounds){const r=new Set(z.ids);if(ids.every(i=>r.has(i)))fpUpper=Math.min(fpUpper,z.fpUpper);if(z.ids.every(i=>set.has(i)))coverageLower=Math.max(coverageLower,z.coverageLower);}
  return {ids,fpUpper,coverageLower,cellCoverage,cellFP,feasible:fpUpper<=c.safeFP&&coverageLower>=c.admissionPartialCoverage};
 }
 const safeSet=new Set(safe),options=[bound(safe),...eventBounds.filter(z=>z.ids.every(i=>safeSet.has(i))).map(z=>bound(z.ids))].map(z=>{
  const lifetime=partialLifetime(c,z,boxMap);return {...z,nominalFeasible:z.feasible,...lifetime,feasible:z.feasible&&lifetime.ttl>0};
 });
 const best=options.filter(z=>z.feasible).sort((a,b)=>b.certifiedVolume-a.certifiedVolume||b.coverageLower-a.coverageLower||a.fpUpper-b.fpUpper||b.ids.length-a.ids.length)[0]??options[0];
 const actions=seq(S).map(i=>best.ids.includes(i)?1:2);
 const {ttl,driftBudget,forecastFPUpper,forecastCoverageLower,forecastRiskUpper,forecastRegretUpper,certifiedVolume,nominalFeasible}=best;
 return {actions,previous,counts,boxes,N,K,level,alpha,method,eventBounds,options,selected:best.ids,fnUpper:0,fpUpper:best.fpUpper,oldFP,coverageLower:best.coverageLower,feasible:best.feasible,nominalFeasible,ttl,driftBudget,forecastFPUpper,forecastCoverageLower,forecastRiskUpper,forecastRegretUpper,certifiedVolume,pointwiseCap:cap,regretCap:c.admissionRegret};
}
export function validateAdmissionFit(c,fit,validation,alpha){
 const N=c.admissionValidation,K=fit.candidates.length,strict=c.admissionFullFamily==="strict_grid",level=alpha/((strict?10:6)*K);
 if(validation.some(v=>v.length!==N))throw Error("Неполный контрольный блок");
 const candidates=fit.candidates.map(p=>{
  const H=validation.map(v=>[0,1,2].map(a=>v.reduce((s,i)=>s+ +(p.actions[i]===a),0)));
  const structural=p.actions.every(a=>a===2),Lmax=Math.max(c.b,c.f,c.d,c.c),mix=v=>(1-c.prior)*v[0]+c.prior*v[1];
  const fn=structural?0:oneSidedBinomial(H[1][0],N,level)[1],fp=structural?0:oneSidedBinomial(H[0][1],N,level)[1],coverage=structural?0:mix(H.map(r=>oneSidedBinomial(r[0]+r[1],N,level)[0]));
  const risk=structural?c.c:mix(H.map((r,x)=>{const a=[0,1,2].map(i=>loss(c,i,x));return Math.min(Math.max(...a),sum(r.map((n,j)=>n*a[j]))/N+(Math.max(...a)-Math.min(...a))*Math.sqrt(Math.log(1/level)/(2*N))+1e-12);}));
  if(!strict)return {...p,H,fnUpper:fn,fpUpper:fp,coverageLower:coverage,lossUpper:Math.min(Lmax,risk),feasible:!structural&&fn<=c.safeFN&&fp<=c.safeFP&&coverage>=c.safeCoverage};
  const has0=p.actions.includes(0),has1=p.actions.includes(1),allAuto=!p.actions.includes(2);
  const fu=has0?fn:0,pu=has1?fp:0,cl=allAuto?1:coverage;
  const fl=has0?oneSidedBinomial(H[1][0],N,level)[0]:0,pl=has1?oneSidedBinomial(H[0][1],N,level)[0]:0;
  const cu=structural?0:allAuto?1:mix(H.map(r=>oneSidedBinomial(r[0]+r[1],N,level)[1]));
  const zeroErrorUpper=oneSidedBinomial(0,N,level)[1],allSuccessLower=oneSidedBinomial(N,N,level)[0];
  const sampleLimited=!structural&&((has0&&zeroErrorUpper>c.safeFN)||(has1&&zeroErrorUpper>c.safeFP)||(!allAuto&&allSuccessLower<c.safeCoverage));
  const populationExcluded=structural||fl>c.safeFN||pl>c.safeFP||cu<c.safeCoverage;
  const feasible=!structural&&fu<=c.safeFN&&pu<=c.safeFP&&cl>=c.safeCoverage;
  return {...p,H,fnUpper:fu,fpUpper:pu,coverageLower:cl,lossUpper:Math.min(Lmax,risk),feasible,fnLower:fl,fpLower:pl,coverageUpper:cu,zeroErrorUpper,allSuccessLower,sampleLimited,populationExcluded,status:feasible?"certified":populationExcluded?"excluded":sampleLimited?"sample_limited":"unresolved"};
 });
 const selected=candidates.filter(v=>v.feasible).sort((a,b)=>a.lossUpper-b.lossUpper||b.coverageLower-a.coverageLower||a.name.localeCompare(b.name))[0]??null;
 const diagnosis=strict?{family:"strict_grid",eligibleCoverageUpper:fit.strictDiagnostic.coverageUpper,eligibleCoverageExcluded:fit.strictDiagnostic.coverageUpper<c.safeCoverage,certified:candidates.filter(v=>v.feasible).length,excluded:candidates.filter(v=>v.populationExcluded).length,sampleLimited:candidates.filter(v=>v.sampleLimited).length,unresolved:candidates.filter(v=>v.status==="unresolved").length,status:selected?"certified":fit.strictDiagnostic.coverageUpper<c.safeCoverage?"eligible_region_too_small":candidates.every(v=>v.populationExcluded)?"finite_family_excluded":candidates.every(v=>v.populationExcluded||v.sampleLimited)?"sample_limited_or_excluded":"unresolved"}:null;
 return {candidates,selected,level,alpha,...(strict?{diagnosis}:{})};
}
function logAdd(a,b){if(a===-Infinity)return b;if(b===-Infinity)return a;const m=Math.max(a,b);return m+Math.log1p(Math.exp(Math.min(a,b)-m));}
// Mixture over predeclared change-start positions and Bernoulli alternatives.
// Null: each conditional event probability <= p0. Valid with predictable filtration.
export function capMonitor(p0,H,alpha){
 if(!real(p0,0,1)||!int(H,1,20000)||!real(alpha,1e-14,.5))throw Error("Неверные параметры e-процесса");
 const alt=[.02,.05,.1,.25,.5,.9].map(v=>p0+(1-p0)*v),logs=alt.map(()=>-Infinity),threshold=Math.log(1/alpha);
 let n=0,hit=false;
 return {push(v){if((v!==0&&v!==1)||n>=H)throw Error("Неверный поток ошибок");n++;
  if(p0===0){hit||=v===1;return {hit,score:hit?2:0,n};}
  if(p0===1)return {hit:false,score:0,n};
  for(let i=0;i<alt.length;i++)logs[i]=logAdd(logs[i],-Math.log(H))+(v?Math.log(alt[i]/p0):Math.log((1-alt[i])/(1-p0)));
  const logE=logAdd(n<H?Math.log1p(-n/H):-Infinity,logs.reduce(logAdd,-Infinity)-Math.log(logs.length));
  hit||=logE>=threshold;return {hit,score:Math.max(0,logE/threshold),n};
 }};
}
function features(c,G,ix){
 const a=ix.map((i,g)=>G[g].pairs[i]),k=a.map(([m,k],g)=>k/c.groups[g]),m=a.map(([m],g)=>m/c.groups[g]),v=[];
 for(let g=0;g<k.length;g++)v.push(["k"+g,k[g]],["m"+g,m[g]],["k2"+g,k[g]**2]);
 for(let g=0;g<k.length;g++)for(let j=g+1;j<k.length;j++)v.push(["pair"+g+"_"+j,k[g]*k[j]]);
 return v;
}
function guard(c,validation,actions,alpha,G,shape,initial){
 const extra=c.admissionResponse!=="legacy"&&initial&&shape.length>1,featureAlpha=extra?alpha/4:alpha/2;
 const depShape=c.admissionDependence==="full"?c.groups.map(n=>n+1):shape;
 const paired=extra?pairedDependenceMonitor(depShape.map(n=>n-1),c.steps,alpha/8):null,swap=extra?jointSwapMonitor(depShape,c.steps,alpha/8):null;
 const S=spaceSize(c),keys=features(c,G,shape.map(()=>0)).map(v=>v[0]),F=2*(keys.length+S);
 const refs=validation.map(rows=>{const a=Object.fromEntries(keys.map(k=>[k,[]]));for(const i of rows)for(const [k,v] of features(c,G,jointState(shape,i)))a[k].push(v);return a;});
 const cell=validation.map(rows=>hist(rows,S));
 // Each reference feature is fixed before data. Reuse validation for reference,
 // not for a conditional-on-admission probability statement.
 const mon=refs.map((a,x)=>Object.fromEntries([...keys.map(k=>[k,featureMonitor(a[k],F,c.steps,[10],featureAlpha)]),...seq(S).map(i=>["cell"+i,featureMonitor(seq(validation[x].length).map(k=>+(k<cell[x][i])),F,c.steps,[10],featureAlpha)])]));
 const caps=[capMonitor(c.safeFP,c.steps,alpha/4),capMonitor(c.safeFN,c.steps,alpha/4)];
 let score=0,signal=null,diagnostic=null,riskSignal=null;
 return {push(x,ix,i,full,t){
  const v=caps[x].push(+(actions[i]===(x?0:1)));score=Math.max(score,v.score);if(v.hit&&!riskSignal)riskSignal="x"+x+":absolute_error_cap";if(riskSignal&&!signal)signal=riskSignal;
  for(const [k,z] of [...features(c,G,ix),...seq(S).map(j=>["cell"+j,+(j===i)])]){
   const w=mon[x][k].push(z);score=Math.max(score,w.logE/Math.log(2*F/featureAlpha));
   if(w.eHit&&!diagnostic)diagnostic="x"+x+":"+k;if(diagnostic&&!signal)signal=diagnostic;
  }
  if(extra){const z=c.admissionDependence==="full"?full:ix;for(const m of [paired,swap]){const r=m.push(x,z,t);score=Math.max(score,r.score);if(r.alarm!==null&&!diagnostic)diagnostic=r.feature;if(diagnostic&&!signal)signal=diagnostic;}}
  return {signal,diagnostic,riskSignal,score};
 },evidence(){return {featureAlpha,capAlpha:alpha/4,paired:paired?.summary()??null,swap:swap?.summary()??null};}};
}
function acc(){return {N:[0,0],H:[[0,0,0],[0,0,0]],loss:0,revoked:0,postLoss:0,postN:0};}
function update(a,c,x,d,revoked,post){a.N[x]++;a.H[x][d]++;const l=loss(c,d,x);a.loss+=l;a.revoked+=+revoked;if(post){a.postN++;a.postLoss+=l;}}
function finish(a,c){return {coverage:1-(a.H[0][2]+a.H[1][2])/c.steps,loss:a.loss/c.steps,fn:a.N[1]?a.H[1][0]/a.N[1]:null,fp:a.N[0]?a.H[0][1]/a.N[0]:null,revoked:a.revoked/c.steps,postLoss:a.postN?a.postLoss/a.postN:null};}
export function sequentialAdmissionStudy(raw,unit){
 const c=validateAdmission(raw),S=spaceSize(c),G=c.groups.map(groupGeometry),shape=G.map(g=>g.pairs.length),shift=unit.shift;
 if(!real(shift,0,1))throw Error("Неверная интенсивность");
 const q=lawsExt(c).nominal,post={...c,stress:c.admissionStress==="driftAll"?"none":c.admissionStress,eta:shift},afterQ=lawsExt(post).test;
 if(c.admissionStress==="driftAll")afterQ[1]=c.groups.map((n,g)=>mixLaw(n,(1-shift)*c.u[1][g]+shift*.30,c.rho[g]*c.rhoScale));
 const seeds=seq(4).map(j=>seedFor(c.seed,440000+unit.rep*16+j));
 const initialBlock=(N,seed)=>{const rng=random(seed);return [0,1].map(x=>{const next=sampler({...c,prior:x},q,rng);return seq(N).map(()=>index(next().ix,shape));});};
 const epochAlpha=c.alpha/c.admissionAttempts,guardAlpha=c.alarmAlpha/c.admissionAttempts;
 const initialTrain=initialBlock(c.admissionTrain,seeds[0]),initialValidation=initialBlock(c.admissionValidation,seeds[1]);
 const attempts=[],transitions=[],events=[],trace=[],pending=[],a=[acc(),acc(),acc()];
 const rng=random(seeds[2]),audit=random(seeds[3]),before=sampler(c,q,rng),after=sampler(post,afterQ,rng),switchAt=Math.floor(c.steps*c.changeAt),secondAt=c.admissionSecond?Math.floor((switchAt+c.steps)/2):c.steps;
 let phase="train",start=0,epoch=0,active=null,fixed=null,monitor=null,fit=null,partial=null,partialMonitor=null,partialStart=null,partialCandidate=null,partialLook=0,partialAdmissions=0,partialN=0,partialGates=[],partialEnds=[],warningActive=false,warningCount=0,firstDiagnostic=null,firstRisk=null,diagnostics=[],guardEvidence=[],limitedN=0,train=[[],[]],validation=[[],[]],trainTimes=[[],[]],valTimes=[[],[]],released=0,firstAlarm=null,alarms=[],admissions=0,score=0,requested=0;
 function setPhase(p,t,reason){phase=p;start=t;transitions.push({t,epoch,phase,reason});}
 function closePartial(t,reason){if(partial){partialEnds.push({epoch,t,reason,from:partialStart,guard:partialMonitor.evidence()});partial=null;partialMonitor=null;partialStart=null;}}
 function startAttempt(t,reason,previous=null){
  closePartial(t,reason);partialCandidate=previous;partialLook=0;
  if(monitor)guardEvidence.push({epoch,end:t,reason,...monitor.evidence()});active=null;monitor=null;warningActive=false;score=0;fit=null;train=[[],[]];validation=[[],[]];trainTimes=[[],[]];valTimes=[[],[]];
  if(epoch>=c.admissionAttempts){setPhase("exhausted",t,reason);return;}
  epoch++;setPhase("train",t,reason);
 }
 const staged=c.admissionResponse==="staged",lookSizes=staged?partialLookSizes(c):[];
 const blockAlpha=()=>epochAlpha/(staged&&epoch>1?3:2);
 const fullGuardAlpha=()=>guardAlpha/(staged&&epoch>1?2:1);
 function gate(t,initial=false){
  closePartial(t,"full_gate");
  const v=validateAdmissionFit(c,fit,validation,blockAlpha());
  attempts.push({epoch,at:t,initial,fit,validationHist:validation.map(r=>hist(r,S)),trainTimes,valTimes,validation:v,selected:v.selected?.name??null,alpha:epochAlpha});
  if(initial)fixed=v.selected;
  if(v.selected){
   active=v.selected;monitor=guard(c,validation,active.actions,fullGuardAlpha(),G,shape,initial);admissions++;score=0;setPhase("active",t,"validation_passed");
  }else startAttempt(t,"validation_rejected");
 }
 startAttempt(0,"initial");train=initialTrain;fit=fitAdmission(c,train,epochAlpha/2);validation=initialValidation;gate(0,true);
 for(let t=0;t<c.steps;t++){
  if(partial&&t>=partialStart+partial.ttl)closePartial(t,"expiry");
  while(released<pending.length&&pending[released].reveal<=t){
   const v=pending[released++];
   // Partial guard sees its own post-admission audits even if the full training phase just ended.
   if(v.time<start){if(partial&&v.time>=partialStart){const z=partialMonitor.push(v.x,v.ix,v.i,v.full,t);if(z.signal){alarms.push({t,epoch,feature:"partial:"+z.signal,generated:v.time});startAttempt(t,"partial_alarm:"+z.signal);}}continue;}
   if(phase==="active"){
    const z=monitor.push(v.x,v.ix,v.i,v.full,t);score=Math.max(score,z.score);
    if(z.diagnostic&&!warningActive){warningActive=true;warningCount++;firstDiagnostic??=t;diagnostics.push({t,epoch,feature:z.diagnostic,generated:v.time,type:"model_change"});}
    if(z.riskSignal&&firstRisk===null)firstRisk=t;
    const signal=c.admissionResponse==="tiered"?z.riskSignal:z.signal;
    if(signal){alarms.push({t,epoch,feature:signal,generated:v.time});firstAlarm??=t;startAttempt(t,"alarm:"+signal,staged&&!z.riskSignal?active.actions.slice():null);}
   }else if(phase==="train"||phase==="validate"){
    if(partial&&v.time>=partialStart){const z=partialMonitor.push(v.x,v.ix,v.i,v.full,t);if(z.signal){alarms.push({t,epoch,feature:"partial:"+z.signal,generated:v.time});startAttempt(t,"partial_alarm:"+z.signal);continue;}}
    if(phase==="train"){
    if(train[v.x].length<c.admissionTrain){train[v.x].push(v.i);trainTimes[v.x].push(v.time);}
    if(staged&&partialCandidate&&partialLook<lookSizes.length&&train.every(a=>a.length>=lookSizes[partialLook])){
     const N=lookSizes[partialLook],look=++partialLook,block=train.map(a=>a.slice(0,N));
     const g=fitPartialAdmission({...c,admissionPartialN:N},partialCandidate,block,blockAlpha()/lookSizes.length);
     partialGates.push({epoch,at:t,look,maxLooks:lookSizes.length,guardBudget:guardAlpha/(2*lookSizes.length),trainTimes:trainTimes.map(a=>a.slice(0,N)),...g});
     if(g.feasible){partialLook=lookSizes.length;partial=g;partialStart=t;partialAdmissions++;partialMonitor=guard(c,block,g.actions,guardAlpha/(2*lookSizes.length),G,shape,false);}
    }
    if(train.every(a=>a.length===c.admissionTrain)){fit=fitAdmission(c,train,blockAlpha());setPhase("validate",t,"training_complete");}
   }else{
    if(validation[v.x].length<c.admissionValidation){validation[v.x].push(v.i);valTimes[v.x].push(v.time);}
    if(validation.every(a=>a.length===c.admissionValidation))gate(t);
    }
   }
  }
  const changed=shift>0&&t>=switchAt&&t<secondAt,row=changed?after():before(),i=index(row.ix,shape),d0=fixed?.actions[i]??2,d1=firstAlarm===null?d0:2,d2=phase==="active"?c.admissionResponse==="tiered"&&warningActive&&active.actions[i]===0?2:active.actions[i]:partial?partial.actions[i]:2;
  const partialActive=!!partial;if(partialActive)partialN++;
  const limited=phase==="active"&&warningActive&&c.admissionResponse==="tiered";if(limited)limitedN++;
  const audited=audit()<c.admissionAudit;if(audited){pending.push({...row,i,time:t,reveal:t+Math.max(1,c.delay)});requested++;}
  const postChange=shift>0&&t>=switchAt;
  [d0,d1,d2].forEach((d,j)=>update(a[j],c,row.x,d,j===1?firstAlarm!==null:j===2?phase!=="active"&&!partialActive:false,postChange));
  events.push({t,x:row.x,i,...(c.admissionResponse!=="legacy"&&audited&&c.admissionDependence==="full"?{full:row.full}:{}),actions:[d0,d1,d2],totalLosses:[d0,d1,d2].map(d=>loss(c,d,row.x)),phase,epoch,limited,partialActive,certificateStatus:partialActive?"partial":phase==="active"&&!limited?"nominal":"withdrawn",audited,reveal:audited?t+Math.max(1,c.delay):null,score});
  if((t+1)%c.updateEvery===0||t===c.steps-1)trace.push({t:t+1,phase,epoch,partialActive,score,threshold:1,train0:train[0].length,train1:train[1].length,val0:validation[0].length,val1:validation[1].length,fixedLoss:a[0].loss/(t+1),permanentLoss:a[1].loss/(t+1),recoveryLoss:a[2].loss/(t+1),audits:requested});
 }
 closePartial(c.steps,"horizon");
 if(monitor)guardEvidence.push({epoch,end:c.steps,reason:"horizon",...monitor.evidence()});
 const diagnosticAt=firstDiagnostic===null?firstRisk:firstRisk===null?firstDiagnostic:Math.min(firstDiagnostic,firstRisk);
 const names=["Фиксированный допуск","Однократный отзыв","Повторный допуск"],preAlarm=firstAlarm!==null&&(shift===0||firstAlarm<switchAt),detected=shift>0&&firstAlarm!==null&&firstAlarm>=switchAt&&firstAlarm<secondAt;
 return {unit,summary:names.map((policy,i)=>({policy,rep:unit.rep,shift,...finish(a[i],c),initialAccepted:!!fixed,firstAlarm:i?firstAlarm:null,falseAlarm:i?+preAlarm:0,detected:i?+detected:0,alarmDelay:i&&detected?firstAlarm-switchAt:null,admissions:i===2?admissions:+!!fixed,alarms:i===2?alarms.length:i===1?+(firstAlarm!==null):0,auditRate:requested/c.steps,finalPhase:i===2?phase:null,diagnosticAt:i===2?diagnosticAt:null,diagnosticDetected:i===2?+(shift>0&&diagnosticAt!==null&&diagnosticAt>=switchAt&&diagnosticAt<secondAt):0,diagnosticFalseAlarm:i===2?+(diagnosticAt!==null&&(shift===0||diagnosticAt<switchAt)):0,diagnosticDelay:i===2&&shift>0&&diagnosticAt!==null&&diagnosticAt>=switchAt&&diagnosticAt<secondAt?diagnosticAt-switchAt:null,limited:i===2?limitedN/c.steps:0,warningCount:i===2?warningCount:0,partialAdmissions:i===2?partialAdmissions:0,partialCertified:i===2?partialN/c.steps:0})),attempts,transitions,alarms,diagnostics,guardEvidence,partialGates,partialEnds,trace,events,seeds,switchAt,secondAt,epochAlpha,guardAlpha,appliedModel:c,warning:"Повторный допуск по наблюдаемому совместному закону, известный prior, независимые случайные аудиты и задержанные метки. Бюджет alpha на все попытки; alarmAlpha отдельно на все охранные процессы. Гарантии только при стационарности соответствующих блоков и будущего режима. Нет гарантии обнаружения каждого сдвига, отсутствия ошибок до сигнала или безопасного смешанного блока. Допуск проверяет условные автоматические FN/FP и автоматизацию, не исход эксперта. В strict_grid все кандидаты сохраняют строгое поточечное предпочтение; диагностика недостижимости ограничена построенным семейством и текущим объёмом данных. regret разрешает ограниченное отклонение от лучшего автоматического действия; исходная M6 сохранена. Дополнительные тесты независимости действуют только для первоначального независимого режима. Трёхуровневый режим: при структурном сигнале отзыв исходного сертификата, запрет a0, a1 остаётся экспериментальным без текущей гарантии; полный отзыв по сигналу превышения FN/FP теневой фиксированной политики. Режим staged: до свежего частичного гейта только эскалация; сохраняются лишь подтверждённые a1, действует конечный срок и отдельный контроль; полная перекалибровка продолжается. Срок частичного допуска ограничен внешней TV-областью относительно стационарного калибровочного закона; заданная граница дрейфа не выводится из наблюдений. Сертификат частичного допуска не подтверждает полный целевой уровень автоматизации. Нулевые тревоги при дрейфе не гарантируются."};
}

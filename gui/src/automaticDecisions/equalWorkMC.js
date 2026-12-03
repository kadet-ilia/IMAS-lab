// E2.30: fixed-work independent blocks; adaptive within-block allocation.
// All methods sample the same observed group marginals, and use one fixed
// calibration. Pilot costs are deducted from the final simulation budget.
import {validateExt,lawsExt,calibration,tables,point,select,loss,seedFor,spaceSize,exactExt,transform,marginal,draw} from "./extendedModel.js";
import {random} from "./kernel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),clip=(v,a,b)=>Math.max(a,Math.min(b,v)),int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
export const WORK_METHODS=["Прямой MC","Стратификация по классу","Адаптивная защитная смесь","Адаптивное расщепление"];
export const METRICS=["coverage","loss","miss","false"];
const normalize=a=>{const z=sum(a);if(!(z>0))throw Error("Пустой закон");return a.map(v=>v/z);};
const cdf=a=>{let s=0;const f=a.map(v=>s+=v);f[f.length-1]=1;return f;};
export function validateEqualWork(c){
 const B=c.groups.length,K=c.workParticles,P=c.workPilotBlocks;
 if(c.stress!=="none"||B<2||!int(c.mcN,1000,200000)||!int(K,4,32)||K%2||!int(P,8,64)||Math.floor(c.mcN/K)<6*P+16||!real(c.mcAlpha,1e-6,.5)||!real(c.mcProposal,1e-5,1-1e-5)||!real(c.rareDefensive,.1,1)||!["miss","false","joint","loss"].includes(c.workTarget)||typeof c.mcExact!=="boolean")throw Error("Равный бюджет: номинальный закон, 2–20 групп, чётное число частиц 4–32, минимум 6×пилот + 16 блоков");
 if(c.mcN*c.reps*B*4>2e7)throw Error("Бюджет генераций групп превышает 20 млн");
 if(c.mcExact&&spaceSize(c)>300000)throw Error("Точное сравнение ограничено 300000 наблюдений");
 return c;
}
export function observedModel(c,counts){
 const T=tables(c,counts),q=marginal(transform(c,T.G),lawsExt(c).nominal).map(row=>row.map(normalize));
 const scores=q.map((row,x)=>row.map((a,g)=>a.map((v,j)=>clip(Math.log(Math.max(1e-300,q[1-x][g][j]))-Math.log(Math.max(1e-300,v)),-8,8))));
 return {T,q,F:q.map(row=>row.map(cdf)),scores};
}
function classP(c,x){return x?c.prior:1-c.prior;}
function classQ(p,x){return x?p:1-p;}
function proposalPrior(c){return c.workTarget==="miss"?.8:c.workTarget==="false"?.2:c.mcProposal;}
export function candidatePlans(c,kind){
 const B=c.groups.length,mid=Math.max(1,Math.floor(B/2)),early=Math.max(1,Math.floor(B/3)),late=Math.min(B-1,Math.max(1,Math.floor(2*B/3)));
 if(kind==="tilt")return [{p:c.prior,theta:0},{p:c.mcProposal,theta:0},{p:proposalPrior(c),theta:.5},{p:proposalPrior(c),theta:1},{p:proposalPrior(c),theta:2},{p:c.mcProposal,theta:1}];
 return [{p:c.mcProposal,theta:0,levels:[]},{p:proposalPrior(c),theta:0,levels:[]},{p:proposalPrior(c),theta:.5,levels:[mid]},{p:proposalPrior(c),theta:1,levels:[mid]},{p:proposalPrior(c),theta:.5,levels:[...new Set([early,late])]},{p:c.mcProposal,theta:1,levels:[...new Set([early,late])]}];
}
export function makeProposal(c,model,plan){
 const {q,scores}=model,alt=q.map((row,x)=>row.map((a,g)=>normalize(a.map((p,j)=>p*Math.exp(plan.theta*scores[x][g][j])))));
 return {alt,F:alt.map(row=>row.map(cdf))};
}
export function observedWeight(c,model,plan,proposal,x,ix){
 let logRatio=0;
 for(let g=0;g<ix.length;g++){
  const p=model.q[x][g][ix[g]],a=proposal.alt[x][g][ix[g]];
  if(!(p>0)||!(a>0))throw Error("Выборка вне носителя");
  logRatio+=Math.log(a)-Math.log(p);
 }
 const ratio=Math.exp(logRatio),d=c.rareDefensive;
 return classP(c,x)/classQ(plan.p,x)/(d+(1-d)*ratio);
}
function weightBound(c,plan,kind){
 const w=Math.max(c.prior/plan.p,(1-c.prior)/(1-plan.p));
 return kind==="tilt"?w/c.rareDefensive:kind==="particle"?w/c.rareDefensive**plan.levels.length:w;
}
export function particleProbabilities(particles,theta,delta){
 const weights=particles.map(v=>v.w),total=sum(weights),scores=weights.map((w,i)=>w*Math.exp(clip(theta*particles[i].score/Math.max(1,particles[i].ix.length),-8,8)));
 const Z=sum(scores);return {total,p:normalize(weights.map((w,i)=>delta*w/total+(1-delta)*scores[i]/Z))};
}
export function block(c,model,kind,plan,r,proposal=null){
 const K=c.workParticles,B=c.groups.length,values=[0,0,0,0],L=Math.max(c.b,c.f,c.d,c.c),bound=weightBound(c,plan,kind);
 let particles=seq(K).map(()=>{
  // Fixed class allocation in the stratified baseline, not random IS.
  const x=kind==="stratified"?0:+(r()<plan.p);
  return {x,ix:[],score:0,w:classP(c,x)/classQ(plan.p,x)/K,alt:kind==="tilt"&&r()>=c.rareDefensive};
 });
 if(kind==="stratified"){
  const n=clip(Math.round(K*plan.p),1,K-1);
  particles=particles.map((_,i)=>({x:+(i<n),ix:[],score:0,w:i<n?c.prior/n:(1-c.prior)/(K-n),alt:false}));
 }
 const matrix=[[0,0,0],[0,0,0]];let resamples=0,groupDraws=0,weightSum=0,missEvents=0,falseEvents=0,ess=0;
 for(let g=0;g<B;g++){
  for(const v of particles){const f=v.alt?proposal.F[v.x][g]:model.F[v.x][g],i=draw(f,r());v.ix.push(i);v.score+=model.scores[v.x][g][i];groupDraws++;}
  if(kind==="particle"&&plan.levels.includes(g+1)){
   const {p}=particleProbabilities(particles,plan.theta,c.rareDefensive),F=cdf(p);
   particles=seq(K).map(()=>{const i=draw(F,r()),v=particles[i];return {...v,ix:v.ix.slice(),w:v.w/(K*p[i])};});
   resamples++;
  }
 }
 for(const v of particles){
  const w=kind==="tilt"?observedWeight(c,model,plan,proposal,v.x,v.ix)/K:v.w,a=select(c,...point(c,model.T,v.ix)),z=[+(a!==2),loss(c,a,v.x)/L,+(a===0&&v.x===1),+(a===1&&v.x===0)];
  matrix[v.x][a]+=w;weightSum+=w;ess+=w*w;missEvents+=z[2];falseEvents+=z[3];z.forEach((y,j)=>values[j]+=w*y);
 }
 const cap=kind==="stratified"?1:bound;
 if(weightSum>cap*(1+1e-9)||values.some(v=>!Number.isFinite(v)||v<0||v>cap*(1+1e-9)))throw Error("Нарушена граница вклада блока");
 return {values,matrix,weightSum,ess:weightSum*weightSum/ess,groupDraws,resamples,missEvents,falseEvents};
}
function moments(rows){
 const n=rows.length,m=METRICS.map((_,j)=>sum(rows.map(r=>r.values[j]))/n);
 return {mean:m,variance:m.map((v,j)=>sum(rows.map(r=>(r.values[j]-v)**2))/(n-1)),second:m.map((v,j)=>sum(rows.map(r=>r.values[j]**2))/n)};
}
function objective(c,stats){
 const s=stats.second;
 return c.workTarget==="miss"?s[2]:c.workTarget==="false"?s[3]:c.workTarget==="loss"?s[1]:s[2]+s[3];
}
export function optimizePlan(c,model,kind,seed){
 const candidates=candidatePlans(c,kind),runs=candidates.map((plan,i)=>{
  const r=random(seedFor(seed,i)),proposal=kind==="tilt"?makeProposal(c,model,plan):null,rows=seq(c.workPilotBlocks).map(()=>block(c,model,kind,plan,r,proposal)),stats=moments(rows);
  return {plan,seed:seedFor(seed,i),score:objective(c,stats),mean:stats.mean,variance:stats.variance,groupDraws:sum(rows.map(v=>v.groupDraws)),events:sum(rows.map(v=>v.missEvents+v.falseEvents))};
 });
 // If no target contribution is seen anywhere, retain the least aggressive
 // candidate. Do not select a zero-score candidate with no target signal.
 const positive=runs.filter(v=>v.score>0),selected=positive.length?positive.reduce((a,b)=>b.score<a.score?b:a):runs[0];
 return {kind,seed,selected:selected.plan,candidates:runs,noSignal:!positive.length,pilotBlocks:candidates.length*c.workPilotBlocks,groupDraws:sum(runs.map(v=>v.groupDraws))};
}
function kl(p,q){return (p===0?0:p*Math.log(p/q))+(p===1?0:(1-p)*Math.log((1-p)/(1-q)));}
export function boundedIntervals(mean,variance,n,bound,alpha,physical=1){
 const p=clip(mean/bound,0,1),log=Math.log(2/alpha),h=bound*Math.sqrt(log/(2*n)),eb=Math.sqrt(2*variance*Math.log(4/alpha)/n)+7*bound*Math.log(4/alpha)/(3*(n-1)),target=log/n;
 let a=0,b=p;
 if(p>0)for(let i=0;i<60;i++){const m=(a+b)/2;if(kl(p,m)>target)a=m;else b=m;}
 const low=a;
 a=p;b=1;
 if(p<1)for(let i=0;i<60;i++){const m=(a+b)/2;if(kl(p,m)>target)b=m;else a=m;}
 const high=b;
 const intersect=(l,h)=>{l=Math.max(0,l);h=Math.min(physical,h);return l<=h?[l,h]:[0,physical];};
 const H=intersect(mean-h,mean+h),E=intersect(mean-eb,mean+eb),C=intersect(bound*low,bound*high),combined=intersect(Math.max(H[0],E[0],C[0]),Math.min(H[1],E[1],C[1]));
 return {hoeffding:H,bernstein:E,chernoff:C,combined};
}
export function equalWorkStudy(raw,rep){
 const c=validateEqualWork(validateExt(raw)),calSeed=seedFor(c.seed,650000+rep*100),counts=calibration(c,lawsExt(c).nominal,calSeed),model=observedModel(c,counts),K=c.workParticles,blocks=Math.floor(c.mcN/K),B=c.groups.length,L=Math.max(c.b,c.f,c.d,c.c),alpha=c.mcAlpha/(c.reps*4*4*3),truth=c.mcExact?exactExt(c,counts):null;
 const trace=[],pilots=[],summary=[],seeds=[];
 for(let k=0;k<4;k++){
  const start=performance.now(),kind=["direct","stratified","tilt","particle"][k],pilot=k>=2?optimizePlan(c,model,kind,seedFor(c.seed,650010+rep*100+k*10)):null;
  if(pilot)pilots.push(pilot);
  const plan=pilot?.selected??{p:k===0?c.prior:c.mcProposal,theta:0,levels:[]},proposal=kind==="tilt"?makeProposal(c,model,plan):null,N=blocks-(pilot?.pilotBlocks??0),seed=seedFor(c.seed,650090+rep*100+k),r=random(seed),rows=seq(N).map(()=>block(c,model,kind,plan,r,proposal)),stats=moments(rows),bound=kind==="stratified"?1:weightBound(c,plan,kind);
  seeds.push(seed);
  const out={policy:WORK_METHODS[k],kind,method:6,rep,N,matrix:[0,1].map(x=>[0,1,2].map(a=>sum(rows.map(r=>r.matrix[x][a]))/N)),particles:K,totalBlocks:blocks,pilotBlocks:pilot?.pilotBlocks??0,groupDraws:sum(rows.map(v=>v.groupDraws)),pilotGroupDraws:pilot?.groupDraws??0,totalGroupDraws:blocks*K*B,seed,weightBound:bound,meanWeight:sum(rows.map(v=>v.weightSum))/N,meanParticleESS:sum(rows.map(v=>v.ess))/N,resamples:sum(rows.map(v=>v.resamples)),missEvents:sum(rows.map(v=>v.missEvents)),falseEvents:sum(rows.map(v=>v.falseEvents)),plan,intervals:{},ms:performance.now()-start};
  METRICS.forEach((name,j)=>{
   const scale=name==="loss"?L:1,m=stats.mean[j],v=stats.variance[j],ci=boundedIntervals(m,v,N,bound,alpha),z=Object.fromEntries(Object.entries(ci).map(([k,a])=>[k,a.map(v=>v*scale)]));
   out[name]=m*scale;out[name+"SE"]=Math.sqrt(v/N)*scale;out[name+"Low"]=z.combined[0];out[name+"High"]=z.combined[1];out[name+"WorkVariance"]=v*scale**2/N*out.totalGroupDraws;out.intervals[name]=z;
   if(truth){out["exact"+name[0].toUpperCase()+name.slice(1)]=truth[name];out[name+"SquaredError"]=(out[name]-truth[name])**2;}
  });
  if(out.groupDraws+out.pilotGroupDraws!==out.totalGroupDraws)throw Error("Нарушен равный бюджет");
  // Compact block contributions enable independent auditing, no leaf-as-iid.
  trace.push(...METRICS.map(name=>({policy:out.policy,metric:name,estimate:out[name],SE:out[name+"SE"],low:out[name+"Low"],high:out[name+"High"],workVariance:out[name+"WorkVariance"],...Object.fromEntries(Object.entries(out.intervals[name]).map(([k,v])=>[k+"Width",v[1]-v[0]]))})));
  summary.push({...out,blockMoments:{mean:stats.mean,variance:stats.variance,second:stats.second},blockValues:rows.map(v=>v.values)});
 }
 return {summary,trace,pilots,counts,calSeed,seeds,alphaPerInterval:alpha,work:{blocks,particles:K,groups:B,groupDraws:blocks*K*B,unusedParticles:c.mcN-blocks*K},warning:"Равное число генераций наблюдаемых групп, включая независимые пилоты. Время CPU не уравнивается. Стратификация фиксирует число частиц каждого класса. Адаптивное расщепление перераспределяет фиксированное число частиц по префиксам с защитными вероятностями и поправкой веса; сохраняется условное математическое ожидание, не обязательно сумма весов. Независимые единицы — блоки. Границы Хёффдинга, эмпирического Бернштейна и KL-Чернова объединены с поправкой на множественность, условно по калибровке и пилоту. Только номинальный закон независимых групп и MCAR; научное преимущество не гарантируется."};
}

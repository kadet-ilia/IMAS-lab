// E2.45: finite, prospective, paired structural design.
// Direct observed joint laws: no exchangeability or group-independence claim.
import {validateSafe,SAFE_DEFAULTS,oneSidedBinomial,technicalAllowed} from "./safeDecision.js";
import {groupGeometry,loss,select,seedFor,lawsExt} from "./extendedModel.js";
import {random} from "./kernel.js";
import {originalPartition,conditionalGraph} from "./groupDiscovery.js";
import {structureSource,structureCandidates,structureResidual,partitionDistance,paretoFlags} from "./structureOptimization.js";
import {annuity,validateEconomics} from "./structureEconomics.js";
export const STRUCT_SAFE_DEFAULTS={structSafeTV:0,structSafeCommCost:.01,structSafeCompCost:.001,structSafeRiskLimit:1.25,structSafeMaxCandidates:32};
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),clip=v=>Math.max(0,Math.min(1,v));
const real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h,int=(v,l,h)=>Number.isSafeInteger(v)&&v>=l&&v<=h;
const key=p=>JSON.stringify(p),maxLoss=c=>Math.max(c.b,c.f,c.d,c.c),mix=(c,a)=>(1-c.prior)*a[0]+c.prior*a[1];
const policies=["Фиксированная (контроль)","Фиксированная структура + допуск","Минимум остаточной CMI","Допустимый Парето-выбор","Экономический Парето-выбор"];
export function validateSafeStructure(raw){
 const c=validateSafe({...SAFE_DEFAULTS,...STRUCT_SAFE_DEFAULTS,...raw}),N=sum(c.groups);
 validateEconomics(c);
 if(!int(N,2,6)||!int(c.structMax,Math.max(...c.groups),N)||!["exact","graph","local"].includes(c.structSearch)||!int(c.structBlock,80,4000)||!int(c.structCheck,20,1000)||!int(c.structEvidenceMax,c.structCheck,10000)||!int(c.structPaybackHorizon,1,20000)||!int(c.structPeriod,50,2000)||!int(c.structDwell,0,20000)||!int(c.steps,100,20000)||!int(c.delay,0,2000)||!real(c.changeAt,.1,.9)||!int(c.structReps,1,30)||!real(c.structAuditBase,.05,1)||!real(c.structAuditCost,0,1000)||!real(c.structReconf,0,1000)||!real(c.structSafeTV,0,1)||!real(c.structSafeCommCost,0,1000)||!real(c.structSafeCompCost,0,1000)||!real(c.structSafeRiskLimit,0,1000)||!int(c.structSafeMaxCandidates,4,203)||c.structTrigger!=="periodic"||![c.structRiskWeight,c.structCoverageWeight,c.structDependenceWeight,c.structCostWeight,c.structReconfWeight].every(v=>real(v,0,100))||c.structRiskWeight+c.structCoverageWeight+c.structDependenceWeight+c.structCostWeight+c.structReconfWeight<=0)throw Error("E2.45: 2–6 агентов, периодический поиск, фиксированная внешняя TV-область, корректные блоки и бюджеты");
 if(c.structSearch==="exact"&&structureCandidates({N},originalPartition(c.groups),c).length>c.structSafeMaxCandidates)throw Error("Для точного поиска увеличьте предельное число кандидатов");
 const span=2*c.structBlock+c.structEvidenceMax+2*Math.max(1,c.delay)+Math.min(c.structPaybackHorizon,c.structEconomyStableHorizon);
 if(span>c.steps&&c.steps<2*c.structBlock+c.structCheck+2*Math.max(1,c.delay)+1)throw Error("Горизонт не вмещает ни одной динамической проверки");
 return c;
}
export function rawObservationId(observed){return observed.reduce((s,v)=>3*s+(v===null?0:v===0?1:2),0);}
function rawObservation(i,N){const a=seq(N);for(let j=N-1;j>=0;j--){const k=i%3;a[j]=k===0?null:k-1;i=Math.floor(i/3);}return a;}
function geometry(p,N){
 const shapes=p.map(g=>groupGeometry(g.length).pairs.length),S=shapes.reduce((a,b)=>a*b,1);
 const delivered=seq(S).map(i=>{let d=0;for(let g=p.length-1;g>=0;g--){d+=groupGeometry(p[g].length).pairs[i%shapes[g]][0];i=Math.floor(i/shapes[g]);}return d;});
 const mapping=seq(3**N).map(i=>{const r=rawObservation(i,N);return p.reduce((id,g,j)=>{let m=0,k=0;for(const a of g)if(r[a]!==null){m++;k+=r[a];}return id*shapes[j]+m*(m+1)/2+k;},0);});
 return {S,mapping,delivered};
}
const hist=(rows,S,fn)=>{const a=[seq(S).map(()=>0),seq(S).map(()=>0)];for(const r of rows)a[r.x][fn(r)]++;return a;};
const makeCP=()=>{const cache=new Map();return (k,n,a)=>{if(!n)return [0,1];const key=k+":"+n+":"+a;if(!cache.has(key))cache.set(key,oneSidedBinomial(k,n,a));return cache.get(key);};};
// Simultaneous training cell intervals for every frozen partition.
export function fitStructurePolicy(c,p,rows,alpha,cp=makeCP()){
 const N=sum(c.groups),G=geometry(p,N),counts=hist(rows,G.S,r=>G.mapping[rawObservationId(r.observed)]),M=counts.map(sum),level=alpha/(4*G.S);
 const boxes=counts.map((a,x)=>a.map(k=>cp(k,M[x],level))),delta=c.structSafeTV,prior=c.prior;
 const actions=seq(G.S).map(i=>{
  if(M.some(n=>n<2))return 2;
  const [l0,h0]=boxes[0][i],[l1,h1]=boxes[1][i],a=clip(l0-delta),b=clip(h0+delta),d=clip(l1-delta),e=clip(h1+delta);
  const lo=prior*d+(1-prior)*b>0?prior*d/(prior*d+(1-prior)*b):0,hi=prior*e+(1-prior)*a>0?prior*e/(prior*e+(1-prior)*a):1;
  const v=select({...c,c:Math.min(c.c,c.safeRiskCap)},lo,hi);
  return technicalAllowed(c,v,G.delivered[i])?v:2;
 });
 return {p,S:G.S,counts,M,level,alpha,actions,rawActions:G.mapping.map(i=>actions[i]),first:rows[0]?.time??null,last:rows.at(-1)?.time??null};
}
export function operatingStructure(c,p){
 const communication=c.structSafeCommCost*p.length,computation=c.structSafeCompCost*p.reduce((s,g)=>s+(g.length+1)*(g.length+2)/2,0),groups=c.structEconomyGroupCost*p.length;
 return {communication,computation,groups,total:communication+computation+groups};
}
// Class-specific structural range: only attainable raw action pairs are used.
// Independent random base audits, not selectively acquired disagreements.
export function pairedStructureBounds(c,old,next,rows,level){
 const vals=[[],[]],ranges=[0,1].map(x=>{
  const a=old.rawActions.map((v,i)=>loss(c,v,x)-loss(c,next.rawActions[i],x));
  return [Math.min(...a),Math.max(...a)];
 });
 for(const r of rows){const i=rawObservationId(r.observed);vals[r.x].push(loss(c,old.rawActions[i],r.x)-loss(c,next.rawActions[i],r.x));}
 const stats=vals.map((a,x)=>{
  const n=a.length,[lo,hi]=ranges[x],w=hi-lo,mean=n?sum(a)/n:null,variance=n>1?sum(a.map(v=>(v-mean)**2))/(n-1):null;
  // Both one-sided Hoeffding bounds and empirical Bernstein bounds use
  // disjoint tails via the factor 4; union is included in outer level.
  const h=n?w*Math.sqrt(Math.log(4/level)/(2*n)):w;
  const b=n>1?Math.sqrt(2*variance*Math.log(8/level)/n)+7*w*Math.log(8/level)/(3*(n-1)):null;
  const radius=b===null?h:Math.min(h,b),bias=w*c.structSafeTV;
  return {n,range:[lo,hi],mean,variance,hoeffding:h,bernstein:b,radius,bias,lower:n?Math.max(lo,mean-radius-bias):lo,upper:n?Math.min(hi,mean+radius+bias):hi};
 });
 return {level,stats,lower:mix(c,stats.map(v=>v.lower)),upper:mix(c,stats.map(v=>v.upper))};
}
export function validateStructurePolicy(c,model,rows,level,cp=makeCP()){
 const H=hist(rows,3,r=>model.rawActions[rawObservationId(r.observed)]),M=H.map(sum),has=a=>model.rawActions.includes(a),fullAuto=!has(2),noAuto=!has(0)&&!has(1),d=c.structSafeTV;
 const fn=has(0)?clip(cp(H[1][0],M[1],level)[1]+d):0,fp=has(1)?clip(cp(H[0][1],M[0],level)[1]+d):0;
 const coverage=fullAuto?1:noAuto?0:mix(c,H.map((r,x)=>clip(cp(r[0]+r[1],M[x],level)[0]-d)));
 const classRisk=H.map((r,x)=>{
  const a=[...new Set(model.rawActions)].map(k=>loss(c,k,x)),lo=Math.min(...a),hi=Math.max(...a),w=hi-lo;
  return M[x]?Math.min(hi,sum(r.map((n,k)=>n*loss(c,k,x)))/M[x]+w*(Math.sqrt(Math.log(1/level)/(2*M[x]))+d)):hi;
 });
 const risk=mix(c,classRisk),feasible=!noAuto&&M.every(n=>n>=2)&&fn<=c.safeFN&&fp<=c.safeFP&&coverage>=c.safeCoverage&&risk<=c.structSafeRiskLimit;
 return {H,M,level,fnUpper:fn,fpUpper:fp,coverageLower:coverage,riskUpper:risk,classRisk,feasible,reason:noAuto?"no_pointwise_actions":M.some(n=>n<2)?"insufficient_classes":feasible?"certified":"constraints_not_confirmed"};
}
const vector=r=>({risk:r.riskUpper,nonCoverage:1-r.coverageLower,dependence:r.dependence,communication:r.operating.communication,computation:r.operating.computation,groups:r.operating.groups,distance:r.distance});
export function safeStructureFront(c,rows,active){
 const eligible=rows.filter(v=>v.feasible).map(v=>({...v,distance:partitionDistance(active,v.p)}));
 const vv=eligible.map(vector),flags=paretoFlags(vv,["risk","nonCoverage","dependence","communication","computation","groups","distance"]);
 const norm=Math.max(1,...eligible.map(v=>v.operating.total));
 return eligible.map((v,i)=>({...v,pareto:flags[i],objective:c.structRiskWeight*v.riskUpper/maxLoss(c)+c.structCoverageWeight*(1-v.coverageLower)+c.structDependenceWeight*v.dependence+c.structCostWeight*v.operating.total/norm+c.structReconfWeight*v.distance}));
}
function oracleLaw(c,changed){
 // Enumerate the full ternary identity observation law, without sampling.
 const q=lawsExt(c).nominal,N=sum(c.groups),orig=originalPartition(c.groups);
 const comb=(n,k)=>{let v=1;for(let j=1;j<=k;j++)v=v*(n-j+1)/j;return v;};
 return [0,1].map(x=>{
  const a=seq(3**N).map(()=>0);
  for(let i=0;i<2**N;i++){
   const full=seq(N).map(j=>(i>>(N-j-1))&1);
   const p=orig.reduce((s,g,j)=>{const k=sum(g.map(a=>full[a]));return s*q[x][j][k]/comb(g.length,k);},1);
   const f=changed?full.map((_,j)=>full[(j+1)%N]):full;
   for(let mask=0;mask<2**N;mask++){const obs=f.map((v,j)=>mask>>j&1?v:null),m=obs.filter(v=>v!==null).length;a[rawObservationId(obs)]+=p*(1-c.drop)**m*c.drop**(N-m);}
  }
  if(Math.abs(sum(a)-1)>1e-10)throw Error("Oracle normalization");return a;
 });
}
function oracleMetrics(c,model,P){
 const H=P.map((a,x)=>[0,1,2].map(k=>sum(a.map((p,i)=>model.rawActions[i]===k?p:0)))),risk=mix(c,H.map((a,x)=>sum(a.map((p,k)=>p*loss(c,k,x)))));
 let pointRisk=0,strict=true;
 // For grouped policies posterior is evaluated on the grouped observation,
 // not the more informative raw identity vector.
 const G=geometry(model.p,sum(c.groups)),Q=P.map(a=>{const z=seq(G.S).map(()=>0);a.forEach((v,i)=>z[G.mapping[i]]+=v);return z;});
 for(let i=0;i<G.S;i++){const a=model.actions[i],z0=(1-c.prior)*Q[0][i],z1=c.prior*Q[1][i],z=z0+z1;if(a===2||!z)continue;
  const r=(z0*loss(c,a,0)+z1*loss(c,a,1))/z,other=(z0*loss(c,1-a,0)+z1*loss(c,1-a,1))/z;
  pointRisk=Math.max(pointRisk,r);strict&&=r<other;
 }
 return {fn:H[1][0],fp:H[0][1],coverage:mix(c,H.map(r=>1-r[2])),risk,pointRisk,strict};
}
function graphFor(rows,N){return conditionalGraph(rows.map(r=>({x:r.x,agents:[r.full]})),N);}
const enough=rows=>[0,1].every(x=>rows.filter(r=>r.x===x).length>=2);
const fallback=model=>({...model,actions:seq(model.S).map(()=>2),rawActions:model.rawActions.map(()=>2)});
export function safeStructureStudy(raw,unit){
 const c=validateSafeStructure(raw),N=sum(c.groups),p0=originalPartition(c.groups),delay=Math.max(1,c.delay),seed=seedFor(c.seed,145000+unit.rep*4),testSeed=seedFor(c.seed,145001+unit.rep*4),auditSeed=seedFor(c.seed,145002+unit.rep*4);
 const gen=structureSource(c,seed),stream=structureSource(c,testSeed),aud=random(auditSeed),switchAt=Math.floor(c.steps*c.changeAt),shift=unit.shift>0,cp=makeCP();
 const h=Math.min(c.structPaybackHorizon,c.structEconomyStableHorizon),span=Math.max(c.structPeriod,2*c.structBlock+c.structEvidenceMax+2*delay+h);
 const starts=[];for(let t=0;t+2*c.structBlock+2*delay+c.structCheck<c.steps;t+=span)starts.push(t);
 const epochs=1+starts.length,alpha=c.alpha/epochs,looks=Math.ceil(c.structEvidenceMax/c.structCheck);
 // All potential candidates/looks receive a fixed budget. Pair comparisons:
 // at most K candidates versus the old refitted model and its fallback.
 const Kcap=c.structSafeMaxCandidates,trainAlpha=alpha/2/Kcap,validationLevel=alpha/4/(6*Kcap*looks),pairLevel=alpha/4/(2*Kcap*looks*2);
 if(trainAlpha/(4*3**N)<1e-14||validationLevel<1e-14)throw Error("E2.45: уровень отдельной CP-границы ниже поддерживаемого численного диапазона");
 const historical=seq(3*c.structBlock).map(i=>gen(i-3*c.structBlock)),initialTrain=historical.slice(c.structBlock,2*c.structBlock),initialVal=historical.slice(2*c.structBlock);
 const initial=fitStructurePolicy(c,p0,initialTrain,trainAlpha,cp),initialGate=validateStructurePolicy(c,initial,initialVal,validationLevel,cp);
 const base=initialGate.feasible?initial:fallback(initial);
 const input=seq(c.steps).map(t=>{const r=stream(t,shift&&t>=switchAt);return {...r,raw:rawObservationId(r.observed),audited:aud()<c.structAuditBase,reveal:t+delay};});
 const selected=policies.map(()=>({model:base,partition:p0,until:0,lastChange:-c.structDwell,gate:null})),updates=[],proposals=[],trace=[],events=[],commits=[],epochsLog=[];
 const ledger=policies.map(()=>({decision:0,operating:0,search:0,switch:0,audit:0,auto:0,miss:0,fp:0,changes:0,certifiedRequests:0,applicableRequests:0,violationRequests:0}));
 const law=[oracleLaw(c,false),oracleLaw(c,true)],tv=Math.max(...[0,1].map(x=>sum(law[0][x].map((v,i)=>Math.abs(v-law[1][x][i])))/2));
 const regime=t=>+(shift&&t>=switchAt),blockRegime=rows=>{const s=new Set(rows.map(r=>regime(r.time)));return s.size===1?[...s][0]:null;};
 const cache=new WeakMap(),oracle=(m,k)=>{if(!cache.has(m))cache.set(m,law.map(P=>oracleMetrics(c,m,P)));return cache.get(m)[k];};
 // Every decision after the historical control is conditional on a fresh
 // gate and a predeclared finite lifetime; gaps are fail-closed.
 function apply(j,m,g,t,end,epoch,trainReg,valReg,charge=0,comparison=null){
  const old=selected[j].partition,changed=key(old)!==key(m.p);
  if(changed){ledger[j].switch+=charge;ledger[j].changes++;selected[j].lastChange=t;}
  selected[j]={...selected[j],model:m,partition:m.p,until:end,gate:g.feasible?{epoch,trainReg,valReg}:null};
  updates.push({t,policy:j,epoch,partition:key(m.p),changed,charge,until:end,feasible:g.feasible,reason:g.reason,comparison});
  if(g.feasible)commits.push({policy:j,epoch,start:t,endExclusive:end,partition:key(m.p),trainReg,valReg,comparison});
 }
 // Initial policy is a frozen descriptive comparator throughout. Other
 // policies share the initial gate until the first prospective look.
 const initialUntil=Math.min(c.steps,h,starts.length?2*c.structBlock+2*delay+c.structCheck:c.steps);
 for(let j=1;j<policies.length;j++)apply(j,base,initialGate,0,initialUntil,0,0,0);
 const jobs=starts.map((start,e)=>({epoch:e+1,start,freeze:start+2*c.structBlock+delay,validationStart:start+2*c.structBlock+delay,end:Math.min(c.steps,start+span),models:null,done:[true,false,false,false,false],checks:[],trainReg:null}));
 const initialEvidence={train:initialTrain.map(r=>({time:r.time,x:r.x,observed:r.observed})),validation:initialVal.map(r=>({time:r.time,x:r.x,observed:r.observed})),model:initial,gate:initialGate,until:initialUntil};
 let job=null,totalX=[0,0],released=0;
 const auditRows=(a,b,t)=>input.slice(a,b).filter(r=>r.audited&&r.reveal<=t);
 const cmp=(a,b)=>a.objective-b.objective||key(a.p).localeCompare(key(b.p));
 for(let t=0;t<c.steps;t++){
  const totalsBefore=ledger.map(z=>z.decision+z.operating+z.search+z.switch+z.audit);
  if(jobs.length&&jobs[0].start===t){job=jobs.shift();epochsLog.push(job);}
  if(job&&t===job.freeze){
   const discovery=auditRows(job.start,job.start+c.structBlock,t),train=auditRows(job.start+c.structBlock,job.start+2*c.structBlock,t);
   job.discoveryTimes=discovery.map(r=>r.time);job.trainTimes=train.map(r=>r.time);job.trainReg=blockRegime(train);
   if(enough(discovery)&&enough(train)){
    const graph=graphFor(discovery,N),hold=graphFor(train,N),active=selected.map(v=>v.partition),pool=new Map([...active,...structureCandidates(graph,p0,c,active[4])].map(p=>[key(p),p]));
    // Exact mode keeps its full finite universe. Approximate mode freezes
    // current partitions and ranks the remaining candidates on discovery only.
    const required=new Set(active.map(key)),ps=[...pool.values()].sort((a,b)=>Number(required.has(key(b)))-Number(required.has(key(a)))||structureResidual(graph,a)-structureResidual(graph,b)||key(a).localeCompare(key(b))).slice(0,Kcap);
    job.models=ps.map(p=>({...fitStructurePolicy(c,p,train,trainAlpha,cp),dependence:structureResidual(hold,p),operating:operatingStructure(c,p)}));
    job.baseline=selected.map(v=>key(v.partition));
    for(let j=2;j<5;j++)ledger[j].search+=c.structEconomySearchCost;
   }else job.status="insufficient_discovery_or_training_classes";
  }
  if(job&&job.models&&t>=job.validationStart+delay){
   const n=t-job.validationStart-delay+1,finalN=Math.min(c.structEvidenceMax,job.end-job.validationStart-delay-1),atLook=n<=finalN&&(n%c.structCheck===0||n===finalN);
   if(atLook&&job.done.some(v=>!v)){
    const rows=auditRows(job.validationStart,job.validationStart+n,t),final=n===finalN,valReg=blockRegime(rows),H=Math.min(h,job.end-t),A=annuity(H,c.structEconomyDiscount).value;
    const rs=job.models.map(m=>({...m,...validateStructurePolicy(c,m,rows,validationLevel,cp)})),gates=rs.map(({rawActions,actions,counts,M,first,last,S,alpha,...v})=>v);
    const check={t,n,validationTimes:rows.map(r=>r.time),valReg,final,horizon:H,gates,decisions:[]};job.checks.push(check);
    for(let j=1;j<5;j++){
     if(job.done[j])continue;
     const active=selected[j].partition,old=rs.find(v=>key(v.p)===job.baseline[j]),eligible=safeStructureFront(c,rs,active),front=eligible.filter(v=>v.pareto);
     const allowed=v=>key(v.p)===key(active)||t-selected[j].lastChange>=c.structDwell;
     const baseline=old.feasible?old:fallback(old),bg=old.feasible?old:{...old,feasible:false,reason:"fallback"};
     const choose=(m,g,cmp0=null)=>{
      const charge=key(m.p)===key(active)?0:c.structReconf*partitionDistance(active,m.p)+c.structEconomyFixedCost;
      apply(j,m,g,t,t+H,job.epoch,job.trainReg,valReg,charge,cmp0);job.done[j]=true;
      check.decisions.push({policy:j,selected:key(m.p),feasible:g.feasible,front:front.map(v=>key(v.p)),baseline:key(old.p),reason:g.reason,comparison:cmp0});
     };
     if(j===1){if(final)choose(baseline,bg);continue;}
     if(j===2||j===3){
      if(final){const pool=(j===2?eligible:front).filter(allowed);
       pool.sort(j===2?(a,b)=>a.dependence-b.dependence||cmp(a,b):cmp);
       const m=pool[0];if(m)choose(m,m);else choose(baseline,bg);
      }continue;
     }
     // Candidate comparisons against old refit and its structural fallback
     // are both covered even though the baseline is chosen from this look.
     const comparisons=front.filter(v=>allowed(v)&&key(v.p)!==key(active)).map(v=>{
      const b=pairedStructureBounds(c,baseline,v,rows,pairLevel),distance=partitionDistance(active,v.p),charge=c.structReconf*distance+c.structEconomyFixedCost+c.structEconomySearchCost+rows.length*c.structAuditCost;
      const operatingGain=operatingStructure(c,active).total-v.operating.total;
      const lowerNPV=A*(b.lower+operatingGain)-charge,upperNPV=A*(b.upper+operatingGain)-charge;
      return {p:v.p,baselineFallback:!old.feasible,...b,charge,operatingGain,annuity:A,horizon:H,lowerNPV,upperNPV,accepted:b.lower>=-c.structEconomyRiskIncrease&&lowerNPV>c.structEconomyMinNPV};
     });
     proposals.push({epoch:job.epoch,t,status:comparisons.some(v=>v.accepted)?"accepted":final?"rejected":"collecting",comparisons});
     comparisons.sort((a,b)=>b.lowerNPV-a.lowerNPV||key(a.p).localeCompare(key(b.p)));
     const best=comparisons.find(v=>v.accepted);
     if(best){const m=front.find(v=>key(v.p)===key(best.p));choose(m,m,best);}
     else if(final)choose(baseline,bg);
    }
   }
  }
  const r=input[t],k=regime(t);totalX[r.x]++;
  const acts=selected.map((s,j)=>j===0?s.model.rawActions[r.raw]:t<s.until?s.model.rawActions[r.raw]:2);
  for(let j=0;j<policies.length;j++){
   const s=selected[j],a=acts[j],z=ledger[j];z.decision+=loss(c,a,r.x);z.operating+=operatingStructure(c,s.partition).total;
   if(j&&r.audited)z.audit+=c.structAuditCost;
   z.auto+=+(a!==2);z.miss+=+(a===0&&r.x===1);z.fp+=+(a===1&&r.x===0);
   if(j&&s.gate&&t<s.until){z.certifiedRequests++;const g=s.gate,applicable=g.trainReg!==null&&g.valReg!==null&&(g.trainReg===k||tv<=c.structSafeTV+1e-12)&&(g.valReg===k||tv<=c.structSafeTV+1e-12);
    if(applicable){z.applicableRequests++;const m=oracle(s.model,k);z.violationRequests+=+(m.fn>c.safeFN+1e-8||m.fp>c.safeFP+1e-8||m.coverage<c.safeCoverage-1e-8||m.risk>c.structSafeRiskLimit+1e-8||m.pointRisk>Math.min(c.c,c.safeRiskCap)+1e-8||!m.strict);}
   }
  }
  events.push({t,x:r.x,observed:r.observed,full:r.full,audited:r.audited,reveal:r.reveal,actions:acts,totalLosses:ledger.map((z,j)=>z.decision+z.operating+z.search+z.switch+z.audit-totalsBefore[j]),partitions:selected.map(s=>key(s.partition))});
  if((t+1)%c.structPeriod===0||t===c.steps-1){const loss0=ledger.map(z=>(z.decision+z.operating+z.search+z.switch+z.audit)/(t+1));trace.push({t:t+1,fixedLoss:loss0[0],refitLoss:loss0[1],cmiLoss:loss0[2],paretoLoss:loss0[3],regroupLoss:loss0[4],regroupCoverage:ledger[4].auto/(t+1),groups:selected[4].partition.length,changes:ledger[4].changes,released:input.slice(0,t+1).filter(v=>v.audited&&v.reveal<=t).length});}
 }
 // Counterfactual realized discounted NPV against the same frozen old
 // refit/fallback, not against the independently evolving control policy.
 for(const z of commits.filter(v=>v.comparison)){
  const e=epochsLog.find(v=>v.epoch===z.epoch),m=e.models.find(v=>key(v.p)===z.partition),old=e.models.find(v=>key(v.p)===e.baseline[z.policy]),b=z.comparison.baselineFallback?fallback(old):old;
  let gain=0,w=1;for(let t=z.start;t<z.endExclusive;t++){const r=input[t];gain+=w*(loss(c,b.rawActions[r.raw],r.x)-loss(c,m.rawActions[r.raw],r.x)+z.comparison.operatingGain);w*=c.structEconomyDiscount;}
  z.realizedNPV=gain-z.comparison.charge;
  const expected=law.map(P=>mix(c,P.map((row,x)=>sum(row.map((v,i)=>v*(loss(c,b.rawActions[i],x)-loss(c,m.rawActions[i],x)))))));
  let eg=0,ew=1,applicable=z.valReg!==null&&z.trainReg!==null;
  for(let t=z.start;t<z.endExclusive;t++){const k=regime(t);eg+=ew*(expected[k]+z.comparison.operatingGain);ew*=c.structEconomyDiscount;applicable&&=(z.valReg===k||tv<=c.structSafeTV+1e-12)&&(z.trainReg===k||tv<=c.structSafeTV+1e-12);}
  z.oracleExpectedNPV=eg-z.comparison.charge;z.oracleApplicable=applicable;z.oracleIntervalViolation=applicable&&(z.oracleExpectedNPV<z.comparison.lowerNPV-1e-8||z.oracleExpectedNPV>z.comparison.upperNPV+1e-8);
 }
 const summary=ledger.map((z,j)=>({policy:policies[j],rep:unit.rep,shift:unit.shift,coverage:z.auto/c.steps,loss:(z.decision+z.operating+z.search+z.switch+z.audit)/c.steps,decisionLoss:z.decision/c.steps,miss:z.miss/c.steps,false:z.fp/c.steps,fn:totalX[1]?z.miss/totalX[1]:null,fp:totalX[0]?z.fp/totalX[0]:null,changes:z.changes,reconfCost:z.switch,searchCost:z.search,operatingCost:z.operating,auditCost:z.audit,certifiedRequests:z.certifiedRequests,applicableRequests:z.applicableRequests,violationRequests:z.violationRequests,certified:false}));
 return {unit,appliedModel:c,ignoredParameters:["structHysteresis","structAuditDisagree","structEconomyDrift"],summary,trace,updates,events,proposals,commits,epochs:epochsLog,initialEvidence,seed,testSeed,auditSeed,switchAt,oracleTV:tv,budget:{epochs,alpha,trainAlpha,validationLevel,pairLevel,looks,Kcap},warning:"E2.45: прямые наблюдаемые совместные законы для фиксированного семейства разбиений; все политики получают одинаковые физические наблюдения и случайные аудиты. Жёсткие FN/FP, риск, автоматизация, технический допуск; Парето среди подтверждённых кандидатов. Условные гарантии при независимости и однородности блоков, известном prior и внешней TV-границе между каждым блоком и будущим законом. При отсутствии допуска — эскалация. Фиксированный контроль описательный и не получает новой гарантии. Нестационарность проверяется только послерасчётным оракулом, не используется управляющим алгоритмом. Гарантия сквозной обработки оператором не заявляется. Экономическое сравнение с замороженной перекалиброванной старой структурой, а не с глобально оптимальной политикой."};
}

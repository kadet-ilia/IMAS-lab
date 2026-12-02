// E2.40: joint source/target partial identification under informative delivery.
import {validateExt,spaceSize,groupGeometry,lawsExt,seedFor,select,loss,point} from "./extendedModel.js";
import {random,multinomial} from "./kernel.js";
import {fitPartialGroup,completionBounds} from "./partialCalibration.js";
import {simplexMax} from "./probabilityBounds.js";
import {boundedLP} from "./boundedLP.js";
import {jointState} from "./jointCalibration.js";
export const MNAR_DEFAULTS={mnarSourceBias:.4,mnarTargetPositive:.35,mnarTargetNegative:.75,mnarPositiveLow:.30,mnarPositiveHigh:.40,mnarNegativeLow:.70,mnarNegativeHigh:.80,mnarTransfer:.4,mnarAuditN:1000,mnarDependence:0};
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),clip=v=>Math.max(0,Math.min(1,v)),seq=n=>Array.from({length:n},(_,i)=>i),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),tv=(a,b)=>sum(a.map((v,i)=>Math.abs(v-b[i])))/2;
const real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
export function validateMNAR(raw){
 const c=validateExt({...MNAR_DEFAULTS,...raw,stress:"none",eta:0,family:"l1"});
 if(!Object.keys(MNAR_DEFAULTS).filter(k=>k!=="mnarAuditN").every(k=>real(c[k],0,1))||c.mnarPositiveLow>c.mnarPositiveHigh||c.mnarNegativeLow>c.mnarNegativeHigh||!Number.isInteger(c.mnarAuditN)||c.mnarAuditN<0||c.mnarAuditN>100000||c.m<100||c.groups.length>5||c.groups.some(n=>n>4)||spaceSize(c)>100000)throw Error("MNAR: M≥100, до 5 групп по 4 агента, до 100000 наблюдений; корректные внешние интервалы");
 return c;
}
function bin(n,k,p){if(k<0||k>n)return 0;let a=1;for(let i=1;i<=Math.min(k,n-k);i++)a*= (n-i+1)/i;return a*p**k*(1-p)**(n-k);}
function binRange(n,k,l,u){
 if(k<0||k>n)return [0,0];if(n===0)return [1,1];
 const a=bin(n,k,l),b=bin(n,k,u),p=Math.max(l,Math.min(u,k/n));
 return [Math.min(a,b),Math.max(a,b,bin(n,k,p))];
}
export function deliveryKernel(n,positive,negative,dependence=0){
 const G=groupGeometry(n),cuts=[...new Set([0,positive,negative,1])].sort((a,b)=>a-b);
 return G.pairs.map(([m,k])=>seq(n+1).map(j=>{
  const independent=bin(j,k,positive)*bin(n-j,m-k,negative);
  const shared=sum(cuts.slice(1).map((b,i)=>{const a=cuts[i],u=(a+b)/2;return (k===j*+(u<positive)&&m-k===(n-j)*+(u<negative))?b-a:0;}));
  return (1-dependence)*independent+dependence*shared;
 }));
}
export function deliveryEnvelope(n,positive,negative){
 return groupGeometry(n).pairs.map(([m,k])=>seq(n+1).map(j=>{
  const a=binRange(j,k,...positive),b=binRange(n-j,m-k,...negative);
  return [a[0]*b[0],a[1]*b[1]];
 }));
}
const obs=(T,q)=>T.map(h=>dot(h,q));
function interval(k,N,r){return N?[clip(k/N-r),clip(k/N+r)]:[0,1];}
function validProb(a){if(a.some(v=>!Number.isFinite(v)||v<0)||Math.abs(sum(a)-1)>1e-8)throw Error("Нарушена нормировка MNAR");}
export function mnarInputs(n,hist,audit,rSource,rAudit,positive,negative,delta){
 const G=groupGeometry(n),N=sum(hist),A=sum(audit),S=G.pairs.length;
 if(hist.length!==S||audit.length!==n+1||!Number.isSafeInteger(N)||N<1||hist.concat(audit).some(v=>!Number.isSafeInteger(v)||v<0)||!real(delta,0,1))throw Error("Некорректные частоты MNAR");
 const observed=hist.map(k=>interval(k,N,rSource)),complete=completionBounds(n,hist,rSource),auditBox=audit.map(k=>interval(k,A,rAudit));
 const lower=complete.lower.map((v,j)=>Math.max(v,auditBox[j][0])),upper=complete.upper.map((v,j)=>Math.min(v,auditBox[j][1]));
 const compatible=lower.every((v,j)=>v<=upper[j])&&sum(lower)<=1+1e-12&&sum(upper)>=1-1e-12;
 return {n,N,A,observed,lower,upper,compatible,envelope:deliveryEnvelope(n,positive,negative),delta,rSource,rAudit};
}
export function transportModel(I){
 const {n,observed,lower,upper,envelope,delta}=I,G=groupGeometry(n),S=G.pairs.length;
 const cells=G.pairs.flatMap(([m,k],i)=>seq(n+1).filter(j=>k<=j&&m-k<=n-j).map(j=>({j,i}))),K=cells.length,D=2*K+S;
 // z: source joint masses; w: target joint masses; v: abs observed differences.
 const row=(f,g=()=>0,h=()=>0)=>[...cells.map(f),...cells.map(g),...seq(S).map(h)];
 const A=[],b=[],add=(a,v)=>{A.push(a);b.push(v);},between=(a,l,u)=>{add(a,u);add(a.map(v=>-v),-l);};
 between(row(()=>1),1,1);between(row(()=>0,()=>1),1,1);
 for(let j=0;j<=n;j++){
  between(row(v=>+(v.j===j)),lower[j],upper[j]);
  between(row(v=>+(v.j===j),v=>-(v.j===j)),0,0);
 }
 for(let i=0;i<S;i++){
  between(row(v=>+(v.i===i)),...observed[i]);
  add(row(v=>-(v.i===i),v=>+(v.i===i),k=>-(k===i)),0);
  add(row(v=>+(v.i===i),v=>-(v.i===i),k=>-(k===i)),0);
 }
 add(row(()=>0,()=>0,()=>1),2*delta);
 for(const {j,i} of cells){
  const [l,u]=envelope[i][j];
  add(row(v=>-u*+(v.j===j),v=>+(v.j===j&&v.i===i)),0);
  add(row(v=>l*+(v.j===j),v=>-(v.j===j&&v.i===i)),0);
 }
 return {A,b,cells,K,D,S};
}
export function transportFit(I){
 const S=I.observed.length,wide=seq(S).map(()=>[0,1]),direct=I.observed.map(([l,u])=>[clip(l-I.delta),clip(u+I.delta)]);
 if(!I.compatible)return {completion:wide,direct,intersection:wide,lp:wide,compatible:false,solves:0,maxGap:null,probes:[],statuses:{}};
 const completion=I.envelope.map(row=>{
  const l=row.map(v=>v[0]),u=row.map(v=>v[1]);
  return [clip(-simplexMax(l.map(v=>-v),I.lower,I.upper)-1e-12),clip(simplexMax(u,I.lower,I.upper)+1e-12)];
 });
 const intersection=completion.map(([l,u],i)=>[Math.max(l,direct[i][0]),Math.min(u,direct[i][1])]);
 const M=transportModel(I),statuses={},runs=[],probes=[],probeIndices=new Set([0,Math.floor(S/2),S-1]);
 const F=boundedLP(M.A,M.b,Array(M.D).fill(0));
 const compatible=!!F.x&&F.violation<=1e-8&&F.status==="optimal"&&intersection.every(v=>v[0]<=v[1]);
 if(!compatible)return {completion,direct,intersection:wide,lp:wide,compatible:false,solves:1,maxGap:null,probes:[],statuses:{[F.status]:1}};
 const lp=seq(S).map(i=>{
  const c=[...Array(M.K).fill(0),...M.cells.map(v=>+(v.i===i)),...Array(S).fill(0)];
  const a=boundedLP(M.A,M.b,c.map(v=>-v)),b=boundedLP(M.A,M.b,c);
  for(const z of [a,b]){statuses[z.status]=(statuses[z.status]??0)+1;runs.push(z);}
  const accepted=[a.withinTolerance===true&&Number.isFinite(a.upper),b.withinTolerance===true&&Number.isFinite(b.upper)];
  const raw=[accepted[0]?clip(-a.upper):0,accepted[1]?clip(b.upper):1];
  const l=Math.max(intersection[i][0],raw[0]),u=Math.min(intersection[i][1],raw[1]);
  const result=l<=u?[l,u]:intersection[i];
  if(probeIndices.has(i))probes.push({i,raw,result,lowerStatus:a.status,upperStatus:b.status,accepted,rawSolverBounds:[Number.isFinite(a.upper)?-a.upper:null,Number.isFinite(b.upper)?b.upper:null],gaps:[a.gap??null,b.gap??null]});
  return result;
 });
 const gaps=runs.filter(v=>Number.isFinite(v.gap)).map(v=>v.gap);
 return {completion,direct,intersection,lp,compatible:true,solves:runs.length+1,maxGap:gaps.length?Math.max(...gaps):null,acceptedObjectives:runs.filter(v=>v.withinTolerance).length,fallbackObjectives:runs.filter(v=>!v.withinTolerance).length,probes,statuses};
}
export function mnarTransportStudy(raw,rep=0){
 const c=validateMNAR(raw),q=lawsExt(c).nominal,G=c.groups.map(groupGeometry),shape=G.map(g=>g.pairs.length),S=spaceSize(c),seeds=[400001,400002].map(i=>seedFor(c.seed,i+rep*7)),r=random(seeds[0]),a=random(seeds[1]);
 const pSource=clip(1-c.drop-c.mnarSourceBias/2),nSource=clip(1-c.drop+c.mnarSourceBias/2),Ts=c.groups.map(n=>deliveryKernel(n,pSource,nSource)),Tt=c.groups.map(n=>deliveryKernel(n,c.mnarTargetPositive,c.mnarTargetNegative,c.mnarDependence));
 const src=q.map(row=>row.map((v,g)=>obs(Ts[g],v))),target=q.map(row=>row.map((v,g)=>obs(Tt[g],v)));
 for(const p of [...src.flat(),...target.flat()])validProb(p);
 const hist=src.map(row=>row.map(v=>multinomial(c.m,v,r))),audit=q.map(row=>row.map(v=>c.mnarAuditN?multinomial(c.mnarAuditN,v,a):v.map(()=>0)));
 // Source observed categories, possible completions and audit count events.
 // Forced completion is already one observed category.
 const E=2*sum(c.groups.map((n,g)=>shape[g]+(n+1)*(c.mnarAuditN?2:1))),rs=Math.sqrt(Math.log(2*E/c.alpha)/(2*c.m)),ra=c.mnarAuditN?Math.sqrt(Math.log(2*E/c.alpha)/(2*c.mnarAuditN)):1;
 const P=[c.mnarPositiveLow,c.mnarPositiveHigh],N=[c.mnarNegativeLow,c.mnarNegativeHigh];
 const inputs=hist.map((row,x)=>row.map((v,g)=>mnarInputs(c.groups[g],v,audit[x][g],rs,ra,P,N,c.mnarTransfer)));
 const fits=inputs.map(row=>row.map(transportFit));
 const naive=hist.map((row,x)=>row.map((v,g)=>obs(deliveryKernel(c.groups[g],1-c.drop,1-c.drop),fitPartialGroup(c.groups[g],v,100,1e-8).p)));
 const actualTV=src.map((row,x)=>row.map((v,g)=>tv(v,target[x][g])));
 const kernelIncluded=Tt.every((T,g)=>T.every((row,i)=>row.every((v,j)=>{const b=inputs[0][g].envelope[i][j];return v>=b[0]-1e-12&&v<=b[1]+1e-12;})));
 const directScope=actualTV.every(row=>row.every(v=>v<=c.mnarTransfer+1e-12)),completionScope=c.mnarDependence===0&&real(c.mnarTargetPositive,...P)&&real(c.mnarTargetNegative,...N),scope=directScope&&completionScope;
 const calibrationIncluded=inputs.every((row,x)=>row.every((I,g)=>I.compatible&&q[x][g].every((v,j)=>v>=I.lower[j]-1e-12&&v<=I.upper[j]+1e-12)&&src[x][g].every((v,i)=>v>=I.observed[i][0]-1e-12&&v<=I.observed[i][1]+1e-12)));
 const compatible=fits.every(row=>row.every(v=>v.compatible));
 const names=["EM + MCAR (точечный)","Завершение + аудит + ядро","Наблюдаемый закон + TV","Пересечение внешних границ","Совместная MNAR-LP","Байес: известный закон"];
 const rows=names.map(policy=>({policy,rep,coverage:0,loss:0,fn:0,fp:0,posteriorMass:0,width:0,violation:0,unsafePreference:0}));
 const tables=[{low:naive,high:naive},...["completion","direct","intersection","lp"].map(key=>({low:fits.map(row=>row.map(v=>v[key].map(b=>b[0]))),high:fits.map(row=>row.map(v=>v[key].map(b=>b[1])))}))];
 let total=0;
 for(let i=0;i<S;i++){
  const ix=jointState(shape,i),p=target.map(row=>prod(ix.map((v,g)=>row[g][v]))),w=(1-c.prior)*p[0]+c.prior*p[1];if(!w)continue;total+=w;
  const exact=c.prior*p[1]/w,intervals=[...tables.map(T=>point(c,T,ix)),[exact,exact]];
  intervals.forEach(([l,u],j)=>{
   const risk=[c.b*exact,c.f+(c.d-c.f)*exact,c.c],action=j===5?risk.indexOf(Math.min(...risk)):j>=3&&!compatible?2:select(c,l,u),m=rows[j];
   m.loss+=w*risk[action];m.width+=w*(u-l);if(exact>=l-1e-10&&exact<=u+1e-10)m.posteriorMass+=w;
   if(action!==2){m.coverage+=w;if(action===0)m.fn+=w*exact/c.prior;else m.fp+=w*(1-exact)/(1-c.prior);if(risk[action]>c.c+1e-10)m.violation+=w;if(risk[action]>Math.min(risk[0],risk[1])+1e-10)m.unsafePreference+=w;}
  });
 }
 if(Math.abs(total-1)>1e-8)throw Error("Нарушена нормировка рабочего закона");
 const summary=rows.map((v,i)=>({...v,certificateApplicable:i===0?"not_claimed":i===5?"oracle_control":(i===1?completionScope:i===2?directScope:scope&&compatible)?"conditional_on_joint_event":"not_claimed"}));
 if(scope&&calibrationIncluded&&compatible&&(summary.slice(1,5).some(v=>v.posteriorMass<1-1e-8||v.violation>1e-8||v.unsafePreference>1e-8)||summary[4].coverage+1e-8<Math.max(summary[1].coverage,summary[2].coverage,summary[3].coverage)||summary[4].loss>Math.min(summary[1].loss,summary[2].loss,summary[3].loss)+1e-8))throw Error("Нарушена гарантия MNAR на контрольном событии");
 const trace=inputs.flatMap((row,x)=>row.map((v,g)=>({rep,x,group:g+1,N:v.N,auditN:v.A,actualTV:actualTV[x][g],compatible:fits[x][g].compatible,solves:fits[x][g].solves,maxGap:fits[x][g].maxGap,completionWidth:sum(fits[x][g].completion.map(a=>a[1]-a[0]))/(v.observed.length),lpWidth:sum(fits[x][g].lp.map(a=>a[1]-a[0]))/(v.observed.length)})));
 return {summary,trace,inputs,fits,hist,audit,seeds,scope,completionScope,directScope,kernelIncluded,calibrationIncluded,compatible,actualTV,sourceRetention:[pSource,nSource],events:E,sourceRadius:rs,auditRadius:ra,appliedModel:{...Object.fromEntries(Object.keys(MNAR_DEFAULTS).map(k=>[k,c[k]])),groups:c.groups,u:c.u,rho:c.rho,rhoScale:c.rhoScale,prior:c.prior,drop:c.drop,m:c.m,alpha:c.alpha,b:c.b,f:c.f,d:c.d,c:c.c,seed:c.seed},warning:"Полный закон счётчиков стационарен; независимые условные группы, известный prior. Калибровочная доставка произвольна. Рабочее ядро: независимое условное удержание 0/1 с внешними интервалами; TV переноса задаётся извне. Независимый полный аудит может отсутствовать. LP — внешняя релаксация, не точная идентификация параметров удержания. При несовместимости модели совместный допуск отзывается. Истинные значения используются лишь генератором и контрольной оценкой."};
}

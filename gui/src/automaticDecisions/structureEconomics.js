// E2.26: paired economic gate with known random label inclusion.
// Every observation contributes, including an unaudited disagreement.
// The midpoint is a pre-label, deterministic control variate.
import {loss} from "./extendedModel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
export function centeredGain(c,current,next,audited,x,p){
 if(![0,1,2].includes(current)||![0,1,2].includes(next)||!real(p,.05,1)||typeof audited!=="boolean"||audited&&![0,1].includes(x))throw Error("Некорректная парная экономическая оценка");
 const d0=loss(c,current,0)-loss(c,next,0),d1=loss(c,current,1)-loss(c,next,1),mid=(d0+d1)/2;
 return mid+(audited?((x===0?d0:d1)-mid)/p:0);
}
export function gainRange(c,p){
 const values=[0],actual=[0];
 for(let a=0;a<3;a++)for(let b=0;b<3;b++){
  const d0=loss(c,a,0)-loss(c,b,0),d1=loss(c,a,1)-loss(c,b,1),m=(d0+d1)/2;
  actual.push(d0,d1);values.push(m,m+(d0-m)/p,m+(d1-m)/p);
 }
 return {lo:Math.min(...values),hi:Math.max(...values),actualLo:Math.min(...actual),actualHi:Math.max(...actual)};
}
export function annuity(H,discount){
 if(!Number.isSafeInteger(H)||H<1||!real(discount,0,1))throw Error("Некорректный горизонт дисконтирования");
 let value=0,age=0,w=1;
 for(let i=0;i<H;i++){value+=w;age+=i*w;w*=discount;}
 return {value,meanOffset:age/value};
}
// All candidate and checkpoint indices are allocated before the stream.
// In stationary iid mode both Bernstein and Hoeffding intervals are valid
// and their intersection uses a split error budget. With external TV drift
// use only Hoeffding for independent non-identically distributed variables.
export function economicPayback(c,values,times,t,horizon,charge,operatingGain,proposals){
 const N=values.length,p=c.structAuditDisagree,alpha=c.alpha,check=c.structCheck,maxN=c.structEvidenceMax;
 if(!Number.isSafeInteger(N)||N<2||N>maxN||!(N===maxN||N%check===0)||times.length!==N||times.some((v,i)=>!Number.isSafeInteger(v)||v>=t||i>0&&v<=times[i-1])||!Number.isSafeInteger(proposals)||proposals<1||!real(charge,0,1e12)||!Number.isFinite(operatingGain))throw Error("Некорректный экономический контроль");
 const R=gainRange(c,p),width=R.hi-R.lo,looks=Math.ceil(maxN/check)*proposals;
 if(values.some(v=>!real(v,R.lo-1e-10,R.hi+1e-10)))throw Error("Парный вклад вне допустимого диапазона");
 const mean=sum(values)/N,variance=sum(values.map(v=>(v-mean)**2))/(N-1);
 const hoeffding=width*Math.sqrt(Math.log(4*looks/alpha)/(2*N));
 const bernstein=Math.sqrt(2*variance*Math.log(8*looks/alpha)/N)+7*width*Math.log(8*looks/alpha)/(3*(N-1));
 const delta=c.structEconomyDrift,radius=delta===0?Math.min(hoeffding,bernstein):hoeffding;
 const A=annuity(horizon,c.structEconomyDiscount),age=times.reduce((s,v)=>s+t-v,0)/N;
 // External bound on TV of the FULL joint observation and state law per
 // request, applied to the unweighted true gain, not the HT estimator.
 const bias=(R.actualHi-R.actualLo)*Math.min(1,delta*(age+A.meanOffset));
 const lower=Math.max(R.actualLo,mean-radius-bias),upper=Math.min(R.actualHi,mean+radius+bias);
 // Nonempty safeguard: inconsistent numerical bounds cannot authorize.
 const valid=lower<=upper+1e-12,lowerNPV=valid?A.value*(lower+operatingGain)-charge:null,upperNPV=valid?A.value*(upper+operatingGain)-charge:null;
 const riskCap=c.structEconomyRiskIncrease,riskSafe=valid&&lower>=-riskCap,riskRejected=valid&&upper< -riskCap;
 return {riskCap,riskSafe,riskRejected,N,mean,variance,radius,hoeffding,bernstein:delta===0?bernstein:null,lower,upper,range:[R.lo,R.hi],bias,meanAge:age,horizon,annuity:A.value,operatingGain,charge,required:charge/A.value-operatingGain,lowerNPV,upperNPV,looks,accepted:riskSafe&&lowerNPV>c.structEconomyMinNPV,rejected:valid&&(upperNPV<=c.structEconomyMinNPV||riskRejected),valid,method:delta===0?"centered_ht_bernstein_hoeffding":"centered_ht_drift_hoeffding"};
}
export function validateEconomics(c){
 if(!real(c.structEconomyDiscount,.9,1)||!real(c.structEconomyGroupCost,0,1000)||!real(c.structEconomySearchCost,0,1000)||!real(c.structEconomyFixedCost,0,1000)||!real(c.structEconomyMinNPV,0,1e6)||!real(c.structEconomyRiskIncrease,0,1000)||!real(c.structEconomyDrift,0,1)||!Number.isSafeInteger(c.structEconomyStableHorizon)||c.structEconomyStableHorizon<1||c.structEconomyStableHorizon>20000)throw Error("Некорректные экономические параметры");
 return c;
}

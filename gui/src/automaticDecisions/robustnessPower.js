// Independent, predeclared offline calibration campaign for statistical power.
import {exactExt,calibration,lawsExt,spaceSize,seedFor} from "./extendedModel.js";
import {RP2_METRICS} from "./robustnessP2.js";
const finite=Number.isFinite,limits={loss:"robustRiskMax",coverage:"robustCoverageMin",fn:"robustFNMax",fp:"robustFPMax",violation:"robustViolationMax"};
const clip=x=>Math.max(0,Math.min(1,x));
export function binaryKL(p,q){
 if(p===q)return 0;if(q===0||q===1)return Infinity;
 return (p===0?0:p*Math.log(p/q))+(p===1?0:(1-p)*Math.log((1-p)/(1-q)));
}
// Bernoulli mgf upper-bounds the mgf of any [0,1] random variable
// with equal expectation. Inversion is valid for iid bounded variables.
export function boundedKLInterval(mean,n,K,alpha){
 if(!finite(mean)||mean<0||mean>1||!Number.isInteger(n)||n<1||!Number.isInteger(K)||K<1||!(alpha>0&&alpha<1))throw Error("Invalid power interval");
 const t=Math.log(2*K/alpha)/n;
 let low=0,high=1;
 if(mean>0){let a=0,b=mean;for(let i=0;i<55;i++){const m=(a+b)/2;if(binaryKL(mean,m)>t)a=m;else b=m;}low=Math.max(0,a-1e-14);}
 if(mean<1){let a=mean,b=1;for(let i=0;i<55;i++){const m=(a+b)/2;if(binaryKL(mean,m)>t)b=m;else a=m;}high=Math.min(1,b+1e-14);}
 return [low,high];
}
export function requiredRepeats(K,alpha,halfWidth,zeroLimit){
 if(!Number.isInteger(K)||K<1||!(alpha>0&&alpha<1)||!(halfWidth>0&&halfWidth<1)||!(zeroLimit>0&&zeroLimit<1))throw Error("Invalid power target");
 const t=Math.log(2*K/alpha);
 return {hoeffding:Math.ceil(t/(2*halfWidth**2)),klIfAllZero:Math.ceil(t/-Math.log1p(-zeroLimit)),scope:"planned normalized mean; zero-result scenario is conditional planning, not promised power"};
}
export function robustnessPowerStudy(c,N=2048){
 if(!Number.isInteger(N)||N<1||N>10000||spaceSize(c)>216)throw Error("Offline power campaign: 1–10000 calibrations and at most 216 observations");
 const plan=[[0,0],[1,0],[0,1],[1,1]],K=plan.length*RP2_METRICS.length,alpha=c.rpAlpha/2,L=Math.max(c.b,c.f,c.d,c.c),acc=plan.map(()=>Object.fromEntries(RP2_METRICS.map(k=>[k,0])));
 for(let rep=0;rep<N;rep++){
  const conf={...c,stress:"none",eta:0,reps:1,seed:seedFor(c.seed,rep)},counts=calibration(conf,lawsExt(conf).nominal);
  for(let i=0;i<plan.length;i++){
   const [drift,mnar]=plan[i],v=exactExt(conf,counts,false,false,{compound:{drift,mnar}}),m={loss:v.loss,coverage:v.coverage,fn:v.miss/c.prior,fp:v.false/(1-c.prior),violation:v.violation};
   for(const k of RP2_METRICS)acc[i][k]+=m[k];
  }
 }
 const cells=plan.map((values,i)=>({values,metrics:RP2_METRICS.map(metric=>{
  const range=metric==="loss"?L:1,m=clip(acc[i][metric]/N/range),h=Math.sqrt(Math.log(2*K/alpha)/(2*N)),kl=boundedKLInterval(m,N,K,alpha).map(v=>v*range),hoeffding=[Math.max(0,m-h)*range,Math.min(1,m+h)*range],limit=c[limits[metric]];
  // Two families share alpha equally. The intersection is also simultaneous.
  const low=Math.max(kl[0],hoeffding[0]),high=Math.min(kl[1],hoeffding[1]),status=metric==="coverage"?low>=limit?"admissible":high<limit?"violated":"unknown":high<=limit?"admissible":low>limit?"violated":"unknown";
  return {metric,mean:m*range,kl,hoeffding,low,high,limit,status};
 })})).map(v=>({...v,status:v.metrics.some(m=>m.status==="violated")?"violated":v.metrics.every(m=>m.status==="admissible")?"admissible":"unknown"}));
 return {schema:"robustness-power-v1",N,units:N*plan.length,K,alphaTotal:c.rpAlpha,alphaEach:alpha,method:6,scope:"mean_over_iid_calibrations_fixed_preregistered_corner_plan",cells,planning:requiredRepeats(K,alpha,.05,.01)};
}

// Statistical calibration of scalar group observations, not of individual compromise.
// Independent reproducible trials; bounded streams and explicit conditional means.
import {pathToFileURL} from "node:url";
import {sequentialConfig,sequentialLower} from "../gui/src/trustT3/sequential.js";
import {configT3,detectorThresholdT3} from "../gui/src/trustT3/core.js";
export function binomialUpper(k,n,alpha=.05){
 if(!Number.isSafeInteger(k)||!Number.isSafeInteger(n)||n<1||k<0||k>n||!(alpha>0&&alpha<1))throw new RangeError("invalid binomial inputs");
 if(k===n)return 1;
 if(k===0)return -Math.expm1(Math.log(alpha)/n);
 const cdf=p=>{let log= n*Math.log1p(-p),max=log,logs=[log];for(let j=1;j<=k;j++){log+=Math.log((n-j+1)/j)+Math.log(p)-Math.log1p(-p);logs.push(log);max=Math.max(max,log);}return Math.exp(max)*logs.reduce((s,x)=>s+Math.exp(x-max),0);};
 let lo=k/n,hi=1;for(let i=0;i<48;i++){const m=(lo+hi)/2;if(cdf(m)>alpha)lo=m;else hi=m;}return hi;
}
export function runCalibration({runs=20000,seed=20261220}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000000||!Number.isSafeInteger(seed))throw new RangeError("invalid calibration");
 const c=sequentialConfig(),d=configT3({systemRisk:.025}),h=detectorThresholdT3(d),threshold=.6;
 // One scalar stream per trial. Bound lookup for all Bernoulli sufficient statistics.
 const bounds=Array.from({length:101},(_,n)=>Array.from({length:n+1},(_,s)=>sequentialLower(n,s,c)));
 function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
 const rand=rng(seed),summary=[];
 for(const law of ["bernoulli_below","bernoulli_boundary","bernoulli_nominal","predictable_adaptive","common_shock_nominal","markov_misspecified","attack"]){
  let violations=0,falseAdmission=0,qualification=0,alarms=0,delay=0,detected=0;
  for(let i=0;i<runs;i++){
   let total=0,muTotal=0,prev=1,S=0,violation=false,admitted=false,falseAdmit=false,alarm=false,attackDetected=false;
   for(let t=1;t<=100;t++){
    // Markov row deliberately violates stationary-mean assumption; its true
    // predictable mean remains known for checking the running-average bound.
    const mu=law==="bernoulli_below"?.55:law==="bernoulli_boundary"?.6:law==="predictable_adaptive"?(prev?.95:.7):law==="markov_misspecified"?(prev?.99:.08):law==="attack"&&t>=51?.1:.92;
    // A common Bernoulli shock shared by all hypothetical observers produces
    // exactly this group observation; no cross-observer independence needed.
    const x=rand()<mu?1:0;prev=x;total+=x;muTotal+=mu;
    const L=bounds[t][total];
    if(L>muTotal/t+1e-12)violation=true;
    if(t>=c.minSamples&&x>=c.fastFloor&&L>=threshold){admitted=true;if(muTotal/t<threshold-1e-12)falseAdmit=true;}
    S=Math.max(0,S+d.q0-d.margin-x);
    if(!alarm&&S>=h){alarm=true;if(law==="attack"&&t>=51){attackDetected=true;delay+=t-50;}}
   }
   violations+=Number(violation);falseAdmission+=Number(falseAdmit);qualification+=Number(admitted);alarms+=Number(alarm);detected+=Number(attackDetected);
  }
  summary.push({law,runs,violations,violationRate:violations/runs,violationUpper95:binomialUpper(violations,runs),falseAdmission,qualificationRate:qualification/runs,alarms,alarmRate:alarms/runs,alarmUpper95:binomialUpper(alarms,runs),detected,meanDelay:detected?delay/detected:null});
 }
 return {seed,runs,delta:c.delta,detectorThreshold:h,detectorPerStreamBound:100*Math.exp(-8*d.margin*h),summary,scope:"first qualification episode only; scalar stream; running predictable mean; detector guarantee only when conditional mean >= q0"};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runCalibration({runs:process.argv[2]===undefined?20000:Number(process.argv[2])}),null,2));

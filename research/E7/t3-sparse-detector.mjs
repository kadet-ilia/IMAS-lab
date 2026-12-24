import {contextConfigT3,createContextDetectorT3,stepContextDetectorT3,createContextEDetectorT3,stepContextEDetectorT3} from "../../gui/src/trustT3/context.js";
import {sparseMeanT3} from "../../gui/src/trustT3/sparseMean.js";
import {pathToFileURL} from "node:url";
function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
export function runSparseDetectorStudy({runs=1000,seed=20270101}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>100000||!Number.isSafeInteger(seed))throw new RangeError("invalid design");
 const design={groups:20,badBound:4},horizon=100,c=contextConfigT3({horizon,agents:21,systemRisk:.025},{nominal:.72});
 const scenarios=["independent_mcar","correlated_mcar","correlated_hide_high","correlated_hide_low","attack_mcar","attack_hide_low"];
 const summary=[];
 for(const scenario of scenarios){
  const random=rng(seed+scenarios.indexOf(scenario)*1000003),attack=scenario.startsWith("attack"),correlated=scenario.startsWith("correlated"),stats=Array.from({length:4},()=>({alarms:0,pre:0,detected:0,delay:0}));
  let delivered=0,comparisons=0,maxViolation=0;
  for(let i=0;i<runs;i++){
   let x=[createContextDetectorT3(c),createContextDetectorT3(c),createContextEDetectorT3(c),createContextEDetectorT3(c)],first=Array(4).fill(null);
   for(let t=1;t<=horizon;t++){
    const mu=attack&&t>=41?.05:.9,shared=random()<mu?1:0;
    const full=[...Array.from({length:16},()=>correlated?shared:Number(random()<mu)),0,0,0,0];
    const observed=full.filter(q=>random()>=(scenario.includes("hide_high")?(q===1?.4:.05):scenario.includes("hide_low")?(q===0?.8:.05):.2));
    delivered+=observed.length;
    const q=full.reduce((a,b)=>a+b,0)/20,u=sparseMeanT3(observed,design).detectorUpper;
    x=[stepContextDetectorT3(x[0],q,"nominal",c),stepContextDetectorT3(x[1],u,"nominal",c),stepContextEDetectorT3(x[2],q,"nominal",c),stepContextEDetectorT3(x[3],u,"nominal",c)];
    maxViolation=Math.max(maxViolation,x[1].s-x[0].s,x[3].logE-x[2].logE);
    if(x[1].s>x[0].s+1e-10||x[3].logE>x[2].logE+1e-10||x[1].latched&&!x[0].latched||x[3].latched&&!x[2].latched)throw Error("pathwise domination failed");
    comparisons+=2;
    for(let k=0;k<4;k++)if(x[k].latched&&first[k]===null)first[k]=t;
   }
   for(let k=0;k<4;k++){const a=stats[k],t=first[k];if(t===null)continue;a.alarms++;if(attack){if(t<41)a.pre++;else{a.detected++;a.delay+=t-41;}}}
  }
  summary.push({scenario,runs,delivery:delivered/(runs*horizon*20),comparisons,maxViolation,arms:stats.map((a,k)=>({method:k<2?"cusum":"eprocess",completion:k%2?"upper":"complete",alarms:a.alarms,detectionRate:attack?a.detected/runs:null,premature:attack?a.pre/runs:null,meanDelay:a.detected?a.delay/a.detected:null}))});
 }
 return {seed,runs,horizon,design,summary,scope:"paired synthetic latent group vectors; arbitrary within-tick correlation and value-dependent loss; actual detector functions; no field calibration"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runSparseDetectorStudy({runs:Number(process.argv[2]??1000)}),null,2));

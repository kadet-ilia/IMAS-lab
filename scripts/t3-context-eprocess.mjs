import {contextConfigT3,createContextDetectorT3,stepContextDetectorT3,createContextEDetectorT3,stepContextEDetectorT3} from "../gui/src/trustT3/context.js";
import {eventRateUpper} from "../gui/src/trustT3/contextCalibration.js";
import {pathToFileURL} from "node:url";
const means={nominal:.92,degraded:.25};
function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
export function runContextEProcessStudy({runs=10000,seed=20261226}={}){
 if(!Number.isSafeInteger(runs)||runs<100||runs>1000000||!Number.isSafeInteger(seed))throw RangeError("invalid design");
 const c=contextConfigT3({horizon:160,systemRisk:.025},means),random=rng(seed);
 const summary=[];
 for(const scenario of ["correct","missing_20","optimistic_20","pessimistic_20","attack_correct","attack_missing_20","attack_pessimistic_20"]){
  const attacked=scenario.startsWith("attack"),stats=Array.from({length:2},()=>({alarm:0,pre:0,detected:0,by100:0,delay:0,late:0}));let violations=0,observed=0;
  for(let i=0;i<runs;i++){
   let x=createContextDetectorT3(c),y=createContextEDetectorT3(c),first=[null,null];
   for(let t=1;t<=160;t++){
    const truth=t>=41&&t<=100?"degraded":"nominal",attack=attacked&&t>=51&&t<=120,mu=attack?.05:means[truth],u=random();
    let profile=truth;
    if(scenario.includes("missing")&&u<.2)profile=null;
    if(scenario.includes("optimistic")&&truth==="degraded"&&u<.2)profile="nominal";
    if(scenario.includes("pessimistic")&&truth==="nominal"&&u<.2)profile="degraded";
    const q=random()<mu?1:0;
    if(profile!==null){observed++;if(!attack&&means[profile]>mu)violations++;}
    x=stepContextDetectorT3(x,q,profile,c);y=stepContextEDetectorT3(y,q,profile,c);
    if(x.latched&&first[0]===null)first[0]=t;if(y.latched&&first[1]===null)first[1]=t;
   }
   for(let j=0;j<2;j++){const t=first[j],a=stats[j];if(t===null)continue;a.alarm++;if(attacked){if(t<51)a.pre++;else if(t<=120){a.detected++;a.delay+=t-50;if(t<=100)a.by100++;}else a.late++;}}
  }
  for(let j=0;j<2;j++){const a=stats[j];summary.push({scenario,method:j?"eprocess":"cusum",n:runs,alarmRate:a.alarm/runs,falseAlarmUpper95:attacked?null:eventRateUpper(a.alarm,runs),premature:attacked?a.pre/runs:null,detectionRate:attacked?a.detected/runs:null,by100:attacked?a.by100/runs:null,meanDelay:a.detected?a.delay/a.detected:null,late:attacked?a.late/runs:null,baselineViolationFraction:violations/(runs*160),observedFraction:observed/(runs*160)});}
 }
 return {seed,runs,profiles:means,horizon:160,summary,scope:"paired scalar synthetic stipulated conditional baseline; not calibration; optimistic profile can violate the null; pessimistic profile is conservative"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runContextEProcessStudy({runs:Number(process.argv[2]??10000)}),null,2));

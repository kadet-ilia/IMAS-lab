import {calibrateContextProfiles,eventRateUpper} from "../../gui/src/trustT3/contextCalibration.js";
import {configT3,detectorThresholdT3} from "../../gui/src/trustT3/core.js";
import {pathToFileURL} from "node:url";
function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
const nominal={nominal:.92,mild:.65,degraded:.25};
const profiles=Object.keys(nominal);
export function runContextValidation({runs=10000,trainingUnits=4096,holdoutUnits=8192,seed=20261224}={}){
 if(![runs,trainingUnits,holdoutUnits].every(x=>Number.isSafeInteger(x)&&x>=100&&x<=1000000)||!Number.isSafeInteger(seed))throw new RangeError("invalid experiment");
 const train=rng(seed),hold=rng(seed+100003),test=rng(seed+200003);
 const samples=(r,n,prefix)=>profiles.flatMap(profile=>Array.from({length:n},(_,i)=>({unitId:prefix+profile+":"+i,profile,quality:r()<nominal[profile]?1:0})));
 const calibration=calibrateContextProfiles({training:samples(train,trainingUnits,"train:"),holdout:samples(hold,holdoutUnits,"hold:"),profiles,minUnits:100});
 const c=configT3({horizon:160,systemRisk:.025}),h=detectorThresholdT3(c);
 const modes=["fixed","stipulated","calibrated"],scenarios=["correct","missing_20","optimistic_20","pessimistic_20","attack_correct","attack_missing_20","attack_pessimistic_20"];
 const summary=[];
 for(const scenario of scenarios){
  const attacked=scenario.startsWith("attack"),stats=Object.fromEntries(modes.map(m=>[m,{alarm:0,preAttackAlarm:0,detected:0,by100:0,delay:0,missing:0,invalidBaseline:0,observed:0}]));
  for(let i=0;i<runs;i++){
   const states=Object.fromEntries(modes.map(m=>[m,{s:0,alarm:null}]));
   for(let t=1;t<=160;t++){
    const truth=t>=41&&t<=100?"degraded":"nominal";
    const attack=attacked&&t>=51&&t<=120;
    const mu=attack?.05:nominal[truth];
    // Profile selection generated independently before current quality.
    const u=test();let profile=truth;
    if(scenario.includes("missing")&&u<.2)profile=null;
    if(scenario.includes("optimistic")&&truth==="degraded"&&u<.2)profile="nominal";
    if(scenario.includes("pessimistic")&&truth==="nominal"&&u<.2)profile="degraded";
    const q=test()<mu?1:0;
    for(const mode of modes){
     const x=states[mode],a=stats[mode],b=mode==="fixed"?c.q0:profile===null?null:mode==="stipulated"?nominal[profile]:calibration.candidateProfiles[profile]??null;
     if(b===null){a.missing++;continue;}
     a.observed++;if(!attack&&b>mu+1e-12)a.invalidBaseline++;
     x.s=Math.max(0,x.s+b-c.margin-q);
     if(x.alarm===null&&x.s>=h)x.alarm=t;
    }
   }
   for(const mode of modes){const t=states[mode].alarm,a=stats[mode];if(t!==null)a.alarm++;if(attacked&&t!==null&&t<51)a.preAttackAlarm++;if(attacked&&t!==null&&t>=51&&t<=120){a.detected++;a.delay+=t-50;if(t<=100)a.by100++;}}
  }
  for(const mode of modes){const a=stats[mode];summary.push({scenario,mode,n:runs,alarmRate:a.alarm/runs,alarmUpper95:!attacked?eventRateUpper(a.alarm,runs):null,preAttackAlarm:a.preAttackAlarm/runs,detectionRate:attacked?a.detected/runs:null,detectionBy100:attacked?a.by100/runs:null,meanDelay:a.detected?a.delay/a.detected:null,missingFraction:a.missing/(runs*160),baselineViolationFraction:a.invalidBaseline/(runs*160),observedFraction:a.observed/(runs*160)});}
 }
 return {seed,trainingUnits,holdoutUnits,runs,calibration,threshold:h,summary,scope:"scalar synthetic Bernoulli group statistic; independent training/holdout/test streams; not deployment calibration or E1 comparison"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runContextValidation({runs:process.argv[2]===undefined?10000:Number(process.argv[2])}),null,2));

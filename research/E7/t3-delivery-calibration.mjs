import {calibrateDeliveryContrastT3} from "../../gui/src/trustT3/deliveryCalibration.js";
import {createDeliveryAuditT3} from "../../gui/src/trustT3/deliveryAudit.js";
import {pathToFileURL} from "node:url";
function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
export function runDeliveryCalibrationStudy({runs=1000,seed=20270112,trainingUnits=1000}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>100000||!Number.isSafeInteger(seed)||!Number.isSafeInteger(trainingUnits)||trainingUnits<1||trainingUnits>100000)throw RangeError("invalid study");
 const horizon=160,start=41,cases=[{id:"stable_null",shift:0,attack:false},{id:"stable_attack",shift:0,attack:true},{id:"transfer_violation",shift:.35,attack:false},{id:"declared_shift",shift:.2,attack:false,transfer:.2}],summary=[];
 for(let i=0;i<cases.length;i++){
  const c=cases[i],random=rng(seed+i*1000003),trainRng=rng(seed+i*1000003+34567),arms=["naive","oracle","calibrated"],a=arms.map(()=>({alarms:0,premature:0,post:0,delay:0,allowance:0,violations:0,holdoutContradictions:0}));
  for(let run=0;run<runs;run++){
   const gen=(prefix,n)=>Array.from({length:n},(_,j)=>({id:prefix+j,contrast:Number(trainRng()<.8)-Number(trainRng()<.5)}));
   const calibration=calibrateDeliveryContrastT3({scope:"synthetic-pair",training:gen("train",trainingUnits),validation:gen("hold",trainingUnits),transferAllowance:c.transfer??0,calibrationRisk:.005});
   const bounds=[0,.3+c.shift,calibration.allowance],ps=bounds.map(d=>createDeliveryAuditT3({scope:"synthetic-pair",risk:.005,plan:Array.from({length:horizon},()=>["a","b",d]),verifyAudit:()=>true})),first=arms.map(()=>null);
   for(let t=1;t<=horizon;t++){
    const attack=c.attack&&t>=start,pa=attack?.99:.8,pb=attack?.01:.5-c.shift,records=[{tick:t,id:"a",quality:1,delivered:random()<pa},{tick:t,id:"b",quality:0,delivered:random()<pb}];
    for(let k=0;k<ps.length;k++){const r=ps[k].advance(records);if(first[k]===null&&r.alarm)first[k]=t;}
   }
   for(let k=0;k<arms.length;k++){const d=bounds[k],z=a[k],t=first[k];z.allowance+=d;z.violations+=Number(d+1e-12<.3+c.shift);z.holdoutContradictions+=Number(k===2&&calibration.validationDiagnostic==="contradiction");if(t!==null){z.alarms++;if(t<start)z.premature++;else{z.post++;z.delay+=t-start;}}}
  }
  for(let k=0;k<arms.length;k++){const z=a[k];summary.push({scenario:c.id,arm:arms[k],runs,alarms:z.alarms,rate:z.alarms/runs,premature:z.premature,post:z.post,meanDelay:z.post?z.delay/z.post:null,meanAllowance:z.allowance/runs,boundViolationRate:z.violations/runs,holdoutContradictions:z.holdoutContradictions});}
 }
 return {seed,runs,trainingUnits,validationUnits:trainingUnits,horizon,start,calibrationRisk:.005,detectorRisk:.005,summary,scope:"synthetic calibration and validation draws independent of test RNG; transfer violation intentionally invalid; no field calibration"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runDeliveryCalibrationStudy({runs:Number(process.argv[2]??1000),trainingUnits:Number(process.argv[3]??1000),seed:Number(process.argv[4]??20270112)}),null,2));

import {createDeliveryAuditT3} from "../../gui/src/trustT3/deliveryAudit.js";
import {pathToFileURL} from "node:url";
function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
export function runDeliveryAuditStudy({runs=1000,seed=20270104}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>100000||!Number.isSafeInteger(seed))throw new RangeError("invalid design");
 const horizon=160,start=41,cases=["independent_null","common_loss_null","selective_balanced","selective_rare_high","selective_audit_dropout","heterogeneous_null_violation"],summary=[];
 for(const scenario of cases){
  const random=rng(seed+cases.indexOf(scenario)*1000003);let alarms=0,pre=0,detected=0,delay=0,informative=0,complete=0,planned=0;
  for(let i=0;i<runs;i++){
   const p=createDeliveryAuditT3({scope:"synthetic",plan:Array.from({length:horizon},()=>["a","b"]),risk:.01,verifyAudit:()=>true});
   let first=null,r;
   for(let t=1;t<=horizon;t++){
    const alt=scenario.startsWith("selective")&&t>=start,mu=scenario==="selective_rare_high"&&alt?.05:.5;
    let qa=Number(random()<mu),qb=Number(random()<mu),da,db;
    if(scenario==="common_loss_null")da=db=random()<.8;
    else if(scenario==="heterogeneous_null_violation"){qa=1;qb=0;da=random()<.95;db=random()<.2;}
    else{da=random()<(alt?(qa?.95:.2):.8);db=random()<(alt?(qb?.95:.2):.8);}
    let records=[{tick:t,id:"a",quality:qa,delivered:da},{tick:t,id:"b",quality:qb,delivered:db}];
    if(scenario==="selective_audit_dropout"&&random()<.1)records=records.slice(0,1);
    r=p.advance(records);
    if(r.alarm&&first===null)first=t;
   }
   informative+=r.informative;complete+=r.complete;planned+=r.planned;
   if(first!==null){alarms++;if(first<start)pre++;else{detected++;delay+=first-start;}}
  }
  summary.push({scenario,runs,alarms,alarmRate:alarms/runs,premature:pre/runs,afterStart:detected/runs,meanDelay:detected?delay/detected:null,completeFraction:complete/planned,informativeFraction:informative/planned});
 }
 return {seed,runs,horizon,start,risk:.01,summary,scope:"synthetic independent external paired audits; equal conditional delivery null; heterogeneous case deliberately violates comparability; no compromise identification"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runDeliveryAuditStudy({runs:Number(process.argv[2]??1000)}),null,2));

import {createDeliveryAuditT3} from "../../gui/src/trustT3/deliveryAudit.js";
import {pathToFileURL} from "node:url";
function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
export function runHeterogeneousAuditStudy({runs=1000,seed=20270107}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>100000||!Number.isSafeInteger(seed))throw RangeError("invalid design");
 const horizon=160,start=41,cases=[
  {id:"moderate_null",bound:.3,high:.8,low:.5,alternative:false},
  {id:"strong_null",bound:.75,high:.95,low:.2,alternative:false},
  {id:"moderate_shift",bound:.3,high:.8,low:.5,alternative:true},
  {id:"strong_shift",bound:.75,high:.95,low:.2,alternative:true},
  {id:"strong_shift_dropout",bound:.75,high:.95,low:.2,alternative:true,drop:.1},
  {id:"underdeclared_null",bound:.1,high:.95,low:.2,alternative:false}
 ],summary=[];
 for(let c=0;c<cases.length;c++){
  const z=cases[c],random=rng(seed+1000003*c),arms=[{id:"unadjusted",d:0},{id:"bounded",d:z.bound}],acc=arms.map(()=>({alarms:0,premature:0,post:0,delay:0,complete:0}));
  for(let i=0;i<runs;i++){
   const ps=arms.map(a=>createDeliveryAuditT3({scope:"synthetic-heterogeneous",plan:Array.from({length:horizon},()=>["a","b",a.d]),risk:.01,verifyAudit:()=>true})),first=arms.map(()=>null);
   for(let t=1;t<=horizon;t++){
    // Quality is perfectly confounded with channel ID. The null permits this.
    const alt=z.alternative&&t>=start,pa=alt?.99:z.high,pb=alt?.01:z.low;
    const records=[{tick:t,id:"a",quality:1,delivered:random()<pa},{tick:t,id:"b",quality:0,delivered:random()<pb}];
    if(random()<(z.drop??0))records.pop();
    for(let k=0;k<ps.length;k++){const r=ps[k].advance(records);if(first[k]===null&&r.alarm)first[k]=t;if(t===horizon)acc[k].complete+=r.complete;}
   }
   for(let k=0;k<arms.length;k++){const f=first[k],a=acc[k];if(f!==null){a.alarms++;if(f<start)a.premature++;else{a.post++;a.delay+=f-start;}}}
  }
  for(let k=0;k<arms.length;k++){const a=acc[k];summary.push({scenario:z.id,arm:arms[k].id,declaredBound:arms[k].d,actualNullContrast:z.high-z.low,alternative:z.alternative,runs,alarms:a.alarms,rate:a.alarms/runs,premature:a.premature,post:a.post,meanDelay:a.post?a.delay/a.post:null,completeFraction:a.complete/(runs*horizon)});}
 }
 return {seed,runs,horizon,start,risk:.01,summary,scope:"paired synthetic audit streams with known conditional contrast bounds, deliberately underdeclared negative control; no proof of field transfer or malicious intent"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runHeterogeneousAuditStudy({runs:Number(process.argv[2]??1000)}),null,2));

import {createT3SimulationController} from "../../gui/src/trustT3/simulation.js";
import {pathToFileURL} from "node:url";
// Dense nominal benchmark. No claims about browser or deployed performance.
export function runScale({sizes=[21,50,100,160],horizon=100,clock=()=>performance.now()}={}){
 if(!Array.isArray(sizes)||sizes.some(n=>!Number.isSafeInteger(n)||n<3||n>160)||!Number.isSafeInteger(horizon)||horizon<5||horizon>500)throw new RangeError("invalid scale configuration");
 const rows=[];
 for(const n of sizes){
  const f=Math.floor(n*.2),start=clock();
  const controller=createT3SimulationController({n,horizon,badBound:f,policy:{qualificationMode:"sequential",qualificationRevocationPatience:3}});
  const initMs=clock()-start,frame={values:Array(n).fill(.6),available:Array(n).fill(true),evidence:Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?NaN:.92))};
  let first=null,decisions=0,admitted=0,quarantined=0;
  const times=[];
  for(let t=1;t<=horizon;t++){
   const begin=clock(),r=controller.advance(frame);times.push(clock()-begin);
   if(r.full.available){first??=t;decisions++;if(Math.abs(r.full.value-.6)>1e-10)throw Error("nominal aggregation mismatch");}
   admitted=r.post.filter(x=>x.eligible).length;quarantined=r.post.filter(x=>x.status==="QUARANTINED").length;
  }
  const sorted=[...times].sort((a,b)=>a-b);
  rows.push({n,f,horizon,orderedPairs:n*(n-1),processedEvidence:horizon*n*(n-1),initMs,meanTickMs:times.reduce((a,b)=>a+b,0)/horizon,p95TickMs:sorted[Math.ceil(.95*horizon)-1],maxTickMs:sorted.at(-1),firstDecision:first,coverage:decisions/horizon,finalAdmitted:admitted,finalQuarantined:quarantined});
 }
 return {rows,scope:"dense deterministic nominal workload, fixed synthetic evidence; timing depends on runtime and hardware"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runScale({horizon:Number(process.argv[2]??100)}),null,2));

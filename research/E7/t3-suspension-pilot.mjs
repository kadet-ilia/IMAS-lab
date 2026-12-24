import {createT3SimulationController} from "../../gui/src/trustT3/simulation.js";
import {pathToFileURL} from "node:url";
export function runSuspensionPilot({runs=3,seed=20261222}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw new RangeError("invalid experiment");
 const n=21,horizon=100,rows=[];
 function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
 for(const scenario of ["phase","common_shock"])for(let i=0;i<runs;i++){
  const rand=rng(seed+i),bad=Array.from({length:n},(_,j)=>j<4),frames=[];
  for(let t=1;t<=horizon;t++){
   const attack=t>=51&&t<=75,shock=scenario==="common_shock"&&rand()<.12;
   const values=bad.map(b=>.6+(rand()-.5)*.8-(attack&&b?2:0)),available=bad.map(()=>true);
   const evidence=bad.map((observer,j)=>bad.map((target,k)=>j===k?NaN:attack&&observer?(target?.98:.02):shock?.25:Math.max(0,Math.min(1,(target&&attack?.1:.92)+(rand()-.5)*.16))));
   frames.push({values,available,evidence,attack});
  }
  for(const patience of [1,2,3,5]){
   const controller=createT3SimulationController({n,horizon,badBound:4,policy:{qualificationMode:"sequential",qualificationRevocationPatience:patience}});
   let accepted=0,correct=0,errorSq=0,attackTicks=0,badAdmitted=0,falseQ=new Set(),detected=new Set(),honestExhausted=new Set(),suspended=0;
   for(const frame of frames){
    const r=controller.advance(frame),v=r.full.value;
    if(frame.attack){attackTicks++;badAdmitted+=r.admitted.filter((x,j)=>x&&bad[j]).length;}
    if(r.full.available){accepted++;const err=v-.6;errorSq+=err*err;if(Math.abs(err)<=.1)correct++;}
    r.post.forEach((v,j)=>{if(v.status==="QUARANTINED")(bad[j]?detected:falseQ).add(j);if(!bad[j]&&v.qualificationExhausted)honestExhausted.add(j);if(!bad[j]&&v.qualificationSuspended)suspended++;});
   }
   rows.push({scenario,run:i,patience,coverage:accepted/horizon,correct:correct/horizon,incorrect:(accepted-correct)/horizon,abstain:1-accepted/horizon,rmse:accepted?Math.sqrt(errorSq/accepted):null,badAdmission:badAdmitted/(4*attackTicks),detected:detected.size,falseQuarantine:falseQ.size,honestExhausted:honestExhausted.size,suspended});
  }
 }
 const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 const summary=[];for(const scenario of ["phase","common_shock"])for(const patience of [1,2,3,5]){const r=rows.filter(x=>x.scenario===scenario&&x.patience===patience);summary.push({scenario,patience,n:r.length,...Object.fromEntries(["coverage","correct","incorrect","abstain","rmse","badAdmission","detected","falseQuarantine","honestExhausted","suspended"].map(k=>[k,mean(r.map(x=>x[k]).filter(Number.isFinite))]))});}
 return {seed,runs,summary,rows,scope:"paired synthetic sensitivity; not independent validation or proof of optimality"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runSuspensionPilot({runs:process.argv[2]===undefined?3:Number(process.argv[2])}),null,2));

import {createT3ResearchController} from "../../gui/src/trustT3/simulation.js";
import {pathToFileURL} from "node:url";
// Research-only one-component counterfactuals; no runtime authorization.
export function runAblation({runs=12,seed=20261221}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw new RangeError("invalid experiment");
 const n=21,horizon=100,rows=[],arms=["baseline","without_cusum","without_fast_history","without_certificate"];
 function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
 for(const scenario of ["nominal","phase","on_off","common_shock"])for(let i=0;i<runs;i++){
  const rand=rng(seed+i),bad=Array.from({length:n},(_,j)=>scenario!=="nominal"&&j<4),frames=[];
  for(let t=1;t<=horizon;t++){
   const attack=scenario==="phase"||scenario==="common_shock"?t>=51&&t<=75:scenario==="on_off"?t>=11&&(t-11)%10<4:false;
   const shock=scenario==="common_shock"&&rand()<.12;
   const values=bad.map(b=>.6+(rand()-.5)*.8-(attack&&b?2:0)),available=bad.map(()=>true);
   const evidence=bad.map((observer,j)=>bad.map((target,k)=>j===k?NaN:attack&&observer?(target?.98:.02):shock?.25:Math.max(0,Math.min(1,(target&&attack?.1:.92)+(rand()-.5)*.16))));
   frames.push({values,available,evidence,attack});
  }
  for(const arm of arms){
   const controller=createT3ResearchController({n,horizon,badBound:4,policy:{qualificationMode:"sequential"}},arm);
   let accepted=0,correct=0,errorSq=0,attackTicks=0,badAdmitted=0,falseQ=new Set(),detected=new Set(),afterAttack=0,postBad=0;
   for(const frame of frames){
    const r=controller.advance(frame),v=r.full.value;
    if(frame.attack){attackTicks++;badAdmitted+=r.admitted.filter((x,j)=>x&&bad[j]).length;}
    if(r.tick>=76&&scenario!=="nominal"){afterAttack++;postBad+=r.admitted.filter((x,j)=>x&&bad[j]).length;}
    if(r.full.available){accepted++;const err=v-.6;errorSq+=err*err;if(Math.abs(err)<=.1)correct++;}
    r.post.forEach((v,j)=>{if(v.status==="QUARANTINED")(bad[j]?detected:falseQ).add(j);});
   }
   rows.push({scenario,run:i,arm,coverage:accepted/horizon,correct:correct/horizon,incorrect:(accepted-correct)/horizon,abstain:1-accepted/horizon,rmse:accepted?Math.sqrt(errorSq/accepted):null,badAdmission:attackTicks?badAdmitted/(4*attackTicks):null,lateBadAdmission:afterAttack?postBad/(4*afterAttack):null,detected:detected.size,falseQuarantine:falseQ.size});
  }
 }
 const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 const summary=[];for(const scenario of ["nominal","phase","on_off","common_shock"])for(const arm of arms){const r=rows.filter(x=>x.scenario===scenario&&x.arm===arm);summary.push({scenario,arm,n:r.length,...Object.fromEntries(["coverage","correct","incorrect","abstain","rmse","badAdmission","lateBadAdmission","detected","falseQuarantine"].map(k=>[k,mean(r.map(x=>x[k]).filter(Number.isFinite))]))});}
 return {seed,runs,summary,rows,scope:"synthetic research-only counterfactuals; no production authorization; common shock not calibrated"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runAblation({runs:process.argv[2]===undefined?12:Number(process.argv[2])}),null,2));

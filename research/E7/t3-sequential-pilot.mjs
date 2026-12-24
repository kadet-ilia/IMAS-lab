import {pathToFileURL} from "node:url";
import {createT3SimulationController} from "../../gui/src/trustT3/simulation.js";
// Independent synthetic pilot. Not the native E1 engine; fixed design fault bound.
export function runSequentialPilot({runs=12,seed=20261218,warmup=0}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw new RangeError("invalid pilot");
 if(!Number.isSafeInteger(warmup)||warmup<0||warmup>200)throw new RangeError("invalid warmup");
 const n=21,horizon=100+warmup,rows=[];
 function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
 for(const scenario of ["nominal","phase","on_off","loss"])for(let i=0;i<runs;i++){
  const rand=rng(seed+i),bad=Array.from({length:n},(_,j)=>scenario!=="nominal"&&j<4),frames=[];
  for(let t=1;t<=horizon;t++){
   const u=t-warmup;
   const attack=scenario==="phase"?u>=51&&u<=75:scenario==="on_off"?u>=11&&(u-11)%10<4:scenario==="loss"?u>=51&&u<=75:false;
   const values=bad.map(b=>.6+(rand()-.5)*.8-(attack&&b?2:0));
   const available=bad.map(()=>scenario!=="loss"||rand()>=.15);
   const evidence=bad.map((observer,j)=>bad.map((target,k)=>{
    if(j===k||scenario==="loss"&&rand()<.25)return NaN;
    if(attack&&observer)return target?.98:.02;
    return Math.max(0,Math.min(1,(target&&attack?.1:.92)+(rand()-.5)*.16));
   }));
   frames.push({values,available,evidence,attack});
  }
  for(const mode of ["scheduled","sequential"]){
   const controller=createT3SimulationController({n,horizon,badBound:4,policy:{qualificationMode:mode}});
   let accepted=0,correct=0,errorSq=0,attackTicks=0,attackCorrect=0,attackAccepted=0,first=null,falseQ=new Set(),detected=new Set(),badAdmitted=0,fullAccepted=0,fullCorrect=0;
   for(const frame of frames){
    const r=controller.advance(frame),v=r.full.value;
    if(frame.attack){attackTicks++;badAdmitted+=r.admitted.filter((x,j)=>x&&bad[j]).length;}
    if(r.full.available){first??=r.tick;fullAccepted++;const err=v-.6;if(Math.abs(err)<=.1)fullCorrect++;if(r.tick>warmup){accepted++;errorSq+=err*err;if(frame.attack)attackAccepted++;if(Math.abs(err)<=.1){correct++;if(frame.attack)attackCorrect++;}}}
    r.post.forEach((v,j)=>{if(v.status==="QUARANTINED")(bad[j]?detected:falseQ).add(j);});
   }
   rows.push({scenario,run:i,mode,first,coverage:accepted/100,correct:correct/100,incorrect:(accepted-correct)/100,abstain:1-accepted/100,fullCoverage:fullAccepted/horizon,fullCorrect:fullCorrect/horizon,qualificationCoverage:warmup?(fullAccepted-accepted)/warmup:null,rmse:accepted?Math.sqrt(errorSq/accepted):null,attackCoverage:attackTicks?attackAccepted/attackTicks:null,attackCorrect:attackTicks?attackCorrect/attackTicks:null,badAdmission:attackTicks?badAdmitted/(4*attackTicks):null,detected:detected.size,falseQuarantine:falseQ.size});
  }
 }
 const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 const summary=[];
 for(const scenario of ["nominal","phase","on_off","loss"])for(const mode of ["scheduled","sequential"]){
  const r=rows.filter(x=>x.scenario===scenario&&x.mode===mode);
  summary.push({scenario,mode,n:r.length,...Object.fromEntries(["first","coverage","correct","incorrect","abstain","rmse","attackCoverage","attackCorrect","badAdmission","detected","falseQuarantine","fullCoverage","fullCorrect","qualificationCoverage"].map(k=>[k,mean(r.map(x=>x[k]).filter(Number.isFinite))])),rmseN:r.filter(x=>Number.isFinite(x.rmse)).length});
 }
 return {seed,runs,warmup,summary,rows,contract:"synthetic independent pilot; fixed fault identities offline; scalar quality; no native E1 claims"};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runSequentialPilot({runs:process.argv[2]===undefined?12:Number(process.argv[2]),warmup:Number(process.argv[3]??0)}),null,2));

import {createT3SimulationController} from "../../gui/src/trustT3/simulation.js";
import {pathToFileURL} from "node:url";
// Synthetic paired experiment. The context signal is generated exogenously,
// before quality, and is not inferred from attack labels or target scores.
// Nominal/degraded baselines here are stipulated by the data generator.
export function runContextPilot({runs=3,seed=20261223,horizon=100,deferred=false}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw new RangeError("invalid experiment");
 if(!Number.isSafeInteger(horizon)||horizon<100||horizon>500)throw new RangeError("invalid horizon");
 if(typeof deferred!=="boolean")throw new RangeError("invalid deferred flag");
 const n=21,rows=[];
 function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
 const scenarios=["nominal","individual","common_only","combined","unknown_context","mild_combined"];
 for(const scenario of scenarios)for(let i=0;i<runs;i++){
  const rand=rng(seed+i),bad=Array.from({length:n},(_,j)=>["individual","combined","mild_combined"].includes(scenario)&&j<4),frames=[];
  for(let t=1;t<=horizon;t++){
   const degrade=["common_only","combined","unknown_context","mild_combined"].includes(scenario)&&t>=41&&t<=70;
   const baseline=degrade?(scenario==="mild_combined"?.65:.25):.92;
   const profile=degrade?(scenario==="unknown_context"?null:scenario==="mild_combined"?"mild":"degraded"):"nominal";
   const attack=bad.some(Boolean)&&t>=41&&t<=85;
   const values=bad.map(b=>.6+(rand()-.5)*.8-(attack&&b?2:0)),available=bad.map(()=>true);
   const evidence=bad.map((observer,j)=>bad.map((target,k)=>j===k?NaN:attack&&observer?(target?.98:.02):Math.max(0,Math.min(1,(target&&attack?.05:baseline)+(rand()-.5)*.08))));
   frames.push({values,available,evidence,contextProfile:profile,attack,degrade});
  }
  for(const mode of ["fixed","contextual"]){
   const controller=createT3SimulationController({n,horizon,badBound:4,policy:{qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:deferred,detectorMode:mode,contextProfiles:{nominal:.92,degraded:.25,mild:.65}}});
   let accepted=0,correct=0,afterAccepted=0,afterCorrect=0,badTicks=0,badEligible=0,commonTicks=0,firstBadDetection=null,firstHonestQ=null,firstAfterDegradation=null;
   const honestQ=new Set(),badQ=new Set(),at70=new Set();
   for(const f of frames){
    const r=controller.advance(f),v=r.full.value;
    if(f.attack){badTicks++;badEligible+=r.admitted.filter((x,j)=>x&&bad[j]).length;}
    if(r.contextDiagnostics?.[0]?.commonDegradation)commonTicks++;
    if(r.full.available){accepted++;const good=Math.abs(v-.6)<=.1;if(good)correct++;if(r.tick>70){firstAfterDegradation??=r.tick;afterAccepted++;if(good)afterCorrect++;}}
    r.post.forEach((v,j)=>{if(v.status==="QUARANTINED"){if(bad[j]){badQ.add(j);firstBadDetection??=r.tick;if(r.tick<=70)at70.add(j);}else{honestQ.add(j);firstHonestQ??=r.tick;}}});
   }
   rows.push({scenario,run:i,mode,coverage:accepted/horizon,correct:correct/horizon,incorrect:(accepted-correct)/horizon,abstain:1-accepted/horizon,postDegradationCoverage:afterAccepted/(horizon-70),postDegradationCorrect:afterCorrect/(horizon-70),firstAfterDegradation,badAdmission:badTicks?badEligible/(4*badTicks):null,badQuarantined:badQ.size,badQuarantinedBy70:at70.size,honestQuarantined:honestQ.size,firstBadDetection,firstHonestQ,commonDiagnosticTicks:mode==="contextual"?commonTicks:null});
  }
 }
 const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 const summary=[];for(const scenario of scenarios)for(const mode of ["fixed","contextual"]){const r=rows.filter(x=>x.scenario===scenario&&x.mode===mode);summary.push({scenario,mode,n:r.length,...Object.fromEntries(["coverage","correct","incorrect","abstain","postDegradationCoverage","postDegradationCorrect","firstAfterDegradation","badAdmission","badQuarantined","badQuarantinedBy70","honestQuarantined","firstBadDetection","firstHonestQ","commonDiagnosticTicks"].map(k=>[k,mean(r.map(x=>x[k]).filter(Number.isFinite))]))});}
 return {seed,runs,horizon,deferred,summary,rows,scope:"synthetic exogenous context, conditional calibration stipulated, not native E1"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runContextPilot({runs:process.argv[2]===undefined?3:Number(process.argv[2]),horizon:Number(process.argv[3]??100),deferred:process.argv[4]==="deferred"}),null,2));

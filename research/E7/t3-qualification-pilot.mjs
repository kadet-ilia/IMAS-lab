// Reproducible pilot, not a T1/T2 comparison or statistical acceptance campaign.
// Same exogenous evidence arrays for both policy variants. Only one target
// is evaluated; nominal quality is synthetic and source biases are not modeled.
import {pathToFileURL} from "node:url";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
export function runT3QualificationPilot({runs=10,seed=20261216}={}){
  if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw new RangeError("invalid pilot config");
  const agents=Array.from({length:21},(_,i)=>"a"+i),contexts=["x"],rows=[];
  function rng(s){let x=s>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
  for(const scenario of ["nominal","phase_attack"])for(let i=0;i<runs;i++){
    const random=rng(seed+i),evidence=Array.from({length:100},(_,t)=>agents.slice(1).map(observer=>{
      const nominal=!(scenario==="phase_attack"&&t>=70);
      const q=nominal?.92+.16*(random()-.5):.1+.16*(random()-.5);
      return {eventId:observer+":"+(t+1),tick:t+1,observer,target:"a0",context:"x",q,weight:1};
    }));
    for(const mode of ["legacy","scheduled"]){
      const p=createT3Policy({agents,contexts,model:{horizon:100},policy:{badBound:4,qualificationMode:mode},
        verifyEvidence:e=>({verified:true,group:e.observer}),verifyRecovery:()=>false});
      let first=null,eligible=0,attackEligible=0,quarantine=null;
      for(let t=0;t<100;t++){
        const r=p.advance(evidence[t]).results[0];
        if(r.eligible){first??=t+1;eligible++;if(scenario==="phase_attack"&&t>=70)attackEligible++;}
        if(r.status==="QUARANTINED")quarantine??=t+1;
      }
      rows.push({scenario,run:i,mode,first,eligible,attackEligible,quarantine});
    }
  }
  const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
  const summary=[];
  for(const scenario of ["nominal","phase_attack"])for(const mode of ["legacy","scheduled"]){
    const r=rows.filter(x=>x.scenario===scenario&&x.mode===mode);
    summary.push({scenario,mode,n:r.length,admittedRuns:r.filter(x=>x.first!==null).length,meanFirst:mean(r.map(x=>x.first).filter(x=>x!==null)),
      coverage:mean(r.map(x=>x.eligible/100)),attackEligible:mean(r.map(x=>x.attackEligible)),
      quarantinedRuns:r.filter(x=>x.quarantine!==null).length,meanQuarantine:mean(r.map(x=>x.quarantine).filter(x=>x!==null))});
  }
  return {seed,runs,summary,rows};
}

// CLI: node research/E7/t3-qualification-pilot.mjs [runs]
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runT3QualificationPilot({runs:process.argv[2]===undefined?10:Number(process.argv[2])}),null,2));

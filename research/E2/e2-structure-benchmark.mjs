// Frozen E2.24 paired benchmark; default full plan 512 configurations x 10 replicates.
// Shards are disjoint by configuration index. All algorithms use the same observations.
import fs from "node:fs";
import path from "node:path";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {structureStudy} from "../../gui/src/automaticDecisions/structureOptimization.js";
const ROOT=20261201,dir=process.argv[2]||"structure-benchmark",start=Number(process.argv[3]??0),end=Number(process.argv[4]??512),reps=Number(process.argv[5]??10);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>512||start>=end||!Number.isInteger(reps)||reps<1||reps>10)throw Error("Invalid shard");
fs.mkdirSync(dir,{recursive:true});
const methods=["graph","local","nsga2"];
function config(i){
 const seed=seedFor(ROOT,30000+i),r=random(seedFor(seed,11)),u=(a,b)=>a+(b-a)*r(),n=(a,b)=>Math.floor(u(a,b+1));
 const groups=[[2,2,2],[3,3],[2,4],[1,2,3]][i%4];
 return {...EXTRA_DEFAULTS,seed,groups,u:[groups.map(()=>u(.05,.35)),groups.map(()=>u(.65,.95))],rho:groups.map(()=>u(.05,.95)),prior:u(.2,.7),drop:u(.05,.5),c:u(.55,1.8),b:6,f:2,d:.6,structMax:Math.max(...groups),structBlock:n(160,280),structTest:500,structReps:reps,structPopulation:24,structGenerations:6,structEvolutionBudget:64,structMutation:.5,structRiskWeight:1,structCoverageWeight:u(.05,.5),structDependenceWeight:u(.05,1.5),structCostWeight:u(.01,.25),structReconfWeight:i%2?u(.01,.2):0,family:"l1",stress:"none",eta:0,alpha:.05};
}
const output=path.join(dir,"records-"+start+"-"+end+".jsonl");
if(fs.existsSync(output))throw Error("Existing shard; use new output directory");
for(let i=start;i<end;i++){
 const input=config(i);
 for(let rep=0;rep<reps;rep++){
  const records=methods.map(structSearch=>({structSearch,...structureStudy({...input,structSearch},{kind:"structure",rep})}));
  const universe=records[0].benchmark.objectiveRows;
  if(records.some(r=>r.seed!==records[0].seed||r.testSeed!==records[0].testSeed||r.benchmark.universe!==universe.length))throw Error("Pairing failed");
  const rows=records.map(r=>({method:r.structSearch,summary:r.summary,chosen:r.chosen,seed:r.seed,testSeed:r.testSeed,searchMs:r.searchMs,evolution:r.evolution,diagnostics:r.diagnostics,benchmark:r.benchmark}));
  fs.appendFileSync(output,JSON.stringify({i,rep,input,rows})+"\n");
 }
 console.log("E2.24 configuration "+i+" completed");
}
console.log("E2.24_SHARD "+JSON.stringify({start,end,reps,configurations:end-start,replicates:(end-start)*reps,policyEvaluations:3*(end-start)*reps}));

import fs from "node:fs";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {tables,optimizationPolicyEvaluator} from "../../gui/src/automaticDecisions/extendedModel.js";
import {STATIC_METHODS} from "../../gui/src/automaticDecisions/optimizationP0.js";
const c={...EXTRA_DEFAULTS,experiment:"heterogeneous",groups:[2,2],u:[[.15,.22],[.85,.78]],rho:[.8,.4],prior:.35,m:500,mcN:2000,optConfirmN:300,optFNMax:1,optFPMax:1,optReps:2,optMethods:STATIC_METHODS,requiredCoverage:0,riskLimit:1000,agentCost:1,groupCost:2,optTV:.05,designSpec:[{name:"A",groups:[2,2]},{name:"B",groups:[2,3]}]};
const keys=["groups","u","rho","rhoScale","prior","m","alpha","b","f","d","c","drop","family","optTV","optFNMax","optFPMax","optCostMax","riskLimit","requiredCoverage","optReps","optMethods"];
const compact=x=>Object.fromEntries(keys.map(k=>[k,x[k]]));
function fixture(conf){
 const plan=studyPlan("optimization",conf),records=plan.map(u=>evaluateUnit("optimization",conf,u)),summary=summarizeStudy("optimization",conf,records);
 return {config:compact(conf),summary,records:records.map(r=>{
  const model=r.modelConfig,B=tables(model,r.counts),act=optimizationPolicyEvaluator(model,B,r.counts,conf.optMethods),shape=B.G.map(g=>g.pairs.length);
  const actions=r.algorithm==="exact"?Object.fromEntries(conf.optMethods.map(m=>[m,Array.from({length:shape.reduce((a,b)=>a*b,1)},(_,i)=>{const ix=shape.map(()=>0);for(let g=shape.length-1;g>=0;g--){ix[g]=i%shape[g];i=Math.floor(i/shape[g]);}return act(m,ix);})])):null;
  return {unit:r.unit,config:compact(model),alphaSelection:r.alphaSelection,alphaTest:r.alphaTest,alphaCal:r.alphaCal,alphaMC:r.alphaMC,nomSeed:r.nomSeed,testSeed:r.testSeed,counts:r.counts,shape,actions,N:r.N,nomHist:r.nomHist,testHist:r.testHist,policies:r.policies.map(({modelConfig,unit,...v})=>v)};
 })};
}
const small=fixture(c),large=fixture({...c,optReps:1,designSpec:[{name:"C",groups:[20,20,20,20]}]}),s={...c,experiment:"structure",optMethods:[6],structMax:4,structSearch:"exact",structBlock:100,structTest:300,structReps:1},unit=studyPlan("optimization",s)[0],structure=evaluateUnit("optimization",s,unit),blocked=evaluateUnit("optimization",{...s,optRequireTechnical:true},unit);
const data={small,large,structure:{config:compact(s),alpha:s.alpha,rows:structure.candidates,summary:structure.summary,optimization:structure.optimization,gain:structure.gain,chosen:structure.chosen},blocked:{chosen:blocked.chosen,rows:blocked.candidates}};
fs.writeFileSync(process.argv[2]??"e2-optimization-p0.json",JSON.stringify(data,null,2));
console.log("Written",process.argv[2]??"e2-optimization-p0.json");

import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {dynamicPomdp} from "../../gui/src/automaticDecisions/dynamicPomdp.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const [output="controlled-pomdp.jsonl",aa="0",bb="128",mode="pilot"]=process.argv.slice(2),start=Number(aa),end=Number(bb);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>128||end<=start||!["pilot","controls"].includes(mode)||fs.existsSync(output))throw Error("Invalid campaign bounds");
for(let i=start;i<end;i++){
 const seed=seedFor(20261207,i),r=random(seedFor(seed,923010)),H=[2,4,12,30][i%4],N=1+(i>>2&1),rho=[0,.04][i>>3&1],agents=Array.from({length:N},(_,j)=>({name:"A"+j,u0:.05+.25*r(),u1:.7+.25*r(),availability:.65+.35*r(),delay:1+j,cost:.01+.08*r(),radius:rho,p01:.01+.09*r(),p10:.04+.12*r(),transitionRadius:rho}));
 let c={...EXTRA_DEFAULTS,seed,experiment:"pomdp",pomdpAmbiguity:"controlled",pomdpControlMode:i>>4&1?"continuous":"rectangle",pomdpHorizon:H,pomdpGrid:12,pomdpGridRefine:2,pomdpControlNodes:30000,pomdpBoxes:32,pomdpRefinements:2,pomdpTolerance:.01,pomdpRepeat:!!(i>>5&1),pomdpIntervention:true,pomdpControlP01:.01+.05*r(),pomdpControlP10:.3+.6*r(),pomdpControlRadius:rho,pomdpControlCost:.05+.25*r(),pomdpControlDelay:1,prior:.2+.6*r(),p01:.02+.1*r(),p10:.05+.15*r(),transitionRadius:rho,pomdpAgents:agents,waitCost:.005+.04*r(),safetyRisk:.8};
 if(mode==="controls")c={...c,pomdpHorizon:1+i%3,pomdpControlMode:"continuous",pomdpGrid:20,pomdpIntervention:i%2===0,pomdpControlP01:0,pomdpControlP10:1,pomdpControlRadius:0,pomdpControlCost:.05,prior:.5,b:1,f:1,d:0,c:.5,safetyRisk:.5,waitCost:0,p01:0,p10:0,transitionRadius:0,pomdpAgents:[{name:"A",u0:.1,u1:.9,availability:1,delay:1,cost:.02,radius:0}],pomdpRepeat:true};
 const result=dynamicPomdp(c);
 // paired structural ablation: same laws, no control action. This is a
 // different feasible action set, not a random test split.
 const ablation=mode==="pilot"?dynamicPomdp({...c,pomdpIntervention:false}):null;
 fs.appendFileSync(output,JSON.stringify({i,c,result,ablation})+"\n");
}
console.log("E2.27_CAMPAIGN "+JSON.stringify({mode,configurations:end-start,units:(end-start)*(mode==="pilot"?2:1)}));

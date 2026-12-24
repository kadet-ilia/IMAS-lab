// Frozen factorial pilot: horizon × resource budget × number of agents × regime dynamics.
// CLI output, inclusive start, exclusive end, pilot|controls.
import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {dynamicPomdp} from "../../gui/src/automaticDecisions/dynamicPomdp.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const [output="resource-pomdp.jsonl",aa="0",bb="128",mode="pilot"]=process.argv.slice(2),start=Number(aa),end=Number(bb);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>128||end<=start||!["pilot","controls"].includes(mode)||fs.existsSync(output))throw Error("Invalid campaign bounds");
for(let i=start;i<end;i++){
 const seed=seedFor(20261208,i),r=random(seedFor(seed,923010)),H=[2,3,8,30][i%4],N=1+(i>>2&1),budget=[1,4][i>>3&1],moving=!!(i>>4&1),rho=.02+.1*r();
 const agents=Array.from({length:N},(_,j)=>({name:"A"+j,u0:.06+.18*r(),u1:.73+.19*r(),availability:.85,regimeAvailability:[.95,.55+.35*r()],delay:1+j,cost:.005+.05*r(),radius:rho,units:1+j,quota:2+j,capacity:2+j,initialTokens:j===0?1:2,refill:1,cooldown:j===0?1:0,busy:j===0&&i>>5&1?[[0,1]]:[]}));
 let c={...EXTRA_DEFAULTS,seed,experiment:"pomdp",pomdpAmbiguity:"resources",pomdpHorizon:H,pomdpResourceDepth:3,pomdpControlNodes:15000,pomdpTolerance:.01,pomdpIntervention:false,pomdpRepeat:true,pomdpResourceBudget:budget,pomdpResourceQueries:3,pomdpRegimePrior:.25+.5*r(),pomdpRegimeRadius:.2,pomdpRegime01:moving?.12:0,pomdpRegime10:moving?.18:0,prior:.2+.6*r(),p01:.015+.04*r(),p10:.04+.08*r(),transitionRadius:.01,pomdpAgents:agents,waitCost:.005+.02*r(),safetyRisk:1};
 if(mode==="controls")c={...c,pomdpHorizon:1+i%3,pomdpResourceDepth:3,pomdpTolerance:1e-6,prior:.5,b:1,f:1,d:0,c:.5,safetyRisk:.5,waitCost:0,p01:0,p10:0,transitionRadius:0,pomdpRegime01:0,pomdpRegime10:0,pomdpResourceBudget:i%2?0:4,pomdpAgents:[{name:"A",u0:.1,u1:.9,availability:1,delay:1,cost:.02,radius:0}]};
 const result=dynamicPomdp(c);
 const relaxed=mode==="pilot"?{...c,pomdpResourceBudget:100,pomdpResourceQueries:30,pomdpAgents:c.pomdpAgents.map(a=>({...a,quota:30,capacity:100,initialTokens:100,refill:0,cooldown:0,initialBusy:0,busy:[]}))}:null;
 const ablation=relaxed?dynamicPomdp(relaxed):null;
 fs.appendFileSync(output,JSON.stringify({i,c,result,relaxed,ablation})+"\n");
}
console.log("E2.28_CAMPAIGN "+JSON.stringify({mode,configurations:end-start,units:(end-start)*(mode==="pilot"?2:1)}));

import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {dynamicStructure} from "../../gui/src/automaticDecisions/structureOptimization.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const [output="economy-pilot.jsonl",first="0",last="128",mode="pilot"]=process.argv.slice(2),a=Number(first),b=Number(last);
if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b>128||a>=b||!["pilot","controls"].includes(mode)||fs.existsSync(output))throw Error("Invalid campaign");
for(let i=a;i<b;i++){
 const seed=seedFor(20261206,i),r=random(seedFor(seed,923000)),groups=[2,2];
 let c={...EXTRA_DEFAULTS,seed,experiment:"regroup",groups,u:[groups.map(()=>.08+.22*r()),groups.map(()=>.7+.25*r())],rho:groups.map(()=>.35+.6*r()),prior:.3+.4*r(),drop:.05+.35*r(),steps:[1000,1600][i&1],changeAt:.35,delay:[5,30][i>>1&1],structSearch:"exact",structMax:4,structBlock:100,structTest:100,structPeriod:200,structDwell:200,structReps:1,structGate:"economic",structAuditBase:.5,structAuditDisagree:[.65,1][i>>2&1],structAuditCost:.01+.04*r(),structCheck:50,structEvidenceMax:400,structPaybackHorizon:400,structEconomyStableHorizon:400,structEconomyGroupCost:[.05,1][i>>3&1],structEconomySearchCost:1,structEconomyFixedCost:1,structReconf:3,structHysteresis:0,structEconomyMinNPV:0,structEconomyRiskIncrease:.25,structEconomyDiscount:.999,structEconomyDrift:0};
 if(mode==="controls")c={...c,groups:[1,1],u:[[.15,.15],[.85,.85]],rho:[0,0],prior:.5,c:0,steps:600,structMax:2,structBlock:80,structPeriod:100,structDwell:0,structRiskWeight:1,structCoverageWeight:0,structDependenceWeight:0,structCostWeight:0,structReconfWeight:0,structCheck:20,structEvidenceMax:100,structPaybackHorizon:100,structEconomyStableHorizon:100,structEconomyGroupCost:i%2?0:20,structEconomyRiskIncrease:6};
 const runs=[0,1].map(shift=>dynamicStructure(c,{kind:"regroup",rep:0,shift}));
 if(mode==="controls"&&i%2===0&&runs.some(v=>!v.economics.realizations.length))throw Error("Positive control was not admitted");
 fs.appendFileSync(output,JSON.stringify({i,c,runs})+"\n");
}
console.log("E2.26_CAMPAIGN "+JSON.stringify({mode,configurations:b-a,units:2*(b-a)}));
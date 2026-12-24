import fs from "node:fs";
import {EXTRA_DEFAULTS,validateStudy,studyPlan,evaluateUnit} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const [output="joint-deadline.jsonl",aa="0",bb="128"]=process.argv.slice(2),start=Number(aa),end=Number(bb);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>128||end<=start||fs.existsSync(output))throw Error("Invalid campaign bounds");
for(let i=start;i<end;i++){
 const seed=seedFor(20261209,i),r=random(seedFor(seed,923010)),sla=[.10,.25,.5,1][i%4],arrival=[15,45][i>>2&1],slots=1+(i>>3&1),capacity=[2,10][i>>4&1],failure=!!(i>>5&1);
 const c={...EXTRA_DEFAULTS,seed,groups:[2,2],u:[[.12+.1*r(),.15+.1*r()],[.75+.15*r(),.75+.15*r()]],rho:[.1+.5*r(),.1+.5*r()],m:2000,reps:1,queueExperiment:"acquisitionQueue",queueJointMode:true,queueSla:sla,queueInfoBudget:2,queueInfoQueries:2,queueHorizon:2,queueWarmup:.2,queueReps:1,arrival,peakMultiplier:2,peakStart:.3,peakEnd:.6,deadline:.35,queueCapacity:6,reserveOn:2,reserveOff:0,reserveDelay:.05,queueAcqHorizon:2,queueAcqTick:.05,prior:.25+.3*r(),p01:.015,p10:.05,transitionRadius:.01,waitCost:.01,safetyRisk:1,queueWaitCost:.5,failureCost:2,pomdpRepeat:false,pomdpAgents:[{name:"S1",u0:.07,u1:.92,availability:.95,delay:1,cost:.03,radius:.02,capacity,initialTokens:capacity,refill:20,units:1,slots,cooldown:.02,quota:1},{name:"S2",u0:.15,u1:.84,availability:.85,delay:2,cost:.04,radius:.03,capacity,initialTokens:capacity,refill:10,units:1,slots,cooldown:.02,quota:1}],operatorSpec:[{name:"A",rate:8,fp:.08,fn:.12,cost:.2,hourly:.5,reserve:false,failureRate:failure?1:0,repairRate:5},{name:"B",rate:12,fp:.13,fn:.17,cost:.3,hourly:.7,reserve:true,failureRate:failure?.5:0,repairRate:5}]};
 validateStudy("queue",c);const result=evaluateUnit("queue",c,studyPlan("queue",c)[0]);
 fs.appendFileSync(output,JSON.stringify({i,c,result})+"\n");
}
console.log("E2.29_CAMPAIGN "+JSON.stringify({configurations:end-start,units:end-start,policyRuns:4*(end-start)}));

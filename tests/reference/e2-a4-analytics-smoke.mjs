// Explicitly small verification campaign, not an experiment confirming hypotheses.
import fs from "node:fs";
import {dynamicsP2Plan,evaluateDynamicsP2} from "../../gui/src/automaticDecisions/dynamicsP2.js";
import {buildDynamics} from "../../gui/src/automaticDecisions/dynamicsResults.js";
import {buildDynamicsAnalytics,selectDynamics} from "../../gui/src/automaticDecisions/dynamicsAnalytics.js";
import {transitionAnalytics} from "../../gui/src/automaticDecisions/dynamicsTransitionAnalytics.js";
const output=process.argv[2];if(!output||fs.existsSync(output))throw Error("Provide a new output file");
const base={experiment:"scenarioP2",dynScenario:"step",dynCompound:false,steps:2400,delay:5,updateEvery:20,changeAt:.2,shift:1,prior:.5,drop:0,alpha:.4,alarmAlpha:.5,seed:1234,family:"l1",groups:[4],u:[[.02],[.99]],rho:[0],rhoScale:1,b:4,f:2,d:.1,c:1,dynRiskMax:10,dynCoverageMin:0,dynFNMax:1,dynFPMax:1,dynWindow:120,dynP2Reps:2,dynGateN:30,dynGateAttempts:2,dynBlockSize:20,dynRecoveryWindow:40,dynViolationMax:.01};
const configs=[base,{...base,dynRiskMax:0}];
const cases=configs.map(c=>{
 const plan=dynamicsP2Plan(c),records=plan.map(u=>evaluateDynamicsP2(c,u)),d=buildDynamics(c,records,plan),a=buildDynamicsAnalytics(c,d,records,true);
 if(!a.complete||!a.policies.every(p=>p.valid))throw Error("incomplete smoke");
 return {config:c,records,analyses:a.policies.filter(p=>p.shift===1).map(p=>{const s=selectDynamics(a,c,records,d,1,p.key,"all");return {policy:p.policy,analytics:transitionAnalytics(c,d,records,s)};})};
});
fs.writeFileSync(output,JSON.stringify({scope:"smoke_not_confirmation",cases},null,2),{flag:"wx"});

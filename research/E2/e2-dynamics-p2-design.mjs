import {DYN_P2_DEFAULTS,DYN_SCENARIOS} from "../../gui/src/automaticDecisions/dynamicsP2.js";
export const DESIGN_ID="dynamics-p2-confirm-1";
export const ROOT_SEED=298451706;
export const REPS=30;
export const DESIGN=DYN_SCENARIOS.flatMap(([kind])=>[150,300].flatMap(dynWindow=>[5,40].flatMap(delay=>(kind==="stationary"?[0]:[.5,1]).flatMap(shift=>(["stationary","variance"].includes(kind)?[false]:[false,true]).map(dynCompound=>({kind,dynWindow,delay,shift,dynCompound}))))));
export function config(i,reps=REPS){
 if(!Number.isInteger(i)||i<0||i>=DESIGN.length)throw Error("Invalid design index");
 const {kind,dynWindow,delay,shift,dynCompound}=DESIGN[i];
 return {...DYN_P2_DEFAULTS,experiment:"scenarioP2",dynScenario:kind,dynWindow,delay,shift,dynCompound,dynP2Reps:reps,seed:((ROOT_SEED+Math.imul(i+1,0x9e3779b9))>>>0)||1,steps:2400,updateEvery:20,changeAt:.25,prior:.4,drop:.05,alpha:.05,alarmAlpha:.05,family:"l1",groups:[4,4],u:[[.02,.03],[.98,.97]],rho:[.02,.02],rhoScale:1,b:4,f:2,d:.1,c:1.5,dynGateN:150,dynGateAttempts:2,dynRiskMax:1.5,dynCoverageMin:.1,dynFNMax:.2,dynFPMax:.2,dynViolationMax:.01,dynBlockSize:50,dynRecoveryWindow:100,dynPeriod:300,dynSwitchProbability:.03};
}

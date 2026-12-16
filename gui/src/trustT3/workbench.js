import {simulateT3Run} from "../trustEngine.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export const T3_WORKBENCH_DEFAULTS=Object.freeze({n:21,actualFaults:4,badBound:4,horizon:140,seed:20261227,scenario:"collusion",detector:"fixed",contextStress:false});
export function runT3Workbench(raw={}){
 const x={...T3_WORKBENCH_DEFAULTS,...raw};
 ok(Number.isSafeInteger(x.n)&&x.n>=3&&x.n<=160&&Number.isSafeInteger(x.actualFaults)&&x.actualFaults>=0&&x.actualFaults<x.n/2&&Number.isSafeInteger(x.badBound)&&x.badBound>=0&&x.badBound<x.n/2,"Недопустимое число агентов или граница нарушителей");
 ok(Number.isSafeInteger(x.horizon)&&x.horizon>=100&&x.horizon<=300&&Number.isSafeInteger(x.seed)&&x.seed>=0&&x.seed<=2147483647,"Недопустимый горизонт или сид");
 ok(["collusion","dynamic","on_off","static_bias","subtle_bias"].includes(x.scenario)&&["fixed","cusum","eprocess"].includes(x.detector)&&typeof x.contextStress==="boolean","Недопустимый сценарий");
 const config={n_agents:x.n,n_byzantine:x.actualFaults,n_steps:x.horizon,n_runs:1,trim_each_side:x.badBound,attack_start_step:51,correctness_tolerance:.1,seed:x.seed,paired_exogenous_events:true};
 if(x.scenario==="dynamic")config.attack_schedule=[{start:1,intensity:0},{start:51,intensity:1},{start:81,intensity:0}];
 const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,...(x.detector==="fixed"?{}:{detectorMode:"contextual",contextDetectorMethod:x.detector,contextProfiles:{nominal:.92,degraded:.25}})};
 const contextSchedule=x.contextStress?[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"},{start:41,honestQuality:.25,byzantineQuality:.05,profile:"degraded"},...(x.horizon>100?[{start:101,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}]:[])]:x.detector==="fixed"?undefined:[{start:1,honestQuality:.92,byzantineQuality:.1,profile:"nominal"}];
 const result=simulateT3Run(config,x.scenario,0,0,{badBound:x.badBound,policy,contextSchedule});
 return {version:"t3-workbench-0.10.0",parameters:x,...result,assumptions:{designBoundSatisfiedInGenerator:x.actualFaults<=x.badBound,synthetic:true,conditionalCalibration:false,operationalAuthorization:false}};
}

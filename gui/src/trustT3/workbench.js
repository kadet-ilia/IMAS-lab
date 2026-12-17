import {simulateT3Run} from "../trustEngine.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export const T3_WORKBENCH_DEFAULTS=Object.freeze({n:21,actualFaults:4,badBound:4,horizon:140,seed:20261227,scenario:"collusion",detector:"fixed",contextStress:false,contextStatistic:"median",restartUnqualified:false,contextUncertain:false,restartGoodTicks:1,messageLoss:0,partitionStress:false,rosterMode:"global",rosterSize:0,missingPatience:3,dynamicTopology:false});
export function runT3Workbench(raw={}){
 const x={...T3_WORKBENCH_DEFAULTS,...raw};
 ok(Number.isSafeInteger(x.n)&&x.n>=3&&x.n<=160&&Number.isSafeInteger(x.actualFaults)&&x.actualFaults>=0&&x.actualFaults<x.n/2&&Number.isSafeInteger(x.badBound)&&x.badBound>=0&&x.badBound<x.n/2,"Недопустимое число агентов или граница нарушителей");
 ok(Number.isSafeInteger(x.horizon)&&x.horizon>=100&&x.horizon<=300&&Number.isSafeInteger(x.seed)&&x.seed>=0&&x.seed<=2147483647,"Недопустимый горизонт или сид");
 ok(["collusion","dynamic","on_off","static_bias","subtle_bias"].includes(x.scenario)&&["fixed","cusum","eprocess"].includes(x.detector)&&typeof x.contextStress==="boolean"&&["median","boundedMean","sparseMean"].includes(x.contextStatistic)&&typeof x.restartUnqualified==="boolean"&&typeof x.contextUncertain==="boolean","Недопустимый сценарий");
 const bounded=x.contextStatistic!=="median",local=x.rosterMode!=="global";
 ok(["global","local","hybrid","bank"].includes(x.rosterMode)&&typeof x.dynamicTopology==="boolean"&&Number.isSafeInteger(x.rosterSize)&&x.rosterSize>=0&&x.rosterSize<x.n&&Number.isSafeInteger(x.missingPatience)&&x.missingPatience>=3&&x.missingPatience<=x.horizon,"Недопустимый состав наблюдателей или время ожидания");
 ok(!local||x.contextStatistic==="sparseMean"&&x.partitionStress,"Локальный состав требует режима неполной средней и заданной фрагментации");
 ok(!x.dynamicTopology||x.partitionStress,"Динамическая топология требует фрагментации");
 ok(x.rosterMode!=="bank"||x.dynamicTopology,"Банк требует динамической топологии");
 const size=local?(x.rosterSize|| (x.rosterMode==="local"?Math.floor(x.n/2)-1:Math.floor(x.n*.65))):x.n-1;
 ok(!local||size>2*x.badBound,"Локальный состав не обеспечивает проектный кворум");
 ok(!local||!x.contextStress||.23*(size-x.badBound)/size>.15,"Контекстная граница деградации не превосходит запас детектора");
 ok(Number.isSafeInteger(x.restartGoodTicks)&&x.restartGoodTicks>=1&&x.restartGoodTicks<=x.horizon&&Number.isFinite(x.messageLoss)&&x.messageLoss>=0&&x.messageLoss<=1&&typeof x.partitionStress==="boolean","Недопустимые параметры связи или восстановления");
 ok(!bounded||x.detector!=="fixed","Групповая средняя требует контекстного детектора");
 ok(!x.contextUncertain||bounded&&x.contextStress,"Неопределённый профиль требует контекстного стресс-сценария со средней");
 const config={n_agents:x.n,n_byzantine:x.actualFaults,n_steps:x.horizon,n_runs:1,trim_each_side:x.badBound,attack_start_step:51,correctness_tolerance:.1,seed:x.seed,paired_exogenous_events:true,...(x.messageLoss>0||x.partitionStress?{network_enabled:true,network_topology:"complete",message_loss_probability:x.messageLoss,partition_enabled:x.partitionStress,partition_start_step:41,partition_end_step:100,bandwidth_messages_per_step:30000}: {})};
 if(x.scenario==="dynamic")config.attack_schedule=[{start:1,intensity:0},{start:51,intensity:1},{start:81,intensity:0}];
 const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationMissingRevocationPatience:x.missingPatience,qualificationRestartAfterGood:true,qualificationRestartUnqualified:x.restartUnqualified,qualificationRestartGoodTicks:x.restartGoodTicks,...(x.detector==="fixed"?{}:{detectorMode:"contextual",contextDetectorMethod:x.detector,contextProfiles:bounded?(local&&!x.contextStress?{nominal:.9}:{nominal:.9,degraded:.23}):{nominal:.92,degraded:.25},...(bounded?{contextStatistic:x.contextStatistic,contextExpectedGroups:x.n-1,...(!local||x.contextStress?{contextProfileSets:{uncertain:["nominal","degraded"]}}:{})}:{})})};
 const contextSchedule=x.contextStress?[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"},{start:41,honestQuality:.25,byzantineQuality:.05,profile:x.contextUncertain?"uncertain":"degraded"},...(x.horizon>100?[{start:101,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}]:[])]:x.detector==="fixed"?undefined:[{start:1,honestQuality:.92,byzantineQuality:.1,profile:"nominal"}];
 const result=simulateT3Run(config,x.scenario,0,0,{badBound:x.badBound,policy,contextSchedule,...(x.dynamicTopology?{dynamicTopology:true}:{}),...(x.rosterMode==="bank"?{rosterBankSize:size}:local?{localRosterSize:size,localRosterMode:x.rosterMode}: {})});
 return {version:x.rosterMode==="bank"||x.dynamicTopology?"t3-workbench-0.14.0":"t3-workbench-0.13.0",parameters:x,...result,assumptions:{designBoundSatisfiedInGenerator:x.actualFaults<=x.badBound,synthetic:true,conditionalCalibration:false,operationalAuthorization:false}};
}

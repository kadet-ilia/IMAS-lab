// E2.31: reproducible two-factor designs and a compact record per independent run.
// All computation uses existing mathematical kernels.
import {validateExt,spaceSize,exactExt,seedFor} from "./extendedModel.js";
import {random} from "./kernel.js";
import {advancedMC,validateAdvancedMC} from "./advancedMC.js";
import {optimalStopping,validateStopping} from "./optimalStopping.js";
import {closedQueue,validateClosedQueue} from "./closedLoopQueue.js";
import {rareStudy,validateRare} from "./rareEvents.js";
import {splittingStudy,validateSplitting} from "./splittingMC.js";
import {equalWorkStudy,validateEqualWork} from "./equalWorkMC.js";
import {multiRareStudy,validateMultiRare} from "./multiRareMC.js";
import {dependenceStudy,validateDependence} from "./dependenceRobust.js";
import {monitorStudy,validateMonitor} from "./adequacyMonitor.js";
import {dynamicPomdp,validateDynamicPomdp} from "./dynamicPomdp.js";
import {structureStudy,dynamicStructure,validateStructure} from "./structureOptimization.js";
import {adaptiveNext,validateAdaptiveNext} from "./adaptiveNext.js";
import {heterogeneousQueue,validateHeterogeneousQueue} from "./heterogeneousQueue.js";
import {validateQueueAcquisition} from "./queueAcquisition.js";
import {alternatives,validateAlternatives} from "./alternativeRisk.js";
import {validateStudy,studyPlan,evaluateUnit,summarizeStudy} from "./extendedStudies.js";
import {parseDataImport,evaluateImportedDataset} from "./externalValidation.js";
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const bounds={prior:[.01,.8],c:[0,3],m:[100,100000],rhoScale:[0,1],drop:[0,.9]};
export const BATCH_TARGETS={exact:"Точная M6",mc:"Расширенный Монте-Карло M6/M7",cross:"Межгрупповая зависимость",optimal:"Активный запрос DP",queue:"Замкнутая СМО",rare:"Редкие ошибки",splitting:"Многоуровневое расщепление",equalWork:"Редкие события при равном бюджете",multiRare:"E2.49 — многокритериальная выборка",dependence:"Робастная зависимость",monitor:"Контроль и восстановление",structure:"Структурная оптимизация",regroup:"Динамическая перегруппировка",weighted:"Взвешенная калибровка",pomdp:"Динамическая POMDP",operators:"Неоднородная СМО",acquisitionQueue:"Совместная POMDP и СМО",pac:"Альтернативные политики риска",study:"Любой режим E2 (вложенный план)"};
const reservedFactor=k=>["seed","reps","batchTarget","batchDesign","batchAxes","batchOptions","batchWorkers","batchN","mode","__proto__","constructor","prototype"].includes(k);
function axis(c,v){
 const k=v?.factor,known=Object.hasOwn(bounds,k),inner=c.batchOptions?.config;
 if(typeof k!=="string"||reservedFactor(k)||(!known&&!(c.batchTarget==="study"&&Object.hasOwn(c,k)&&inner&&Object.hasOwn(inner,k))))throw Error("Недопустимый фактор "+k);
 if(v.values!==undefined){
  if(c.batchTarget!=="study"||c.batchDesign!=="grid"||!Array.isArray(v.values)||v.values.length<2||v.values.length>15||new Set(v.values.map(JSON.stringify)).size!==v.values.length||v.values.some(a=>!(typeof a==="boolean"||typeof a==="string"&&a.length<=100||Number.isFinite(a))))throw Error("Дискретные уровни: 2–15 скалярных значений только для вложенной сетки");
  if(known&&v.values.some(a=>!real(a,...bounds[k])||k==="m"&&!Number.isInteger(a)))throw Error("Некорректные уровни "+k);
  if(!known&&v.values.some(a=>typeof a!==typeof inner[k]))throw Error("Тип уровня не совпадает с параметром "+k);
  return;
 }
 const [l,h]=known?bounds[k]:[-1e9,1e9];
 if(!known&&typeof inner[k]!=="number"||!real(v.lo,l,h)||!real(v.hi,v.lo,h)||v.lo===v.hi||v.integer!==undefined&&typeof v.integer!=="boolean"||(k==="m"||v.integer)&&(!Number.isInteger(v.lo)||!Number.isInteger(v.hi)))throw Error("Некорректный диапазон "+k);
 if(c.batchDesign==="grid"&&!int(v.levels,2,15))throw Error("Уровни сетки: 2–15");
}
const axisLevels=a=>a.values?.length??a.levels;
function axisValue(a,u){if(a.values)return a.values[Math.round(u*(a.values.length-1))];const v=a.lo+(a.hi-a.lo)*u;return a.factor==="m"||a.integer?Math.round(v):v;}
export function batchAxes(c){
 const a=c.batchAxes??[{factor:c.factor,lo:c.from,hi:c.to,levels:c.levels},{factor:c.factor2,lo:c.from2,hi:c.to2,levels:c.levels2}];
 if(!Array.isArray(a)||a.length<(c.batchTarget==="study"?1:2)||a.length>5||new Set(a.map(v=>v?.factor)).size!==a.length)throw Error("Нужно 1–5 различных факторов (для специализированных режимов 2–5)");
 for(const v of a)axis(c,v);
 return a;
}
// Sobol direction numbers for dimensions 1–5, 32 bits; digital shift by seed.
export function sobolPoints(N,D,seed){
 if(!int(N,2,1000)||!int(D,1,5))throw Error("Размер плана Соболя");
 const specs=[[0,0,[]],[1,0,[1]],[2,1,[1,3]],[3,1,[1,3,1]],[3,2,[1,1,1]]],V=specs.slice(0,D).map(([s,a,m],d)=>{
  const v=Array(32).fill(0);if(d===0){for(let j=0;j<32;j++)v[j]=(1<<(31-j))>>>0;return v;}
  for(let j=0;j<s;j++)v[j]=(m[j]<<(31-j))>>>0;
  for(let j=s;j<32;j++){let z=v[j-s]^(v[j-s]>>>s);for(let k=1;k<s;k++)if((a>>>(s-1-k))&1)z^=v[j-k];v[j]=z>>>0;}
  return v;
 }),r=random(seed),shift=V.map(()=>Math.floor(r()*4294967296)>>>0),x=V.map(()=>0),out=[];
 for(let i=0;i<N;i++){if(i){let j=0,k=i-1;while(k&1){j++;k>>>=1;}for(let d=0;d<D;d++)x[d]=(x[d]^V[d][j])>>>0;}out.push(x.map((v,d)=>((v^shift[d])>>>0)/4294967296));}return out;
}
function value(k,lo,hi,u){const v=lo+(hi-lo)*u;return k==="m"?Math.round(v):v;}
export function batchDesign(c){
 const axes=batchAxes(c),r=random(seedFor(c.seed,190000)),a=c.factor,b=c.factor2,points=[];
 if(c.batchAxes!=null||c.batchDesign==="sobol"){
  if(c.batchDesign==="grid"){
   if(axes.reduce((n,a)=>n*axisLevels(a),1)>1000)throw Error("Сетка: не более 1000 конфигураций");
   const walk=(j,p)=>{if(j===axes.length){points.push(p);return;}const a=axes[j];for(let i=0;i<axisLevels(a);i++)walk(j+1,{...p,[a.factor]:axisValue(a,i/(axisLevels(a)-1))});};walk(0,{});
  }else{
   const N=c.batchN,D=axes.length;
   let u;if(c.batchDesign==="sobol")u=sobolPoints(N,D,seedFor(c.seed,190000));
   else if(c.batchDesign==="lhs"){const orders=axes.map(()=>{const a=seq(N);for(let i=N-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;});u=seq(N).map(i=>orders.map(a=>(a[i]+r())/N));}
   else u=seq(N).map(()=>axes.map(()=>r()));
   for(const row of u)points.push(Object.fromEntries(axes.map((a,j)=>[a.factor,axisValue(a,row[j])])));
  }
  if(new Set(points.map(v=>JSON.stringify(v))).size!==points.length)throw Error("Дубликаты конфигураций после округления");return points;
 }
 if(c.batchDesign==="grid"){
  for(const i of seq(c.levels))for(const j of seq(c.levels2))points.push({[a]:value(a,c.from,c.to,i/(c.levels-1)),[b]:value(b,c.from2,c.to2,j/(c.levels2-1))});
 }else{
  const N=c.batchN,order=seq(N);
  if(c.batchDesign==="lhs")for(let i=N-1;i>0;i--){const j=Math.floor(r()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  for(let i=0;i<N;i++){const u=c.batchDesign==="lhs"?(i+r())/N:r(),v=c.batchDesign==="lhs"?(order[i]+r())/N:r();points.push({[a]:value(a,c.from,c.to,u),[b]:value(b,c.from2,c.to2,v)});}
 }
 if(new Set(points.map(v=>JSON.stringify(v))).size!==points.length)throw Error("Повторяющиеся конфигурации после округления: увеличьте диапазон M или уменьшите число уровней");
 return points;
}
const extraOptions={
 rare:["mcN","mcAlpha","mcProposal","rareTilt","rareOptimize","rarePilot","rareDefensive","mcExact"],
 equalWork:["mcN","mcAlpha","mcProposal","rareDefensive","workParticles","workPilotBlocks","workTarget","mcExact"],
 multiRare:["mcN","mcAlpha","mrPilot","mrGrid","mrTilt","mrDefensive","mrAudit","mcExact","stress","eta"],
 splitting:["mcN","mcAlpha","mcProposal","splitFactor","splitLevels","splitThreshold","mcExact"],
 dependence:["depBound","depN","depCalibration","depLPTolerance","depGraphTopology","depGraphStress","depGraphResidual","depGlobalNodes"],
 monitor:["steps","window","delay","updateEvery","changeAt","shortWindow","monitorStress","monitorRef","monitorMin","alarmAlpha","monitorDependence","monitorOrder","monitorAuditMode","monitorAuditBase","monitorAuditPriority","monitorAuditCost","monitorRecovery","monitorRecoveryGuard","recoveryTrain","recoveryValidation"],
 structure:["structSearch","structPopulation","structGenerations","structEvolutionBudget","structMutation","structMax","structBlock","structTest","structRiskWeight","structCoverageWeight","structDependenceWeight","structCostWeight","structReconfWeight","agentCost","groupCost"],
 regroup:["steps","delay","changeAt","structSearch","structPopulation","structGenerations","structEvolutionBudget","structMutation","structMax","structBlock","structTest","structRiskWeight","structCoverageWeight","structDependenceWeight","structCostWeight","structReconfWeight","agentCost","groupCost","structPeriod","structTrigger","structTriggerWindow","structTriggerAlpha","structDwell","structReconf","structHysteresis","structGate","structEconomyDiscount","structEconomyGroupCost","structEconomySearchCost","structEconomyFixedCost","structEconomyMinNPV","structEconomyRiskIncrease","structEconomyDrift","structEconomyStableHorizon","structAuditBase","structAuditDisagree","structAuditCost","structCheck","structEvidenceMax","structPaybackHorizon"],
 weighted:["steps","window","delay","updateEvery","changeAt","shortWindow","adaptiveWindowMode","adaptiveScales","forgetting","alarmAlpha","detectorNullRuns","detectorRunCap","detectorHazard","detectorSlack","detectorStress","adaptiveMinN","adaptiveTargetRadius","adaptiveDriftTV","detectorPowerTarget","detectorGateN","detectorMinGain"],
 pomdp:["pomdpHorizon","pomdpAmbiguity","pomdpRegimePrior","pomdpRegimeRadius","pomdpRegime01","pomdpRegime10","pomdpResourceDepth","pomdpResourceBudget","pomdpResourceQueries","pomdpBoxes","pomdpRefinements","pomdpTolerance","pomdpRepeat","pomdpControlMode","pomdpGrid","pomdpGridRefine","pomdpControlNodes","pomdpIntervention","pomdpControlDelay","pomdpControlCost","pomdpControlP01","pomdpControlP10","pomdpControlRadius","p01","p10","transitionRadius","pomdpAgents","waitCost","safetyRisk"],
 operators:["arrival","service","operators","operatorSpec","reserveOn","reserveOff","reserveDelay","queueHorizon","queueWarmup","peakMultiplier","peakStart","peakEnd","queueCapacity","queuePriority","priorityThreshold","feedbackGain","queueWaitCost","failureCost","safetyRisk","deadline"],
 acquisitionQueue:["arrival","operatorSpec","reserveOn","reserveOff","reserveDelay","queueHorizon","queueWarmup","peakMultiplier","peakStart","peakEnd","queueCapacity","queuePriority","priorityThreshold","feedbackGain","queueWaitCost","failureCost","safetyRisk","deadline","queueAcqHorizon","queueAcqTick","queueJointMode","queueSla","queueInfoBudget","queueInfoQueries","p01","p10","transitionRadius","pomdpAgents","pomdpRepeat","waitCost"],
 pac:["mcN","riskCalN","riskLevels","riskAlpha","autoRiskTarget","dirichletMass"],
 study:["mode","config","dataset"]
};
export const BATCH_OPTIONS=extraOptions;
const nestedModes=["sensitivity","robustness","optimization","dynamics","queue","mcExtended","data"];
function nestedConfig(c,unit,dataset){
 const o=c.batchOptions??{},mode=o.mode;
 if(!nestedModes.includes(mode)||!o.config||typeof o.config!=="object"||Array.isArray(o.config)||Object.keys(o).some(k=>!["mode","config","dataset"].includes(k)))throw Error("Вложенный план: задайте mode и объект config");
 const denied=["batchTarget","batchOptions","batchAxes","batchWorkers","batchDesign","batchN","seed","__proto__","constructor","prototype"];
 if(Object.keys(o.config).some(k=>denied.includes(k)||!Object.hasOwn(c,k)))throw Error("Недопустимый ключ вложенной конфигурации");
 const inner=validateStudy(mode,{...c,reps:1,...o.config,...unit.values,seed:unit.seed});
 if(mode==="data"){
  if(!o.dataset)throw Error("Для данных требуется фиксированный dataset в JSON");
  return {mode,inner,dataset:dataset??parseDataImport(o.dataset),plan:[{kind:"data"}]};
 }
 return {mode,inner,plan:studyPlan(mode,inner)};
}
function identifyRows(rows,mode){
 const seen=new Map();
 return rows.map(r=>{
  const label=r.policy??r.candidate??mode;
  const dims=Object.fromEntries(["shift","stress","family","x","y","B","n","metric","factor","candidate","rep","composition","infoMode","roster","gain","on"].filter(k=>r[k]!==undefined&&r[k]!==null).map(k=>[k,r[k]]));
  const key=JSON.stringify([label,dims]),i=(seen.get(key)??0)+1;seen.set(key,i);
  return {...r,innerRep:r.rep??null,innerPolicy:label,policy:label+(Object.keys(dims).length?" "+JSON.stringify(dims):"")+(i>1?" #"+i:"")};
 });
}
function evaluateNested(c,unit){
 const {mode,inner,dataset,plan}=nestedConfig(c,unit);
 if(mode==="data"){
  const result=evaluateImportedDataset(dataset,inner);
  if(!Array.isArray(result.summary))throw Error("Нет таблицы валидации");
  return {summary:identifyRows(result.summary,mode),primary:{mode,config:inner,plan,result}};
 }
 const records=plan.map(u=>evaluateUnit(mode,inner,u,plan.length)),tables=summarizeStudy(mode,inner,records);
 return {summary:identifyRows(tables.rows,mode),primary:{mode,config:inner,plan,records,tables}};
}
function configured(c){
 const o=c.batchOptions??{},keys=extraOptions[c.batchTarget]||[];
 if(!o||typeof o!=="object"||Array.isArray(o)||Object.keys(o).some(k=>!keys.includes(k)))throw Error("Недопустимый параметр выбранной модели в JSON");
 return {...c,...o,reps:1,monitorReps:1,structReps:1,adaptiveReps:1,queueReps:1};
}
function validateExtra(c,total,axes){
 const k=c.batchTarget;if(k==="study")return;const d=configured(c);
 if(!Object.hasOwn(extraOptions,k))return;
 if(k==="pomdp"&&(axes.some(a=>!["prior","c"].includes(a.factor))||c.reps!==1))throw Error("POMDP: только π и c; точный расчёт без повторностей");
 if(["structure","regroup","weighted"].includes(k)&&axes.some(a=>a.factor==="m"))throw Error("M не используется выбранной моделью");
 if(["monitor","regroup","weighted"].includes(k)&&(!int(d.steps,100,20000)||!int(d.delay,0,2000)||!real(d.changeAt,.1,.9)))throw Error("Параметры динамического потока");
 if(["monitor","weighted"].includes(k)&&(!int(d.window,20,2000)||!int(d.updateEvery,1,1000)))throw Error("Параметры калибровочных окон");
 if(k==="multiRare"){validateMultiRare(d);if(6*d.mcN*d.groups.length*total>2e7||d.mrPilot*(d.mrGrid+1)*(d.mrGrid+2)/2*total>2e7)throw Error("Бюджет пакетного E2.49");}
 if(k==="equalWork"){validateEqualWork(d);if(4*d.mcN*d.groups.length*total>2e7)throw Error("Бюджет пакетного сравнения по работе");}
 if(k==="splitting"){validateSplitting(d);if(d.mcN*d.splitFactor**Math.min(d.splitLevels,d.groups.length-1)*total>3000000)throw Error("Бюджет пакетного расщепления");}
 if(k==="rare"){validateRare(d);if(d.mcN*total>3000000)throw Error("Бюджет редких событий");}
 if(k==="dependence"){validateDependence(d);if(Math.min(spaceSize(d),d.depN)*total>3000000)throw Error("Бюджет зависимости");}
 if(k==="monitor"){validateMonitor(d);if((d.steps+d.monitorRef)*total>2000000)throw Error("Бюджет мониторинга");}
 if(k==="structure"||k==="regroup"){validateStructure(d,k==="regroup");if((3*d.structBlock+(k==="regroup"?d.steps:d.structTest))*total>300000)throw Error("Бюджет структуры");}
 if(k==="weighted"){validateAdaptiveNext(d);if(d.steps*total>1000000)throw Error("Бюджет адаптации");}
 if(k==="pomdp"){validateDynamicPomdp(d);if(total>128)throw Error("POMDP: до 128 точек");}
 if(k==="acquisitionQueue"){validateHeterogeneousQueue(d);validateQueueAcquisition({...d,queueReps:total});}
 if(k==="operators"){validateHeterogeneousQueue(d);if(d.arrival*d.queueHorizon*d.peakMultiplier*total>300000)throw Error("Бюджет СМО");}
 if(k==="pac"){validateAlternatives(d);if((d.mcN+d.riskCalN)*total>3000000)throw Error("Бюджет PAC");}
}
export function batchPlan(raw){
 const c=validateExt({...raw,stress:"none",eta:0});
 if(!Object.hasOwn(BATCH_TARGETS,c.batchTarget)||!["grid","lhs","random","sobol"].includes(c.batchDesign)||!int(c.batchN,2,1000)||!int(c.batchWorkers,1,4)||!real(c.batchStress,0,1))throw Error("Некорректный план пакетной серии");
 const axes=batchAxes(c),points=batchDesign(c),total=points.length*c.reps;
 if(total>2000)throw Error("Не более 2000 расчётных единиц на пакет");
 for(const values of points)validateExtra({...c,...values},total,axes);
 if(["exact","cross"].includes(c.batchTarget)&&(spaceSize(c)>300000||spaceSize(c)*total>50000000))throw Error("Точный пакет ограничен 300000 наблюдений на задачу и 50 млн суммарно");
 if(c.batchTarget==="mc"){validateAdvancedMC({...c,reps:1});if(c.mcN*total>10000000)throw Error("Пакет MC ограничен 10 млн тестовых запросов");}
 if(c.batchTarget==="optimal"){if(!int(c.steps,100,20000))throw Error("Некорректное число тестовых запросов DP");validateStopping(c);if(c.steps*total>2000000)throw Error("Пакет DP ограничен 2 млн тестовых запросов");}
 if(c.batchTarget==="queue"){if(!real(c.arrival,.01,100000)||!real(c.service,.01,100000)||!int(c.operators,1,100)||!real(c.deadline,0,10000))throw Error("Некорректные параметры потока или обслуживания");validateClosedQueue(c);if(c.arrival*c.queueHorizon*(1+(c.peakEnd-c.peakStart)*(c.peakMultiplier-1))*total>2000000)throw Error("Пакет СМО ограничен 2 млн ожидаемых запросов");}
 const plan=points.flatMap((values,i)=>seq(c.reps).map(rep=>({kind:"batch",case:i+1,rep,values,seed:seedFor(c.seed,200000+i*c.reps+rep)})));
 if(c.batchTarget==="study"){
  let innerUnits=0,work=0;
  const dataset=c.batchOptions?.mode==="data"?parseDataImport(c.batchOptions.dataset):null;
  for(const u of plan){
   const v=nestedConfig(c,u,dataset),d=v.inner,n=v.plan.length;
   innerUnits+=n;
   work+=n*Math.max(1,Math.min(spaceSize(d),300000),d.mcN??0,d.steps??0,d.arrivals??0,v.dataset?.rows?.length??0,d.arrival*d.queueHorizon*d.peakMultiplier||0);
   if(innerUnits>2000||work>1e8)throw Error("Вложенный план: не более 2000 внутренних единиц и 100 млн условных операций");
  }
 }
 return plan;
}
const compact=r=>Object.fromEntries(["coverage","loss","miss","false","tight","upperRisk","posteriorMass","violation","assumptionsValid","failed","Wq","Lq","unsafe","nominalValue","delay","n","achieved","method","policy","coverageLow","coverageHigh","lossLow","lossHigh","missLow","missHigh","falseLow","falseHigh","exactLoss","exactCoverage","missEvents","falseEvents","leaves","groupDraws","agentDraws","splits","lossSE","missSE","falseSE","lossWorkVariance","missWorkVariance","falseWorkVariance","rejected","timeout","rho","N","escalation","served","meanPrice"].filter(k=>r[k]!==undefined).map(k=>[k,r[k]]));
export function batchEvaluate(raw,unit){
 const c=validateExt({...raw,...unit.values,seed:unit.seed,reps:1,stress:"none",eta:0}),start=performance.now();
 let summary,primary;
 if(c.batchTarget==="study"){const r=evaluateNested({...raw,...c},unit);summary=r.summary;primary=r.primary;}
 else if(c.batchTarget==="exact"||c.batchTarget==="cross"){
  const conf={...c,stress:c.batchTarget==="cross"?"cross":"none",eta:c.batchTarget==="cross"?c.batchStress:0},r=exactExt(conf);summary=[{policy:"M6",...compact(r)}];primary={counts:r.counts,stress:conf.stress,eta:conf.eta};
 }else if(c.batchTarget==="mc"){
  const r=advancedMC(c,0);summary=r.summary.map(v=>({policy:"M"+v.method,...compact(v)}));primary={counts:r.counts,hist:r.hist,calSeed:r.calSeed,testSeed:r.testSeed,proposal:r.proposal,weights:r.weights,alphaPerLook:r.alphaPerLook,n:r.n};
 }else if(c.batchTarget==="optimal"){
  const r=optimalStopping(c);summary=r.summary.map(compact);primary={counts:r.counts,seed:r.seed,querySeed:r.querySeed,states:r.states};
 }else if(c.batchTarget==="queue"){
  const r=closedQueue(c,{kind:"closedQueue",rep:0});summary=r.summary.map(compact);primary={counts:r.calibrationCounts,outcomes:r.outcomes.map(v=>v.counts),calSeed:r.calSeed,arrivalSeed:r.arrivalSeed,observationSeed:r.observationSeed,serviceSeed:r.serviceSeed};
 }else if(Object.hasOwn(extraOptions,c.batchTarget)){
  const d=configured(c),k=c.batchTarget,u={rep:0,shift:k==="regroup"?+(c.batchStress>0):c.batchStress,x:c.batchStress};
  const r=k==="multiRare"?multiRareStudy(d,0):k==="equalWork"?equalWorkStudy(d,0):k==="splitting"?splittingStudy(d,0):k==="rare"?rareStudy(d,0):k==="dependence"?dependenceStudy(d,{...u,kind:"dependenceRobust"}):k==="monitor"?monitorStudy(d,{...u,kind:"monitor"}):k==="structure"?structureStudy(d,{...u,kind:"structure"}):k==="regroup"?dynamicStructure(d,{...u,kind:"regroup"}):k==="weighted"?adaptiveNext(d,{...u,kind:"weighted"}):k==="pomdp"?dynamicPomdp(d):k==="acquisitionQueue"?heterogeneousQueue({...d,queueExperiment:"acquisitionQueue"},{...u,kind:"heterogeneousQueue"}):k==="operators"?heterogeneousQueue(d,{...u,kind:"heterogeneousQueue"}):alternatives({...d,experiment:"riskBounds"},0);
  summary=r.summary;primary=r; // preserve the full kernel evidence, not just averages
 }else throw Error("Неизвестная модель пакета");
 // Distinguish invalid nominal bounds from valid ones. No pooling across
 // configurations and no simultaneous claim for all independently calibrated policies.
 return {unit,summary,primary,ms:performance.now()-start};
}
export function batchSummary(records){
 // Preserve the export column order and authoritative run identity even if a summary contains conflicting metadata.
 const rows=records.flatMap(r=>{
  const identity={case:r.unit.case,rep:r.unit.rep,seed:r.unit.seed};
  return r.summary.map(v=>({...identity,...r.unit.values,...v,...identity,ms:r.ms}));
 }),groups=new Map();
 for(const r of rows){const key=JSON.stringify([r.case,r.policy]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 const stats=(a,k)=>{const v=a.map(r=>r[k]).filter(Number.isFinite);if(!v.length)return [null,null];const m=sum(v)/v.length;return [m,v.length>1?Math.sqrt(sum(v.map(x=>(x-m)**2))/(v.length-1)):null];};
 const aux=[...groups.values()].map(a=>{const [loss,lossSD]=stats(a,"loss"),[coverage,coverageSD]=stats(a,"coverage");return {case:a[0].case,policy:a[0].policy,reps:a.length,loss,lossSD,coverage,coverageSD};});
 return {rows,aux};
}

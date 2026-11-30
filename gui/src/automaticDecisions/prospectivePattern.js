// Separate prospective phases. Selection uses only existing discovery outcomes
// and predicted scores on an outcome-free pool. Fresh iid confirmation is
// never used to generate or rank counterexample candidates.
import {batchAxes,batchPlan} from "./batchStudy.js";
import {pairedCases,discoverRules,evaluateRules,matches} from "./patternAnalysis.js";
import {fitSymbolic,predictSymbolic,symbolicMetrics} from "./symbolicPattern.js";
// Phase seeds must not be adjacent offsets of the batch seed stream.
import {STUDY_VERSION} from "./extendedStudies.js";
const int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const unique=a=>new Set(a).size===a.length;
function phaseSeed(seed,tag){let x=(seed^tag)>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)||1;}
export function freezeProspective(config,records,settings,{confirmationN=64,challengeN=16,poolN=128,seed,alpha=.05}={}){
 if(!int(confirmationN,16,256)||!int(challengeN,4,64)||!int(poolN,challengeN,512)||!int(seed,1,4294967295)||!(alpha>0&&alpha<1))throw Error("Некорректный объём или зерно проспективного плана");
 const axes=batchAxes(config);
 // A discrete or rounded design is not silently described as continuous iid.
 if(axes.some(a=>a.values||a.integer||a.factor==="m")||config.batchTarget==="study")throw Error("Проспективный режим: специализированная модель и непрерывные числовые факторы без округления");
 const original=batchPlan(config),rows=pairedCases(records,original,settings),names=axes.map(a=>a.factor),frozen=discoverRules(rows,names,settings),symbolic=fitSymbolic(rows,names);
 const freshConfig={...config,batchAxes:axes,batchDesign:"random",batchN:confirmationN,seed:phaseSeed(seed,0x243f6a88)};
 const freshPlan=batchPlan(freshConfig);
 const poolConfig={...freshConfig,batchN:poolN,seed:phaseSeed(seed,0x85a308d3)},pool=batchPlan(poolConfig);
 const points=pool.filter(u=>u.rep===0).map(u=>({case:u.case,factors:u.values,predicted:symbolic?predictSymbolic(symbolic.model,{factors:u.values}):null}));
 const selected=new Map();
 const choose=(row,why)=>{if(!row||selected.size>=challengeN)return;const existing=selected.get(row.case);if(existing){existing.reasons.push(why);return;}selected.set(row.case,{...row,reasons:[why]});};
 // For every frozen rule, choose its weakest predicted point, then
 // near-boundary and maximin points. No actual challenge outcomes are known.
 const cmp=(a,b)=>(a.predicted??0)-(b.predicted??0)||a.case-b.case;
 for(const rule of frozen.rules){
  const a=points.filter(row=>matches(row,rule)).sort(cmp);
  choose(a[0],"rule_"+rule.id+"_weakest");
 }
 for(const rule of frozen.rules){
  const a=points.filter(row=>matches(row,rule)&&!selected.has(row.case));
  const dist=row=>Math.min(...rule.conditions.map(v=>{const ax=axes.find(a=>a.factor===v.factor);return Math.abs(row.factors[v.factor]-v.cut)/(ax.hi-ax.lo);}));
  if(rule.conditions.length)a.sort((a,b)=>dist(a)-dist(b)||cmp(a,b));
  else a.sort(cmp);
  choose(a[0],"rule_"+rule.id+"_boundary");
 }
 if(symbolic)for(const row of points.slice().sort(cmp).slice(0,Math.ceil(challengeN/2)))choose(row,"minimum_prediction");
 const distance=(a,b)=>Math.sqrt(mean(axes.map(v=>((a.factors[v.factor]-b.factors[v.factor])/(v.hi-v.lo))**2)));
 while(selected.size<challengeN){
  const remaining=points.filter(v=>!selected.has(v.case));
  const spread=v=>selected.size?Math.min(...[...selected.values()].map(w=>distance(v,w))):1;
  remaining.sort((a,b)=>spread(b)-spread(a)||cmp(a,b));choose(remaining[0],"space_filling");
 }
 const challengePlan=pool.filter(u=>selected.has(u.case));
 const allSeeds=[...original,...freshPlan,...challengePlan].map(u=>u.seed);
 if(!unique(allSeeds))throw Error("Коллизия зерён фаз; сформируйте новый план до расчётов");
 return {schema:"imas-e2-prospective-v1",version:STUDY_VERSION,seed,alpha,settings,axes:names,frozen,symbolic,sourceCases:rows,sourceSeeds:original.map(u=>u.seed),freshConfig,freshPlan,challengeConfig:poolConfig,challengePlan,challengePoints:[...selected.values()],poolN,scope:"Новые iid-конфигурации псевдослучайного равномерного генератора; Холм только внутри одного замороженного семейства. Целевой поиск контрпримеров является описательным. Повторный запуск с другими настройками не входит в исходный бюджет alpha."};
}
export function finishProspective(f,confirmation,challenge){
 if(f.schema!=="imas-e2-prospective-v1"||f.version!==STUDY_VERSION)throw Error("Версия замороженного плана");
 const a=pairedCases(confirmation,f.freshPlan,f.settings),b=pairedCases(challenge,f.challengePlan,f.settings);
 const fresh=evaluateRules(f.frozen,a,{iidFresh:true,alpha:f.alpha}),targeted=evaluateRules(f.frozen,b);
 return {frozenPlan:f,fresh,targeted,symbolic:f.symbolic?{fresh:symbolicMetrics(f.symbolic.model,a),targeted:symbolicMetrics(f.symbolic.model,b)}:null,confirmationRecords:confirmation,challengeRecords:challenge,confirmationCases:a,challengeCases:b,scope:f.scope};
}

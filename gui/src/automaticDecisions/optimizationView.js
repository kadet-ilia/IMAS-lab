// OPT-P1: descriptive read-only analytics; never reselect a policy.
const finite=Number.isFinite;
export const OPT_VIEW_SCHEMA="optimization-analytics-p1-2";
const num=v=>finite(v)?v:null;
export function groupsOf(partition){
 if(typeof partition!=="string"||!partition.trim())return [];
 const groups=partition.split("|").map(g=>g.split(",").map(x=>Number(x.trim())));
 const ids=groups.flat();
 return groups.every(g=>g.length)&&ids.every(x=>Number.isSafeInteger(x)&&x>0)&&new Set(ids).size===ids.length?groups:[];
}
export function originalGroups(sizes){
 let k=0;return Array.isArray(sizes)&&sizes.every(n=>Number.isInteger(n)&&n>0)?sizes.map(n=>Array.from({length:n},()=>++k)):[];
}
export const partitionText=g=>g.map(a=>a.join(",")).join(" | ");
export function designPassport(r){
 if(!r)return null;
 const physical=groupsOf(r.partition),sizes=physical.length?physical.map(g=>g.length):typeof r.composition==="string"?r.composition.split(",").map(Number):Number.isInteger(r.B)&&Number.isInteger(r.n)?Array(r.B).fill(r.n):[];
 const valid=sizes.every(n=>Number.isInteger(n)&&n>0)?sizes:[];
 return {id:r.id??null,method:r.method??null,agents:num(r.agents)??(valid.length?valid.reduce((a,b)=>a+b,0):null),groups:valid.length||null,sizes:valid,physical,staff:r.staff>0?r.staff:null,upperRisk:num(r.upperRisk),tight:num(r.tight),fnUpper:num(r.fnUpper),fpUpper:num(r.fpUpper),cost:num(r.cost),robustRadius:num(r.robustRadius),status:r.status??null};
}
export function descriptive(values){
 const a=values.filter(finite).sort((a,b)=>a-b),n=a.length;
 if(!n)return {n:0,mean:null,min:null,q1:null,median:null,q3:null,max:null};
 const q=p=>{const x=(n-1)*p,i=Math.floor(x);return a[i]+(a[Math.min(i+1,n-1)]-a[i])*(x-i);};
 return {n,mean:a.reduce((s,v)=>s+v,0)/n,min:a[0],q1:q(.25),median:q(.5),q3:q(.75),max:a[n-1]};
}
const frequencies=values=>{const counts=new Map();for(const value of values)if(value!=null)counts.set(value,(counts.get(value)??0)+1);return [...counts].map(([value,count])=>({value,count})).sort((a,b)=>b.count-a.count||String(a.value).localeCompare(String(b.value)));};
export function uniqueRepeats(records,planned){
 const counts=new Map();
 for(const r of records){const i=r?.unit?.rep;if(Number.isInteger(i)&&i>=0&&i<planned)counts.set(i,(counts.get(i)??0)+1);}
 return records.filter(r=>counts.get(r?.unit?.rep)===1).sort((a,b)=>a.unit.rep-b.unit.rep);
}
export function seriesAnalytics(records,planned){
 const valid=uniqueRepeats(records,planned),chosen=valid.filter(r=>r.selected?.status==="feasible"),designs=chosen.map(r=>designPassport(r.selected)),effects=chosen.map(r=>({id:r.unit.rep,label:"Повтор "+(r.unit.rep+1),mean:num(r.gain?.mean),lo:num(r.gain?.lo),hi:num(r.gain?.hi)})),pairs=chosen.length*(chosen.length-1)/2;
 const agreement=a=>pairs&&a.every(v=>v!=null)?frequencies(a).reduce((s,v)=>s+v.count*(v.count-1)/2,0)/pairs:null;
 const byMetric={upperRisk:chosen.map(r=>r.selected.upperRisk),tight:chosen.map(r=>r.selected.tight),fnUpper:chosen.map(r=>r.selected.fnUpper),fpUpper:chosen.map(r=>r.selected.fpUpper),cost:chosen.map(r=>r.selected.cost),robustRadius:chosen.map(r=>r.selected.robustRadius),testLoss:chosen.map(r=>r.test?.loss),gain:effects.map(r=>r.mean)};
 const profiles=[...new Set(valid.flatMap(r=>(r.profile??[]).map(v=>v.epsilon)).filter(finite))].sort((a,b)=>a-b).map(epsilon=>{const nodes=valid.map(r=>r.profile?.find(v=>v.epsilon===epsilon)).filter(Boolean);return {epsilon,evaluated:nodes.length,admitted:nodes.filter(v=>v.selected!=null).length,price:descriptive(nodes.map(v=>v.price)),risk:descriptive(nodes.map(v=>v.upperRisk))};});
 const utility=[...new Set(valid.flatMap(r=>(r.utility??[]).map(v=>v.agents)))].sort((a,b)=>a-b).map(agents=>{const a=valid.map(r=>r.utility?.find(v=>v.agents===agents)?.marginalGain).filter(finite);return {agents,...descriptive(a),positive:a.filter(v=>v>1e-12).length,negative:a.filter(v=>v< -1e-12).length,zero:a.filter(v=>Math.abs(v)<=1e-12).length};});
 const frontFrequency=frequencies(valid.flatMap(r=>[...new Set((r.front??[]).map(v=>v.id).filter(v=>v!=null))]));
 return {schema:OPT_VIEW_SCHEMA,planned,completed:valid.length,complete:valid.length===planned&&records.length===planned,admitted:chosen.length,testEvaluated:chosen.filter(r=>r.testBounds?.status!=null).length,testConfirmed:chosen.filter(r=>r.testBounds?.status==="feasible").length,effectAvailable:effects.filter(r=>finite(r.mean)).length,positiveGain:effects.filter(r=>finite(r.mean)&&r.mean>0).length,confirmedGain:effects.filter(r=>finite(r.lo)&&r.lo>0).length,designs:frequencies(designs.map(r=>r.id)),methods:frequencies(designs.map(r=>r.method)),agents:frequencies(designs.map(r=>r.agents)),groups:frequencies(designs.map(r=>r.groups)),staff:frequencies(designs.map(r=>r.staff)),designAgreement:agreement(designs.map(r=>r.id)),methodAgreement:agreement(designs.map(r=>r.method)),frontFrequency,distributions:Object.fromEntries(Object.entries(byMetric).map(([k,v])=>[k,descriptive(v)])),effects,profiles,utility,scope:"descriptive_selected_repetitions_only",operationalApproval:false};
}
export function comparisonRows(baseline,selected){
 return [["loss","Потери","risk"],["coverage","Автоматизация","rate"],["fn","Условная FN","rate"],["fp","Условная FP","rate"]].map(([key,label,unit])=>{const a=num(baseline?.[key]),b=num(selected?.[key]);return {key,label,unit,baseline:a,selected:b,delta:a!==null&&b!==null?b-a:null};});
}
export function p2Margins(c,r){
 const specs=[["risk","Потери","upperRisk",c.riskLimit,"max"],["coverage","Автоматизация","tight",r?.requiredCoverage??c.requiredCoverage,"min"],["FN","Условная FN","fnUpper",c.optFNMax,"max"],["FP","Условная FP","fpUpper",c.optFPMax,"max"],["cost","Проектные затраты","cost",c.optCostMax,"max"]];
 if(c.optP2Queue)specs.push(["queue_wait","Превышение ожидания","queueWait",c.optP2WaitMax,"max"]);
 return specs.map(([key,label,metric,limit,direction])=>{const value=num(r?.[metric]),margin=value!==null&&finite(limit)?(direction==="max"?limit-value:value-limit):null;return {key,label,metric,limit:num(limit),value,margin,status:margin===null?"missing":margin< -1e-12?"not_certified":"feasible"};});
}
// Best in each DISPLAY cell only; never updates the original selected rule.
// N × B (not N × uniform n); heterogeneous partitions retain physical identities.
export function architectureCells(rows,minN,maxN,{coverage=0,budget=Infinity,method=null,staff=null}={}){
 const by=new Map();for(const r of rows){const d=designPassport(r);if(!d?.groups||!Number.isInteger(d.agents)||method!==null&&r.method!==method||staff!==null&&r.staff!==staff)continue;const key=d.agents+":"+d.groups;if(!by.has(key))by.set(key,[]);by.get(key).push(r);}
 const out=[];
 for(let n=minN;n<=maxN;n++)for(let b=1;b<=n;b++){
  const a=by.get(n+":"+b)??[],pool=a.filter(r=>r.status==="feasible"&&r.method!==10&&finite(r.upperRisk)&&finite(r.tight)&&finite(r.cost)&&r.tight>=coverage&&r.cost<=budget).sort((x,y)=>x.upperRisk-y.upperRisk||x.cost-y.cost||String(x.id).localeCompare(String(y.id))),best=pool[0];
  const status=!a.length?"missing":best?"feasible":a.some(r=>r.status==="not_evaluated"||r.status==="incomplete")?"incomplete":"not_certified";
  out.push({N:n,B:b,status,count:a.length,admitted:pool.length,id:best?.id??null,method:best?.method??null,upperRisk:num(best?.upperRisk),tight:num(best?.tight),cost:num(best?.cost),robustRadius:num(best?.robustRadius)});
 }return out;
}
export function costParts(c,r){
 const p=designPassport(r);if(!p||!finite(p.cost)||!finite(p.agents)||!finite(p.groups)||!finite(c.agentCost)||!finite(c.groupCost))return [];
 const parts=[{label:"Агенты",value:p.agents*c.agentCost},{label:"Группы",value:p.groups*c.groupCost}];
 if(c.optP2Queue){if(!finite(p.staff)||!finite(c.optP2StaffCost))return [];parts.push({label:"Операторы",value:p.staff*c.optP2StaffCost});}
 return Math.abs(parts.reduce((s,v)=>s+v.value,0)-p.cost)<=1e-8*Math.max(1,p.cost)?parts:[];
}

// Structure records use local numerical candidate IDs. Use physical partitions
// to compare configurations across repeats, never local index equality.
export function structureSeries(records,planned){
 const adapt=r=>{
  const best=r?.optimization?.bestId,selected=best==null?null:(r.candidates??[]).find(v=>v.id===best),normalize=v=>({...v,id:v.partition,method:v.method??6});
  return {unit:r.unit,selected:selected?.partition?normalize(selected):null,test:r.summary?.find(v=>v.selected)??null,gain:r.gain,front:(r.candidates??[]).filter(v=>v.status==="feasible"&&v.pareto===true&&typeof v.partition==="string").map(normalize)};
 };
 return seriesAnalytics(records.map(r=>r?.unit?adapt(r):{unit:null}),planned);
}
// Static grid/heterogeneous selection is over repeated calibration estimates,
// not a separate selection on each repeat. Show distribution of one fixed
// design+method, without calculating selection frequencies.
export function fixedCandidateSeries(records,planned,id){
 const matching=records.filter(r=>{
  const u=r?.unit;if(!u)return false;
  const key=u.spec?"H"+u.spec.id:"G"+u.B+":"+u.n;
  return String(id??"").startsWith(key+":");
 });
 const method=Number(String(id??"").split(":").at(-1)),valid=uniqueRepeats(matching,planned),policies=valid.map(r=>(r.policies??[r]).filter(v=>v.method===method)).filter(a=>a.length===1).map(a=>a[0]);
 const keys=["upperRisk","tight","fnUpper","fpUpper","cost","robustRadius","testLoss","testCoverage","testFN","testFP"];
 return {planned,completed:policies.length,complete:policies.length===planned&&matching.length===planned,admitted:policies.filter(v=>v.status==="feasible").length,testEvaluated:policies.filter(v=>v.testStatus!=null).length,testConfirmed:policies.filter(v=>v.testStatus==="feasible").length,distributions:Object.fromEntries(keys.map(k=>[k,descriptive(policies.map(v=>v[k]))])),scope:"fixed_design_method_calibration_repetitions"};
}

export function designComparisonRows(baseline,selected){
 const a=designPassport(baseline),b=designPassport(selected);
 return [["agents","Физические агенты","count"],["groups","Информационные группы","count"],["method","Метод","method"],["staff","Операторы","count"],["upperRisk","Верхняя граница потерь","risk"],["tight","Нижняя автоматизация","rate"],["fnUpper","Верхняя FN","rate"],["fpUpper","Верхняя FP","rate"],["cost","Проектные затраты","cost"],["robustRadius","Достаточный TV","rate"]].map(([key,label,unit])=>{const baseline=num(a?.[key]),selected=num(b?.[key]);return {key,label,unit,baseline,selected,delta:unit!=="method"&&baseline!==null&&selected!==null?selected-baseline:null};});
}

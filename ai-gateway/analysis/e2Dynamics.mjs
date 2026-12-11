import {GatewayError} from "../core/gateway.mjs";
import {canonicalJSON} from "./canonical.mjs";

const scopes={
 dynamicsOutcomes:{title:"Ключевые результаты",metrics:["loss","coverage","miss","false","fn","fp","delay","upperRisk"]},
 dynamicsPolicies:{title:"Сравнение политик",metrics:["loss","stressLoss","coverage","gain","delay","upperRisk"]},
};
const primary=new Set([...scopes.dynamicsOutcomes.metrics,...scopes.dynamicsPolicies.metrics,"violation","detectionRate","falseAlarm"]);

export function summarizeDynamics(facts,section){
 const settings=section&&Object.hasOwn(scopes,section.id)?scopes[section.id]:null;
 if(section&&(!settings||Object.keys(section).some(k=>!["id","shift"].includes(k))||
    Object.hasOwn(section,"shift")&&section.shift!==null&&!Number.isFinite(section.shift)))throw new GatewayError("BAD_ANALYSIS_SECTION");
 const cells=new Map();
 for(const fact of facts){
  if(!(settings?settings.metrics.includes(fact.metric):primary.has(fact.metric)))continue;
  const {rep,...coordinates}=fact.scope.coordinates??{};
  if(section&&Object.hasOwn(section,"shift")&&coordinates.shift!==undefined&&coordinates.shift!==section.shift)continue;
  const {row,runs,...cell}=fact.scope;
  const scope={...cell,coordinates};
  const key=canonicalJSON([scope,fact.metric,fact.unit]);
  if(!cells.has(key))cells.set(key,{scope,field:fact,values:[]});
  cells.get(key).values.push(fact.value);
 }
 if(!cells.size)throw new GatewayError("ANALYSIS_SECTION_EMPTY");
 const combined=[...cells.values()].map(({scope,field,values})=>{
  const n=values.filter(Number.isFinite);
  const value=n.length?n.reduce((sum,x)=>sum+x,0)/n.length:null;
  return {...field,scope:{...scope,runs:n.length},value,kind:value===null?"undefined":"estimate",
   sources:["/tables/rows"],denominator:"defined values from matched policy and scenario table rows",
   assumptions:[...field.assumptions,"Descriptive mean of matching reported values. No additional inference about significance."]};
 });
 return {facts:combined,sectionTitle:settings?.title};
}

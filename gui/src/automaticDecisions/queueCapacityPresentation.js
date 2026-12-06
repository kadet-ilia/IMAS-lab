import {CAPACITY_CANDIDATES,CAPACITY_PROTOCOL} from "./queueCapacityP2.js";
const F=Number.isFinite,allowed=v=>["empirical_pass","simulation_bound"].includes(v.status);
const staffCount={A:1,AB:2,"ABR-reserve":3,"ABR-permanent":3};
const permanent={A:1,AB:2,"ABR-reserve":2,"ABR-permanent":3};
export function capacityDomainGrid(p,phase="confirm"){
 return CAPACITY_PROTOCOL.loads.flatMap(load=>CAPACITY_PROTOCOL.deadlines.map(sla=>{
  const rows=(p.domains??[]).filter(v=>v.phase===phase&&v.load===load&&v.sla===sla),complete=rows.length===CAPACITY_CANDIDATES.length&&new Set(rows.map(v=>v.policy)).size===CAPACITY_CANDIDATES.length&&rows.every(v=>v.complete===true)&&rows.every(v=>Object.hasOwn(staffCount,v.roster));
  const eligible=rows.filter(allowed),certified=rows.filter(v=>v.status==="simulation_bound"),unknown=rows.filter(v=>["incomplete","unresolved"].includes(v.status));
  const min=(a,key)=>a.length&&a.every(v=>F(key[v.roster]))?Math.min(...a.map(v=>key[v.roster])):null;
  const d=p.decisions?.find(v=>v.load===load&&v.sla===sla);
  return {load,lambda:load*CAPACITY_PROTOCOL.referenceCapacity,sla,complete,eligible:eligible.length,certified:certified.length,unknown:unknown.length,minimumConfigured:complete&&eligible.length?min(eligible,staffCount):null,minimumPermanent:complete&&eligible.length?min(eligible,permanent):null,minimumCertified:complete&&certified.length?min(certified,staffCount):null,selected:d?.selected??null,selectionStatus:d?.confirmation?.status??null};
 }));
}
export function capacityEnvelope(p,phase="confirm"){
 const grid=capacityDomainGrid(p,phase);
 return CAPACITY_PROTOCOL.deadlines.map(sla=>{const cells=grid.filter(v=>v.sla===sla),observed=cells.filter(v=>v.complete&&v.eligible>0),strict=cells.filter(v=>v.complete&&v.certified>0);
 return {sla,largestTestedAdmissible:observed.length?Math.max(...observed.map(v=>v.lambda)):null,largestTestedCertified:strict.length?Math.max(...strict.map(v=>v.lambda)):null,scope:"tested_grid_only_not_capacity_limit"};});
}
export function capacitySelection(p,load,sla){
 const d=p.decisions?.find(v=>v.load===load&&v.sla===sla);
 if(!d)return null;const a=d.confirmation?.worst,b=d.baseline?.worst;
 return {...d,lossReduction:F(a?.lossIncludingDrain)&&F(b?.lossIncludingDrain)&&b.lossIncludingDrain>0?1-a.lossIncludingDrain/b.lossIncludingDrain:null,scope:"difference_of_worst_means_not_paired_effect"};
}

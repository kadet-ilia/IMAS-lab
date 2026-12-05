import {BASE} from "./extendedModel.js";
import {P2_DEFAULTS,p2Plan,evaluateP2,summarizeP2} from "./sensitivityP2.js";
import {rankAgreement,compareDomains,challengePoints,RESEARCH_SCHEMA} from "./sensitivityResearch.js";
const factors=[{id:"prior",min:.1,max:.6,levels:3},{id:"drop",min:.1,max:.7,levels:3},{id:"c",min:.5,max:2,levels:3}];
const json=JSON.stringify;
export function campaignPlan(pilot=false){
 const base={...BASE,...P2_DEFAULTS,groups:[2,2,2],m:80,p2N:pilot?32:64,p2R:pilot?2:4,p2Bootstrap:pilot?199:499,p2CI:.05,requiredCoverage:.5,riskLimit:1.25,safeFN:.05,safeFP:.05,p2Factors:json(factors)};
 const triangular=json(factors.map(f=>({...f,law:f.id==="prior"?"triangular":"uniform"}))),loguniform=json(factors.map(f=>({...f,law:f.id==="c"?"loguniform":"uniform"})));
 const specs=[{id:"law-triangular",experiment:"globalP2",p2Alternative:triangular},{id:"law-loguniform",experiment:"globalP2",p2Alternative:loguniform},{id:"fgm-positive",experiment:"dependentP2",p2Kappa:.8,p2Alternative:""},{id:"fgm-negative",experiment:"dependentP2",p2Kappa:-.8,p2Alternative:""},{id:"domain",experiment:"factorialP2",p2Alternative:""}];
 return {schema:RESEARCH_SCHEMA,primary:{method:6,metric:"loss",alpha:.05},pilot,discoverySeed:202612061,confirmationSeed:202612067,challengeSeed:202612073,challengeN:8,settings:specs.map(({id,...s})=>({id,config:{...base,...s}})),scope:"Synthetic same-design replication; exploratory across families; no field or universal rank guarantee"};
}
function globalAgreement(a,b){
 const ra=a.summary.p2.research.ranks,rb=b.summary.p2.research.ranks;
 return ra.filter(r=>r.method===6&&r.metric==="loss").map(r=>{const q=rb.find(x=>x.method===r.method&&x.metric===r.metric&&x.profile===r.profile),k=a.config.experiment==="dependentP2"?"shapley":"total",values=(x,p)=>r.factors.map(f=>x.summary.rows.find(v=>v.method===6&&v.metric==="loss"&&v.profile===p&&v.factor===f)?.[k]??null);
  return {profile:r.profile,discoveryLeader:r.leader,confirmationLeader:q?.leader??null,status:r.leader&&q?.leader===r.leader?"same_separated_leader":r.leader&&q?.leader?"different_separated_leaders":"not_established",agreement:rankAgreement(values(a,r.profile),values(b,r.profile))};
 });
}
export function runCampaign(frozen,progress=()=>{}){
 const runs=[],execute=(config,plan=p2Plan(config))=>{const records=plan.map(u=>evaluateP2(config,u));return {config,records,summary:summarizeP2(config,records)};};
 for(const spec of frozen.settings){
  const discovery=execute({...spec.config,seed:frozen.discoverySeed});
  const selection=spec.id==="domain"?challengePoints(discovery.summary.p2.research.domain,frozen.primary.method,frozen.challengeN):null;
  const confirmation=execute({...spec.config,seed:frozen.confirmationSeed});
  if(!discovery.summary.p2.complete||!confirmation.summary.p2.complete)throw Error("Incomplete campaign "+spec.id);
  if(spec.id==="domain"){
   const a=discovery.summary.p2.research.domain,b=confirmation.summary.p2.research.domain;
   const config={...spec.config,seed:frozen.challengeSeed},full=p2Plan(config),key=u=>json([u.scenario??null,u.m??null,u.profile??null,u.i??null]),selected=full.filter(u=>selection.some(s=>s.key===key(u))),records=selected.map(u=>evaluateP2(config,u)),summary=summarizeP2(config,records);
   runs.push({id:spec.id,discovery,confirmation,agreement:compareDomains(a,b),challenge:{selection,config,records,summary,scope:"targeted boundary diagnostics, not iid probability"}});
  }else runs.push({id:spec.id,discovery,confirmation,agreement:globalAgreement(discovery,confirmation)});
  progress(spec.id);
 }
 return {schema:RESEARCH_SCHEMA,frozen,runs,scientificAcceptance:false,operationalApproval:false};
}

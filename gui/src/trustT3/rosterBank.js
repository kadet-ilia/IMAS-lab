// Research-only parallel roster bank. All constituent policies advance on
// the same stream, including inactive candidates. No certificate transfer,
// resets, or extra risk budget when selection changes. No operational PKI.
import {configT3} from "./core.js";
import {createT3Policy} from "./policy.js";
import {localRosterT3} from "./localRoster.js";
export const T3_BANK_VERSION="t3-roster-bank-0.14.0";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
export function createResearchRosterBankT3({agents,rosters,model={},policy={},verifyEvidence,verifyContext}={}){
 ok(Array.isArray(agents)&&agents.length>=3&&Array.from(agents).every(id)&&new Set(agents).size===agents.length,"invalid agents");
 ok(Array.isArray(rosters)&&rosters.length>=1&&rosters.length<=8&&Array.from(rosters).every(r=>r&&id(r.id))&&new Set(rosters.map(r=>r.id)).size===rosters.length,"invalid roster library");
 ok(policy.qualificationMode==="sequential"&&policy.detectorMode==="contextual"&&policy.contextStatistic==="sparseMean"&&policy.contextObserverRoster===undefined&&policy.contextAdaptiveRoster===undefined,"bank requires sparse sequential context policy");
 ok(typeof verifyEvidence==="function"&&typeof verifyContext==="function","trusted verifiers required");
 const a=Object.freeze([...agents]),f=policy.badBound;
 const total=configT3({...model,agents:a.length,contexts:1,detectors:1}),risk=total.systemRisk/rosters.length;
 const design=Object.freeze(rosters.map(r=>Object.freeze({id:r.id,groups:r.groups,roster:localRosterT3(a,r.roster,{groups:r.groups,badBound:f}),risk})));
 const members=design.map(r=>createT3Policy({agents:a,contexts:["decision"],model:{...total,systemRisk:risk},policy:{...policy,contextExpectedGroups:r.groups,contextObserverRoster:r.roster},verifyEvidence:(e,proof)=>{const v=verifyEvidence(e,proof);return v?.verified===true&&v.group===e.observer?{verified:true,group:v.group}:null;},verifyRecovery:()=>false,verifyContext}));
 const passport=Object.freeze({version:T3_BANK_VERSION,totalRisk:total.systemRisk,allocation:"equal; union bound over fixed library; no independence assumed",selection:"highest delivered fraction among eligible, then lower bound, then library order; next-tick use only",quarantine:"any constituent latch vetoes all",members:Object.freeze(design.map((r,i)=>Object.freeze({...r,qualification:members[i].qualificationConfig,profiles:members[i].contextConfig.profiles}))),operationalAuthorization:false});
 let tick=0,busy=false,poisoned=false,previous=a.map(()=>null);
 function advance(events=[],authorizations=[],contextRecords=[]){
  ok(!busy&&!poisoned&&tick<total.horizon,"bank unavailable or reentrant");
  ok(Array.isArray(authorizations)&&authorizations.length===0,"bank recovery not implemented");
  busy=true;
  try{
   const frames=members.map(p=>p.advance(events,[],contextRecords)),selected=Object.fromEntries(design.map(r=>[r.id,0]));
   let switches=0;
   const results=a.map((target,i)=>{
    const rows=frames.map((fr,k)=>({id:design[k].id,row:fr.results[i]}));
    const veto=rows.some(x=>x.row.status==="QUARANTINED");
    const eligible=veto?[]:rows.filter(x=>x.row.eligible===true);
    eligible.sort((x,y)=>y.row.availability.deliveryFraction-x.row.availability.deliveryFraction||y.row.admissionLower-x.row.admissionLower);
    const chosen=eligible[0]??null,selectedId=chosen?.id??null;
    if(selectedId!==previous[i])switches++;
    if(chosen)selected[selectedId]++;
    const base=chosen?.row??rows[0].row;
    return {...base,target,eligible:chosen!==null,status:veto?"QUARANTINED":chosen?"ADMITTED":"PROBATION",reason:veto?"bank_quarantine_veto":chosen?"bank_qualified":"bank_no_qualified_roster",admissionLower:chosen?base.admissionLower:0,score:chosen?base.score:null,authorizationGuarantee:"research_only",bank:{selected:selectedId,veto,alternatives:rows.map(x=>({id:x.id,eligible:x.row.eligible,status:x.row.status,lower:x.row.admissionLower,delivery:x.row.availability.deliveryFraction,episode:x.row.qualificationEpisode}))}};
   });
   previous=results.map(x=>x.bank.selected);tick++;
   // Counts are per constituent, not unique messages. Never sum them as network traffic.
   return {tick,results,rejected:frames[0].rejected,bankDiagnostics:{selected,switches,vetoed:results.filter(x=>x.bank.veto).length,unqualified:results.filter(x=>!x.eligible&&!x.bank.veto).length},contextDiagnostics:frames[0].contextDiagnostics};
  }catch(e){poisoned=true;throw e;}finally{busy=false;}
 }
 return Object.freeze({advance,get tick(){return tick;},get poisoned(){return poisoned;},model:total,policy:Object.freeze({...members[0].policy}),qualification:members[0].qualificationConfig,contextConfig:members[0].contextConfig,passport,researchArm:"roster_bank"});
}

// Simulation adapter: consumes delivered scalar observations, not truth labels.
// No claim of cryptographic verification or independent evidence components.
import {createT3Policy,createResearchT3Policy} from "./policy.js";
import {createResearchRosterBankT3} from "./rosterBank.js";
import {advisoryTrimT3} from "./advisory.js";
import {aggregateM5} from "./aggregation.js";
export const T3_INTEGRATION_VERSION="t3-e1-0.13.0";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
export function createT3SimulationController(options){return makeController(options,null);}
// Research-only variants intentionally disable individual protections.
export function createT3ResearchController(options,arm){ok(typeof arm==="string","explicit research arm required");return makeController(options,arm);}
function makeController({n,horizon,badBound,groupBadBound=badBound,model={},policy={},aggregation={},rosterBank=null,advisory=false},arm){
  ok(Number.isSafeInteger(n)&&n>=3&&n<=160&&Number.isSafeInteger(horizon)&&horizon>0,"invalid simulation size");
  ok(Number.isSafeInteger(badBound)&&badBound>=0&&badBound<n/2&&Number.isSafeInteger(groupBadBound)&&groupBadBound>=0,"explicit design fault bounds required");
  ok(typeof advisory==="boolean"&&(!advisory||arm===null),"advisory is a separate baseline research diagnostic");
  const agents=Array.from({length:n},(_,i)=>"a"+i);
  const make=arm===null?createT3Policy:options=>createResearchT3Policy(options,arm);
  ok(rosterBank===null||arm===null&&policy.contextAdaptiveRoster===undefined,"bank and ablation cannot be combined");
  const options={agents,contexts:["decision"],model:{...model,horizon},
    policy:{qualificationMode:"scheduled",...policy,badBound:groupBadBound,contextTargetBadBound:policy.contextTargetBadBound??badBound,maxEventsPerTick:n*(n-1)},
    verifyEvidence:e=>({verified:true,group:e.observer}),verifyRecovery:()=>false,
    verifyContext:(e,proof)=>proof==="synthetic-pre-observation-context"};
  const p=rosterBank===null?make(options):createResearchRosterBankT3({...options,rosters:rosterBank});
  let previous=agents.map(target=>({target,status:"PROBATION",eligible:false,score:null,admissionLower:0}));
  function advance({values,available,evidence,contextProfile=null}){
    ok(p.tick<horizon,"horizon exhausted");
    ok(Array.isArray(values)&&values.length===n&&Array.isArray(available)&&available.length===n&&available.every(x=>typeof x==="boolean"),"invalid proposals");
    ok(Array.isArray(evidence)&&evidence.length===n&&evidence.every(r=>Array.isArray(r)&&r.length===n),"invalid evidence matrix");
    const tick=p.tick+1;
    const rows=agents.map((id,i)=>({id,value:values[i],eligible:available[i]&&Number.isFinite(values[i])&&previous[i].eligible,
      lower:previous[i].admissionLower,authority:1}));
    const full=aggregateM5(rows,{...aggregation,badBound,k:badBound,requireFullTrim:true});
    const partial=aggregateM5(rows,{...aggregation,badBound,k:aggregation.partialK??Math.min(2,badBound),requireFullTrim:false});
    const fallback=advisory&&!full.available?advisoryTrimT3(agents.map((id,i)=>({id,value:values[i],available:available[i]&&Number.isFinite(values[i])&&!["QUARANTINED","RECOVERY"].includes(previous[i].status)})),{badBound,min:aggregation.min??-2,max:aggregation.max??2}):null;
    const admitted=rows.map(r=>r.eligible),scores=previous.map(r=>r.score??.5);
    const events=[];
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      if(i===j||!Number.isFinite(evidence[i][j]))continue;
      ok(unit(evidence[i][j]),"evidence outside unit interval");
      events.push({eventId:tick+":"+i+":"+j,tick,observer:agents[i],target:agents[j],context:"decision",q:evidence[i][j],weight:1});
    }
    const result=p.advance(events,[],contextProfile===null?[]:[{tick,context:"decision",profile:contextProfile,proof:"synthetic-pre-observation-context"}]);
    previous=result.results;
    return {tick,admitted,scores,full,partial,...(advisory?{advisory:fallback}:{}),post:previous.map(r=>({...r,detector:{...r.detector}})),rejected:result.rejected,...(result.contextDiagnostics?{contextDiagnostics:result.contextDiagnostics}: {}),...(result.bankDiagnostics?{bankDiagnostics:result.bankDiagnostics}: {})};
  }
  return Object.freeze({advance,get tick(){return p.tick;},model:p.model,policy:p.policy,qualification:p.qualificationConfig??p.qualification,researchArm:p.researchArm,contextConfig:p.contextConfig??null,bankPassport:p.passport??null,adaptivePassport:p.adaptivePassport??null});
}

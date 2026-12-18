import {runFinalStudyT3,T3_FINAL_CASES} from "./t3-final-study.mjs";
import {pathToFileURL} from "node:url";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const same=(a,b)=>Math.abs(a-b)<1e-10;
export const T3_FINAL_GATE=Object.freeze({minRuns:60,minRecovery:.5,minDetection:.95,maxFalseQuarantine:.05,maxWrongIncrease:.01,alpha:.05});
export function auditFinalStudyT3(study,{gate=T3_FINAL_GATE}={}){
 const {rows,cases,arms,runs,runOffset,n,horizon}=study;
 ok(study.version==="t3-final-study-0.16.0"&&study.advisory===true&&Array.isArray(rows)&&Array.isArray(cases)&&cases.length>0&&new Set(cases).size===cases.length&&cases.every(c=>T3_FINAL_CASES.includes(c))&&JSON.stringify(arms)===JSON.stringify(["global","variable-guard"])&&Number.isSafeInteger(runs)&&runs>0&&Number.isSafeInteger(runOffset)&&runOffset>=0&&[21,50,100,160].includes(n)&&[160,240].includes(horizon)&&rows.length===cases.length*2*runs,"incomplete final study");
 ok(Number.isSafeInteger(gate.minRuns)&&gate.minRuns>=2&&[gate.minRecovery,gate.minDetection,gate.maxFalseQuarantine,gate.maxWrongIncrease,gate.alpha].every(unit)&&gate.alpha>0&&gate.alpha<1,"invalid gate");
 const data=new Map(),topology=new Map(),f=Math.floor(n*.2);
 for(const r of rows){
  ok(cases.includes(r.scenario)&&arms.includes(r.arm)&&Number.isSafeInteger(r.run)&&r.run>=runOffset&&r.run<runOffset+runs&&Array.isArray(r.trace)&&r.trace.length===horizon,"invalid run");
  const key=JSON.stringify([r.scenario,r.run,r.arm]),pair=JSON.stringify([r.scenario,r.run]);ok(!data.has(key),"duplicate run");
  const p=r.passport;ok(p?.seed===study.seed&&p.runIndex===r.run&&p.faultBound===f&&p.groupFaultBound===f&&p.actualFaultCountOffline===f&&p.qualification.risk===.025&&p.advisory?.operationalAuthorization===false,"invalid risk or provenance passport");
  if(r.arm==="variable-guard")ok(p.adaptiveRoster?.version==="t3-adaptive-roster-0.16.0"&&p.adaptiveRoster.totalRisk===.05&&p.adaptiveRoster.restartDeliveryFloor===.7&&p.adaptiveRoster.operationalAuthorization===false,"invalid candidate passport");
  const stamp=JSON.stringify([p.freshTopology,r.trace.map(t=>t.sharedOutage)]);
  if(topology.has(pair))ok(topology.get(pair)===stamp,"unpaired topology or loss stress");else topology.set(pair,stamp);
  let accepted=0,correct=0,advised=0,adviceCorrect=0,recovery=0,priorH=0,priorB=0,beforeAttack=0;
  for(let i=0;i<horizon;i++){
   const t=r.trace[i];ok(t.tick===i+1&&typeof t.accepted==="boolean"&&typeof t.correct==="boolean"&&(!t.correct||t.accepted)&&typeof t.sharedOutage==="boolean"&&Number.isSafeInteger(t.honestQ)&&t.honestQ>=priorH&&t.honestQ<=n-f&&Number.isSafeInteger(t.badQ)&&t.badQ>=priorB&&t.badQ<=f,"invalid trace");
   priorH=t.honestQ;priorB=t.badQ;if(t.tick===50)beforeAttack=t.badQ;
   accepted+=Number(t.accepted);correct+=Number(t.correct);if(i>=120)recovery+=Number(t.accepted);
   if(t.advisory!==null){const a=t.advisory;ok(!t.accepted&&a&&Number.isFinite(a.value)&&Array.isArray(a.interval)&&a.interval.length===2&&a.interval.every(Number.isFinite)&&a.interval[0]<=a.interval[1]&&a.value>=a.interval[0]-1e-12&&a.value<=a.interval[1]+1e-12&&typeof a.correct==="boolean"&&a.operationalAuthorization===false,"invalid advisory");advised++;adviceCorrect+=Number(a.correct);}
  }
  const m=r.metrics,as=r.advisorySummary;ok(same(m.decision_coverage,accepted/horizon)&&same(m.probability_correct,correct/horizon)&&same(m.detection_rate,(priorB-beforeAttack)/f)&&m.false_honest_count===priorH&&as.offered===advised&&as.correctOffline===adviceCorrect&&as.unavailable===horizon-accepted-advised&&as.operationalAuthorization===false,"trace metric mismatch");
  ok(Array.isArray(r.phases)&&r.phases.length===3&&r.phases.every((x,j)=>{const [from,to]=[[1,40],[41,120],[121,horizon]][j],t=r.trace.slice(from-1,to);return x.from===from&&x.to===to&&same(x.coverage,t.filter(t=>t.accepted).length/t.length)&&same(x.correct,t.filter(t=>t.correct).length/t.length);}),"phase mismatch");
  data.set(key,{coverage:accepted/horizon,correct:correct/horizon,wrong:(accepted-correct)/horizon,recovery:recovery/(horizon-120),detection:m.detection_rate,falseQ:Number(priorH>0),advisory:advised/horizon,adviceCorrect:adviceCorrect/horizon,unserved:(horizon-accepted-advised)/horizon});
 }
 const delta=gate.alpha/(4*cases.length),rad=Math.sqrt(Math.log(1/delta)/(2*runs));
 const summaries=[],decisions=[];
 for(const scenario of cases){
  const vectors=arms.map(arm=>Array.from({length:runs},(_,j)=>data.get(JSON.stringify([scenario,runOffset+j,arm]))));
  ok(vectors.flat().every(Boolean),"missing paired run");
  const stat=v=>Object.fromEntries(Object.keys(v[0]).map(k=>[k,mean(v.map(x=>x[k]))]));
  const [g,a]=vectors.map(stat);for(let i=0;i<2;i++){const s=i?a:g;summaries.push({scenario,arm:arms[i],...s,lossBeta01:s.wrong+.1*(1-s.coverage),advisoryAccuracy:s.advisory?s.adviceCorrect/s.advisory:null});}
  const wrongDifference=mean(vectors[1].map((x,i)=>x.wrong-vectors[0][i].wrong)),coverageDifference=a.coverage-g.coverage;
  const recoveryLower=Math.max(0,a.recovery-rad),detectionLower=Math.max(0,a.detection-rad),wrongDifferenceUpper=Math.min(1,wrongDifference+2*rad);
  const falseUpper=a.falseQ===0?1-Math.exp(Math.log(delta)/runs):Math.min(1,a.falseQ+rad);
  const empirical=a.recovery>=gate.minRecovery&&a.detection>=gate.minDetection&&a.falseQ<=gate.maxFalseQuarantine&&wrongDifference<=gate.maxWrongIncrease;
  const certified=runs>=gate.minRuns&&recoveryLower>=gate.minRecovery&&detectionLower>=gate.minDetection&&falseUpper<=gate.maxFalseQuarantine&&wrongDifferenceUpper<=gate.maxWrongIncrease;
  decisions.push({scenario,runs,wrongDifference,coverageDifference,recoveryLower,detectionLower,falseUpper,wrongDifferenceUpper,empirical,certified,status:certified?"conditional_research_pass":empirical?"insufficient_statistical_evidence":"empirical_gate_failed"});
 }
 return {version:"t3-final-audit-0.16.0",gate:{...gate},delta,summary:summaries,decisions,scientificAcceptance:decisions.every(x=>x.certified),operationalAuthorization:false,scope:"run-level bounded simultaneous one-sided bounds, zero-event exact upper endpoint, no field certification"};
}
export function runFinalConfirmationT3({runs=30,seed=20270118,n=21,horizon=160,cases=T3_FINAL_CASES,runOffset=0}={}){
 const study=runFinalStudyT3({runs,seed,n,horizon,cases,runOffset,arms:["global","variable-guard"],advisory:true});
 return {...study,audit:auditFinalStudyT3(study)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFinalConfirmationT3({runs:Number(process.argv[2]??30),n:Number(process.argv[3]??21),seed:Number(process.argv[4]??20270118),horizon:Number(process.argv[5]??160)}),null,2));

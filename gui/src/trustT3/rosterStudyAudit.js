// Offline, descriptive audit of the full paired hybrid-roster archive.
// No automatic operational approval; never pool different network sizes or losses.
import {paretoDecisions,expectedLoss} from "./decisionMetrics.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const same=(a,b)=>Math.abs(a-b)<=1e-10;
export function auditHybridRosterT3(archive,{beta=.1}={}){
 const {runs,sizes,losses,horizon,arms,rows}=archive??{};
 ok(Number.isFinite(beta)&&beta>=0&&Number.isSafeInteger(runs)&&runs>0&&[100,160].includes(horizon),"invalid audit plan");
 ok(Array.isArray(sizes)&&sizes.length>0&&new Set(sizes).size===sizes.length&&sizes.every(n=>[21,50,100,160].includes(n))&&Array.isArray(losses)&&losses.length>0&&new Set(losses).size===losses.length&&losses.every(x=>[0,.1,.2].includes(x)),"invalid scenario plan");
 const ids=Array.isArray(arms)?arms.map(x=>x?.id):[];
 ok(ids.length>0&&new Set(ids).size===ids.length&&ids.every(x=>typeof x==="string"&&x.length>0)&&Array.isArray(rows)&&rows.length===runs*sizes.length*losses.length*ids.length,"incomplete paired archive");
 const cells=new Map(),seen=new Set();
 for(const r of rows){
  ok(sizes.includes(r.n)&&losses.includes(r.loss)&&ids.includes(r.arm)&&Number.isSafeInteger(r.run)&&r.run>=0&&r.run<runs,"off-plan row");
  const k=JSON.stringify([r.n,r.loss,r.arm,r.run]);ok(!seen.has(k),"duplicate row");seen.add(k);
  const a=arms.find(x=>x.id===r.arm),f=Math.floor(r.n*.2),expected=a.fraction===1?r.n-1:a.id==="local"?Math.floor(r.n/2)-1:Math.floor(r.n*a.fraction);
  ok(Number.isSafeInteger(expected)&&expected>2*f&&r.f===f&&r.rosterSize===expected&&r.missingPatience===a.patience,"roster or fault bound mismatch");
  const m=r.metrics,p=r.passport;
  ok(m?.method==="m5_full"&&m.run===r.run&&unit(m.decision_coverage)&&unit(m.probability_correct)&&m.probability_correct<=m.decision_coverage&&unit(m.detection_rate)&&Number.isSafeInteger(m.false_honest_count)&&m.false_honest_count>=0&&m.false_honest_count<=r.n-f,"invalid metrics");
  ok(p?.version==="t3-e1-0.13.0"&&p.seed===archive.seed&&p.runIndex===r.run&&p.faultBound===f&&p.groupFaultBound===f&&p.actualFaultCountOffline===f&&p.model?.horizon===horizon&&p.qualification?.missingRevocationPatience===a.patience&&p.contextDetector?.statistic==="sparseMean"&&p.contextDetector?.expectedGroups===expected,"passport mismatch");
  ok(a.fraction===1?!p.localRoster:p.localRoster?.size===expected&&p.localRoster?.mode===(a.id==="local"?"local":"hybrid"),"roster passport mismatch");
  const bounds=[[1,40],[41,horizon===100?70:100],[horizon===100?71:101,horizon]];
  ok(Array.isArray(r.phases)&&r.phases.length===3&&r.phases.every((x,i)=>x.from===bounds[i][0]&&x.to===bounds[i][1]&&unit(x.coverage)&&unit(x.correct)&&x.correct<=x.coverage),"invalid phases");
  for(const [key,field] of [["decision_coverage","coverage"],["probability_correct","correct"]])ok(same(m[key],r.phases.reduce((v,x)=>v+(x.to-x.from+1)*x[field],0)/horizon),"phase metric mismatch");
  const cell=JSON.stringify([r.n,r.loss,r.arm]);if(!cells.has(cell))cells.set(cell,[]);cells.get(cell).push(r);
 }
 const scenarios=[];
 for(const n of sizes)for(const loss of losses){
  const alternatives=ids.map(arm=>{
   const a=cells.get(JSON.stringify([n,loss,arm]));ok(a?.length===runs,"missing paired cell");
   const incorrect=mean(a.map(r=>r.metrics.decision_coverage-r.metrics.probability_correct)),abstain=mean(a.map(r=>1-r.metrics.decision_coverage));
   return {arm,runs,incorrect,abstain,loss:expectedLoss({incorrect,abstain},beta),detection:mean(a.map(r=>r.metrics.detection_rate)),falseQuarantineRunRate:mean(a.map(r=>Number(r.metrics.false_honest_count>0))),coverage:1-abstain};
  });
  // Frontier is on observed decision outcomes only, not a guarantee of security.
  scenarios.push({n,loss,alternatives,decisionPareto:paretoDecisions(alternatives).map(x=>x.arm)});
 }
 return {beta,rows:rows.length,scenarios,scope:"descriptive paired comparison by scenario; decision Pareto only; no confidence or operational approval",operationalAuthorization:false};
}

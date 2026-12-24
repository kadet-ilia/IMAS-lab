// Four predeclared strata; distinct configurations and independent sample streams.
// Synthetic truth is used only for generation and exact control.
import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {PRIOR_DEFAULTS,priorShiftStudy} from "../../gui/src/automaticDecisions/priorShift.js";
const ROOT=20261238,N=128,r=random(ROOT),sum=a=>a.reduce((z,v)=>z+v,0),rows=[],evidence=[];
for(let i=0;i<N;i++){
 const stratum=["pure_shift","bounded_drift","unbounded_drift","delayed_audit"][i%4];
 const groups=Array.from({length:3},()=>2+Math.floor(4*r())),u=[groups.map(()=>.03+.25*r()),groups.map(()=>.68+.29*r())],rho=groups.map(()=>.02+.72*r());
 const prior=.35+.55*r(),priorTarget=10**(-3+2.7*r()),drop=.05+.55*r(),m=3000+Math.floor(17000*r());
 const drift=stratum==="bounded_drift"||stratum==="unbounded_drift"?.02+.18*r():0,lag=stratum==="delayed_audit"?.05+.25*r():0;
 const c={...BASE,...SAFE_DEFAULTS,...PRIOR_DEFAULTS,groups,u,rho,prior,priorTarget,drop,m,seed:seedFor(ROOT,i),safeLevels:5,safeValidationN:5000,safeFN:.01,safeFP:.05,safeCoverage:.85,priorSourceN:5000,priorTargetN:20000,priorAuditN:i%8===0?0:2000,priorDrift:drift,priorDriftBound:stratum==="bounded_drift"?drift:0,priorAuditLag:lag,priorLagBound:stratum==="delayed_audit"?lag:0};
 const e=priorShiftStudy(c),[fixed,point,audit,bbse,combined,oracle,selected]=e.summary,range=e.ranges[2];
 const mismatch=selected.status==="certified_candidate_conditional"&&(selected.fn>selected.fnUpper+1e-9||selected.fp>selected.fpUpper+1e-9||selected.coverage<selected.coverageLower-1e-9||selected.loss>selected.lossUpper+1e-9||selected.violation>1e-9||selected.technicalViolation>1e-9);
 rows.push({i,stratum,sourcePrior:prior,targetPrior:priorTarget,groups,m,drop,auditN:c.priorAuditN,declaredTV:c.priorDriftBound,actualTV:Math.max(...e.actualTV),conditions:e.conditionsByDesign,calibrationIncluded:e.calibrationIncluded,combinedContains:range.contains,combinedWidth:range.width,auditWidth:e.ranges[1].width,bbseWidth:e.ranges[0].width,empty:range.range===null,pointWeak:e.pointEstimateWeak,selected:e.selected!==null,certified:selected.status==="certified_candidate_conditional",mismatch,fixedFN:fixed.fn,fixedFP:fixed.fp,fixedCoverage:fixed.coverage,fixedLoss:fixed.loss,fixedPosterior:fixed.posteriorMass,fixedViolation:fixed.violation,pointFN:point.fn,pointFP:point.fp,pointPosterior:point.posteriorMass,combinedFN:combined.fn,combinedFP:combined.fp,combinedCoverage:combined.coverage,combinedLoss:combined.loss,combinedPosterior:combined.posteriorMass,combinedViolation:combined.violation,selectedFN:selected.fn,selectedFP:selected.fp,selectedCoverage:selected.coverage,selectedLoss:selected.loss});
 evidence.push({i,stratum,config:c,...e});
}
const avg=(a,key)=>{const b=a.map(r=>r[key]).filter(Number.isFinite);return b.length?sum(b)/b.length:null;};
const keys=["combinedWidth","auditWidth","bbseWidth","fixedFN","fixedFP","fixedCoverage","fixedLoss","fixedPosterior","fixedViolation","pointFN","pointFP","pointPosterior","combinedFN","combinedFP","combinedCoverage","combinedLoss","combinedPosterior","combinedViolation","selectedFN","selectedFP","selectedCoverage","selectedLoss"];
const stats=a=>({n:a.length,conditions:a.filter(r=>r.conditions).length,calibrationIncluded:a.filter(r=>r.calibrationIncluded).length,contains:a.filter(r=>r.combinedContains).length,empty:a.filter(r=>r.empty).length,weak:a.filter(r=>r.pointWeak).length,selected:a.filter(r=>r.selected).length,certified:a.filter(r=>r.certified).length,mismatches:a.filter(r=>r.mismatch).length,combinedViolations:a.filter(r=>r.combinedViolation>1e-9).length,mean:Object.fromEntries(keys.map(k=>[k,avg(a,k)]))});
const report={schema:"e2-prior-pilot-v1",seed:ROOT,cases:N,all:stats(rows),inScope:stats(rows.filter(r=>r.conditions)),strata:Object.fromEntries([...new Set(rows.map(r=>r.stratum))].map(s=>[s,stats(rows.filter(r=>r.stratum===s))])),rows};
const out=process.argv[2]||"prior-pilot-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));
console.log(JSON.stringify({...report,rows:undefined},null,2));
// Do not suppress legitimate finite-sample failures; they remain recorded.

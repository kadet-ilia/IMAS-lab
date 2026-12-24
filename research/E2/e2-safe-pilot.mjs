// Pilot actually evaluated in the E2.36–37 implementation cycle.
// New independent seeds; fixed class-conditioned validation and exact synthetic test.
import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {SAFE_DEFAULTS,safeDecisionStudy} from "../../gui/src/automaticDecisions/safeDecision.js";
const ROOT=20261202,N=128,rnd=random(ROOT),sum=a=>a.reduce((z,x)=>z+x,0),rows=[],evidence=[];
for(let i=0;i<N;i++){
 const n=Array.from({length:3},()=>2+Math.floor(3*rnd())),u=[n.map(()=>.05+.2*rnd()),n.map(()=>.75+.2*rnd())],rho=n.map(()=>.05+.65*rnd());
 const c={...BASE,...SAFE_DEFAULTS,groups:n,u,rho,prior:.03+.57*rnd(),drop:.05+.55*rnd(),m:2000+Math.floor(18000*rnd()),seed:seedFor(ROOT,i+37),safeLevels:5,safeValidationN:5000,safeFN:.01,safeFP:.05,safeCoverage:.85,safeAction0:true,safeAction1:true,safeMinDelivered:i%4===0?Math.ceil(sum(n)*.7):1};
 const r=safeDecisionStudy(c),[m6,m7,m12,m13,m14]=r.summary,meets=a=>a.fn<=c.safeFN+1e-12&&a.fp<=c.safeFP+1e-12&&a.coverage>=c.safeCoverage-1e-12;
 rows.push({i,hard:i%4===0,groups:n,drop:c.drop,m:c.m,selected:r.selected!==null,errorOnly:r.errorOnly!==null,baseMeets:meets(m6),baseTech:m6.technicalViolation,baseFN:m6.fn,baseFP:m6.fp,baseCov:m6.coverage,baseLoss:m6.loss,techViolation:m12.technicalViolation,techCov:m12.coverage,errorCov:m13.coverage,errorLoss:m13.loss,errorFN:m13.fn,errorFP:m13.fp,errorFNUpper:m13.fnUpper,errorFPUpper:m13.fpUpper,m14Cov:m14.coverage,m14Loss:m14.loss,m14FN:m14.fn,m14FP:m14.fp,m14FNUpper:m14.fnUpper,m14FPUpper:m14.fpUpper,m14CovLower:m14.coverageLower,boundFailure:r.summary.filter(x=>x.status==="certified_candidate").some(x=>x.fn>x.fnUpper+1e-9||x.fp>x.fpUpper+1e-9||x.coverage<x.coverageLower-1e-9||x.loss>x.lossUpper+1e-9),m14Meets:r.selected!==null&&meets(m14),m14Violation:r.selected!==null?m14.violation:null});
 evidence.push({i,config:c,...r});
}
const avg=(a,key)=>{const b=a.map(r=>r[key]).filter(Number.isFinite);return b.length?sum(b)/b.length:null;};
const stats=a=>({n:a.length,selected:a.filter(r=>r.selected).length,errorOnly:a.filter(r=>r.errorOnly).length,baseMeets:a.filter(r=>r.baseMeets).length,baseTechViolations:a.filter(r=>r.baseTech>1e-12).length,boundFailures:a.filter(r=>r.boundFailure).length,m14Meets:a.filter(r=>r.m14Meets).length,technicalViolations:a.filter(r=>r.techViolation>1e-12).length,mean:Object.fromEntries(["baseFN","baseFP","baseCov","baseLoss","baseTech","techCov","errorCov","errorLoss","errorFN","errorFP","errorFNUpper","errorFPUpper","m14Cov","m14Loss","m14FN","m14FP","m14CovLower","m14Violation"].map(key=>[key,avg(a,key)]))});
const report={schema:"e2-safe-pilot-v1",rootSeed:ROOT,cases:N,all:stats(rows),strictTech:stats(rows.filter(r=>r.hard)),normalTech:stats(rows.filter(r=>!r.hard)),selectedPaired:stats(rows.filter(r=>r.selected)),rows};
const out=process.argv[2]||"safe-pilot-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));
console.log(JSON.stringify({...report,rows:undefined},null,2));
if(report.all.technicalViolations||report.all.boundFailures||report.all.m14Meets!==report.all.selected)throw Error("Pilot did not reproduce the implementation-cycle control results");

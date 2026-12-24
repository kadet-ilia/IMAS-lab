import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {SOURCE_DEFAULTS} from "../../gui/src/automaticDecisions/robustSources.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {EVENT_DEFAULTS,eventCertificateStudy} from "../../gui/src/automaticDecisions/eventCertificates.js";
const ROOT=20261242,N=128,r=random(ROOT),rows=[],evidence=[],sum=a=>a.reduce((s,v)=>s+v,0);
for(let i=0;i<N;i++){
 const stratum=["bounded","one_invalid","two_invalid","over_budget"][i%4];
 const groups=Array.from({length:3},()=>2+Math.floor(2*r())),u=[groups.map(()=>.01+.14*r()),groups.map(()=>.85+.14*r())],rho=groups.map(()=>.01+.29*r());
 const sourceCount=stratum==="bounded"||stratum==="one_invalid"?3:5,sourceBadBudget=stratum==="bounded"?0:stratum==="two_invalid"?2:1,sourceBadActual=stratum==="bounded"?0:stratum==="one_invalid"?1:stratum==="two_invalid"?2:3;
 const c={...BASE,...SOURCE_DEFAULTS,...SAFE_DEFAULTS,...EVENT_DEFAULTS,groups,u,rho,prior:.05+.6*r(),drop:.05+.25*r(),m:5000+Math.floor(25000*r()),seed:seedFor(ROOT,i),reps:1,sourceCount,sourceBadBudget,sourceBadActual,sourceLabelBound:.005+.035*r(),sourceHuberBound:.005+.025*r(),sourceSeverity:.5+.5*r(),safeLevels:5,safeValidationN:[1000,5000,20000][Math.floor(i/4)%3],safeFN:.01,safeFP:.05,safeCoverage:.85,eventFNWeight:.35};
 const e=eventCertificateStudy(c),[technical,v,a,w]=e.summary,meets=z=>z.fn<=c.safeFN+1e-12&&z.fp<=c.safeFP+1e-12&&z.coverage>=c.safeCoverage-1e-12;
 const selected=[v,a,w];
 const metrics=["fn","fp","coverage","loss","fnUpper","fpUpper","coverageLower","lossUpper","violation","technicalViolation"];
 rows.push({i,stratum,scope:e.scope,compatible:e.compatible,calibrationIncluded:e.calibrationIncluded,groups,m:c.m,validationN:c.safeValidationN,feasibleCounts:e.feasibleCounts,choices:e.choices,actualFeasible:e.candidates.filter(v=>meets(v.actual)).length,mismatches:e.mismatches.length,...Object.fromEntries([["technical",technical],["v",v],["e",a],["w",w]].flatMap(([k,z])=>metrics.map(t=>[k+"_"+t,z[t]??null]))),...Object.fromEntries(selected.map((z,j)=>["meets"+j,e.choices[j]!==null&&meets(z)]))});
 evidence.push({i,stratum,config:c,...e});
}
const avg=(a,k)=>{const b=a.map(v=>v[k]).filter(Number.isFinite);return b.length?sum(b)/b.length:null;};
const stats=a=>({n:a.length,compatible:a.filter(v=>v.compatible).length,included:a.filter(v=>v.calibrationIncluded).length,actualFeasible:a.filter(v=>v.actualFeasible>0).length,selected:[0,1,2].map(j=>a.filter(v=>v.choices[j]!==null).length),meets:[0,1,2].map(j=>a.filter(v=>v["meets"+j]).length),gainsEvent:a.filter(v=>v.feasibleCounts[1]>v.feasibleCounts[0]).length,gainsWeighted:a.filter(v=>v.feasibleCounts[2]>v.feasibleCounts[1]).length,totalFeasible:[0,1,2].map(j=>sum(a.map(v=>v.feasibleCounts[j]))),mismatchCases:a.filter(v=>v.mismatches>0).length,mean:Object.fromEntries(Object.keys(a[0]).filter(k=>/^(technical|v|e|w)_/.test(k)).map(k=>[k,avg(a,k)]))});
const report={schema:"e2-event-pilot-v1",seed:ROOT,cases:N,all:stats(rows),inScope:stats(rows.filter(v=>v.scope)),strata:Object.fromEntries([...new Set(rows.map(v=>v.stratum))].map(s=>[s,stats(rows.filter(v=>v.stratum===s))])),byValidation:Object.fromEntries([1000,5000,20000].map(n=>[n,stats(rows.filter(v=>v.scope&&v.validationN===n))])),paired:rows.some(v=>v.scope&&v.choices[0]!==null)?stats(rows.filter(v=>v.scope&&v.choices[0]!==null)):null,rows};
const out=process.argv[2]||"event-pilot-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));

import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {SOURCE_DEFAULTS,robustSourceStudy} from "../../gui/src/automaticDecisions/robustSources.js";
const ROOT=20261241,N=128,r=random(ROOT),rows=[],evidence=[],sum=a=>a.reduce((s,v)=>s+v,0);
for(let i=0;i<N;i++){
 const stratum=["bounded","one_invalid","two_invalid","over_budget"][i%4];
 const groups=Array.from({length:3},()=>2+Math.floor(3*r())),u=[groups.map(()=>.03+.25*r()),groups.map(()=>.7+.28*r())],rho=groups.map(()=>.02+.55*r());
 const sourceCount=stratum==="bounded"||stratum==="one_invalid"?3:5,sourceBadBudget=stratum==="bounded"?0:stratum==="two_invalid"?2:1,sourceBadActual=stratum==="bounded"?0:stratum==="one_invalid"?1:stratum==="two_invalid"?2:3;
 const c={...BASE,...SOURCE_DEFAULTS,groups,u,rho,prior:.08+.62*r(),drop:.05+.55*r(),m:2000+Math.floor(18000*r()),seed:seedFor(ROOT,i),reps:1,sourceCount,sourceBadBudget,sourceBadActual,sourceLabelBound:.02+.10*r(),sourceHuberBound:.01+.08*r(),sourceSeverity:.5+.5*r()};
 const e=robustSourceStudy(c),[naive,pooled,rank,intersection,oracle]=e.summary;
 rows.push({i,stratum,scope:e.scope,compatible:e.compatible,included:e.included,groups,m:c.m,invalid:e.invalid,...Object.fromEntries([["naive",naive],["pooled",pooled],["rank",rank],["intersection",intersection],["oracle",oracle]].flatMap(([k,v])=>["coverage","loss","fn","fp","posteriorMass","width","violation","unsafePreference"].map(a=>[k+"_"+a,v[a]])))});
 evidence.push({i,stratum,config:c,...e});
}
const avg=(a,k)=>sum(a.map(v=>v[k]))/a.length,stats=a=>({n:a.length,compatible:a.filter(v=>v.compatible).length,included:a.filter(v=>v.included.every(Boolean)).length,coverageGainPooled:a.filter(v=>v.intersection_coverage>v.pooled_coverage+1e-9).length,coverageGainRank:a.filter(v=>v.intersection_coverage>v.rank_coverage+1e-9).length,lossIncreasePooled:a.filter(v=>v.intersection_loss>v.pooled_loss+1e-9).length,violationCases:a.filter(v=>v.intersection_violation>1e-9).length,mean:Object.fromEntries(Object.keys(a[0]).filter(k=>k.includes("_")).map(k=>[k,avg(a,k)]))});
const report={schema:"e2-source-pilot-v1",seed:ROOT,cases:N,all:stats(rows),inScope:stats(rows.filter(v=>v.scope)),strata:Object.fromEntries([...new Set(rows.map(v=>v.stratum))].map(s=>[s,stats(rows.filter(v=>v.stratum===s))])),rows};
const out=process.argv[2]||"source-pilot-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));

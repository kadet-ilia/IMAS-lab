import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {HIER_DEFAULTS,hierarchicalStudy} from "../../gui/src/automaticDecisions/hierarchicalDependence.js";
const ROOT=20261239,N=128,r=random(ROOT),rows=[],evidence=[],sum=a=>a.reduce((s,v)=>s+v,0);
for(let i=0;i<N;i++){
 const stratum=["factorized","residual","localized_shift","misspecified"][i%4];
 const groups=Array.from({length:3},()=>2+Math.floor(2*r())),u=[groups.map(()=>.03+.25*r()),groups.map(()=>.7+.28*r())],rho=groups.map(()=>.02+.55*r());
 const hierResidual=stratum==="factorized"?0:.005+.045*r(),hierShift=stratum==="localized_shift"||stratum==="misspecified"?.02+.10*r():0;
 const c={...BASE,...HIER_DEFAULTS,groups,u,rho,prior:.08+.62*r(),drop:.05+.55*r(),m:2000+Math.floor(18000*r()),seed:seedFor(ROOT,i),reps:1,hierWeight0:.05+.4*r(),hierWeight1:.55+.4*r(),hierSeparation:.1+.45*r(),hierResidual,hierResidualBound:stratum==="misspecified"?0:hierResidual,hierShift,hierShiftBound:stratum==="misspecified"?0:hierShift};
 const e=hierarchicalStudy(c),[point,independent,joint,hier,intersection,oracle]=e.summary;
 rows.push({i,stratum,scope:e.scope,fitIncluded:e.fitIncluded,jointIncluded:e.jointIncluded,intersectionEmpty:e.intersectionsEmpty,narrowerMass:e.diagnostics.narrowerIntersectionMass,groups,m:c.m,drop:c.drop,actualTransfer:e.actualTransfer,shiftTransfer:e.shiftTransfer,...Object.fromEntries([["point",point],["independent",independent],["joint",joint],["hier",hier],["intersection",intersection],["oracle",oracle]].flatMap(([k,v])=>["coverage","loss","fn","fp","posteriorMass","width","violation","unsafePreference"].map(a=>[k+"_"+a,v[a]])))});
 evidence.push({i,stratum,config:c,...e});
}
const avg=(a,k)=>sum(a.map(v=>v[k]))/a.length,stats=a=>({n:a.length,fitIncluded:a.filter(v=>v.fitIncluded).length,jointIncluded:a.filter(v=>v.jointIncluded).length,empty:a.filter(v=>v.intersectionEmpty).length,coverageGain:a.filter(v=>v.intersection_coverage>v.joint_coverage+1e-9).length,coverageLoss:a.filter(v=>v.intersection_coverage<v.joint_coverage-1e-9).length,lossGain:a.filter(v=>v.intersection_loss<v.joint_loss-1e-9).length,lossIncrease:a.filter(v=>v.intersection_loss>v.joint_loss+1e-9).length,violationCases:a.filter(v=>v.intersection_violation>1e-9).length,mean:Object.fromEntries(Object.keys(a[0]).filter(k=>k.includes("_")||k==="narrowerMass").map(k=>[k,avg(a,k)]))});
const report={schema:"e2-hierarchy-pilot-v1",seed:ROOT,cases:N,all:stats(rows),inScope:stats(rows.filter(v=>v.scope)),strata:Object.fromEntries([...new Set(rows.map(v=>v.stratum))].map(s=>[s,stats(rows.filter(v=>v.stratum===s))])),rows};
const out=process.argv[2]||"hierarchy-pilot-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));

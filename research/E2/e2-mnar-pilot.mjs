import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {MNAR_DEFAULTS,mnarTransportStudy} from "../../gui/src/automaticDecisions/mnarTransport.js";
const ROOT=20261240,N=128,r=random(ROOT),rows=[],evidence=[],sum=a=>a.reduce((s,v)=>s+v,0),clip=v=>Math.max(0,Math.min(1,v));
for(let i=0;i<N;i++){
 const stratum=["stationary","shift","no_audit","misspecified"][i%4];
 const groups=Array.from({length:3},()=>2+Math.floor(2*r())),u=[groups.map(()=>.03+.25*r()),groups.map(()=>.7+.28*r())],rho=groups.map(()=>.02+.55*r());
 const drop=.25+.3*r(),bias=.1+.4*r(),sp=clip(1-drop-bias/2),sn=clip(1-drop+bias/2);
 const dp=stratum==="shift"?.01+.06*r():0,dn=stratum==="shift"?.01+.04*r():0,p=clip(sp-dp),n=clip(sn+dn),dep=stratum==="misspecified"?.15+.55*r():0;
 const radius=stratum==="no_audit"?.3:.04+.08*r(),delta=stratum==="misspecified"?0:1-(1-Math.max(Math.abs(p-sp),Math.abs(n-sn)))**Math.max(...groups);
 const c={...BASE,...MNAR_DEFAULTS,groups,u,rho,prior:.08+.62*r(),drop,m:2000+Math.floor(18000*r()),seed:seedFor(ROOT,i),reps:1,mnarSourceBias:bias,mnarTargetPositive:p,mnarTargetNegative:n,mnarPositiveLow:clip(p-radius),mnarPositiveHigh:clip(p+radius),mnarNegativeLow:clip(n-radius),mnarNegativeHigh:clip(n+radius),mnarTransfer:delta,mnarAuditN:stratum==="no_audit"?0:500+Math.floor(1500*r()),mnarDependence:dep};
 const e=mnarTransportStudy(c),[em,completion,direct,intersection,lp,oracle]=e.summary;
 rows.push({i,stratum,scope:e.scope,compatible:e.compatible,calibrationIncluded:e.calibrationIncluded,kernelIncluded:e.kernelIncluded,groups,m:c.m,auditN:c.mnarAuditN,drop,solves:sum(e.trace.map(v=>v.solves)),maxGap:Math.max(0,...e.trace.map(v=>v.maxGap??0)),...Object.fromEntries([["em",em],["completion",completion],["direct",direct],["intersection",intersection],["lp",lp],["oracle",oracle]].flatMap(([k,v])=>["coverage","loss","fn","fp","posteriorMass","width","violation","unsafePreference"].map(a=>[k+"_"+a,v[a]])))});
 evidence.push({i,stratum,config:c,...e});
}
const avg=(a,k)=>sum(a.map(v=>v[k]))/a.length,stats=a=>({n:a.length,compatible:a.filter(v=>v.compatible).length,calibrationIncluded:a.filter(v=>v.calibrationIncluded).length,solves:sum(a.map(v=>v.solves)),maxGap:Math.max(...a.map(v=>v.maxGap)),coverageGainCompletion:a.filter(v=>v.lp_coverage>v.completion_coverage+1e-9).length,coverageGainIntersection:a.filter(v=>v.lp_coverage>v.intersection_coverage+1e-9).length,widthGainIntersection:a.filter(v=>v.lp_width<v.intersection_width-1e-9).length,lossIncreaseCompletion:a.filter(v=>v.lp_loss>v.completion_loss+1e-9).length,violationCases:a.filter(v=>v.lp_violation>1e-9).length,mean:Object.fromEntries(Object.keys(a[0]).filter(k=>k.includes("_")).map(k=>[k,avg(a,k)]))});
const report={schema:"e2-mnar-pilot-v1",seed:ROOT,cases:N,all:stats(rows),inScope:stats(rows.filter(v=>v.scope)),strata:Object.fromEntries([...new Set(rows.map(v=>v.stratum))].map(s=>[s,stats(rows.filter(v=>v.stratum===s))])),rows};
const out=process.argv[2]||"mnar-pilot-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));

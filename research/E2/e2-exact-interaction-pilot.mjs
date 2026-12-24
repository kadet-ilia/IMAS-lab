import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {exactInteractionStudy} from "../../gui/src/automaticDecisions/interactionExact.js";
const ROOT=20261243,N=128,r=random(ROOT),rows=[],evidence=[],round=v=>Math.round(v*100)/100;
for(let i=0;i<N;i++){
 const stratum=["symmetric","asymmetric","low_calibration","high_calibration"][i%4];
 const groups=i%8<4?[2,3]:[2,2,2],B=groups.length;
 const u0=groups.map(()=>round(.05+.35*r())),u1=groups.map((_,g)=>stratum==="symmetric"?round(1-u0[g]):round(.55+.4*r()));
 const rhoFrom=round(.3*r()),rhoTo=round(.55+.45*r()),dropFrom=round(.25*r()),dropTo=round(.45+.5*r());
 const c={...BASE,groups,u:[u0,u1],rho:groups.map(()=>.4),rhoFrom,rhoTo,dropFrom,dropTo,prior:stratum==="symmetric"?.5:round(.1+.8*r()),b:stratum==="symmetric"?2:round(3+5*r()),f:stratum==="symmetric"?2:round(1+2*r()),d:stratum==="symmetric"?0:round(.1+.6*r()),c:stratum==="symmetric"?1.1:round(.6+.8*r()),m:stratum==="low_calibration"?500:stratum==="high_calibration"?20000:3000,seed:seedFor(ROOT,i),reps:1,exactDepth:5};
 const e=exactInteractionStudy(c),measure=rr=>rr.reduce((a,v)=>a+v.to.value-v.from.value,0)/(dropTo-dropFrom);
 for(const v of e.summary){
  const rr=e.regions.filter(z=>z.policy===v.policy&&z.metric===v.metric&&z.component==="total"),fixed=e.regions.filter(z=>z.policy===v.policy&&z.metric===v.metric&&["fixed0","fixed1"].includes(z.component));
  const nonzero=v.sign!=="zero"&&v.structuralSign!=="zero";
  const sameFixedSign=(["positive","negative"].some(sign=>fixed.every(z=>z.sign===sign)));
  rows.push({i,stratum,...v,opposite:nonzero&&v.sign!==v.structuralSign,orderOpposite:v.forwardStructural*v.reverseStructural<0,positive:measure(rr.filter(z=>z.sign==="positive")),negative:measure(rr.filter(z=>z.sign==="negative")),weak:measure(rr.filter(z=>["zero","nonnegative","nonpositive"].includes(z.sign))),unresolved:measure(rr.filter(z=>z.sign==="unresolved")),sameFixedSign});
 }
 evidence.push({i,stratum,config:c,...e});
}
const avg=(a,k)=>a.reduce((s,v)=>s+v[k],0)/a.length;
const stats=a=>({n:a.length,positive:a.filter(v=>v.sign==="positive").length,negative:a.filter(v=>v.sign==="negative").length,zero:a.filter(v=>v.sign==="zero").length,opposite:a.filter(v=>v.opposite).length,orderOpposite:a.filter(v=>v.orderOpposite).length,sameFixedSign:a.filter(v=>v.sameFixedSign).length,signStable:a.filter(v=>v.signStable).length,mean:Object.fromEntries(["contrast","structural","switching","switchMass","switchBound","positive","negative","weak","unresolved"].map(k=>[k,avg(a,k)]))});
const report={schema:"e2-exact-interaction-pilot-v1",seed:ROOT,cases:N,metrics:Object.fromEntries(["Байес","M6"].flatMap(p=>["loss","coverage"].map(m=>[p+"_"+m,stats(rows.filter(v=>v.policy===p&&v.metric===m))]))),strata:Object.fromEntries([...new Set(rows.map(v=>v.stratum))].map(s=>[s,Object.fromEntries(["Байес","M6"].flatMap(p=>["loss","coverage"].map(m=>[p+"_"+m,stats(rows.filter(v=>v.stratum===s&&v.policy===p&&v.metric===m))])))])),rows};
const out=process.argv[2]||"exact-interaction-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));

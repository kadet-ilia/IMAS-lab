import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE} from "../../gui/src/automaticDecisions/extendedModel.js";
import {tensorStudy} from "../../gui/src/automaticDecisions/interactionTensor.js";
const depth=Number(process.argv[3]??5);if(![5,7].includes(depth))throw Error("Depth must be 5 or 7");
const ROOT=20261245,r=random(ROOT),round=v=>Math.round(v*100)/100,rows=[],evidence=[];
const scenarios=[["MCAR",0,1,1],["MCAR+cross",.65,1,1],["MNAR",0,1,.4],["MNAR+cross",.65,1,.4]];
for(let i=0;i<8;i++){
 const groups=i%2?[2,3]:[2,2],u0=groups.map(()=>round(.08+.27*r())),u1=groups.map(()=>round(.65+.27*r()));
 const base={...BASE,groups,u:[u0,u1],rho:groups.map(()=>.4),rhoFrom:.05,rhoTo:.95,dropFrom:.05,dropTo:.9,prior:round(.15+.65*r()),b:round(3+4*r()),f:round(1.5+1.5*r()),d:round(.1+.5*r()),c:round(.6+.65*r()),tensorDepth:depth,m:500,reps:1};
 for(const [scenario,tensorCross,tensorPositive,tensorNegative] of scenarios){
  const v=tensorStudy({...base,tensorCross,tensorPositive,tensorNegative});
  evidence.push({i,scenario,...v});for(const a of v.summary)rows.push({i,scenario,...a});
 }
}
const mean=(a,k)=>a.reduce((s,v)=>s+v[k],0)/a.length;
const stats=a=>({n:a.length,positiveContrasts:a.filter(v=>v.sign==="positive").length,negativeContrasts:a.filter(v=>v.sign==="negative").length,zeroContrasts:a.filter(v=>v.sign==="zero").length,mean:Object.fromEntries(["contrast","positive","negative","zero","nonnegative","nonpositive","unresolved","stableCells","unresolvedPolicyCells","work"].map(k=>[k,mean(a,k)]))});
const report={schema:"e2-tensor-pilot-v1",seed:ROOT,configurations:8,units:evidence.length,depth,positiveWitnesses:evidence.flatMap(v=>v.regions.filter(z=>z.loss.sign==="positive").map(z=>({i:v.i,scenario:v.scenario,config:v.appliedModel,cell:z}))),scenarios:Object.fromEntries(scenarios.map(([s])=>[s,Object.fromEntries(["loss","coverage"].map(m=>[m,stats(rows.filter(v=>v.scenario===s&&v.metric===m))]))])),rows};
const out=process.argv[2]||"tensor-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));

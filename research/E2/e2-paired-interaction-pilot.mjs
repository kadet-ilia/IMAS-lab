import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {pairedInteraction,PAIRED_SIZES,pairedStreamSeeds} from "../../gui/src/automaticDecisions/interactionPaired.js";
const ROOT=20261244,N=32,REPS=2,r=random(ROOT),rows=[],evidence=[],usedSeeds=new Set(),round=v=>Math.round(v*100)/100;
for(let i=0;i<N;i++){
 const groups=i%2?[2,3]:[2,2,2],u0=groups.map(()=>round(.05+.35*r())),u1=groups.map((_,g)=>i%4===0?round(1-u0[g]):round(.55+.4*r()));
 const c={...BASE,groups,u:[u0,u1],rho:groups.map(()=>.4),rhoFrom:round(.3*r()),rhoTo:round(.55+.45*r()),dropFrom:round(.25*r()),dropTo:round(.45+.5*r()),prior:round(.1+.8*r()),b:round(3+5*r()),f:round(1+2*r()),d:round(.1+.6*r()),c:round(.6+.8*r()),m:500,seed:seedFor(ROOT,i*1000),reps:1,exactDepth:3};
 for(let rep=0;rep<REPS;rep++){
  for(const seed of pairedStreamSeeds(c,rep).flat()){if(usedSeeds.has(seed))throw Error("Повтор зерна между конфигурациями");usedSeeds.add(seed);}
  const results=pairedInteraction(c,PAIRED_SIZES,rep);
  for(let j=0;j<results.length;j++){
   const e=results[j],m=PAIRED_SIZES[j];
   for(const v of e.summary)rows.push({i,rep,m,...v,opposite:v.sign!=="zero"&&v.structuralSign!=="zero"&&v.sign!==v.structuralSign});
   evidence.push({i,rep,m,...e});
  }
 }
}
const avg=(a,k)=>a.reduce((s,v)=>s+v[k],0)/a.length;
const stats=a=>({n:a.length,opposite:a.filter(v=>v.opposite).length,positive:a.filter(v=>v.sign==="positive").length,negative:a.filter(v=>v.sign==="negative").length,zero:a.filter(v=>v.sign==="zero").length,stable:a.filter(v=>v.signStable).length,stableLocal:a.filter(v=>v.signStableLocal).length,stableConditional:a.filter(v=>v.signStableConditional).length,mean:Object.fromEntries(["contrast","structural","switching","switchMass","switchBound","localBound","conditionalBound"].map(k=>[k,avg(a,k)])),meanAbsSwitch:a.reduce((s,v)=>s+Math.abs(v.switching),0)/a.length});
const keys=["Байес","M6"].flatMap(p=>["loss","coverage"].map(m=>[p,m]));
const byM=Object.fromEntries(PAIRED_SIZES.map(m=>[m,Object.fromEntries(keys.map(([p,t])=>[p+"_"+t,stats(rows.filter(v=>v.m===m&&v.policy===p&&v.metric===t))]))]));
const comparisons=Object.fromEntries(["loss","coverage"].map(t=>{
 const a=rows.filter(v=>v.m===500&&v.policy==="M6"&&v.metric===t),b=rows.filter(v=>v.m===100000&&v.policy==="M6"&&v.metric===t);
 const d=a.map((v,i)=>{const w=b[i];if(v.i!==w.i||v.rep!==w.rep)throw Error("pair mismatch");return {i:v.i,rep:v.rep,deltaAbsSwitch:Math.abs(w.switching)-Math.abs(v.switching),opposite0:v.opposite,opposite1:w.opposite};});
 const n=d.length;return [t,{n,decrease:d.filter(v=>v.deltaAbsSwitch< -1e-12).length,increase:d.filter(v=>v.deltaAbsSwitch>1e-12).length,tie:d.filter(v=>Math.abs(v.deltaAbsSwitch)<=1e-12).length,meanDelta:avg(d,"deltaAbsSwitch"),oppositeRemoved:d.filter(v=>v.opposite0&&!v.opposite1).length,oppositeAdded:d.filter(v=>!v.opposite0&&v.opposite1).length,rows:d}];
}));
const report={schema:"e2-paired-interaction-v2",seed:ROOT,distinctStreams:usedSeeds.size,configurations:N,reps:REPS,sizes:PAIRED_SIZES,units:N*REPS*PAIRED_SIZES.length,byM,comparisons,rows};
const out=process.argv[2]||"paired-interaction-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));

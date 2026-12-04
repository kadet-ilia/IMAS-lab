// E2.12: finite, heterogeneous design set; conservative MC certificate for large spaces.
import {validateExt,spaceSize,lawsExt,calibration,tables,point,select,loss,sampler,seedFor,exactExt} from "./extendedModel.js";
import {random} from "./kernel.js";
import {boundedPolicy,OPT_DEFAULTS} from "./optimizationP0.js";
const sum=a=>a.reduce((s,v)=>s+v,0);
export function candidateConfigs(base,spec){
 if(!Array.isArray(spec)||!spec.length||spec.length>100)throw Error("Задайте 1–100 конфигураций");
 const seen=new Set();
 return spec.map((a,i)=>{
  if(!a||!Array.isArray(a.groups)||!a.groups.length)throw Error("Кандидат "+(i+1)+": укажите groups");
  const groups=a.groups.slice(),B=groups.length,u=a.u??[0,1].map(x=>groups.map((_,g)=>base.u[x][g%base.u[x].length])),rho=a.rho??groups.map((_,g)=>base.rho[g%base.rho.length]);
  const c=validateExt({...base,groups,u,rho,stress:"none",eta:0});
  const costs=a.costs??groups.map(n=>base.groupCost+n*base.agentCost);
  if(!Array.isArray(costs)||costs.length!==B||costs.some(v=>!Number.isFinite(v)||v<0||v>1e6))throw Error("Кандидат "+(i+1)+": costs должны быть неотрицательными затратами по группам");
  const key=JSON.stringify([groups,u,rho,costs]);if(seen.has(key))throw Error("Повтор конфигурации "+(i+1));seen.add(key);
  return {id:i+1,name:typeof a.name==="string"?a.name.slice(0,100):"К"+(i+1),groups:c.groups,u:c.u,rho:c.rho,costs};
 });
}
export function evaluateDesign(raw,unit,K){
 const base={...OPT_DEFAULTS,...raw},spec=unit.spec,rep=unit.rep??0,agents=sum(spec.groups),cost=sum(spec.costs);
 // Independent repetitions; common random stream within a repetition.
 // Across differently sized configurations it is a coupling, not shared agents.
 const seed=seedFor(base.seed,70000+2*rep),testSeed=seedFor(base.seed,70001+2*rep);
 const conf=validateExt({...base,groups:spec.groups,u:spec.u,rho:spec.rho,alpha:base.alpha/K,seed,stress:"none",eta:0});
 const size=spaceSize(conf),start=performance.now(),common={unit,modelConfig:conf,agents,cost,size,seed,testSeed};
 const skipped=method=>({...common,method,status:"not_evaluated",algorithm:"none",coverage:null,loss:null,reason:"method_or_space_not_evaluated"});
 const finish=(extra,policies)=>{const main=policies.find(v=>v.method===6)??policies[0];return {...extra,...main,unit,policies,ms:performance.now()-start};};
 if(size<=300000){
  const q=lawsExt(conf),counts=calibration(conf,q.cal);
  const r=exactExt(conf,counts,false,true,{optimization:true});
  // Stress is a separate synthetic test with the very same frozen calibration.
  // Contamination of calibration is a distinct E2.5 experiment.
  const stress=base.eta>0&&base.stress!=="none"&&base.stress!=="contamination"?exactExt({...conf,stress:base.stress,eta:base.eta},counts,false,true):null;
  const policies=base.optMethods.map(method=>{
   const a=r.comparison.find(v=>v.method===method),s=stress?.comparison.find(v=>v.method===method);
   if(method===10)return {...common,...a,method,algorithm:"exact",status:"oracle",fn:a.miss/conf.prior,fp:a.false/(1-conf.prior),stressLoss:s?.loss??null,stressCoverage:s?.coverage??null};
   const row={...common,...a,method,algorithm:"exact",stressLoss:s?.loss??null,stressCoverage:s?.coverage??null,stressFN:s?s.miss/conf.prior:null,stressFP:s?s.false/(1-conf.prior):null};
   return boundedPolicy(base,row,r.optimizationNominal[method],r.calibrationTV,0,method===6?r.tight:null);
  });
  return finish({counts,alphaCal:conf.alpha,alphaMC:0},policies);
 }
 if(!base.approxLarge)return finish({},base.optMethods.map(skipped));
 // Large spaces: independent MC of a fixed M6 rule on its estimated law.
 // Other methods remain explicitly unevaluated; never imply global completeness.
 const alphaCal=conf.alpha/2,alphaMC=conf.alpha/2,c={...conf,alpha:alphaCal},q=lawsExt(c),counts=calibration(c,q.cal),T=tables(c,counts),N=base.mcN;
 const next=sampler(c,T.hat,random(testSeed)),hist=[[0,0,0],[0,0,0]];
 for(let i=0;i<N;i++){const {x,ix}=next(),a=select(c,...point(c,T,ix));hist[x][a]++;}
 const nom={coverage:1-(hist[0][2]+hist[1][2])/N,loss:sum(hist.map((row,x)=>sum(row.map((v,a)=>v*loss(c,a,x)))))/N,miss:hist[1][0]/N,false:hist[0][1]/N};
 // Four simultaneous one-sided bounds, conditional on calibration.
 const h=Math.sqrt(Math.log(4/alphaMC)/(2*N));
 const policies=base.optMethods.map(method=>method===6?boundedPolicy(base,{...common,modelConfig:c,method,algorithm:"mc_certificate",coverage:null,loss:null,miss:null,false:null},nom,T.tvByClass,h):skipped(method));
 return finish({counts,hist,N,alphaCal,alphaMC,D:T.D,halfWidth:h},policies);
}

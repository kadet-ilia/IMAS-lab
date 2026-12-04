// E2.12: finite, heterogeneous design set; conservative MC certificate for large spaces.
import {validateExt,spaceSize,lawsExt,calibration,tables,point,select,loss,sampler,seedFor,exactExt,optimizationPolicyEvaluator} from "./extendedModel.js";
import {random} from "./kernel.js";
import {boundedPolicy,OPT_DEFAULTS,structureBounds} from "./optimizationP0.js";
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
function histMetrics(c,hist){
 const N=hist.flat().reduce((s,v)=>s+v,0),N0=sum(hist[0]),N1=sum(hist[1]);
 return {N,N0,N1,coverage:1-(hist[0][2]+hist[1][2])/N,loss:sum(hist.map((row,x)=>sum(row.map((v,a)=>v*loss(c,a,x)))))/N,miss:hist[1][0]/N,false:hist[0][1]/N,fn:N1?hist[1][0]/N1:null,fp:N0?hist[0][1]/N0:null};
}
function samplePolicies(c,q,methods,act,seed,N){
 const hist=Object.fromEntries(methods.map(m=>[m,[[0,0,0],[0,0,0]]])),next=sampler(c,q,random(seed));
 for(let i=0;i<N;i++){const {x,ix}=next();for(const m of methods)hist[m][x][act(m,ix)]++;}
 return hist;
}
export function evaluateDesign(raw,unit,K){
 const base={...OPT_DEFAULTS,...raw},spec=unit.spec,rep=unit.rep??0,agents=sum(spec.groups),cost=sum(spec.costs);
 // Independent repetitions; common calibration stream within a repetition.
 // Different group designs are coupled, not identical observations.
 const seed=seedFor(base.seed,70000+2*rep),nomSeed=seedFor(base.seed,70001+2*rep),testSeed=seedFor(base.seed,90000+31*(spec.id??1)+rep),stressSeed=seedFor(base.seed,110000+31*(spec.id??1)+rep);
 const alphaSelection=base.alpha/(2*K),alphaTest=base.alpha/(2*K);
 const conf=validateExt({...base,groups:spec.groups,u:spec.u,rho:spec.rho,alpha:alphaSelection,seed,stress:"none",eta:0});
 const size=spaceSize(conf),start=performance.now(),common={unit,modelConfig:conf,agents,cost,size,seed,testSeed,nomSeed,alphaSelection,alphaTest};
 const skipped=method=>({...common,method,status:"not_evaluated",algorithm:"none",coverage:null,loss:null,reason:"space_not_evaluated"});
 const finish=(extra,policies)=>{const main=policies.find(v=>v.method===6)??policies[0];return {...extra,...main,unit,policies,ms:performance.now()-start};};
 if(size>300000&&!base.approxLarge)return finish({},base.optMethods.map(skipped));
 const exact=size<=300000,alphaCal=exact?alphaSelection:alphaSelection/2,alphaMC=exact?0:alphaSelection/2,c={...conf,alpha:alphaCal},q=lawsExt(c),counts=calibration(c,q.cal),T=tables(c,counts),act=optimizationPolicyEvaluator(c,T,counts,base.optMethods),operational=base.optMethods.filter(m=>m!==10);
 // Independent held-out synthetic test: no use in candidate choice. Its
 // separate half of the global alpha budget covers all candidates/repeats/methods.
 const testHist=samplePolicies(c,q.nominal,base.optMethods,act,testSeed,base.optConfirmN);
 const testFields=method=>{
  const v=histMetrics(c,testHist[method]),z=structureBounds({...base,optTV:0,optRequirePointwise:false,optRequireTechnical:false,optRequireStability:false,optRequireDeadline:false},{...v,cost},base.optMethods.length,alphaTest);
  return {testN:v.N,testN0:v.N0,testN1:v.N1,testCoverage:v.coverage,testLoss:v.loss,testFN:v.fn,testFP:v.fp,testTight:z.tight,testUpperRisk:z.upperRisk,testFNUpper:z.fnUpper,testFPUpper:z.fpUpper,testStatus:method===10?"oracle":z.status,testScope:"independent_nominal_synthetic_aggregate"};
 };
 const stressConf=base.eta>0&&base.stress!=="none"&&base.stress!=="contamination"?{...c,stress:base.stress,eta:base.eta}:null;
 if(exact){
  const r=exactExt(c,counts,false,true,{optimization:true}),stress=stressConf?exactExt(stressConf,counts,false,true):null;
  const policies=base.optMethods.map(method=>{
   const a=r.comparison.find(v=>v.method===method),s=method===10?null:stress?.comparison.find(v=>v.method===method);
   if(method===10)return {...common,...a,...testFields(method),method,algorithm:"exact",status:"oracle",fn:a.miss/conf.prior,fp:a.false/(1-conf.prior)};
   const row={...common,...a,...testFields(method),method,algorithm:"exact",stressLoss:s?.loss??null,stressCoverage:s?.coverage??null,stressFN:s?s.miss/conf.prior:null,stressFP:s?s.false/(1-conf.prior):null,stressScope:stress?"exact_fixed_policy_synthetic":null};
   return boundedPolicy(base,row,r.optimizationNominal[method],r.calibrationTV,0,method===6?r.tight:null);
  });
  return finish({counts,alphaCal,alphaMC,testHist},policies);
 }
 // Independent MC on nominal estimated law, all operational methods
 // evaluated on the same observations. Four one-sided Hoeffding bounds
 // per method, with union across methods, candidates and repetitions.
 const N=base.mcN,nomHist=samplePolicies(c,T.hat,operational,act,nomSeed,N),h=Math.sqrt(Math.log(4*Math.max(1,operational.length)/alphaMC)/(2*N));
 const stressHist=stressConf?samplePolicies(stressConf,lawsExt(stressConf).test,operational,act,stressSeed,base.optConfirmN):null;
 const policies=base.optMethods.map(method=>{
  if(method===10)return {...common,...testFields(method),method,algorithm:"mc_oracle_diagnostic",status:"oracle",coverage:null,loss:null};
  const v=histMetrics(c,nomHist[method]),s=stressHist?histMetrics(c,stressHist[method]):null;
  const row={...common,modelConfig:c,...testFields(method),method,algorithm:"mc_certificate",coverage:null,loss:null,miss:null,false:null,stressLoss:s?.loss??null,stressCoverage:s?.coverage??null,stressFN:s?.fn??null,stressFP:s?.fp??null,stressScope:s?"mc_fixed_policy_synthetic":null};
  return boundedPolicy(base,row,v,T.tvByClass,h);
 });
 return finish({counts,hist:nomHist[6]??null,nomHist,testHist,stressHist,N,alphaCal,alphaMC,D:T.D,halfWidth:h},policies);
}

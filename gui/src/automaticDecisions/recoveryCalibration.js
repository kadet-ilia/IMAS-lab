// E2.25: post-alarm fit and independent fixed holdout.
// Both regimes use a JOINT class-conditional law; no independence between
// groups is assumed. The latent mode additionally requires stable MCAR
// delivery and conditional uniformity of identities given all counts.
import {groupGeometry,point,select,loss} from "./extendedModel.js";
import {jointCalibration,jointIndex,jointState,jointLikelihood} from "./jointCalibration.js";
import {observedTables,observedPoint} from "./observedCalibration.js";
import {pairedRisk} from "./pairedRisk.js";
const prod=a=>a.reduce((s,v)=>s*v,1);
export function createRecovery(c){
 const mode=c.monitorRecovery,trainN=c.recoveryTrain,validationN=c.recoveryValidation;
 if(!["latent","observed","observedKL"].includes(mode)||!Number.isInteger(trainN)||trainN<100||trainN>20000||!Number.isInteger(validationN)||validationN<100||validationN>20000)throw Error("Некорректный план восстановления");
 const G=c.groups.map(groupGeometry),shape=mode==="latent"?c.groups.map(n=>n+1):G.map(g=>g.pairs.length),K=prod(shape);
 if(K>5000||mode==="latent"&&K*prod(G.map(g=>g.pairs.length))>3000000)throw Error("Восстановление: слишком большое совместное пространство");
 const counts=[Array(K).fill(0),Array(K).fill(0)],train=[],validation=[],differences=[],cache=new Map();
 let model=null,gate=null,phase="collect_train",fitAt=null,gateAt=null,alarm=null;
 const L=Math.max(c.b,c.f,c.d,c.c),states=mode==="latent"?Array.from({length:K},(_,i)=>jointState(shape,i)):null;
 function fit(){
  if(counts.some(a=>a.every(v=>v===0))){phase="insufficient_classes";return;}
  if(mode!=="latent"){const T=observedTables(counts.map(a=>[a]),c.alpha/2,mode==="observedKL"?"kl":"hoeffding");model={T,priorBounds:T.priorBounds};}
  else model={laws:jointCalibration(shape,counts,c.alpha/2)};
  phase="collect_validation";
 }
 function interval(ix){
  const key=ix.join(",");if(cache.has(key))return cache.get(key);
  let I;
  if(mode!=="latent")I=observedPoint(c,model.T,[jointIndex(shape,ix)]);
  else{
   const h=states.map(js=>prod(js.map((j,g)=>G[g].H[ix[g]][j]))),v=model.laws.map(q=>jointLikelihood(h,q));
   I=point(c,{low:v.map(a=>[[a[0]]]),high:v.map(a=>[[a[1]]])},[0]);
  }
  cache.set(key,I);return I;
 }
 return {
  push(v,t,alarmTime){
   // Strictly after alarm, including when alarm was raised by this row.
   if(alarmTime===null||v.time<=alarmTime)return;
   if(alarm===null)alarm=alarmTime;
   if(phase==="collect_train"){
    const ix=mode==="latent"?v.full:v.ix;counts[v.x][jointIndex(shape,ix)]++;train.push(v.time);
    if(train.length===trainN){fit();fitAt=t;}
   }else if(phase==="collect_validation"){
    const a=select(c,...interval(v.ix));differences.push(c.c-loss(c,a,v.x));validation.push(v.time);
    if(validation.length===validationN){gate=pairedRisk(differences,L,c.alpha/2);gateAt=t;phase=gate.accepted?"admitted":"rejected";}
   }
  },
  action(ix){return phase==="admitted"?select(c,...interval(ix)):2;},
  status(){return {mode,phase,alarm,fitAt,gateAt,trainN:train.length,validationN:validation.length,trainFirst:train[0]??null,trainLast:train.at(-1)??null,validationFirst:validation[0]??null,validationLast:validation.at(-1)??null,gate};},
  evidence(){return {...this.status(),counts,shape,model,train,validation,differences,scope:"Один фиксированный постсигнальный цикл. Условные границы действуют при новом стационарном iid законе, полных неселективных метках и корректном ядре (latent); полевой сертификат не восстановлен."};}
 };
}

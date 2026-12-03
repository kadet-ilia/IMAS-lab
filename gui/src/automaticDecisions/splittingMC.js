// Fixed-level splitting with independent roots and weight conservation.
// Conditional on the fixed calibration, no terminal labels influence
// splitting or stopping. The simulated class is used only by the sampler.
import {validateExt,lawsExt,calibration,tables,point,select,loss,seedFor,spaceSize,exactExt,transform,marginal,draw} from "./extendedModel.js";
import {random} from "./kernel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
export function validateSplitting(c){
 const B=c.groups.length,A=sum(c.groups);
 if(c.stress!=="none"||B<2||!int(c.mcN,1000,200000)||!real(c.mcAlpha,1e-6,.5)||!real(c.mcProposal,1e-5,1-1e-5)||!int(c.splitFactor,2,4)||!int(c.splitLevels,1,3)||!real(c.splitThreshold,-30,30)||typeof c.mcExact!=="boolean")throw Error("Расщепление: номинальный закон, минимум две группы, N=1000–200000, множитель 2–4, уровней 1–3");
 const branches=c.splitFactor**Math.min(B-1,c.splitLevels);
 if(c.mcN*c.reps*branches*A>1e8||c.mcN*c.reps*branches>6000000)throw Error("Превышен гарантированный верхний бюджет расщепления");
 if(c.mcExact&&spaceSize(c)>300000)throw Error("Точное сравнение ограничено 300000 наблюдений");
 return c;
}
export function splittingStudy(raw,rep){
 const c=validateSplitting(validateExt(raw)),q=lawsExt(c).nominal,calSeed=seedFor(c.seed,405000+4*rep),counts=calibration(c,q,calSeed),T=tables(c,counts),f=marginal(transform(c,T.G),q),F=q.map(row=>row.map(a=>{let s=0;return a.map(v=>s=Math.min(1,s+v));})),B=c.groups.length;
 const methods=["Обычная выборка","По классу","Расщепление внутри класса"],keys=["coverage","loss","miss","false"],Lmax=Math.max(c.b,c.f,c.d,c.c),N=c.mcN,alpha=c.mcAlpha/(c.reps*methods.length*keys.length),maxClass=Math.max(c.prior/c.mcProposal,(1-c.prior)/(1-c.mcProposal)),truth=c.mcExact?exactExt(c,counts):null;
 const levels=Array.from({length:Math.min(c.splitLevels,B-1)},(_,i)=>Math.floor((i+1)*B/(Math.min(c.splitLevels,B-1)+1))),levelSet=new Set(levels),seeds=methods.map((_,k)=>seedFor(c.seed,405001+4*rep+k));
 const trace=[];
 const summary=methods.map((policy,k)=>{
  const r=random(seeds[k]),tot=keys.map(()=>0),ss=keys.map(()=>0),groupWork=Array(B).fill(0),splits=Array(B).fill(0),levelMass=Array(B).fill(0);
  const matrix=[[0,0,0],[0,0,0]];let leaves=0,missEvents=0,falseEvents=0,sw=0,sw2=0,maxW=0;
  const bound=k===0?1:maxClass,proposal=k===0?c.prior:c.mcProposal;
  function sampleGroup(x,g){
   const n=c.groups[g],j=draw(F[x][g],r());let m=0,v=0;
   for(let i=0;i<n;i++)if(r()<1-c.drop){m++;v+=+(i<j);}
   return m*(m+1)/2+v;
  }
  for(let root=0;root<N;root++){
   const x=+(r()<proposal),w=x?c.prior/proposal:(1-c.prior)/(1-proposal),values=keys.map(()=>0);
   sw+=w;sw2+=w*w;maxW=Math.max(maxW,w);
   let mass=0;
   function walk(g,ix,score,weight){
    if(g===B){
     const a=select(c,...point(c,T,ix)),v=[+(a!==2),loss(c,a,x),+(a===0&&x===1),+(a===1&&x===0)];
     matrix[x][a]+=weight;leaves++;missEvents+=v[2];falseEvents+=v[3];mass+=weight;
     v.forEach((y,j)=>values[j]+=weight*y);
     return;
    }
    const i=sampleGroup(x,g),s=score+Math.log(Math.max(1e-300,f[1-x][g][i]))-Math.log(Math.max(1e-300,f[x][g][i])),next=ix.concat(i);
    groupWork[g]++;
    const split=k===2&&levelSet.has(g+1)&&s/(g+1)>=c.splitThreshold;
    if(split){splits[g]++;levelMass[g]+=weight;for(let j=0;j<c.splitFactor;j++)walk(g+1,next,s,weight/c.splitFactor);}
    else walk(g+1,next,s,weight);
   }
   walk(0,[],0,w);
   if(Math.abs(mass-w)>1e-10*Math.max(1,w))throw Error("Нарушено сохранение веса дерева");
   values.forEach((v,j)=>{tot[j]+=v;ss[j]+=v*v;});
  }
  const work=sum(groupWork),out={policy,method:6,rep,N,matrix:matrix.map(a=>a.map(v=>v/N)),seed:seeds[k],leaves,groupDraws:work,agentDraws:sum(groupWork.map((n,g)=>n*c.groups[g])),splits:sum(splits),meanLeaves:leaves/N,ess:sw*sw/sw2,meanWeight:sw/N,maxWeight:maxW,weightBound:bound,missEvents,falseEvents};
  keys.forEach((name,j)=>{
   const m=tot[j]/N,L=name==="loss"?Lmax:1,h=bound*L*Math.sqrt(Math.log(2/alpha)/(2*N)),variance=Math.max(0,(ss[j]-tot[j]**2/N)/(N-1));
   out[name]=m;out[name+"SE"]=Math.sqrt(variance/N);out[name+"Low"]=Math.min(L,Math.max(0,m-h));out[name+"High"]=Math.min(L,Math.max(0,m+h));
   // Variance times actual group draws per independent root, not leaf count.
   out[name+"WorkVariance"]=variance*work/N;
   if(truth)out["exact"+name[0].toUpperCase()+name.slice(1)]=truth[name];
  });
  groupWork.forEach((v,g)=>trace.push({policy,group:g+1,groupDraws:v,splits:splits[g],splitMass:levelMass[g]/N,level:levelSet.has(g+1)}));
  return out;
 });
 return {summary,trace,counts,calSeed,seeds,levels,alphaPerMetric:alpha,warning:"Условно по фиксированной калибровке расщепление сохраняет вес каждого дерева. Независимые единицы — корни, а не зависимые листья. Пороги фиксированы заранее; частичная оценка неблагоприятности использует только префикс и имитационный класс, не будущее решение. Номинальный закон, независимые группы и MCAR. Сравнение при одинаковом числе корней, но разном объёме работы; показатель WorkVariance нормирует дисперсию по числу генераций групп. Эффективность не гарантируется."};
}

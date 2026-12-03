// E2.30: importance sampling of rare errors INSIDE each true class.
import {validateExt,lawsExt,calibration,tables,point,select,loss,sampler,seedFor,spaceSize,exactExt} from "./extendedModel.js";
import {random} from "./kernel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
export function validateRare(c){
 if(c.stress!=="none"||!int(c.mcN,1000,200000)||!real(c.mcAlpha,1e-6,.5)||!real(c.mcProposal,1e-5,1-1e-5)||!real(c.rareTilt,0,10)||!real(c.rareDefensive,.05,1)||typeof c.mcExact!=="boolean")throw Error("Редкие события: только номинальный закон, фиксированное N 1000–200000, корректные предложение и смесь");
 if(c.mcN*c.reps*3>6000000||c.mcN*c.reps*c.groups.reduce((s,n)=>s+n,0)>1e8)throw Error("Превышен бюджет имитации редких событий");
 if(c.rareOptimize&&(!int(c.rarePilot,500,20000)||c.rarePilot*c.reps*c.groups.reduce((s,n)=>s+n,0)>2e7))throw Error("Некорректный пилотный объём предложения");
 if(c.mcExact&&spaceSize(c)>300000)throw Error("Точное сравнение ограничено 300000 наблюдений");
 return c;
}
export function tiltLaw(q,theta){
 if(!q.length||q.some(v=>!Number.isFinite(v)||v<0)||Math.abs(sum(q)-1)>1e-9||!Number.isFinite(theta)||Math.abs(theta)>10)throw Error("Некорректный закон наклона");
 const a=q.map((v,j)=>v*Math.exp(theta*j/Math.max(1,q.length-1))),z=sum(a);
 return a.map(v=>v/z);
}
export function mixtureWeight(c,q,tilted,row){
 const x=row.x,ratio=row.full.reduce((a,j,g)=>a*(tilted[x][g][j]/q[x][g][j]),1),wClass=x?c.prior/c.mcProposal:(1-c.prior)/(1-c.mcProposal);
 return wClass/(c.rareDefensive+(1-c.rareDefensive)*ratio);
}
// Estimate sum of normalized second moments using independent class-proposal
// observations. Selection does not consume any final estimation samples.
export function chooseTilt(c,q,T,seed){
 const candidates=[...new Set([0,1,2,4,8,c.rareTilt])].sort((a,b)=>a-b),laws=candidates.map(t=>q.map((row,x)=>row.map(a=>tiltLaw(a,x?-t:t)))),scores=candidates.map(()=>0),r=random(seed),gen=sampler({...c,prior:c.mcProposal},q,r),L=Math.max(c.b,c.f,c.d,c.c);
 for(let i=0;i<c.rarePilot;i++){
  const row=gen(),a=select(c,...point(c,T,row.ix)),wClass=row.x?c.prior/c.mcProposal:(1-c.prior)/(1-c.mcProposal),z=(loss(c,a,row.x)/L)**2+ +(a===0&&row.x===1)+ +(a===1&&row.x===0);
  laws.forEach((v,j)=>scores[j]+=wClass*mixtureWeight(c,q,v,row)*z/c.rarePilot);
 }
 const best=scores.indexOf(Math.min(...scores));return {seed,N:c.rarePilot,theta:candidates[best],candidates:candidates.map((theta,j)=>({theta,score:scores[j]}))};
}
export function rareStudy(raw,rep){
 const c=validateRare(validateExt(raw)),q=lawsExt(c).nominal,calSeed=seedFor(c.seed,96000+4*rep),counts=calibration(c,q,calSeed),T=tables(c,counts),pilot=c.rareOptimize?chooseTilt(c,q,T,seedFor(c.seed,396000+rep)):null,theta=pilot?.theta??c.rareTilt,tilted=q.map((row,x)=>row.map(a=>tiltLaw(a,x?-theta:theta))),seeds=[1,2,3].map(i=>seedFor(c.seed,96000+4*rep+i));
 const methods=["Обычная выборка","По классу","По классу и внутри класса"],Lmax=Math.max(c.b,c.f,c.d,c.c),keys=["coverage","loss","miss","false"],maxClass=Math.max(c.prior/c.mcProposal,(1-c.prior)/(1-c.mcProposal)),truth=c.mcExact?exactExt(c,counts):null,alpha=c.mcAlpha/(c.reps*methods.length*keys.length),N=c.mcN;
 const summary=methods.map((policy,k)=>{
  const r=random(seeds[k]),nom=sampler(k?{...c,prior:c.mcProposal}:c,q,r),alt=sampler({...c,prior:c.mcProposal},tilted,r),s=keys.map(()=>0),ss=keys.map(()=>0);
  const matrix=[[0,0,0],[0,0,0]];let sw=0,sw2=0,maxW=0,missEvents=0,falseEvents=0;
  const bound=k===0?1:k===1?maxClass:maxClass/c.rareDefensive;
  for(let i=0;i<N;i++){
   const row=k===2&&r()>=c.rareDefensive?alt():nom(),a=select(c,...point(c,T,row.ix)),w=k===0?1:k===1?(row.x?c.prior/c.mcProposal:(1-c.prior)/(1-c.mcProposal)):mixtureWeight(c,q,tilted,row);
   if(!Number.isFinite(w)||w<=0||w>bound*(1+1e-10))throw Error("Нарушена граница веса");
   matrix[row.x][a]+=w;sw+=w;sw2+=w*w;maxW=Math.max(maxW,w);
   const v=[+(a!==2),loss(c,a,row.x),+(a===0&&row.x===1),+(a===1&&row.x===0)];
   missEvents+=v[2];falseEvents+=v[3];v.forEach((y,j)=>{s[j]+=w*y;ss[j]+=(w*y)**2;});
  }
  const out={policy,method:6,rep,N,matrix:matrix.map(a=>a.map(v=>v/N)),ess:sw*sw/sw2,meanWeight:sw/N,maxWeight:maxW,weightBound:bound,missEvents,falseEvents,seed:seeds[k]};
  keys.forEach((name,j)=>{
   const m=s[j]/N,L=name==="loss"?Lmax:1,h=bound*L*Math.sqrt(Math.log(2/alpha)/(2*N)),variance=Math.max(0,(ss[j]-s[j]*s[j]/N)/(N-1));
   out[name]=m;out[name+"SE"]=Math.sqrt(variance/N);out[name+"Low"]=Math.min(L,Math.max(0,m-h));out[name+"High"]=Math.min(L,Math.max(0,m+h));
   if(truth)out["exact"+name[0].toUpperCase()+name.slice(1)]=truth[name];
  });
  return out;
 });
 return {summary,trace:[],counts,tilted,pilot,theta,nominal:q,calSeed,seeds,alphaPerMetric:alpha,warning:"Фиксированная защитная смесь: вес вычисляется по полной латентной конфигурации, а не только наблюдаемой части. Оценки несмещённые, не самонормированные; могут выходить за физические пределы. SE описательная, интервалы Hoeffding одновременны по запланированным повторностям, методам и метрикам условно по калибровке. Наклон предложения опционально выбирается на независимом пилоте по сумме нормированных вторых моментов потерь и двух типов ошибок. Пилот не входит в итоговую оценку. Улучшение дисперсии не гарантируется."};
}

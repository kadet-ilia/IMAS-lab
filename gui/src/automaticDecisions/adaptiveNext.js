import {windowFingerprint} from "./dynamicsP0Audit.js";
// E2.13: delayed class-labelled full observations; predeclared weighted suffix policies.
import {validateExt,lawsExt,groupGeometry,point,select,loss,sampler,seedFor,draw} from "./extendedModel.js";
import {random,extrem} from "./kernel.js";
import {detectorStudy,validateDetectorStudy} from "./adaptiveDetectors.js";
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),clamp=(v)=>Math.max(0,Math.min(1,v));
const cdf=a=>{let s=0;return a.map(v=>s+=v);};
export function weightedLaw(history,n,g,limit,decay=1){
 const rows=history.slice(-limit),w=rows.map((_,i)=>decay**(rows.length-1-i)),z=sum(w),p=seq(n+1).map(()=>0);
 if(!rows.length||!(z>0))throw Error("Пустая калибровка");
 rows.forEach((a,i)=>p[a[g]]+=w[i]/z);
 return {p,effectiveN:z*z/sum(w.map(v=>v*v))};
}
export function weightedTables(c,history,limit,decay,alpha){
 const G=c.groups.map(groupGeometry),hat=[],low=[],high=[],radii=[],effectiveN=[];
 for(let x=0;x<2;x++){
  hat[x]=[];low[x]=[];high[x]=[];radii[x]=[];effectiveN[x]=[];
  for(let g=0;g<G.length;g++){
   const {p,effectiveN:N}=weightedLaw(history[x],c.groups[g],g,limit,decay);
   // Weighted Hoeffding over all nontrivial subsets; L1 = 2 max subset deviation.
   const eps=Math.min(2,Math.sqrt(2*Math.log((2**(c.groups[g]+1)-2)*2*G.length/alpha)/N));
   hat[x][g]=p;radii[x][g]=eps;effectiveN[x][g]=N;
   low[x][g]=G[g].H.map(h=>clamp(-extrem(h.map(v=>-v),p,eps)));
   high[x][g]=G[g].H.map(h=>clamp(extrem(h,p,eps)));
  }
 }
 return {G,hat,low,high,radii,effectiveN};
}
const valid=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
export function validateAdaptiveNext(c){
 if(c.adaptiveWindowMode==="detectors")return validateDetectorStudy(c);
 if(!["legacy","multiscale"].includes(c.adaptiveWindowMode??"legacy")||c.adaptiveWindowMode==="multiscale"&&!int(c.adaptiveScales,2,6))throw Error("Некорректный многомасштабный режим");
 if(c.family!=="l1")throw Error("Для взвешенной калибровки выберите L1");
 if(!int(c.shortWindow,10,c.window)||!valid(c.forgetting,.8,1)||!int(c.adaptiveReps,1,30)||!valid(c.alarmAlpha,1e-6,.5))throw Error("Некорректные параметры адаптивной калибровки");
 if((c.adaptiveWindowMode==="multiscale"?c.adaptiveScales+4:1)*c.steps*c.groups.reduce((s,n)=>s+(n+1)*(n+2)/2,0)/c.updateEvery>2e7)throw Error("Слишком большой объём обновления таблиц");
 return c;
}
const initAcc=()=>({auto:0,L:0,miss:0,fp:0});
function observe(a,c,d,x){a.auto+=+(d!==2);a.L+=loss(c,d,x);a.miss+=+(d===0&&x===1);a.fp+=+(d===1&&x===0);}
// Finite family of predetermined suffix lengths. The union is over all
// class-specific endpoints, so choosing a model after seeing the data
// does not consume an unaccounted confidence budget.
export function suffixLengths(c){
 return [...new Set(seq(c.adaptiveScales).map(i=>Math.round(c.shortWindow*(c.window/c.shortWindow)**(i/(c.adaptiveScales-1)))))].sort((a,b)=>a-b);
}
const l1=(a,b)=>sum(a.map((v,i)=>Math.abs(v-b[i])));
export function chooseMultiscale(c,history,lengths,alpha){
 const models=lengths.map(n=>weightedTables(c,history,n,1,alpha)),out={G:models[0].G,hat:[[],[]],low:[[],[]],high:[[],[]],radii:[[],[]],effectiveN:[[],[]]},selected=[[],[]],conflicts=[];
 for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++){
  let chosen=0;
  for(let i=1;i<models.length;i++){
   const a=models[i],bad=[];
   for(let j=0;j<i;j++){
    const b=models[j],distance=l1(a.hat[x][g],b.hat[x][g]),bound=a.radii[x][g]+b.radii[x][g];
    if(distance>bound+1e-12)bad.push({short:lengths[j],long:lengths[i],distance,bound});
   }
   if(!bad.length)chosen=i;else conflicts.push({x,g,...bad[0]});
  }
  selected[x][g]=lengths[chosen];
  for(const key of ["hat","low","high","radii","effectiveN"])out[key][x][g]=models[chosen][key][x][g];
 }
 return {model:out,selected,conflicts};
}
function multiscaleSignal(c,initial,history,lengths,alpha){
 // Separate alarm budget. Both the reference and the finite suffix family
 // are simultaneously covered on the stationary conditional iid null.
 const reference=weightedTables(c,initial,c.window,1,alpha),signals=[];
 for(const n of lengths){
  const current=weightedTables(c,history,n,1,alpha);
  for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++){
   const distance=l1(reference.hat[x][g],current.hat[x][g]),bound=reference.radii[x][g]+current.radii[x][g];
   if(distance>bound+1e-12)signals.push({x,g,window:n,distance,bound});
  }
 }
 return signals.sort((a,b)=>(b.distance-b.bound)-(a.distance-a.bound));
}
export function adaptiveNext(raw,unit){
 if(raw.adaptiveWindowMode==="detectors")return detectorStudy(raw,unit);
 const c=validateAdaptiveNext(validateExt({...raw,stress:"none",eta:0})),shift=unit.shift,seed=seedFor(c.seed,81000+unit.rep*2),testSeed=seedFor(c.seed,81001+unit.rep*2),q=lawsExt(c).nominal,r=random(seed),F=q.map(row=>row.map(cdf));
 const history=F.map(row=>seq(c.window).map(()=>row.map(a=>draw(a,r()))));
 const initial=history.map(row=>row.map(a=>a.slice())),historyIds=[0,1].map(()=>seq(c.window).map(i=>i-c.window)),calibrationUpdates=[];
 // All potential class-specific suffix endpoints up to window+steps, and 4 fixed weight patterns.
 // Union over deterministic endpoints, not random selected update times.
 const advanced=c.adaptiveWindowMode==="multiscale",lengths=advanced?suffixLengths(c):[],patterns=advanced?lengths.length+4:4,alphaPer=c.alpha/(patterns*(c.steps+c.window+1)),alarmPer=c.alarmAlpha/((lengths.length+1)*(c.steps+c.window+1)),fixed=weightedTables(c,history,c.window,1,alphaPer);
 const ref=weightedLaw(initial[1],c.groups[0],0,c.window).p,refMean=sum(ref.map((p,j)=>p*j/c.groups[0]));
 const alarmRadius=Math.sqrt(Math.log(4*(c.steps+c.window+1)/c.alarmAlpha)/(2*c.window))+Math.sqrt(Math.log(4*(c.steps+c.window+1)/c.alarmAlpha)/(2*c.shortWindow));
 const names=["Фиксированная","Длинное окно","Экспоненциальное забывание","Адаптивное окно",...(advanced?["Многомасштабная калибровка"]:[])],acc=names.map(initAcc),trace=[],events=[],pending=[],rng=random(testSeed);
 const shifted={...c,stress:"drift",eta:shift},before=sampler(c,q,rng),after=sampler(shifted,lawsExt(shifted).test,rng),switchAt=Math.floor(c.steps*c.changeAt);
 let released=0,firstAlarm=null,alarmCount=0,preAlarm=false,active=false,models=names.map(()=>fixed),multi=null,multiAlarm=null,multiAlarmCount=0,multiPreAlarm=false,multiFeature=null,multiUpdates=[],block=names.map(initAcc),blockN=0,updates=0;
 for(let t=0;t<c.steps;t++){
  while(released<pending.length&&pending[released].reveal<=t){const v=pending[released++];history[v.x].push(v.full);historyIds[v.x].push(v.time);if(history[v.x].length>c.window){history[v.x].shift();historyIds[v.x].shift();}}
  if(t%c.updateEvery===0){
   calibrationUpdates.push({t,released,history:historyIds.map(windowFingerprint),short:historyIds.map(h=>windowFingerprint(h.slice(-c.shortWindow)))});
   const p=weightedLaw(history[1],c.groups[0],0,c.shortWindow).p,avg=sum(p.map((v,j)=>v*j/c.groups[0])),signal=Math.abs(avg-refMean)>alarmRadius;
   if(signal){alarmCount++;if(t<switchAt||shift===0)preAlarm=true;if(firstAlarm===null)firstAlarm=t;}
   active=signal;updates++;
   const long=weightedTables(c,history,c.window,1,alphaPer),short=weightedTables(c,history,c.shortWindow,1,alphaPer),ew=weightedTables(c,history,c.window,c.forgetting,alphaPer);
   models=[fixed,long,ew,active?short:long];
   if(advanced){multi=chooseMultiscale(c,history,lengths,alphaPer);models.push(multi.model);const signals=multiscaleSignal(c,initial,history,lengths,alarmPer);if(signals.length){multiAlarmCount++;if(t<switchAt||shift===0)multiPreAlarm=true;if(multiAlarm===null){multiAlarm=t;multiFeature=signals[0];}}multiUpdates.push({t,released,selected:multi.selected,conflicts:multi.conflicts,signal:signals[0]??null});}
  }
  const {x,ix,full}=t<switchAt?before():after();
  const actions=models.map(T=>select(c,...point(c,T,ix)));actions.forEach((a,k)=>{observe(acc[k],c,a,x);observe(block[k],c,a,x);});events.push({t,x,actions,reveal:t+Math.max(1,c.delay),released,totalLosses:actions.map(a=>loss(c,a,x))});blockN++;
  pending.push({x,full,time:t,reveal:t+Math.max(1,c.delay)});
  if((t+1)%c.updateEvery===0||t===c.steps-1){trace.push({t:t+1,fixedLoss:block[0].L/blockN,longLoss:block[1].L/blockN,ewLoss:block[2].L/blockN,windowLoss:block[3].L/blockN,windowCoverage:block[3].auto/blockN,activeWindow:active?c.shortWindow:c.window,effectiveN:models[2].effectiveN[1][0],...(advanced?{multiLoss:block[4].L/blockN,multiCoverage:block[4].auto/blockN,multiWindow:sum(multi.selected.flat())/multi.selected.flat().length,multiMinN:Math.min(...multi.model.effectiveN.flat()),multiAlarm:+(multiAlarm!==null)}:{}),released});block=names.map(initAcc);blockN=0;}
 }
 const summary=names.map((policy,i)=>({policy,rep:unit.rep,shift,coverage:acc[i].auto/c.steps,loss:acc[i].L/c.steps,miss:acc[i].miss/c.steps,false:acc[i].fp/c.steps,preAlarm:i===4?multiPreAlarm:preAlarm,firstAlarm:i===4?multiAlarm:firstAlarm,alarmDelay:(i===4?multiAlarm:firstAlarm)===null||(i===4?multiAlarm:firstAlarm)<switchAt||shift===0?null:(i===4?multiAlarm:firstAlarm)-switchAt,alarmCount:i===4?multiAlarmCount:alarmCount,updates}));
 return {summary,trace,events,calibrationUpdates,classCounts:[pending.filter(v=>v.x===0).length,pending.filter(v=>v.x===1).length],seed,testSeed,initial,finalHistory:history,released,switchAt,firstAlarm,preAlarm,alarmRadius,alphaPer,stationaryGuarantee:shift===0,...(advanced?{lengths,multiAlarm,multiFeature,multiUpdates,alarmPer}:{}),warning:"При стационарном iid законе взвешенная граница действует одновременно по фиксированным схемам и конечным позициям. При сдвиге — эвристическая; прежний сигнал только по первой группе класса X=1. Многомасштабный режим выбирает размер окна отдельно для каждой группы и класса по совместимости L1, использует отдельный бюджет тревоги по всем классам и группам. Выбор из фиксированной семьи учтён в бюджете. Сигнал не означает восстановления сертификата."};
}

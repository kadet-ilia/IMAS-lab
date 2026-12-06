// E2.25. Common-stream, independently calibrated finite-horizon detector comparison.
// Delayed full class-labelled audits only. No detector sees the true change time.
import {validateExt,lawsExt,mixLaw,groupGeometry,point,select,loss,seedFor,draw} from "./extendedModel.js";
import {random,extrem} from "./kernel.js";
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),clip=v=>Math.max(0,Math.min(1,v));
const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
export const DETECTORS=["CUSUM","Page-Hinkley","ADWIN","BOCPD","MMD"];
export const DETECTOR_IDS=["cusum","ph","adwin","bocpd","mmd"];
const cdf=a=>{let s=0;return a.map(v=>s+=v);};
export function validateDetectorStudy(c){
 if(c.family!=="l1"||!int(c.steps,100,20000)||!int(c.window,20,2000)||!int(c.shortWindow,10,c.window)||!int(c.delay,0,2000)||!int(c.updateEvery,1,1000)||!int(c.adaptiveReps,1,30)||!real(c.alarmAlpha,.001,.5)||!int(c.detectorNullRuns,9,499)||!int(c.detectorRunCap,8,128)||!real(c.detectorHazard,.001,.5)||!real(c.detectorSlack,0,.25)||!int(c.adaptiveMinN,2,c.window)||!real(c.adaptiveTargetRadius,.05,2)||!real(c.adaptiveDriftTV,0,1)||!real(c.detectorPowerTarget,.1,.999)||!["step","gradual","variance","recurrent"].includes(c.detectorStress)||!real(c.detectorMinGain,0,1000)||!int(c.detectorGateN,20,2000))throw Error("Некорректные параметры сравнения детекторов");
 if(c.groups.length>8||c.groups.some(n=>n>20)||c.detectorStress==="variance"&&c.groups[0]<2)throw Error("Детекторы: до 8 групп по 20 агентов; дисперсионный сдвиг требует минимум 2 агента в первой группе");
 if(2*(c.detectorNullRuns+2)*(c.steps+2*c.window)*c.groups.length*(c.detectorRunCap+Math.ceil(Math.log2(c.window))+Math.max(...c.groups)+1)*c.adaptiveReps>2e8)throw Error("Превышен бюджет сравнения; уменьшите горизонт, число нулевых прогонов, повторов или длину окна");
 return c;
}
// Bayesian online change point detection: categorical conjugate predictive;
// bounded run length with forced restart at cap, not unbounded BOCPD.
export function createBOCPD(K,cap,hazard,short=3){
 let p=new Float64Array(cap+1);p[0]=1;
 const history=[],counts=new Float64Array(K);
 return {push(j){
  if(!int(j,0,K-1))throw Error("Некорректная категория BOCPD");
  const next=new Float64Array(cap+1),limit=Math.min(history.length,cap);
  counts.fill(0);
  for(let r=0;r<=limit;r++){
   if(r>0)counts[history[history.length-r]]++;
   const h=r===cap?1:hazard,w=p[r];
   // A change before this observation generates it from the fresh prior.
   next[1]+=w*h/K;
   if(r===0)next[1]+=w*(1-h)/K;
   else if(r<cap)next[r+1]+=w*(1-h)*(counts[j]+1)/(r+K);
  }
  const z=sum(next);for(let r=1;r<=cap;r++)next[r]/=z;
  p=next;history.push(j);if(history.length>cap)history.shift();
  return sum(p.slice(1,Math.min(cap,short)+1));
 },state(){return Array.from(p);}};
}
export function createDetectorBank(n,reference,c){
 const K=n+1,ref=seq(K).map(()=>0);for(const j of reference)ref[j]++;
 const N=reference.length,p=ref.map(v=>v/N),mu=sum(p.map((v,j)=>v*j/n)),W=c.window,w=c.shortWindow;
 let count=N,total=sum(reference.map(v=>v/n)),cu=0,cd=0,pu=0,pd=0;
 const queue=new Int32Array(W),prefix=new Float64Array(W+1),recent=new Int32Array(K),bo=createBOCPD(K,c.detectorRunCap,c.detectorHazard,Math.min(3,c.detectorRunCap));
 let seen=0,cumulative=0;
 function addWindow(j){
  if(seen>=w)recent[queue[(seen-w)%W]]--;
  queue[seen%W]=j;recent[j]++;seen++;
  cumulative+=j/n;prefix[seen%(W+1)]=cumulative;
 }
 const suffix=k=>cumulative-prefix[(seen-k)%(W+1)];
 for(const j of reference){addWindow(j);bo.push(j);}
 return {push(j){
  if(!int(j,0,n))throw Error("Некорректный счётчик");
  const y=j/n;cu=Math.max(0,cu+y-mu-c.detectorSlack);cd=Math.max(0,cd+mu-y-c.detectorSlack);
  count++;total+=y;const avg=total/count;
  pu=Math.max(0,pu+y-avg-c.detectorSlack);pd=Math.max(0,pd+avg-y-c.detectorSlack);
  addWindow(j);const length=Math.min(seen,W);
  // Bounded dyadic ADWIN-style scan; O(log W) using the prefix ring.
  let ad=0,mmd=0;
  for(let size=w;size<=length-w;size*=2){
   const l=length-size,r=size,a=(suffix(length)-suffix(size))/l,b=suffix(size)/r;
   ad=Math.max(ad,Math.abs(a-b)/Math.sqrt(1/l+1/r));
  }
  if(length>=w){
   // Biased squared MMD, characteristic delta kernel on finite alphabet.
   for(let i=0;i<K;i++)mmd+=(recent[i]/w-p[i])**2;
   mmd/=1/N+1/w;
  }
  return [Math.max(cu,cd),Math.max(pu,pd),ad,bo.push(j),mmd];
 }};
}
export function calibratedThreshold(maxima,alpha){
 if(!maxima.length||maxima.some(v=>!Number.isFinite(v))||!real(alpha,0,1)||alpha===0)throw Error("Некорректная калибровка порога");
 const k=Math.ceil((maxima.length+1)*(1-alpha));
 return {threshold:k>maxima.length?null:maxima.slice().sort((a,b)=>a-b)[Math.max(0,k-1)],rank:k,level:k>maxima.length?0:(maxima.length+1-k)/(maxima.length+1),N:maxima.length};
}
export function makeBank(c,reference){return reference.map(row=>c.groups.map((n,g)=>createDetectorBank(n,row.map(v=>v[g]),c)));}
function feed(bank,row){return bank[row.x].map((m,g)=>m.push(row.full[g]));}
function maxScores(a,b){for(const scores of b)for(let k=0;k<a.length;k++)a[k]=Math.max(a[k],scores[k]);}
function nullMaxima(c,q,reference,seed){
 const next=detectorStream(c,q,0,seed),bank=makeBank(c,reference),maxima=DETECTORS.map(()=>0);
 for(let t=0;t<c.steps-Math.max(1,c.delay);t++)maxScores(maxima,feed(bank,next(t)));
 return maxima;
}
function referenceRows(c,q,seed){
 const r=random(seed),F=q.map(row=>row.map(cdf));
 return F.map(row=>seq(c.window).map(()=>row.map(a=>draw(a,r()))));
}
export function shiftFraction(c,t,shift){
 const start=Math.floor(c.steps*c.changeAt);
 if(t<start||shift===0)return 0;
 if(c.detectorStress==="gradual")return shift*Math.min(1,(t-start+1)/Math.max(1,Math.floor((c.steps-start)/2)));
 if(c.detectorStress==="recurrent"&&t>=start+Math.floor((c.steps-start)/2))return 0;
 return shift;
}
// A fixed common stream: shared random draws across policies, different seeds
// for reference, null threshold calibration and evaluation.
export function detectorStream(c,q,shift,seed){
 const r=random(seed),F=q.map(row=>row.map(cdf));
 return t=>{
  const x=+(r()<c.prior),a=shiftFraction(c,t,shift),full=[],ix=c.groups.map((n,g)=>{
   const u=r();let j;
   if(x===1&&g===0&&a>0){
    const p0=c.u[1][0],rho=c.rho[0]*c.rhoScale;
    const p=c.detectorStress==="variance"?p0:(1-a)*p0+a*.45;
    const R=c.detectorStress==="variance"?(1-a)*rho+a*(rho>.5?0:1):rho;
    j=draw(cdf(mixLaw(n,p,R)),u);
   }else j=draw(F[x][g],u);
   full.push(j);let m=0,k=0;for(let i=0;i<n;i++)if(r()<1-c.drop){m++;k+=+(i<j);}
   return m*(m+1)/2+k;
  });return {x,full,ix,time:t};
 };
}
// Uniform-in-endpoint and window-length L1 bound, plus explicit externally
// specified TV drift per request. No claim of coverage across an unbounded jump.
export function effectiveCalibration(c,history,t){
 const B=c.groups.length,G=c.groups.map(groupGeometry),out={low:[[],[]],high:[[],[]],hat:[[],[]],radii:[[],[]],effectiveN:[[],[]],driftBias:[[],[]]},selected=[[],[]];let feasible=true;
 const alpha=c.alpha/(2*Math.max(1,c.steps+c.window+1)*c.window*DETECTORS.length);
 for(let x=0;x<2;x++)for(let g=0;g<B;g++){
  const h=history[x],n=c.groups[g],maxN=Math.min(c.window,h.length),counts=seq(n+1).map(()=>0);
  let ages=0,best=null,choice=null;
  for(let N=1;N<=maxN;N++){
   const row=h[h.length-N];counts[row.full[g]]++;ages+=Math.max(0,t-row.time);
   if(N<c.adaptiveMinN)continue;
   const stat=Math.min(2,Math.sqrt(2*Math.log((2**(n+1)-2)*2*B/alpha)/N));
   // Each observation's law differs from current law by TV<=min(1,delta*age).
   // This looser capped mean-age bound remains valid by Jensen.
   const bias=Math.min(2,2*c.adaptiveDriftTV*ages/N),radius=Math.min(2,stat+bias);
   if(!best||radius<best.radius-1e-12)best={N,radius,stat,bias,p:counts.map(v=>v/N)};
   if(!choice&&radius<=c.adaptiveTargetRadius)choice={N,radius,stat,bias,p:counts.map(v=>v/N)};
  }
  const z=choice||best;
  if(!choice)feasible=false;
  selected[x][g]=z?.N??0;
  out.effectiveN[x][g]=z?.N??0;out.radii[x][g]=z?.radius??2;out.driftBias[x][g]=z?.bias??null;out.hat[x][g]=z?.p??null;
  out.low[x][g]=z?G[g].H.map(a=>clip(-extrem(a.map(v=>-v),z.p,z.radius))):G[g].H.map(a=>Math.min(...a));
  out.high[x][g]=z?G[g].H.map(a=>clip(extrem(a,z.p,z.radius))):G[g].H.map(a=>Math.max(...a));
 }
 return {model:out,selected,feasible,alphaPer:alpha};
}
function fixedModel(c,ref){
 const G=c.groups.map(groupGeometry),low=[[],[]],high=[[],[]];
 for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++){
  const n=c.groups[g],p=seq(n+1).map(()=>0);for(const a of ref[x])p[a[g]]+=1/ref[x].length;
  const r=Math.min(2,Math.sqrt(2*Math.log((2**(n+1)-2)*2*c.groups.length/c.alpha)/ref[x].length));
  low[x][g]=G[g].H.map(a=>clip(-extrem(a.map(v=>-v),p,r)));high[x][g]=G[g].H.map(a=>clip(extrem(a,p,r)));
 }return {low,high};
}
const accumulator=()=>({loss:0,coverage:0,miss:0,false:0,withdrawn:0});
function add(z,c,a,x,withdrawn){z.loss+=loss(c,a,x);z.coverage+=+(a!==2);z.miss+=+(a===0&&x===1);z.false+=+(a===1&&x===0);z.withdrawn+=+withdrawn;}
export function detectorStudy(raw,unit){
 const c=validateDetectorStudy(validateExt({...raw,stress:"none",eta:0})),shift=unit.shift;
 if(!real(shift,0,1)||!int(unit.rep,0,100000))throw Error("Некорректная единица сравнения");
 // Disjoint index blocks: never derive the null seed recursively from a test/reference seed.
 const domain=250000+unit.rep*512,seed=seedFor(c.seed,domain),testSeed=seedFor(c.seed,domain+1),nullSeeds=seq(c.detectorNullRuns).map(i=>seedFor(c.seed,domain+2+i)),nullSeed=nullSeeds[0],q=lawsExt(c).nominal,reference=referenceRows(c,q,seed),fixed=fixedModel(c,reference),bank=makeBank(c,reference);
 if(new Set([seed,testSeed,...nullSeeds]).size!==nullSeeds.length+2)throw Error("Коллизия зерна; измените исходное зерно");
 const nullRuns=nullSeeds.map(s=>nullMaxima(c,q,reference,s)),thresholds=DETECTORS.map((name,k)=>({name,...calibratedThreshold(nullRuns.map(a=>a[k]),c.alarmAlpha)}));
 const next=detectorStream(c,q,shift,testSeed),start=Math.floor(c.steps*c.changeAt),pending=[],events=[],trace=[],states=DETECTORS.map(()=>({alarm:null,feature:null,history:[[],[]],model:null,gate:[],gateTimes:[],fitTimes:null,gateAt:null,fitAt:null,status:"nominal",updates:[],gateLower:null})),acc=seq(6).map(accumulator);
 const Lmax=Math.max(c.b,c.f,c.d,c.c),delay=Math.max(1,c.delay);
 let released=0,block=seq(6).map(accumulator),N=0,maxima=DETECTORS.map(()=>0);
 for(let t=0;t<c.steps;t++){
  while(released<pending.length&&pending[released].time+delay<=t){
   const v=pending[released++],scores=feed(bank,v);maxScores(maxima,scores);
   states.forEach((s,k)=>{
    const threshold=thresholds[k].threshold,feature=scores.findIndex(a=>threshold!==null&&a[k]>threshold);
    if(s.alarm===null&&feature>=0){s.alarm=t;s.feature={x:v.x,group:feature+1};s.status="collect";}
    if(s.alarm===null||v.time<=s.alarm)return;
    if(s.status==="collect"){s.history[v.x].push(v);if(s.history[v.x].length>c.window)s.history[v.x].shift();}
    else if(s.status==="gate"&&v.time>s.fitAt){
     const a=select(c,...point(c,s.model,v.ix));s.gate.push(c.c-loss(c,a,v.x));s.gateTimes.push(v.time);
     if(s.gate.length===c.detectorGateN){
      // A single frozen holdout, lower bound on mean improvement over escalation.
      // D=c-L belongs to [c-Lmax,c], with range Lmax. Gate budget alpha/2.
      s.gateLower=sum(s.gate)/s.gate.length-Lmax*Math.sqrt(Math.log(2*DETECTORS.length/c.alpha)/(2*s.gate.length));
      s.gateAt=t;s.status=s.gateLower>=c.detectorMinGain?"admitted":"rejected";
     }
    }
   });
  }
  if(t%c.updateEvery===0)states.forEach(s=>{
   if(s.status!=="collect")return;
   const z=effectiveCalibration(c,s.history,t);
   s.updates.push({t,selected:z.selected,feasible:z.feasible,radii:z.model.radii,driftBias:z.model.driftBias});
   if(z.feasible){s.model=z.model;s.fitAt=t;s.fitTimes=s.history.map(h=>h.map(v=>v.time));s.status="gate";}
  });
  const v=next(t),a0=select(c,...point(c,fixed,v.ix)),actions=[a0,...states.map(s=>s.alarm===null?a0:s.status==="admitted"?select(c,...point(c,s.model,v.ix)):2)];
  actions.forEach((a,i)=>{const revoked=i>0&&states[i-1].alarm!==null&&states[i-1].status!=="admitted";add(acc[i],c,a,v.x,revoked);add(block[i],c,a,v.x,revoked);});
  pending.push(v);events.push({t,x:v.x,ix:v.ix,actions,reveal:t+delay,totalLosses:actions.map(a=>loss(c,a,v.x)),alarms:states.map(s=>s.alarm),phases:states.map(s=>s.status),released});N++;
  if((t+1)%c.updateEvery===0||t===c.steps-1){
   const row={t:t+1,released,fixedLoss:block[0].loss/N};
   states.forEach((s,k)=>{const id=DETECTOR_IDS[k],u=s.updates.at(-1);row[id+"Loss"]=block[k+1].loss/N;row[id+"Score"]=thresholds[k].threshold===null?null:thresholds[k].threshold===0?(maxima[k]>0?2:0):maxima[k]/thresholds[k].threshold;row[id+"N"]=u?Math.min(...u.selected.flat()):null;row[id+"Phase"]=s.status;});
   trace.push(row);block=seq(6).map(accumulator);N=0;
  }
 }
 const summary=["Фиксированная M6",...DETECTORS].map((policy,i)=>{
  const s=i?states[i-1]:null,alarm=s?.alarm??null,detected=shift>0&&alarm!==null&&alarm>=start;
  return {policy,rep:unit.rep,shift,...Object.fromEntries(Object.entries(acc[i]).map(([k,v])=>[k,v/c.steps])),preAlarm:+(alarm!==null&&(shift===0||alarm<start)),firstAlarm:alarm,alarmDelay:detected?alarm-start:null,detected:+detected,fitAt:s?.fitAt??null,gateAt:s?.gateAt??null,recoveryAccepted:+(s?.status==="admitted"),phase:s?.status??"nominal",gateLower:s?.gateLower??null,threshold:i?thresholds[i-1].threshold:null,calibratedLevel:i?thresholds[i-1].level:null,updates:s?.updates.length??0};
 });
 return {unit,summary,trace,events,seed,nullSeed,nullSeeds,testSeed,reference,nullRuns,thresholds,maxima,switchAt:start,secondAt:unit.shift>0&&c.detectorStress==="recurrent"?start+Math.floor((c.steps-start)/2):null,released,detectors:states.map((s,k)=>({name:DETECTORS[k],alarm:s.alarm,feature:s.feature,phase:s.status,fitAt:s.fitAt,gateAt:s.gateAt,gate:s.gate,gateTimes:s.gateTimes,fitTimes:s.fitTimes,gateLower:s.gateLower,updates:s.updates})),warning:"Конечный сравнительный стенд: общий синтетический поток; пороги по независимым нулевым максимумам. ADWIN — ограниченный двоичный скан окна, BOCPD — категориальная модель с принудительным перезапуском на предельной длине. Гарантия ранга только для синтетического обменного нуля; уровень на каждый детектор отдельно. После сигнала новая калибровка по раскрытым аудитам, выбор минимального достаточного эффективного объёма, независимый фиксированный допуск. Условные границы дрейфа требуют внешнего TV-ограничения и независимости; при скачке или продолжающемся дрейфе полевой сертификат не заявляется. Повторный сдвиг после допуска не отслеживается этим сравнительным протоколом; для повторного отзыва используется E2.23."};
}
// Exact one-sided binomial bounds (inversion of binomial tails).
// Here n <= 30 by the experiment design; recurrence is well conditioned.
export function binomialOneSided(k,n,alpha){
 if(!int(n,1,100)||!int(k,0,n)||!real(alpha,0,1)||alpha===0||alpha===1)throw Error("Некорректный биномиальный интервал");
 function lower(j){
  if(j===0)return 0;
  function tail(p){
   let coeff=1,z=0;
   for(let i=0;i<=n;i++){if(i>=j)z+=coeff*p**i*(1-p)**(n-i);coeff*= (n-i)/(i+1);}
   return z;
  }
  let l=0,u=1;for(let i=0;i<60;i++){const m=(l+u)/2;if(tail(m)<alpha)l=m;else u=m;}
  return Math.max(0,l-1e-14);
 }
 return [lower(k),Math.min(1,1-lower(n-k))];
}
export function detectorSummary(c,records){
 const groups=new Map();
 for(const r of records)for(const v of r.summary){const k=JSON.stringify([v.policy,v.shift]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(v);}
 const rows=[...groups.values()].map(a=>{
  const v=a[0],mean=k=>sum(a.map(r=>r[k]))/a.length,det=a.filter(r=>r.detected),isDetector=v.policy!=="Фиксированная M6";
  // Independent repetitions within each fixed configuration. Separate
  // 15 one-sided claims: 5 null false alarms, 5 alternative early alarms, 5 powers.
  const aBound=c.alpha/15,power=v.shift>0&&isDetector?mean("detected"):null,falseAlarm=isDetector?mean("preAlarm"):null,powerLower=power===null?null:binomialOneSided(sum(a.map(r=>r.detected)),a.length,aBound)[0],falseAlarmUpper=falseAlarm===null?null:binomialOneSided(sum(a.map(r=>r.preAlarm)),a.length,aBound)[1];
  return {policy:v.policy,shift:v.shift,reps:a.length,coverage:mean("coverage"),loss:mean("loss"),miss:mean("miss"),false:mean("false"),withdrawn:mean("withdrawn"),falseAlarm,falseAlarmUpper,detectionRate:power,powerLower,powerTarget:power===null?null:c.detectorPowerTarget,powerConfirmed:power===null?null:powerLower>=c.detectorPowerTarget,alarmDelay:det.length?sum(det.map(r=>r.alarmDelay))/det.length:null,recoveryAccepted:mean("recoveryAccepted"),updates:mean("updates")};
 });
 return {rows,aux:(records.find(r=>r.unit.shift>0)||records[0]).trace};
}

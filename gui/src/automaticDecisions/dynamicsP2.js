import {windowFingerprint,verifiedLedger} from "./dynamicsP0Audit.js";
// P2 prospective synthetic scenario protocol. The historical E2 kernels are not replaced.
// All oracle quantities are computed after decisions, from the synthetic law.
export const DYN_P2_SCHEMA="e2-dynamics-p2-1";
export const DYN_SCENARIOS=[["stationary","Стационарный закон"],["step","Резкий сдвиг"],["gradual","Постепенный дрейф"],["recurrent","Сдвиг с возвратом"],["periodic","Периодическое переключение"],["multiphase","Многофазный сдвиг"],["variance","Изменение дисперсии"],["markov","Марковское переключение"]];
export const DYN_P2_DEFAULTS={dynScenario:"step",dynCompound:false,dynPeriod:100,dynSwitchProbability:.03,dynGateN:100,dynGateAttempts:2,dynViolationMax:.01,dynWindow:60,dynP2Reps:3};
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),clip=x=>Math.min(1,Math.max(0,x)),finite=Number.isFinite,avg=a=>a.length?sum(a)/a.length:null,ratio=(a,b)=>b>0?a/b:null;
const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const real=(v,a,b)=>finite(v)&&v>=a&&v<=b;
const seedOf=(s,i)=>((s+Math.imul(i+1,0x9e3779b9))>>>0)||1;
export function p2Random(seed){let s=seed>>>0;return ()=>{s=(s+0x6D2B79F5)>>>0;let z=s;z=Math.imul(z^z>>>15,z|1);z^=z+Math.imul(z^z>>>7,z|61);return ((z^z>>>14)>>>0)/4294967296;};}
export function validateDynamicsP2(raw){
 const c={...DYN_P2_DEFAULTS,...raw};
 if(!DYN_SCENARIOS.some(v=>v[0]===c.dynScenario)||typeof c.dynCompound!=="boolean"||!integer(c.dynPeriod,10,20000)||!real(c.dynSwitchProbability,.001,1)||!integer(c.dynGateN,20,2000)||!integer(c.dynGateAttempts,1,5)||!real(c.dynViolationMax,0,1)||!integer(c.dynWindow,10,500)||!integer(c.dynP2Reps,1,30)||!integer(c.steps,100,20000)||!integer(c.delay,0,2000)||!integer(c.updateEvery,1,1000)||!real(c.changeAt,.1,.9)||!real(c.shift,0,1)||!real(c.prior,1e-8,1-1e-8)||!real(c.drop,0,1)||!real(c.alpha,1e-8,.5)||!real(c.alarmAlpha,1e-8,.5)||!integer(c.seed,1,4294967295))throw Error("Некорректный план P2 динамики");
 if(c.family!=="l1"||!Array.isArray(c.groups)||c.groups.length<1||c.groups.length>4||c.groups.some(n=>!integer(n,1,12))||!Array.isArray(c.u)||c.u.length!==2||c.u.some(a=>a.length!==c.groups.length||a.some(p=>!real(p,0,1)))||c.rho?.length!==c.groups.length||c.rho.some(p=>!real(p,0,1))||!real(c.rhoScale,0,1)||c.dynScenario==="variance"&&c.groups[0]<2)throw Error("P2: L1, 1–4 группы до 12 агентов; variance требует n>=2");
 if(![c.b,c.f,c.d,c.c].every(v=>real(v,0,1000))||!(c.b>c.d&&c.f>c.d)||!real(c.dynRiskMax,0,1e6)||!real(c.dynCoverageMin,0,1)||!real(c.dynFNMax,0,1)||!real(c.dynFPMax,0,1))throw Error("Некорректные цены / критерии P2");
 if(c.dynScenario==="variance"&&c.dynCompound)throw Error("Дисперсионный контроль требует неизменного prior, среднего и доставки");
 return c;
}
export function dynamicsP2Plan(raw){const c=validateDynamicsP2(raw);return seq(c.dynP2Reps).flatMap(rep=>(c.dynScenario==="stationary"||c.shift===0?[0]:[0,c.shift]).map(shift=>({kind:"scenarioP2",rep,shift})));}
// Exogenous regime schedule: no test outcomes or policy outputs affect it.
export function scenarioSchedule(c,shift,seed){
 const r=p2Random(seed),start=Math.floor(c.steps*c.changeAt),remain=c.steps-start,kind=c.dynScenario;let markov=0;
 const levels=seq(c.steps).map(t=>{
  const u=r(); // consume every time, including the stationary control
  if(t<start||shift===0||kind==="stationary")return 0;
  const j=t-start;
  if(kind==="gradual")return shift*Math.min(1,(j+1)/Math.max(1,Math.floor(remain/2)));
  if(kind==="recurrent")return j<Math.floor(remain/2)?shift:0;
  if(kind==="periodic")return Math.floor(j/c.dynPeriod)%2===0?shift:0;
  if(kind==="multiphase")return shift*[.5,1,.25][Math.min(2,Math.floor(3*j/remain))];
  if(kind==="markov"){if(j===0)markov=1;else if(u<c.dynSwitchProbability)markov=1-markov;return shift*markov;}
  return shift;
 });
 const changes=levels.flatMap((v,t)=>t>0&&v!==levels[t-1]&&(kind!=="gradual"||levels[t-1]===0)?[t]:[]);
 return {levels,changes,continuous:kind==="gradual",seed};
}
const choose=(n,k)=>{if(k<0||k>n)return 0;let p=1;for(let i=1;i<=Math.min(k,n-k);i++)p=p*(n-i+1)/i;return p;};
export function mixtureLaw(n,p,r){return seq(n+1).map(j=>(1-r)*choose(n,j)*p**j*(1-p)**(n-j)+r*((j===0?1-p:0)+(j===n?p:0)));}
export function scenarioLaw(c,a){
 const variance=c.dynScenario==="variance",compound=c.dynCompound&&!variance,prior=compound?(1-a)*c.prior+a*.65:c.prior,drop=compound?(1-a)*c.drop+a*.7:c.drop;
 const laws=c.u.map((row,x)=>row.map((p,g)=>{
  const rho=c.rho[g]*c.rhoScale;
  const affected=compound||x===1&&g===0;
  const u=affected&&!variance?(1-a)*p+a*.45:p;
  const r=affected&&(variance||compound)?(1-a)*rho+a*(rho>.5?0:1):rho;
  return mixtureLaw(c.groups[g],u,r);
 }));
 return {prior,drop,laws};
}
function draw(p,u){let a=0;for(let j=0;j<p.length-1;j++){a+=p[j];if(u<a)return j;}return p.length-1;}
function sample(c,law,r,forced=null){
 const z=r(),x=forced===null?+(z<law.prior):forced,full=[],obs=[];
 c.groups.forEach((n,g)=>{const j=draw(law.laws[x][g],r());full.push(j);let m=0,k=0;for(let i=0;i<n;i++)if(r()>=law.drop){m++;k+=+(i<j);}obs.push([m,k]);});
 return {x,full,obs};
}
function hyper(n,m,k,j){return choose(j,k)*choose(n-j,m-k)/choose(n,m);}
const geometry=n=>seq(n+1).flatMap(m=>seq(m+1).map(k=>seq(n+1).map(j=>hyper(n,m,k,j))));
const index=([m,k])=>m*(m+1)/2+k;
// At the nominal MCAR observation model, delivery cancels from posterior.
export function truePosterior(c,law,obs){
 const p=[1-law.prior,law.prior].map((prior,x)=>prior*c.groups.reduce((s,n,g)=>s*sum(law.laws[x][g].map((v,j)=>v*hyper(n,...obs[g],j))),1));
 return p[0]+p[1]>0?p[1]/(p[0]+p[1]):null;
}
export function effectiveSize(w){return sum(w)**2/sum(w.map(x=>x*x));}
export function matchedDecay(window){
 let lo=0,hi=1;for(let i=0;i<64;i++){const m=(lo+hi)/2,w=seq(2*window).map(j=>m**(2*window-1-j));if(effectiveSize(w)<window)lo=m;else hi=m;}return (lo+hi)/2;
}
// Exact linear extreme over a discrete L1 ball: move probability mass
// from the lowest value to the highest, at most radius/2.
export function l1Extreme(h,p,radius){
 const q=p.slice(),ids=seq(h.length).sort((a,b)=>h[a]-h[b]);let l=0,u=ids.length-1,b=Math.min(1,radius/2);
 while(l<u&&b>1e-14){const i=ids[l],j=ids[u];if(h[j]<=h[i])break;const z=Math.min(q[i],1-q[j],b);q[i]-=z;q[j]+=z;b-=z;if(q[i]<1e-14)l++;if(q[j]>1-1e-14)u--;}
 return sum(q.map((v,i)=>v*h[i]));
}
function fit(c,history,window,decay,G,alpha){
 const hat=[],low=[],high=[],ess=[];
 for(let x=0;x<2;x++){
  const a=history[x].slice(-window),w=a.map((_,i)=>decay**(a.length-1-i)),W=sum(w),N=effectiveSize(w);if(!a.length)throw Error("Empty calibration");
  ess[x]=N;hat[x]=[];low[x]=[];high[x]=[];
  c.groups.forEach((n,g)=>{const p=seq(n+1).map(()=>0);a.forEach((v,i)=>p[v.full[g]]+=w[i]/W);hat[x][g]=p;
   const rad=Math.min(2,Math.sqrt(2*Math.log((2**(n+1)-2)*2*c.groups.length/alpha)/N));
   low[x][g]=G[g].map(h=>clip(-l1Extreme(h.map(v=>-v),p,rad)));
   high[x][g]=G[g].map(h=>clip(l1Extreme(h,p,rad)));
  });
 }
 return {hat,low,high,ess};
}
function decision(c,T,obs){
 const ix=obs.map(index),lo=[1-c.prior,c.prior].map((p,x)=>p*ix.reduce((s,i,g)=>s*T.low[x][g][i],1)),hi=[1-c.prior,c.prior].map((p,x)=>p*ix.reduce((s,i,g)=>s*T.high[x][g][i],1));
 if(hi[0]+hi[1]===0)return 2;
 const l=lo[1]+hi[0]>0?lo[1]/(lo[1]+hi[0]):hi[0]===0?1:0,u=hi[1]+lo[0]>0?hi[1]/(hi[1]+lo[0]):hi[1]===0?0:1,theta=c.f/(c.b+c.f-c.d);
 return u<theta&&c.b*u<=c.c?0:l>theta&&c.f+(c.d-c.f)*l<=c.c?1:2;
}
const loss=(c,a,x)=>a===2?c.c:a===0?c.b*x:x?c.d:c.f;
function metrics(c,rows,actions){const N=rows.length,n1=sum(rows.map(v=>v.x)),n0=N-n1,miss=rows.filter((v,i)=>v.x===1&&actions[i]===0).length,fp=rows.filter((v,i)=>v.x===0&&actions[i]===1).length;return {n:N,n0,n1,coverage:avg(actions.map(a=>+(a!==2))),loss:avg(rows.map((v,i)=>loss(c,actions[i],v.x))),miss:miss/N,false:fp/N,fn:ratio(miss,n1),fp:ratio(fp,n0)};}
function gate(c,rows,T){
 const gateActions=rows.map(v=>decision(c,T,v.obs)),m=metrics(c,rows,gateActions),level=c.alpha/(4*c.dynGateAttempts),h=n=>n?Math.sqrt(Math.log(1/level)/(2*n)):null,Lmax=Math.max(c.b,c.f,c.d,c.c);
 const bound={loss:m.loss+Lmax*h(m.n),coverage:Math.max(0,m.coverage-h(m.n)),fn:m.n1?Math.min(1,m.fn+h(m.n1)):null,fp:m.n0?Math.min(1,m.fp+h(m.n0)):null};
 return {metrics:m,bound,level,gateActions,accepted:bound.loss<=c.dynRiskMax&&bound.coverage>=c.dynCoverageMin&&bound.fn!==null&&bound.fn<=c.dynFNMax&&bound.fp!==null&&bound.fp<=c.dynFPMax,scope:"iid_frozen_holdout_only"};
}
export const P2_POLICIES=["P2: фиксированная M6","P2: равномерное окно","P2: EW равный N_eff","P2: отзыв и контрольный допуск"];
export function evaluateDynamicsP2(raw,unit){
 const c=validateDynamicsP2(raw);if(!integer(unit.rep,0,c.dynP2Reps-1)||!real(unit.shift,0,1))throw Error("P2 unit");
 const W=c.dynWindow,decay=matchedDecay(W),seeds={history:seedOf(c.seed,100000+unit.rep*4),stream:seedOf(c.seed,100001+unit.rep*4),regime:seedOf(c.seed,100002+unit.rep*4)},schedule=scenarioSchedule(c,unit.shift,seeds.regime);
 const nominal=scenarioLaw(c,0),hr=p2Random(seeds.history),rng=p2Random(seeds.stream),G=c.groups.map(geometry),history=[0,1].map(x=>seq(2*W).map((_,i)=>({...sample(c,nominal,hr,x),time:i-2*W})));
 // Deterministic suffix families over all potential class endpoints, not just
 // observed update times. Uniform guarantees only under the nominal iid model.
 const level=c.alpha/(3*(2*W+c.steps+1)),fixed=fit(c,history,W,1,G,level);
 let sliding=fixed,ew=fit(c,history,2*W,decay,G,level),active=fixed,phase="nominal",released=0,firstAlarm=null,fitAt=null,gateAt=null,fitModel=null,gateRows=[],attempt=0,trainStart=null,alarmRef=history[1].slice(-W),alarmRefKind="historical";
 const pending=[],events=[],trace=[],transitions=[],alarms=[],gates=[],updates=[];
 const mean=a=>avg(a.map(v=>v.full[0]/c.groups[0])),looks=Math.ceil(c.steps/c.updateEvery)+1;
 const alarmBound=Math.sqrt(Math.log(4*looks/c.alarmAlpha)/(2*W))*2,delay=Math.max(1,c.delay);
 function setPhase(t,p,reason){phase=p;transitions.push({t,phase:p,reason,attempt});}
 const cached=new Map(),lawAt=a=>{if(!cached.has(a))cached.set(a,scenarioLaw(c,a));return cached.get(a);};
 for(let t=0;t<c.steps;t++){
  while(released<pending.length&&pending[released].reveal<=t){
   const v=pending[released++];history[v.x].push(v);if(history[v.x].length>2*W)history[v.x].shift();
   if(phase==="validate"&&v.time>fitAt){gateRows.push(v);if(gateRows.length===c.dynGateN){const g=gate(c,gateRows,fitModel);gateAt=t;gates.push({at:t,fitAt,attempt,times:gateRows.map(z=>z.time),...g});if(g.accepted){active=fitModel;alarmRef=history[1].slice(-W);alarmRefKind="adaptive";setPhase(t,"admitted","fresh_holdout_pass");}else if(attempt<c.dynGateAttempts){trainStart=t;setPhase(t,"train","holdout_rejected");}else setPhase(t,"exhausted","holdout_rejected");}}
  }
  if(t%c.updateEvery===0){
   sliding=fit(c,history,W,1,G,level);ew=fit(c,history,2*W,decay,G,level);
   const score=Math.abs(mean(history[1].slice(-W))-mean(alarmRef));
   if((phase==="nominal"||phase==="admitted")&&score>alarmBound){firstAlarm??=t;alarms.push({t,score,threshold:alarmBound,reference:alarmRefKind});trainStart=t;setPhase(t,attempt<c.dynGateAttempts?"train":"exhausted","alarm");}
   if(phase==="train"&&history.every(h=>h.slice(-W).every(v=>v.time>trainStart))){attempt++;fitAt=t;fitModel=sliding;gateRows=[];setPhase(t,"validate","post_alarm_fit");}
   updates.push({t,released,uniformESS:sliding.ess.slice(),ewESS:ew.ess.slice(),fitLast:Math.max(...history.flat().map(v=>v.time)),fitInput:history.map(h=>({uniform:windowFingerprint(h.slice(-W).map(v=>v.time)),ew:windowFingerprint(h.map(v=>v.time))})),phase,score,threshold:alarmBound});
  }
  const law=lawAt(schedule.levels[t]),v=sample(c,law,rng),actions=[decision(c,fixed,v.obs),decision(c,sliding,v.obs),decision(c,ew,v.obs),phase==="nominal"||phase==="admitted"?decision(c,active,v.obs):2];
  // Oracle knows current exogenous regime; never used to update or gate.
  const posterior=truePosterior(c,law,v.obs),risks=[c.b*posterior,c.f+(c.d-c.f)*posterior];
  const riskViolation=actions.map(a=>a===2?0:posterior===null?null:+(risks[a]>c.c+1e-10));
  const preferenceViolation=actions.map(a=>a===2?0:posterior===null?null:+(risks[a]>=risks[1-a]-1e-10));
  events.push({t,x:v.x,obs:v.obs,level:schedule.levels[t],phase,actions,totalLosses:actions.map(a=>loss(c,a,v.x)),riskViolation,preferenceViolation,oraclePosterior:posterior,reveal:t+delay,released});
  pending.push({...v,time:t,reveal:t+delay});
  if((t+1)%c.updateEvery===0||t+1===c.steps){const start=trace.at(-1)?.t??0,a=events.slice(start,t+1);trace.push({t:t+1,fixedLoss:avg(a.map(v=>v.totalLosses[0])),uniformLoss:avg(a.map(v=>v.totalLosses[1])),ewLoss:avg(a.map(v=>v.totalLosses[2])),guardLoss:avg(a.map(v=>v.totalLosses[3])),effectiveN:Math.min(...ew.ess),uniformN:Math.min(...sliding.ess),score:updates.at(-1).score,threshold:alarmBound,released,level:schedule.levels[t]});}
 }
 const summary=P2_POLICIES.map((policy,j)=>({...metrics(c,events,events.map(v=>v.actions[j])),policy,rep:unit.rep,shift:unit.shift,violation:events.every(v=>finite(v.riskViolation[j]))?avg(events.map(v=>v.riskViolation[j])):null,preferenceViolation:events.every(v=>finite(v.preferenceViolation[j]))?avg(events.map(v=>v.preferenceViolation[j])):null,firstAlarm:j===3?firstAlarm:null,alarmDelay:j===3&&firstAlarm!==null&&schedule.changes.length&&firstAlarm>=schedule.changes[0]?firstAlarm-schedule.changes[0]:null}));
 return {unit,summary,trace,events,updates,alarms,gates,transitions,seeds,switchAt:schedule.changes[0]??null,changePoints:schedule.changes,continuous:schedule.continuous,decay,alarmBound,scope:{oracle:"synthetic_regime_known_conditional_decision_risk",calibration:"nominal_iid_fixed_suffix_family_only",gate:"fresh_frozen_holdout_iid_only",alarm:"first_historical_reference_nominal_iid_only",operationalApproval:false},warning:"P2: синтетический режим, общий поток, известная текущая среда только для оракульной оценки. Равный эффективный объём W и EW(2W). Пять критериев восстановления описательные, не сертификат. При дрейфе/адаптивном эталоне гарантия тревоги и переноса допуска не заявляется. Цена получения полной задержанной метки не моделируется."};
}
// Exact one-sided sign test, ties retained as failures for a conservative
// predeclared test of P(gain>delta)>1/2. Holm controls FWER across fixed hypotheses.
export function signTail(k,n){if(!integer(k,0,n)||!integer(n,1,1000))throw Error("invalid sign test");let p=0;for(let j=k;j<=n;j++){let log=-n*Math.log(2);for(let i=1;i<=Math.min(j,n-j);i++)log+=Math.log(n-i+1)-Math.log(i);p+=Math.exp(log);}return Math.min(1,p);}
export function holm(rows,alpha=.05){if(!real(alpha,0,1)||rows.some(r=>!real(r.p,0,1)))throw Error("invalid Holm input");let adjusted=0;const out=rows.map((r,i)=>({...r,i})).sort((a,b)=>a.p-b.p||a.i-b.i).map((r,i)=>{adjusted=Math.max(adjusted,Math.min(1,(rows.length-i)*r.p));return {...r,adjusted,reject:adjusted<=alpha};});return out.sort((a,b)=>a.i-b.i).map(({i,...r})=>r);}
export function scientificProtocol(records,expected,alpha=.05,evidence=null){
 const key=u=>JSON.stringify([u.kind,u.rep,u.shift]),actual=records.map(r=>key(r.unit)),complete=expected.length>0&&new Set(expected.map(key)).size===expected.length&&actual.length===expected.length&&new Set(actual).size===actual.length&&expected.every(u=>actual.includes(key(u)));
 const shifts=[...new Set(expected.map(u=>u.shift))],rows=[];
 for(const shift of shifts)for(const policy of P2_POLICIES.slice(1)){
  const a=records.filter(r=>r.unit.shift===shift),n=expected.filter(u=>u.shift===shift).length,gains=a.map(r=>{const ctrl=r.summary?.find(v=>v.policy===P2_POLICIES[0]),v=r.summary?.find(v=>v.policy===policy);return finite(ctrl?.loss)&&finite(v?.loss)?ctrl.loss-v.loss:null;});
  const valid=complete&&gains.length===n&&gains.every(finite);
  rows.push({shift,policy,n,observed:gains.filter(finite).length,gain:valid?avg(gains):null,positive:valid?gains.filter(v=>v>0).length:null,p:valid?signTail(gains.filter(v=>v>0).length,n):null});
 }
 const integrity=evidence!==null&&evidence.complete&&evidence.ledgerChecks.length===expected.length*P2_POLICIES.length&&records.every(r=>P2_POLICIES.length===r.summary?.length&&P2_POLICIES.every(p=>r.summary.filter(v=>v.policy===p).length===1)&&P2_POLICIES.every(p=>evidence.ledgerChecks.filter(v=>v.key===JSON.stringify([p,r.unit.shift])&&v.rep===r.unit.rep).length===1))&&evidence.ledgerChecks.every(v=>verifiedLedger(v,true));
 const tested=complete&&integrity&&rows.every(r=>finite(r.p))?holm(rows,alpha):rows.map(r=>({...r,gain:integrity?r.gain:null,positive:integrity?r.positive:null,p:integrity?r.p:null,adjusted:null,reject:null}));
 const detection=shifts.map(shift=>{const a=records.filter(r=>r.unit.shift===shift),n=expected.filter(u=>u.shift===shift).length,ok=complete&&integrity&&a.length===n;const falseAlarms=a.filter(r=>r.alarms.some(z=>r.changePoints.length===0||z.t<r.changePoints[0])).length,detected=a.filter(r=>r.changePoints.length&&r.alarms.length&&r.alarms[0].t>=r.changePoints[0]&&r.alarms[0].t<(r.changePoints[1]??r.events.length)),delays=detected.map(r=>r.alarms[0].t-r.changePoints[0]);const h=ok?Math.sqrt(Math.log(1/.05)/(2*n)):null;return {shift,n,falseAlarms:ok?falseAlarms:null,falseAlarmUpper:ok?Math.min(1,falseAlarms/n+h):null,detected:ok&&shift>0?detected.length:null,notDetected:ok&&shift>0?n-detected.length:null,delayN:ok&&shift>0?delays.length:null,powerLower:ok&&shift>0?Math.max(0,detected.length/n-h):null,conditionalDelay:ok&&shift>0?avg(delays):null,scope:"first_alarm_first_episode_pointwise_Hoeffding"};});
 return {schema:DYN_P2_SCHEMA,complete,integrity,hypotheses:tested,detection,alpha,scope:"prespecified_fixed_synthetic_configuration_only",scientificAcceptance:false,operationalApproval:false};
}

// Shared primitives for a separate, prospective research protocol. Historical runner unchanged.
export {sample as researchSample,geometry as researchGeometry,fit as researchFit,decision as researchDecision,gate as researchGate};

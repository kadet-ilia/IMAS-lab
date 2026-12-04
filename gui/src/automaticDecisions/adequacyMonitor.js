// E2.23/E2.25: finite-horizon multiscale scan and a change-start mixture
// e-process. All monitor features are available at arrival or delayed label.
// Calibration of the reference is independent of the fixed decision rule.
import {validateExt,lawsExt,calibration,tables,point,select,loss,sampler,seedFor,mixLaw} from "./extendedModel.js";
import {weightedTables} from "./adaptiveNext.js";
import {random} from "./kernel.js";
import {pairedDependenceMonitor} from "./dependenceMonitor.js";
import {createRecovery} from "./recoveryCalibration.js";
import {higherOrderSampler,fullCellFeatures,tripleParityFeatures,subsetParityFeatures} from "./higherOrderMonitor.js";
import {HT_KEYS,auditSelection,riskVector,createAuditAccounting} from "./selectiveAudit.js";
const sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>sum(a)/a.length,clip=v=>Math.max(0,Math.min(1,v));
const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const BETS=[.25,.5,1,2,4,8];
function logAdd(a,b){if(a===-Infinity)return b;if(b===-Infinity)return a;const m=Math.max(a,b);return m+Math.log1p(Math.exp(Math.min(a,b)-m));}
export function referenceInterval(values,F,alpha,range=1){
 if(!Number.isFinite(range)||range<=0||range>1||values.some(v=>!real(v,0,range)))throw Error("Некорректный эталонный диапазон");
 if(!values.length)return [0,range];
 const p=mean(values),h=range*Math.sqrt(Math.log(4*F/alpha)/(2*values.length));
 return [Math.max(0,p-h),Math.min(range,p+h)];
}
// Each feature is its own stream; the reference event and monitor event
// receive alpha/2 each. E-values are averaged across directions and bets,
// with equal mass on every possible start index 1..H (unstarted mass = 1).
export function featureMonitor(reference,F,H,windows,alpha,referenceRange=1){
 const [lo,hi]=referenceInterval(reference,F,alpha,referenceRange),prefix=[0],logs=BETS.flatMap(()=>[-Infinity,-Infinity]),logH=Math.log(H),threshold=Math.log(2*F/alpha),unique=[...new Set(windows)];
 let n=0,scanHit=false,eHit=false;
 return {lo,hi,referenceN:reference.length,push(v){
  if(!real(v,0,1)||n>=H)throw Error("Некорректный поток мониторинга");
  n++;prefix.push(prefix.at(-1)+v);let scan=0;
  for(const w of unique)if(n>=w){const m=(prefix[n]-prefix[n-w])/w,h=Math.sqrt(Math.log(4*F*H*unique.length/alpha)/(2*w));scan=Math.max(scan,(m-hi)/h,(lo-m)/h);}
  scanHit||=scan>1;
  for(let j=0;j<BETS.length;j++){const l=BETS[j];logs[2*j]=logAdd(logs[2*j],-logH)+l*(v-hi)-l*l/8;logs[2*j+1]=logAdd(logs[2*j+1],-logH)+l*(lo-v)-l*l/8;}
  const idle=n<H?Math.log1p(-n/H):-Infinity,logE=logAdd(idle,logs.reduce(logAdd,-Infinity)-Math.log(logs.length));
  eHit||=logE>=threshold;
  return {scan,logE,scanHit,eHit,n};
 }};
}
function features(c,G,row,a,includeLabelled=true){
 const mk=row.ix.map((i,g)=>G[g].pairs[i]),k=mk.map(([m,k],g)=>k/c.groups[g]),m=mk.map(([m],g)=>m/c.groups[g]),v=[mean(m),mean(k),+(a!==2)];
 const names=["delivery","positive","auto"],labelled=[];
 if(!includeLabelled)return {arrival:names.map((k,i)=>[k,v[i]]),labelled:[]};
 for(let g=0;g<k.length;g++){labelled.push(["k"+g,k[g]],["m"+g,m[g]],["square"+g,k[g]**2]);}
 for(let g=0;g<k.length;g++)for(let j=g+1;j<k.length;j++)labelled.push(["pair"+g+"_"+j,k[g]*k[j]]);
 if(["joint","contrast","omnibus"].includes(c.monitorDependence))labelled.push(...fullCellFeatures(c.groups,row.full,c.monitorDependence==="omnibus"?512:128));
 if(c.monitorDependence==="contrast")labelled.push(...tripleParityFeatures(c.groups,row.full));
 if(c.monitorDependence==="omnibus")labelled.push(...subsetParityFeatures(c.groups,row.full));
 const Lmax=Math.max(c.b,c.f,c.d,c.c);labelled.push(["loss",loss(c,a,row.x)/Lmax],["autoLoss",a===2?0:loss(c,a,row.x)/Lmax]);
 return {arrival:names.map((k,i)=>[k,v[i]]),labelled:labelled.map(([k,v])=>["x"+row.x+":"+k,v])};
}
function featureKeys(c){const k=["delivery","positive","auto"];for(const x of [0,1]){for(let g=0;g<c.groups.length;g++)for(const p of ["k","m","square"])k.push("x"+x+":"+p+g);for(let g=0;g<c.groups.length;g++)for(let j=g+1;j<c.groups.length;j++)k.push("x"+x+":pair"+g+"_"+j);if(["joint","contrast","omnibus"].includes(c.monitorDependence))for(const [name] of fullCellFeatures(c.groups,c.groups.map(()=>0),c.monitorDependence==="omnibus"?512:128))k.push("x"+x+":"+name);if(c.monitorDependence==="contrast")for(const [name] of tripleParityFeatures(c.groups,c.groups.map(()=>0)))k.push("x"+x+":"+name);if(c.monitorDependence==="omnibus")for(const [name] of subsetParityFeatures(c.groups,c.groups.map(()=>0)))k.push("x"+x+":"+name);k.push("x"+x+":loss","x"+x+":autoLoss");}if(c.monitorAuditMode==="selective")k.push(...HT_KEYS.map(k=>"ht:"+k));return k;}
// One independent post-admission e-process for the frozen recovered policy.
// The validation block is fixed before the gate; no conditional error claim
// given acceptance. New reference and monitoring events share a separate budget.
export function createRecoveryGuard(reference,c,alpha,at){
 const monitor=featureMonitor(reference,1,c.steps,[c.shortWindow,c.window],alpha);
 let alarm=null,n=0,logE=0;
 return {
  push(v,time,reveal){if(time<=at||alarm!==null)return;const a=monitor.push(v);n=a.n;logE=Math.max(logE,a.logE);if(a.eHit)alarm=reveal;},
  status(){return {at,alarm,n,logE,lo:monitor.lo,hi:monitor.hi,referenceN:monitor.referenceN,alpha};}
 };
}
export function validateMonitor(c){
 if(c.family!=="l1"||!["drift","driftAll","cross","mnar","biasedMask","higherOrder"].includes(c.monitorStress)||!int(c.monitorRef,200,20000)||!int(c.monitorReps,1,30)||!int(c.shortWindow,10,c.window)||!int(c.monitorMin,10,c.window)||!real(c.alarmAlpha,1e-6,.5)||c.groups.length>8||c.m>20000)throw Error("Мониторинг: L1, до 8 групп, M до 20000, проверьте окна и параметры");
 if(!["legacy","paired","joint","contrast","omnibus"].includes(c.monitorDependence??"legacy")||c.monitorStress==="higherOrder"&&!int(c.monitorOrder??3,3,c.groups.length))throw Error("Контроль зависимости: некорректный режим или менее трёх групп");
 if(!["full","selective"].includes(c.monitorAuditMode??"full")||!real(c.monitorAuditBase??.5,.05,1)||!real(c.monitorAuditPriority??1,0,1)||!real(c.monitorAuditCost??0,0,1000))throw Error("Некорректный дизайн получения меток");
 if((c.steps+c.monitorRef)*featureKeys(c).length*c.monitorReps>1e8||c.steps/c.updateEvery*c.groups.reduce((s,n)=>s+(n+1)*(n+2)/2,0)*c.monitorReps>2e7)throw Error("Превышен бюджет мониторинга");
 if(!["off","on"].includes(c.monitorRecoveryGuard??"off"))throw Error("Некорректный контроль повторного отзыва");
 if(!["off","latent","observed","observedKL"].includes(c.monitorRecovery??"off"))throw Error("Некорректный режим восстановления");
 if(c.monitorRecovery&&c.monitorRecovery!=="off")createRecovery(c);
 return c;
}
const accum=()=>({coverage:0,loss:0,miss:0,false:0,revoked:0});
function add(v,c,a,x,revoked){v.coverage+=+(a!==2);v.loss+=loss(c,a,x);v.miss+=+(a===0&&x===1);v.false+=+(a===1&&x===0);v.revoked+=+revoked;}
function normalized(a,N){return Object.fromEntries(Object.entries(a).map(([k,v])=>[k,v/N]));}
export function monitorStudy(raw,unit){
 const c=validateMonitor(validateExt({...raw,stress:"none",eta:0})),shift=unit.shift,seed=seedFor(c.seed,93000+unit.rep*3),refSeed=seedFor(c.seed,93001+unit.rep*3),testSeed=seedFor(c.seed,93002+unit.rep*3);
 if(!real(shift,0,1))throw Error("Некорректная интенсивность");
 const q=lawsExt(c).nominal,counts=calibration(c,q,seed),fixed=tables(c,counts),G=fixed.G,keys=featureKeys(c),F=keys.length,ref=Object.fromEntries(keys.map(k=>[k,[]])),reference=sampler(c,q,random(refSeed));
 const nominalAction=row=>select(c,...point(c,fixed,row.ix));
 const selective=c.monitorAuditMode==="selective",base=c.monitorAuditBase??.5,priority=c.monitorAuditPriority??1,auditSeed=seedFor(c.seed,194000+unit.rep),auditRng=random(auditSeed),audit=selective?createAuditAccounting(base):null;
 for(let i=0;i<c.monitorRef;i++){const row=reference(),a=nominalAction(row),f=features(c,G,row,a);for(const [k,v] of [...f.arrival,...f.labelled])ref[k].push(v);if(selective)riskVector(c,a,row.x).forEach((v,j)=>ref["ht:"+HT_KEYS[j]].push(base*v));}
 const guardEnabled=c.monitorRecoveryGuard==="on"&&c.monitorRecovery&&c.monitorRecovery!=="off",initialAlpha=guardEnabled?c.alarmAlpha/2:c.alarmAlpha;
 const usePairs=["paired","joint","contrast","omnibus"].includes(c.monitorDependence)&&c.groups.length>1,featureAlpha=usePairs?initialAlpha/2:initialAlpha,pairMonitor=usePairs?pairedDependenceMonitor(c.groups,c.steps,initialAlpha/2):null;
 const windows=[c.shortWindow,c.window],mon=Object.fromEntries(keys.map(k=>[k,featureMonitor(ref[k],F,c.steps,windows,featureAlpha,k.startsWith("ht:")?base:1)]));
 const referenceStats=keys.map(k=>({feature:k,N:ref[k].length,mean:ref[k].length?mean(ref[k]):null,lo:mon[k].lo,hi:mon[k].hi}));
 const afterC={...c,stress:c.monitorStress==="driftAll"?"drift":c.monitorStress==="higherOrder"?"none":c.monitorStress,eta:shift},afterQ=lawsExt(afterC).test;
 if(c.monitorStress==="driftAll")afterQ[1]=c.groups.map((n,g)=>mixLaw(n,(1-shift)*c.u[1][g]+shift*.45,c.rho[g]*c.rhoScale));
 const rng=random(testSeed),before=sampler(c,q,rng),after=c.monitorStress==="higherOrder"?higherOrderSampler(c,q,rng,shift,c.monitorOrder??3):sampler(afterC,afterQ,rng),switchAt=Math.floor(c.steps*c.changeAt),pending=[],history=[[],[]],events=[],trace=[];
 const recovery=c.monitorRecovery&&c.monitorRecovery!=="off"?createRecovery(c):null,Lmax=Math.max(c.b,c.f,c.d,c.c);let guard=null;
 const recoveryPhase=()=>guard?.status().alarm!=null?"guard_revoked":recovery?.status().phase;
 const names=["Фиксированная M6","Отзыв: многомасштабное окно","Отзыв: e-процесс","Перекалибровка после e-сигнала",...(recovery?["Совместное восстановление после e-сигнала"]:[])],acc=names.map(accum);let block=names.map(accum),blockN=0,released=0,scanAlarm=null,eAlarm=null,scanFeature=null,eFeature=null,scanScore=0,eScore=0,model=null,updates=0;
 const diagnostics=Object.fromEntries(keys.map(k=>[k,{feature:k,scanFirst:null,eFirst:null,n:0,scan:0,logE:0}]));
 function feed(entries,t){
  for(const [k,v] of entries){const a=mon[k].push(v),d=diagnostics[k];d.n=a.n;d.scan=Math.max(d.scan,a.scan);d.logE=Math.max(d.logE,a.logE);if(a.scanHit&&d.scanFirst===null)d.scanFirst=t;if(a.eHit&&d.eFirst===null)d.eFirst=t;scanScore=Math.max(scanScore,a.scan);eScore=Math.max(eScore,a.logE/Math.log(2*F/featureAlpha));
   if(scanAlarm===null&&a.scanHit){scanAlarm=t;scanFeature=k;}
   if(eAlarm===null&&a.eHit){eAlarm=t;eFeature=k;}
  }
 }
 for(let t=0;t<c.steps;t++){
  while(released<pending.length&&pending[released].reveal<=t){
   const v=pending[released++];
   // Every request contributes an HT term (zero if unaudited). Conditional
   // class features, paired tests and refits use only independent base audits.
   if(selective)feed(audit.release(c,v),t);
   if(!selective||v.random){
    feed(v.labelled,t);
    if(pairMonitor){const a=pairMonitor.push(v.x,v.full,t);eScore=Math.max(eScore,a.score);if(eAlarm===null&&a.alarm!==null){eAlarm=t;eFeature=a.feature;}}
    if(recovery){
     recovery.push(v,t,eAlarm);
     if(guardEnabled&&!guard&&recovery.status().phase==="admitted")guard=createRecoveryGuard(recovery.evidence().differences.map(d=>clip((c.c-d)/Lmax)),c,c.alarmAlpha/2,t);
     if(guard)guard.push(loss(c,recovery.action(v.ix),v.x)/Lmax,v.time,t);
    }
    if(eAlarm!==null&&v.time>=eAlarm){history[v.x].push(v.full);if(history[v.x].length>c.window)history[v.x].shift();}
   }
  }
  if(eAlarm!==null&&history.every(a=>a.length>=c.monitorMin)&&t%c.updateEvery===0){
   // Exploratory re-fit only: certificate remains withdrawn, even if a
   // post-alarm window appears stable. No automatic recertification.
   model=weightedTables(c,history,c.window,1,c.alpha);updates++;
  }
  const row=t<switchAt?before():after(),a=nominalAction(row),selection=selective?auditSelection(a,base,priority,auditRng(),auditRng()):{audited:true,random:true,extra:false,propensity:1},f=features(c,G,row,a,selection.random);
  if(selective)audit.request(selection);
  // Current delivered observations can trigger withdrawal BEFORE deciding.
  // Labelled features are consumed only after the actual reveal time.
  feed(f.arrival,t);
  const actions=[a,scanAlarm===null?a:2,eAlarm===null?a:2,eAlarm===null?a:model?select(c,...point(c,model,row.ix)):2],revoked=[false,scanAlarm!==null,eAlarm!==null,eAlarm!==null];
  if(recovery){actions.push(eAlarm===null?a:guard?.status().alarm!=null?2:recovery.action(row.ix));revoked.push(eAlarm!==null);}
  for(let i=0;i<names.length;i++){add(acc[i],c,actions[i],row.x,revoked[i]);add(block[i],c,actions[i],row.x,revoked[i]);}
  pending.push({time:t,reveal:t+Math.max(1,c.delay),x:selection.audited?row.x:null,full:selection.random?row.full:null,ix:row.ix,labelled:f.labelled,action:a,...selection});
  events.push({t,x:row.x,ix:row.ix,actions,totalLosses:actions.map((a,i)=>loss(c,a,row.x)+(i>0&&selective&&selection.audited?(c.monitorAuditCost??0):0)),revoked,scanAlarm,eAlarm,released,refit:!!model,reveal:selection.audited?t+Math.max(1,c.delay):null,...(selective?{auditRequested:selection.audited,auditRandom:selection.random,auditExtra:selection.extra,propensity:selection.propensity}:{}),...(recovery?{recoveryPhase:recoveryPhase()}: {})});blockN++;
  if((t+1)%c.updateEvery===0||t===c.steps-1){trace.push({t:t+1,fixedLoss:block[0].loss/blockN,scanLoss:block[1].loss/blockN,eLoss:block[2].loss/blockN,refitLoss:block[3].loss/blockN,scanScore,eScore,threshold:1,scanRevoked:+(scanAlarm!==null),eRevoked:+(eAlarm!==null),released,cal0:history[0].length,cal1:history[1].length,refitUpdates:updates,...(selective?(()=>{const z=audit.summary(c,t+1);return {auditRequested:z.requested,auditReleased:z.released,auditRandomReleased:z.randomReleased,auditEffectiveN:z.effectiveN,htLoss:z.estimates.loss,htMiss:z.estimates.miss,htFalse:z.estimates.false};})():{}),...(recovery?{recoveryLoss:block[4].loss/blockN,recoveryCoverage:block[4].coverage/blockN,recoveryPhase:recoveryPhase()}: {})});block=names.map(accum);blockN=0;}
 }
 const auditResult=audit?.summary(c,c.steps)??null;
 const summary=names.map((policy,i)=>{const alarm=i===0?null:i===1?scanAlarm:eAlarm,pre=alarm!==null&&(shift===0||alarm<switchAt),detected=shift>0&&alarm!==null&&alarm>=switchAt;return {policy,rep:unit.rep,shift,...normalized(acc[i],c.steps),...(selective?{decisionLoss:acc[i].loss/c.steps,auditCost:i===0?0:auditResult.requested*(c.monitorAuditCost??0)/c.steps,totalLoss:acc[i].loss/c.steps+(i===0?0:auditResult.requested*(c.monitorAuditCost??0)/c.steps),auditRate:i===0?0:auditResult.auditRate,effectiveAuditN:i===0?0:auditResult.effectiveN}:{}),firstAlarm:alarm,preAlarm:+pre,detected:+detected,alarmDelay:detected?alarm-switchAt:null,updates:i===3?updates:i===4?+(recovery.status().fitAt!==null):0,...(i===4?{recoveryAccepted:+(recovery.status().phase==="admitted"),recoveryDelay:recovery.status().gateAt===null?null:recovery.status().gateAt-eAlarm,...(guardEnabled?{guardRevoked:+(guard?.status().alarm!=null),guardAlarm:guard?.status().alarm??null}: {})}: {}),certificate:"nominal_not_field_verified"};});
 const dependenceAudit=pairMonitor?.summary()??null,locations=Object.values(diagnostics).filter(d=>d.scanFirst!==null||d.eFirst!==null).concat((dependenceAudit?.tests??[]).filter(d=>d.first!==null).map(d=>({feature:"x"+d.x+":concordance"+d.i+"_"+d.j,scanFirst:null,eFirst:d.first,n:d.n,logE:d.logE}))).map(d=>{const m=d.feature.match(/^x([01]):(.+)$/),k=m?.[2]??d.feature,match=k.match(/^(?:pair|parity|concordance|square|k|m)(\d+(?:_\d+)*)$/);return {...d,class:m?Number(m[1]):null,groups:match?match[1].split("_").map(v=>Number(v)+1).join(", "):"Все",scope:match?"Участники признака, не причинная локализация":"Глобальный признак"};});
 return {unit,summary,trace,events,referenceStats,counts,seed,refSeed,testSeed,switchAt,scanAlarm,eAlarm,scanFeature,eFeature,released,updates,dependenceAudit,locations,audit:selective?{...auditResult,seed:auditSeed,priority,costPerAudit:c.monitorAuditCost??0}:null,recovery:recovery?{...recovery.evidence(),...(guardEnabled?{guard:guard?.status()??null,finalPhase:recoveryPhase()}: {})}:null,warning:"Уровень ложной тревоги относится отдельно к оконному и объединённому e-детектору при стационарном iid потоке и независимом эталоне; парный тест требует независимых полных неселективных аудитов и условной независимости групп при нулевой гипотезе; Совместные индикаторы (режим joint) используют задержанные полные аудиты, контролируют все клетки фиксированного алфавита; режим contrast добавляет заранее заданные индикаторы чётности троек полных счётчиков, с общей поправкой по числу признаков; паритетный стресс сохраняет попарные маргинали. Не является гарантией отсутствия сдвига. Сигнал отзывает сертификат до внешней проверки. Перекалибровка экспериментальная, предполагает восстановление полного счётчика при аудите; сертификат не восстанавливается. Совместное восстановление допускается только после отдельного фиксированного блока проверки выигрыша; условно по новому стационарному закону, без полевой сертификации."+(selective?" При селективной разметке вероятности включения известны и положительны. HT оценивает риск фиксированной номинальной политики на всех обработанных запросах; условные признаки, парные тесты и восстановление используют только независимые базовые аудиты. Цена всех запрошенных аудитов включена в totalLoss мониторинговых политик, loss остаётся потерей решений.":"")+(guardEnabled?" Отдельный бюджет повторного отзыва после экспериментального допуска: e-процесс потерь фиксированной восстановленной политики на базовых аудитах, строго после момента допуска. Гарантия совместная, не условная на прохождении контрольного блока.":"")+(c.monitorDependence==="omnibus"?" Омнибус: полный алфавит до 512 клеток и заранее заданные контрасты всех порядков; отсутствие сигнала не доказывает независимость, локализация указывает участников диагностического признака, а не причину.":"")};
}
export function monitorSummary(records){
 const groups=new Map();
 for(const r of records)for(const v of r.summary){const k=JSON.stringify([v.policy,v.shift]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(v);}
 const rows=[...groups.values()].map(a=>{const v=a[0],avg=k=>mean(a.map(r=>r[k])),det=a.filter(r=>r.detected);return {policy:v.policy,shift:v.shift,reps:a.length,coverage:avg("coverage"),loss:avg("loss"),miss:avg("miss"),false:avg("false"),revoked:avg("revoked"),falseAlarm:avg("preAlarm"),detectionRate:v.shift>0?avg("detected"):null,alarmDelay:det.length?mean(det.map(r=>r.alarmDelay)):null,updates:avg("updates"),...(v.totalLoss!==undefined?{decisionLoss:avg("decisionLoss"),auditCost:avg("auditCost"),totalLoss:avg("totalLoss"),auditRate:avg("auditRate"),effectiveAuditN:avg("effectiveAuditN")}:{}),...(v.recoveryAccepted!==undefined?{recoveryAccepted:avg("recoveryAccepted"),...(v.guardRevoked!==undefined?{guardRevoked:avg("guardRevoked")}:{}),recoveryDelay:a.some(r=>r.recoveryDelay!==null)?mean(a.filter(r=>r.recoveryDelay!==null).map(r=>r.recoveryDelay)):null}: {})};});
 return {rows,aux:(records.find(r=>r.unit.shift>0)||records[0]).trace};
}

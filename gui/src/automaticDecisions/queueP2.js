// E2.8 P2a: independent queue-only reference and finite-window experiments.
// No IMAS classification, operator errors or safety certificate are inferred.
import {runStats} from "./queueResults.js";
export const QUEUE_P2_SCHEMA="queue-p2a-2";
export const QUEUE_P2_DEFAULTS={q2Reps:8,q2Horizon:100,q2Warmup:20,q2Capacity:12,q2Switch:2};
const finite=Number.isFinite, sum=a=>a.reduce((s,v)=>s+v,0), ratio=(a,b)=>b>0?a/b:null;
const integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b,real=(x,a,b)=>finite(x)&&x>=a&&x<=b;
export const Q2_LOADS=[.6,.9,1.15],Q2_ARRIVALS=["poisson","peak","mmpp"],Q2_SERVICES=["exponential","deterministic","hyperexponential"];
export function validateQueueP2(c){
 if(!integer(c.operators,1,20)||!real(c.service,.01,1000)||!integer(c.q2Reps,2,100)||!real(c.q2Horizon,1,10000)||!real(c.q2Warmup,0,c.q2Horizon-1e-6)||!integer(c.q2Capacity,0,200)||!real(c.q2Switch,.001,1000)||!real(c.alpha,1e-6,.5)||!integer(c.seed,0,4294967295))throw Error("Некорректные параметры СМО P2");
 if(c.operators*c.service*1.15*c.q2Horizon*c.q2Reps*27>5e6)throw Error("P2: ожидаемый объём плана превышает 5 млн заявок");
 return c;
}
export function queueP2Plan(c){validateQueueP2(c);const plan=[];for(const load of Q2_LOADS)for(const arrival of Q2_ARRIVALS)for(const service of Q2_SERVICES)for(let rep=0;rep<c.q2Reps;rep++)plan.push({kind:"queueP2",load,arrival,service,rep});return plan;}
const key=u=>[u.load,u.arrival,u.service].join("|");
// K is total system capacity, including servers. Log weights prevent overflow.
export function finiteMMsK(lambda,mu,s,K){
 if(!real(lambda,0,1e9)||!real(mu,1e-12,1e9)||!integer(s,1,100)||!integer(K,s,10000))throw Error("Invalid M/M/s/K");
 const w=[0];for(let n=1;n<=K;n++)w.push(lambda===0?-Infinity:w[n-1]+Math.log(lambda)-Math.log(mu*Math.min(n,s)));
 const max=Math.max(...w),z=w.map(v=>Math.exp(v-max)),Z=sum(z),p=z.map(v=>v/Z),blocking=p[K],throughput=lambda*(1-blocking),L=sum(p.map((v,n)=>n*v)),Lq=sum(p.map((v,n)=>Math.max(0,n-s)*v)),busy=sum(p.map((v,n)=>Math.min(n,s)*v));
 return {lambda,mu,s,K,p,blocking,throughput,L,Lq,busy,utilization:busy/s,W:ratio(L,throughput),Wq:ratio(Lq,throughput),balanceResidual:throughput-mu*busy,scope:"stationary_finite_capacity"};
}
// Generator of V(n)=n^2 for infinite M/M/s; NOT the finite-buffer process.
export function fosterReference(lambda,mu,s){
 if(!real(lambda,0,1e9)||!real(mu,1e-12,1e9)||!integer(s,1,100))throw Error("Invalid drift parameters");
 const capacity=s*mu,margin=capacity-lambda,threshold=margin>0?Math.max(s,Math.floor((lambda+capacity)/(2*margin))+1):null;
 return {lambda,mu,s,rho:lambda/capacity,margin,threshold,positiveRecurrent:lambda<capacity,scope:"infinite_M/M/s_only",points:Array.from({length:Math.max(40,2*s+1)},(_,n)=>({n,drift:lambda*(2*n+1)+Math.min(n,s)*mu*(-2*n+1)}))};
}
// Separate deterministic RNG substreams; all service laws use the same arrival path.
function mix(seed,salt){let x=(seed^salt)>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return (x^(x>>>16))>>>0;}
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6d2b79f5)>>>0;let z=x;z=Math.imul(z^(z>>>15),z|1);z^=z+Math.imul(z^(z>>>7),z|61);return (((z^(z>>>14))>>>0)+.5)/4294967296;};}
const exp=(u,rate)=>-Math.log(u)/rate;
export function queueP2Arrivals(lambda,H,law,switchRate,r,warmup=0){
 const t=[];function segment(a,b,rate){for(let x=a+exp(r(),rate);x<b;x+=exp(r(),rate)){t.push(x);if(t.length>200000)throw Error("P2 arrival limit");}}
 if(law==="poisson")segment(0,H,lambda);
 else if(law==="peak"){const W=H-warmup,a=warmup+W/4,b=warmup+3*W/4;if(warmup>0)segment(0,warmup,lambda);segment(warmup,a,.5*lambda);segment(a,b,1.5*lambda);segment(b,H,.5*lambda);}
 else if(law==="mmpp"){let x=0,high=r()<.5;while(x<H){const y=Math.min(H,x+exp(r(),switchRate));segment(x,y,lambda*(high?1.6:.4));x=y;high=!high;}}
 else throw Error("Unknown arrival law");
 return t;
}
export function queueP2Service(law,mu,u,v){
 if(law==="deterministic")return 1/mu;
 if(law==="exponential")return exp(u,mu);
 if(law==="hyperexponential")return exp(u,mu/(v<.5?.25:1.75));
 throw Error("Unknown service law");
}
// Independent FCFS calendar. Occupation integrated in the same fixed window,
// arrivals in that window are followed to completion; blocking is a cohort outcome.
export function finiteQueuePath(arrivals,services,s,K,start,end){
 if(arrivals.length!==services.length||!(end>start)||!integer(s,1,100)||!integer(K,s,10000)||arrivals.some((v,i)=>!finite(v)||v<0||v>=end||i>0&&v<arrivals[i-1])||services.some(v=>!finite(v)||v<=0))throw Error("Invalid queue path");
 const waiting=[],free=Array(s).fill(Infinity),jobs=[],admitted=[],states=Array(K+1).fill(0);
 let head=0,last=0,N=0,A=0,B=0,D=0,area=0,areaQ=0,areaBusy=0,cohortWait=0,cohortSojourn=0,finished=0,carryStart=0,carryEnd=0;
 const n=()=>free.filter(finite).length+waiting.length-head;
 function integrate(t){const dt=Math.max(0,Math.min(t,end)-Math.max(last,start)),x=n();states[x]+=dt;area+=dt*x;areaQ+=dt*Math.max(0,x-s);areaBusy+=dt*Math.min(x,s);last=t;}
 function begin(i,j,t){j.start=t;j.finish=t+j.service;free[i]=j.finish;j.server=i;jobs[i]=j;}
 function advance(t){for(;;){let i=0;for(let k=1;k<s;k++)if(free[k]<free[i])i=k;const x=free[i];if(!finite(x)||x>t)break;integrate(x);const j=jobs[i];if(x>=start&&x<end)D++;if(j.measured){finished++;cohortWait+=j.start-j.t;cohortSojourn+=x-j.t;}free[i]=Infinity;jobs[i]=null;if(head<waiting.length){begin(i,waiting[head++],x);if(head>1024&&head*2>waiting.length){waiting.splice(0,head);head=0;}}}if(finite(t))integrate(t);}
 for(let k=0;k<arrivals.length;k++){const t=arrivals[k];advance(t);const measured=t>=start;if(measured)N++;if(n()>=K){if(measured)B++;continue;}if(measured)A++;const j={t,service:services[k],measured};admitted.push(j);const i=free.indexOf(Infinity);if(i<0)waiting.push(j);else begin(i,j,t);}
 advance(end);advance(Infinity);
 // Reconstruct boundary counts and areas independently from admitted job intervals.
 const overlap=(a,b)=>Math.max(0,Math.min(end,b)-Math.max(start,a));
 carryStart=admitted.filter(j=>j.t<start&&j.finish>=start).length;carryEnd=admitted.filter(j=>j.t<end&&j.finish>=end).length;
 const queueArea=sum(admitted.map(j=>overlap(j.t,j.start))),systemArea=sum(admitted.map(j=>overlap(j.t,j.finish))),calendarResidual=A+carryStart-D-carryEnd;
 const queueResidual=(areaQ-queueArea)/(end-start),systemResidual=(area-systemArea)/(end-start);
 // state-time mass plus independent queue/system identities.
 const H=end-start,p=states.map(x=>x/H),L=area/H,Lq=areaQ/H,busy=areaBusy/H;
 if(A+B!==N||finished!==A||calendarResidual!==0||Math.abs(queueResidual)>1e-8||Math.abs(systemResidual)>1e-8||Math.abs(sum(p)-1)>1e-8||Math.abs(L-Lq-busy)>1e-8)throw Error("P2 balance failure");
 return {N,A,B,D,finished,carryStart,carryEnd,calendarResidual,queueResidual,systemResidual,blocking:ratio(B,N),throughput:D/H,admittedRate:A/H,L,Lq,busy,utilization:busy/s,W:ratio(cohortSojourn,A),Wq:ratio(cohortWait,A),p,occupationResidual:L-Lq-busy,probabilityResidual:sum(p)-1};
}
export function evaluateQueueP2(c,u){
 validateQueueP2(c);const lambda=u.load*c.operators*c.service,H=c.q2Horizon,K=c.operators+c.q2Capacity;
 const aseed=mix(c.seed,0x1a7000+u.rep),sseed=mix(c.seed,0x5e1200+u.rep),r=rng(sseed);
 const arrivals=queueP2Arrivals(lambda,H,u.arrival,c.q2Switch,rng(aseed),c.q2Warmup),services=arrivals.map(()=>queueP2Service(u.service,c.service,r(),r()));
 const observed=finiteQueuePath(arrivals,services,c.operators,K,c.q2Warmup,H),exact=u.arrival==="poisson"&&u.service==="exponential"?finiteMMsK(lambda,c.service,c.operators,K):null;
 return {unit:u,lambda,mu:c.service,s:c.operators,K,aseed,sseed,observed,exact,drift:fosterReference(lambda,c.service,c.operators),serviceSCV:u.service==="deterministic"?0:u.service==="exponential"?1:2.125,scope:"operator_queue_only"};
}
export const P2_METRICS=["blocking","throughput","L","Lq","utilization","W","Wq"];
export function summarizeQueueP2(c,records,plan=queueP2Plan(c)){
 const ids=new Set(plan.map(u=>JSON.stringify(u))),seen=new Map();for(const r of records){const id=JSON.stringify(r.unit);if(ids.has(id))seen.set(id,(seen.get(id)??0)+1);}
 const valid=records.filter(r=>seen.get(JSON.stringify(r.unit))===1),rows=[],groups=[];
 for(const k of new Set(plan.map(key))){
  const a=valid.filter(r=>key(r.unit)===k),u=plan.find(v=>key(v)===k),complete=a.length===c.q2Reps;
  const stats=Object.fromEntries(P2_METRICS.map(m=>[m,runStats(a.map(r=>r.observed[m]),c.alpha)]));
  const reference=a.find(r=>r.exact)?.exact??null;
  const diffs=Object.fromEntries(P2_METRICS.map(m=>[m,runStats(a.map(r=>finite(r.observed[m])&&finite(r.exact?.[m])?r.observed[m]-r.exact[m]:null),c.alpha)]));
  groups.push({key:k,...u,rep:undefined,reps:a.length,complete,stats,reference,diffs});
  rows.push({key:k,load:u.load,arrival:u.arrival,service:u.service,reps:a.length,complete,...Object.fromEntries(P2_METRICS.map(m=>[m,stats[m].mean])),exactBlocking:reference?.blocking??null,exactLq:reference?.Lq??null});
 }
 const contrasts=[];
 for(const g of groups.filter(v=>v.service!=="exponential")){const b=valid.filter(r=>r.unit.load===g.load&&r.unit.arrival===g.arrival&&r.unit.service==="exponential"),a=valid.filter(r=>key(r.unit)===g.key),lookup=new Map(b.map(r=>[r.unit.rep,r]));for(const m of P2_METRICS){const diffs=a.map(r=>{const x=r.observed[m],y=lookup.get(r.unit.rep)?.observed[m];return finite(x)&&finite(y)?x-y:null});contrasts.push({key:g.key,baseline:[g.load,g.arrival,"exponential"].join("|"),metric:m,...runStats(diffs,c.alpha)});}}
 return {schema:QUEUE_P2_SCHEMA,complete:valid.length===plan.length&&records.length===plan.length,completed:valid.length,expected:plan.length,rows,aux:contrasts,groups,contrasts,operationalApproval:false,scope:"finite_capacity_operator_queue_and_infinite_M/M/s_analytic_drift"};
}

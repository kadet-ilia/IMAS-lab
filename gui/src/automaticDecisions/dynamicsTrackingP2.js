// A4-P2.1--4: prospective tracking model, not the historical M6 certificate.
// Independent multinomial batches, predeclared acquisition schedule,
// delayed OBSERVATIONS (not delayed error feedback). All laws lie on simplex.
export const TRACKING_SCHEMA="e2-a4-tracking-1";
const finite=Number.isFinite,integer=Number.isInteger,sum=a=>a.reduce((s,v)=>s+v,0),sq=a=>sum(a.flat().map(x=>x*x));
const copy=a=>a.map(b=>b.slice()),mix=(a,b,k)=>a.map((v,i)=>v.map((x,j)=>(1-k)*x+k*b[i][j]));
const err=(a,b)=>a.map((v,i)=>v.map((x,j)=>x-b[i][j]));
const lawOK=a=>Array.isArray(a)&&a.length>0&&a.every(b=>Array.isArray(b)&&b.length>=2&&b.every(x=>finite(x)&&x>=0)&&Math.abs(sum(b)-1)<1e-9);
const mean=a=>sum(a)/a.length;
const close=(a,b)=>Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
export const TRACK_DEFAULTS={steps:120,delay:5,batch:16,budget:960,amplitude:.45,period:40,kind:"smooth",gains:[.05,.1,.2,.35,.5,.75,1],reps:12,seed:381726,alpha:.05};
export function trackingRng(seed){let s=seed>>>0;return ()=>{s=(s+0x6d2b79f5)>>>0;let z=s;z=Math.imul(z^z>>>15,z|1);z^=z+Math.imul(z^z>>>7,z|61);return ((z^z>>>14)>>>0)/4294967296;};}
const seedFor=(s,i)=>((s+Math.imul(i+1,0x9e3779b9))>>>0)||1;
export function validateTracking(raw){
 const c={...TRACK_DEFAULTS,...raw};
 if(!lawOK(c.target)||!lawOK(c.initial)||c.target.length!==c.initial.length||c.target.some((b,i)=>b.length!==c.initial[i].length)||c.target.length>12||c.target.some(b=>b.length>32))throw Error("invalid tracking simplex");
 for(const [k,l,h] of [["steps",20,500],["delay",0,100],["batch",1,128],["budget",0,64000],["period",4,500],["reps",1,30],["seed",1,4294967295]])if(!integer(c[k])||c[k]<l||c[k]>h)throw Error("invalid "+k);
 if(!finite(c.amplitude)||c.amplitude<0||c.amplitude>1||!finite(c.alpha)||c.alpha<=0||c.alpha>.5||!["stationary","smooth","switch","multiblock"].includes(c.kind)||!Array.isArray(c.gains)||c.gains.length<1||c.gains.length>12||new Set(c.gains).size!==c.gains.length||c.gains.some(k=>!finite(k)||k<0||k>1))throw Error("invalid tracking parameters");
 if(c.steps*c.reps*c.target.length*c.batch>1500000)throw Error("tracking work budget");
 return c;
}
// At time t, q(t) is evaluated against target(t). A batch generated at s
// becomes available for the update q(t+1) if s+delay=t. No future samples.
export function trackingLaw(c,t){
 const wave=(x)=>c.kind==="stationary"?0:c.kind==="switch"?+(Math.floor(x/c.period)%2!==0):.5-.5*Math.cos(2*Math.PI*x/c.period);
 return c.target.map((b,g)=>{const a=c.amplitude*wave(t+(c.kind==="multiblock"?g*c.period/(2*c.target.length):0)),j=(g+Math.floor(b.length/2))%b.length;return b.map((p,i)=>(1-a)*p+a*Number(i===j));});
}
export function acquisitionSchedule(c){
 // Budget in observations PER probability block (explicit, no cross-block claim).
 // Only batches which can affect a state on the finite horizon are acquired.
 let left=c.budget;const count=Math.min(c.steps,Math.max(0,c.steps-c.delay)),out=Array(c.steps).fill(0);
 // Deterministic evenly spaced full batches; one remainder if affordable.
 const n=Math.min(count,Math.floor(left/c.batch));
 for(let i=0;i<n;i++){const t=Math.floor(i*count/n);out[t]=c.batch;left-=c.batch;}
 if(left>0&&n<count){const t=out.findIndex((v,i)=>i<count&&v===0);out[t]=Math.min(left,c.batch);}
 return out;
}
function exact(c,k,laws,schedule){
 let mu=copy(c.initial),variance=0,used=0,last=null;const rows=[];
 for(let t=0;t<=c.steps;t++){
  const bias=sq(err(mu,laws[t])),mse=bias+variance;
  rows.push({t,bias,variance,mse,used,lastObservation:last,mean:copy(mu)});
  if(t===c.steps)break;
  const s=t-c.delay,m=s>=0?schedule[s]:0;
  if(m){const q=laws[s],noise=sum(q.map(b=>1-sum(b.map(v=>v*v))))/m;
   mu=mix(mu,q,k);variance=(1-k)**2*variance+k*k*noise;used+=m;last=s;}
 }
 return rows;
}
function batch(law,m,rng){return law.map(b=>{const counts=b.map(()=>0);for(let i=0;i<m;i++){let u=rng(),j=0;while(j<b.length-1&&u>=b[j])u-=b[j++];counts[j]++;}return counts.map(v=>v/m);});}
export function trackingStudy(raw){
 const c=validateTracking(raw),laws=Array.from({length:c.steps+1},(_,t)=>trackingLaw(c,t)),schedule=acquisitionSchedule(c),total=sum(schedule),reference=c.gains[0];
 const theoretical=c.gains.map(k=>({gain:k,rows:exact(c,k,laws,schedule)}));
 const rawLoss=theoretical.map(()=>[]),empirical=theoretical.map(()=>Array(c.steps+1).fill(0));
 for(let rep=0;rep<c.reps;rep++){
  const rng=trackingRng(seedFor(c.seed,rep)),batches=schedule.map((m,t)=>m?batch(laws[t],m,rng):null);
  for(const [j,k] of c.gains.entries()){
   let q=copy(c.initial),cost=0;
   for(let t=0;t<=c.steps;t++){
    if(!lawOK(q))throw Error("simplex violated");
    const v=sq(err(q,laws[t]));empirical[j][t]+=v/c.reps;cost+=v/(c.steps+1);
    const s=t-c.delay;if(t<c.steps&&s>=0&&batches[s])q=mix(q,batches[s],k);
   }
   rawLoss[j].push(cost);
  }
 }
 const L=2*c.target.length,width=2*L*Math.sqrt(Math.log(2*c.gains.length/c.alpha)/(2*c.reps));
 const rows=theoretical.map((v,j)=>{const avgMSE=mean(v.rows.map(x=>x.mse)),sampleMSE=mean(rawLoss[j]),diff=mean(rawLoss[j].map((x,i)=>x-rawLoss[0][i]));
  return {gain:v.gain,avgMSE,sampleMSE,bias:mean(v.rows.map(x=>x.bias)),variance:mean(v.rows.map(x=>x.variance)),pairedDifference:diff,lower:j===0?0:Math.max(-L,diff-width),upper:j===0?0:Math.min(L,diff+width),trace:v.rows.map((r,t)=>({...r,empirical:empirical[j][t]})),repMSE:rawLoss[j]};
 });
 const best=rows.reduce((a,b)=>b.avgMSE<a.avgMSE?b:a);
 if(total>c.budget||rows.some(r=>r.trace.at(-1).used!==total||!close(r.avgMSE,r.bias+r.variance)))throw Error("tracking accounting");
 return {schema:TRACKING_SCHEMA,config:c,schedule,totalPerBlock:total,totalAllBlocks:total*c.target.length,reference,selectedGain:best.gain,rows,scope:"exact_finite_horizon_MSE_under_known_synthetic_law_and_independent_batches_grid_optimum_not_online_selection",intervalScope:"simultaneous_paired_Hoeffding_over_gain_grid",operationalApproval:false};
}
const mul=(A,B)=>A.map((r,i)=>B[0].map((_,j)=>sum(r.map((v,k)=>v*B[k][j]))));
const matNorm=A=>{const s=sum(A.flat().map(v=>v*v)),d=A[0][0]*A[1][1]-A[0][1]*A[1][0];return Math.sqrt((s+Math.sqrt(Math.max(0,s*s-4*d*d)))/2);};
const rho=A=>{const tr=A[0][0]+A[1][1],d=A[0][0]*A[1][1]-A[0][1]*A[1][0],D=tr*tr-4*d;return D<0?Math.sqrt(d):Math.max(Math.abs((tr+Math.sqrt(D))/2),Math.abs((tr-Math.sqrt(D))/2));};
export function switchingVector(A,B,steps=40){
 if(![A,B].every(M=>Array.isArray(M)&&M.length===2&&M.every(r=>Array.isArray(r)&&r.length===2&&r.every(v=>finite(v)&&Math.abs(v)<=3)))||!integer(steps)||steps<2||steps>200)throw Error("invalid switched linear system");
 const product=mul(B,A),periodRadius=rho(product),commonNorm=Math.max(matNorm(A),matNorm(B));let x=[1,1];
 const rows=Array.from({length:steps+1},(_,t)=>{const v={t,x:x.slice(),V:sum(x.map(y=>y*y))};x=(t%2?B:A).map(r=>sum(r.map((a,i)=>a*x[i])));return v;});
 return {A,B,product,individualRadii:[rho(A),rho(B)],periodRadius,commonNorm,periodStatus:periodRadius<1-1e-10?"asymptotic":periodRadius>1+1e-10?"unstable":"boundary",arbitrarySwitchingSufficient:commonNorm<1-1e-10,rows,scope:"two_dimensional_linear_periodic_not_probability_simplex",operationalApproval:false};
}
export function trackingGrid(raw){
 // Matched seeds across cells; descriptive factorial grid, no pooled iid claims.
 const c=validateTracking(raw);
 const rows=[];
 for(const kind of ["stationary","smooth","multiblock","switch"])for(const delay of [0,c.delay||5])for(const fraction of [.5,1]){
  const z=trackingStudy({...c,kind,delay,budget:Math.floor(c.budget*fraction)});
  const best=z.rows.find(r=>r.gain===z.selectedGain),ref=z.rows[0];
  rows.push({kind,delay,budget:z.config.budget,used:z.totalPerBlock,gain:z.selectedGain,mse:best.avgMSE,bias:best.bias,variance:best.variance,referenceMSE:ref.avgMSE,pairedDifference:best.pairedDifference,lower:best.lower,upper:best.upper});
 }
 return {schema:TRACKING_SCHEMA,rows,scope:"descriptive_crossed_synthetic_grid_not_confirmation",operationalApproval:false};
}

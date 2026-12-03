/* P2: declared synthetic feedback models, not operational IMAS stability. */
import {random,multinomial,extrem} from "./kernel.js";
import {groupGeometry,transform,marginal,point,select,spaceSize,seedFor} from "./extendedModel.js";
export const P2_VERSION="E2-lyapunov-p2.2";
const sum=a=>a.reduce((s,v)=>s+v,0),sq=a=>sum(a.flat().map(v=>v*v)),diff=(a,b)=>a.map((v,i)=>v.map((x,j)=>x-b[i][j]));
const step=(q,u,k)=>q.map((v,i)=>v.map((x,j)=>(1-k)*x+k*u[i][j]));
const simplex=a=>a.every(b=>b.every(x=>Number.isFinite(x)&&x>=-1e-10)&&Math.abs(sum(b)-1)<1e-10);
const finite=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const integer=(x,a,b)=>Number.isInteger(x)&&finite(x,a,b);
const norm=(a,b)=>Math.sqrt(sq(diff(a,b)));
const clip=x=>Math.max(0,Math.min(1,x));
const close=(a,b)=>Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
export const P2_DEFAULTS={gain:.35,compareGain:.7,steps:40,amplitude:.2,noiseBatch:32,reps:24,seed:20261203,alpha:.05,delay:2,linearGain:.5,switchGain:1.6,switchGain2:.6,certificatePoints:5};
export function issStudy(base,c){
 const {gain:k,steps,amplitude}=c,a=1-k,target=base.target,shift=target.map(b=>b.map((v,j)=>(1-amplitude)*v+amplitude*Number(j===0))),W=norm(shift,target),e0=norm(base.initial,target);
 let q=base.initial.map(b=>b.slice()),bound=e0;const rows=[];
 for(let t=0;t<=steps;t++){
  const e=norm(q,target);rows.push({t,norm:e,bound,inputNorm:t<steps&&t%2===0?W:0});
  if(!simplex(q)||e>bound+1e-9)throw Error("ISS invariant/bound violated");
  if(t<steps){q=step(q,t%2===0?shift:target,k);bound=a*bound+k*W;}
 }
 return {scope:"bounded_deterministic_input_probability_simplex",W,asymptoticBound:k>0?W:null,iss:k>0,rows};
}
export function delayCertificate(k,d){
 if(!finite(k,0,3)||!integer(d,0,20))throw Error("Invalid delay configuration");
 const critical=2*Math.sin(Math.PI/(4*d+2)),margin=critical-k;
 return {delay:d,gain:k,critical,margin,status:k===0?"stable_not_asymptotic":Math.abs(margin)<=1e-10?"near_boundary_unclassified":margin>0?"asymptotic":"unstable"};
}
export function delayStudy(c){
 const {linearGain:k,delay:d,steps}=c,certificate=delayCertificate(k,d),history=Array(d+1).fill(1),rows=[{t:0,e:1,V:1}];
 for(let t=0;t<steps;t++){const e=history.at(-1)-k*history[0];history.shift();history.push(e);rows.push({t:t+1,e,V:sq([history])});}
 // V at t=0 is the norm squared of the augmented history, not just e(0).
 rows[0].V=d+1;
 const map=Array.from({length:11},(_,d)=>({delay:d,cells:Array.from({length:21},(_,i)=>delayCertificate(i/10,d))}));
 return {scope:"linear_delayed_error_feedback_not_probability_update",certificate,initialHistory:Array(d+1).fill(1),rows,map};
}
export function switchingStudy(c){
 const {switchGain:k1,switchGain2:k2,steps}=c,a=1-k1,b=1-k2,rho=Math.abs(a*b),uniform=Math.max(Math.abs(a),Math.abs(b)),rows=[];let e=1;
 for(let t=0;t<=steps;t++){const k=t%2?k2:k1;rows.push({t,e,V:e*e,gain:t===steps?null:k});if(t<steps)e*=1-k;}
 return {scope:"scalar_period_two_linear_switching",gains:[k1,k2],periodMultiplier:rho,commonContraction:uniform<1,commonFactor:uniform,periodicStatus:rho<1?"asymptotic":rho===1?"stable_not_asymptotic":"unstable",rows};
}
export function stochasticStudy(base,c){
 const {gain:k,compareGain:h,steps,reps,noiseBatch:m,seed,alpha}=c,target=base.target,L=2*target.length,variance=sum(target.map(b=>Math.max(0,1-sum(b.map(v=>v*v)))))/m;
 const e0=norm(base.initial,target)**2,raw=[],first={states:[],compareStates:[],counts:[]};
 const moments=Array.from({length:steps+1},(_,t)=>({t,theory:0,compareTheory:0,mean:0,compareMean:0,difference:0,pairedSE:null,low:0,high:0}));
 let u=e0,v=e0;
 for(let t=0;t<=steps;t++){moments[t].theory=u;moments[t].compareTheory=v;u=(1-k)**2*u+k*k*variance;v=(1-h)**2*v+h*h*variance;}
 for(let rep=0;rep<reps;rep++){
  const rng=random(seedFor(seed,rep)),r=[],q0=base.initial.map(b=>b.slice());let q=q0,p=q0;
  for(let t=0;t<=steps;t++){
   const V=sq(diff(q,target)),C=sq(diff(p,target));r.push({V,compareV:C});
   if(rep===0){first.states.push(q);first.compareStates.push(p);}
   if(!simplex(q)||!simplex(p)||V>L+1e-9||C>L+1e-9)throw Error("Stochastic probability invariant violated");
   if(t===steps)break;
   const counts=target.map(b=>multinomial(m,b,rng)),sample=counts.map(b=>b.map(x=>x/m));
   if(rep===0)first.counts.push(counts);
   q=step(q,sample,k);p=step(p,sample,h);
  }
  raw.push(r);
 }
 // Paired common random numbers; union bound over all time points (bounded independent replications in the sampling model).
 const width=2*L*Math.sqrt(Math.log(2*(steps+1)/alpha)/(2*reps));
 for(const r of moments){
  const values=raw.map(a=>a[r.t]),d=values.map(a=>a.V-a.compareV);r.mean=sum(values.map(a=>a.V))/reps;r.compareMean=sum(values.map(a=>a.compareV))/reps;r.difference=sum(d)/reps;
  r.pairedSE=Math.sqrt(sum(d.map(x=>(x-r.difference)**2))/(reps-1)/reps);
  r.low=Math.max(-L,r.difference-width);r.high=Math.min(L,r.difference+width);
 }
 return {scope:"iid_labelled_synthetic_multinomial_batches",gain:k,compareGain:h,variance,reps,batch:m,seed,alpha,range:L,interval:"paired_Hoeffding_simultaneous_over_time_under_independent_replications",stationaryMean:k>0?k*variance/(2-k):null,compareStationaryMean:h>0?h*variance/(2-h):null,rows:moments,raw,first};
}
const prod=(a,ix)=>a.reduce((s,v,g)=>s*v[ix[g]],1);
function indices(shape,i){const ix=[];for(let g=shape.length-1;g>=0;g--){ix[g]=i%shape[g];i=Math.floor(i/shape[g]);}return ix;}
const split=(a,B)=>[a.slice(0,B),a.slice(B)];
// Uniform bound for all laws in the current per-group L1 balls, based solely on a bound E on the L2 state error.
export function posteriorEnvelope(z0,z1,E,r,B,D,prior){
 const d=Math.min(1,(Math.sqrt(D)*E+B*r)/2),a0=Math.max(0,z0-(1-prior)*d),a1=Math.max(0,z1-prior*d),b0=Math.min(1-prior,z0+(1-prior)*d),b1=Math.min(prior,z1+prior*d);
 const lo=a1+b0>0?a1/(a1+b0):0,hi=b1+a0>0?b1/(b1+a0):1;
 return [clip(lo-1e-12),clip(hi+1e-12)];
}
function conservativeAction(c,lo,hi){
 const theta=c.f/(c.b+c.f-c.d),eps=1e-10*Math.max(1,c.b,c.f,c.c);
 return hi<theta-1e-12&&c.b*hi<c.c-eps?0:lo>theta+1e-12&&c.f+(c.d-c.f)*lo<c.c-eps?1:2;
}
function currentTable(G,q,r){
 const side=(sign)=>q.map(row=>row.map((b,g)=>G[g].H.map(h=>clip(sign*extrem(h.map(v=>sign*v),b,typeof r==="function"?r(g):r)))));
 return {low:side(-1),high:side(1)};
}
export function certificateStudy(base,model,stochastic,c){
 const B=model.groups.length,D=sum(model.groups.map(n=>n+1)),size=spaceSize(model),r=base.config.radius;
 const times=[...new Set(Array.from({length:c.certificatePoints},(_,i)=>Math.round(i*c.steps/(c.certificatePoints-1))))];
 const meta={scope:"sufficient_M6_agreement_with_true_point_policy_fixed_product_law_MCAR",size,radius:r,D,checkpoints:times};
 if(base.mode!=="simplex")return {...meta,status:"not_applicable_linear",rows:[],curve:[]};
 if(!finite(r,0,2)||size*(times.length+11)>800000)return {...meta,status:"work_limit",rows:[],curve:[]};
 const target=split(base.target,B),G=model.groups.map(groupGeometry),T=transform(model,G),f=marginal(T,target),shape=G.map(g=>g.pairs.length);
 const obs=Array.from({length:size},(_,i)=>{const ix=indices(shape,i),z0=(1-model.prior)*prod(f[0],ix),z1=model.prior*prod(f[1],ix);return {ix,z0,z1,z:z0+z1};}).filter(o=>o.z>0);
 if(!close(sum(obs.map(o=>o.z)),1))throw Error("Control observation law not normalized");
 const evaluate=(E,state,t)=>{
  const table=state?currentTable(G,split(state,B),r):null;
  // Per-group inflated L1 balls centered at the equilibrium contain the current balls.
  const local=currentTable(G,target,g=>Math.min(2,r+Math.sqrt(model.groups[g]+1)*E));
  let certified=0,globalCertified=0,actual=0,violation=0,disagreement=0;
  for(const o of obs){
   const [lo,hi]=posteriorEnvelope(o.z0,o.z1,E,r,B,D,model.prior),[l0,h0]=point(model,local,o.ix);
   const globalAction=conservativeAction(model,lo,hi),a=conservativeAction(model,Math.max(lo,clip(l0-1e-12)),Math.min(hi,clip(h0+1e-12)));
   if(globalAction!==2){globalCertified+=o.z;if(a!==globalAction)throw Error("Intersection lost a global certificate");}
   const p=o.z1/o.z,oracle=select(model,p,p);
   if(a!==2){certified+=o.z;if(a!==oracle)throw Error("Envelope certificate contradicts oracle");}
   if(table){const [l,h]=point(model,table,o.ix),act=select(model,l,h);if(act!==2)actual+=o.z;
    if(a!==2&&act!==a){disagreement+=o.z;}
    if(act!==2&&(act===0?model.b*p:model.f+(model.d-model.f)*p)>model.c+1e-10)violation+=o.z;
   }
  }
  if(disagreement>1e-9||table&&certified>actual+1e-9)throw Error("M6 sufficient certificate failed");
  return {t,errorNorm:E,certifiedMass:certified,globalCertifiedMass:globalCertified,actualCoverage:table?actual:null,actualRiskViolation:table?violation:null,certifiedDisagreement:table?disagreement:null};
 };
 const rows=times.map(t=>{const state=stochastic.first.states[t];return evaluate(norm(state,base.target),state,t);});
 const maxE=Math.max(norm(base.initial,base.target),...rows.map(x=>x.errorNorm));
 const curve=Array.from({length:11},(_,i)=>evaluate(maxE*(i/10)**2,null,null));
 return {...meta,status:"exact",rows,curve,trajectory:"first_paired_stochastic_replication",certificateMethod:"intersection_global_TV_and_inflated_group_L1_envelopes",statisticalClaim:false};
}
export function runP2(base,model,raw={}){
 const c={...P2_DEFAULTS,...raw};
 const sizes=model?.groups?.map(n=>n+1)??[],shape=[...sizes,...sizes];
 const validShape=a=>Array.isArray(a)&&a.length===shape.length&&a.length>0&&a.every((b,i)=>Array.isArray(b)&&b.length===shape[i]);
 if(!base||!validShape(base.target)||!validShape(base.initial)||!simplex(base.target)||!simplex(base.initial)||!finite(c.gain,0,1)||!finite(c.compareGain,0,1)||!integer(c.steps,1,100)||!finite(c.amplitude,0,1)||!integer(c.noiseBatch,1,500)||!integer(c.reps,2,100)||!integer(c.seed,1,4294967295)||!finite(c.alpha,1e-6,.5)||!integer(c.delay,0,20)||!finite(c.linearGain,0,3)||!finite(c.switchGain,0,3)||!finite(c.switchGain2,0,3)||!integer(c.certificatePoints,2,11))throw Error("Invalid P2 configuration");
 if(c.steps*c.reps*c.noiseBatch*base.target.length>5e6||c.steps*c.reps*sum(base.target.map(b=>b.length))>2e6)throw Error("P2 work limit; reduce repetitions, batch, steps or groups");
 const iss=issStudy(base,c),delay=delayStudy(c),switching=switchingStudy(c),stochastic=stochasticStudy(base,c),certificate=certificateStudy(base,model,stochastic,c);
 return {version:P2_VERSION,scope:"synthetic_declared_models_not_operational_IMAS",config:c,baseConfig:base.config,target:base.target,initial:base.initial,iss,delay,switching,stochastic,certificate,acceptance:{status:"model_conditional_only",operationalStability:false,fieldValidation:false,independentCI:"see_GitHub_Actions"}};
}

/* P1: exact deterministic diagnostics on a common nominal E2 observation law.
 * No confidence level or time-uniform statistical certificate is inferred. */
import {linearCertificate} from "./lyapunov.js";
import {groupGeometry,transform,marginal,point,select,loss,mixLaw,spaceSize} from "./extendedModel.js";
import {extrem,boxExt,estimate} from "./kernel.js";
export const ANALYTICS_VERSION="E2-lyapunov-p1.3";
export const METHODS_P1=[3,4,6,7,8,9,10,11];
const sum=a=>a.reduce((s,v)=>s+v,0),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),clip=x=>Math.max(0,Math.min(1,x));
const split=(a,B)=>[a.slice(0,B),a.slice(B)];
const prod=(a,ix)=>a.reduce((s,b,g)=>s*b[ix[g]],1);
const ratio=(a,b)=>b>0?a/b:null;
const norm=a=>Math.hypot(...a.flat());
const dist=(a,b)=>a.map((v,i)=>v.map((x,j)=>x-b[i][j]));
export function settle(rho,e,tol){
 if(e===0)return 0;
 if(rho>1)return null;
 if(e<=tol)return 0;
 if(rho===1)return null;
 if(rho===0)return 1;
 return Math.max(0,Math.ceil(Math.log(tol/e)/Math.log(rho)));
}
export function trajectoryAnalytics(result){
 const w=result.pulse?norm(dist(result.pulse.law,result.target)):0;
 const second=result.target.length%2===0?result.target.length/2:Math.min(1,result.target.length-1);
 const trace=result.rows.map(r=>({t:r.t,norm:r.norm,V:r.V,deltaV:r.deltaV,expectedDelta:r.expectedDelta,normalizedV:result.rows[0].V>0?r.V/result.rows[0].V:null,logV:r.V>0?r.V:null,inputNorm:r.t===result.pulse?.at?w:0,phaseX:r.state[0][0]-result.target[0][0],phaseY:r.state[second][second===0?1:0]-result.target[second][second===0?1:0],simplexValid:r.simplexValid}));
 const spectrum=Array.from({length:61},(_,i)=>{const k=i/20,C=linearCertificate(k);return {k,rho:C.rho,mu:C.mu,classification:C.classification,simplexInvariant:C.simplexInvariant}});
 const base=norm(dist(result.initial,result.target));
 const gains=Array.from({length:11},(_,i)=>i/10);
 // Initial-error recovery map, not a delay/ISS map. Linear norm is exactly rho^t e0.
 const recoveryMap=Array.from({length:11},(_,i)=>({scale:i/10,cells:gains.map(k=>({k,steps:settle(Math.abs(1-k),base*i/10,result.tolerance)}))}));
 // Actual initial and pulse direction in UI are the same mixture direction.
 const impulseMap=Array.from({length:11},(_,i)=>({scale:i/10,cells:gains.map(k=>({k,steps:settle(Math.abs(1-k),k*w*i/10,result.tolerance)}))}));
 return {trace,spectrum,recoveryMap,impulseMap,gains,inputNorm:w,phaseCoordinates:result.target.length%2===0?"e[X=0,g=1,j=0], e[X=1,g=1,j=0]":second===0?"e[block=1,j=0], e[block=1,j=1]":"e[block=1,j=0], e[block=2,j=0]"};
}
function table(c,G,q,kind,radius){
 const low=q.map((row,x)=>row.map((p,g)=>G[g].H.map(h=>clip(kind==="point"?dot(h,p):-(kind==="l1"?extrem:boxExt)(h.map(v=>-v),p,radius)))));
 const high=kind==="point"?low:q.map(row=>row.map((p,g)=>G[g].H.map(h=>clip((kind==="l1"?extrem:boxExt)(h,p,radius)))));
 return {low,high};
}
function indices(shape,i){const ix=[];for(let g=shape.length-1;g>=0;g--){ix[g]=i%shape[g];i=Math.floor(i/shape[g]);}return ix;}
function binomial(c,q){return q.map(row=>row.map((p,g)=>mixLaw(c.groups[g],clip(sum(p.map((v,j)=>v*j))/c.groups[g]),0)));}
function evalState(c,G,T,q,truth,observations,radius,boxRadius,reference,previous){
 const l1=table(c,G,q,"l1",radius),box=table(c,G,q,"box",boxRadius),theta=c.f/(c.b+c.f-c.d),B=c.groups.length;
 const laws={3:binomial(c,q),4:q,6:q,7:q,8:estimate(c,q,8),9:q,10:truth,11:estimate(c,q,11)};
 const nom=Object.fromEntries(METHODS_P1.map(m=>[m,marginal(T,laws[m])]));
 const pt=Object.fromEntries([3,4,8,10,11].map(m=>[m,table(c,G,laws[m],"point",0)]));
 const first=[0,1].map(()=>G.map(g=>new Float64Array(g.pairs.length)));
 const m6index=METHODS_P1.indexOf(6);
 const l1Included=q.every((row,x)=>row.every((p,g)=>sum(p.map((v,j)=>Math.abs(v-truth[x][g][j])))<=radius+1e-12));
 const acc=METHODS_P1.map(method=>({method,coverage:0,loss:0,miss:0,false:0,violation:0,unsafePreference:0,nominal:0,preferenceMargin:null,riskMargin:null,truePreferenceMargin:null,trueRiskMargin:null,switchEq:reference?0:null,switchPrev:previous?0:null}));
 const actions=METHODS_P1.map(()=>new Uint8Array(observations.length));
 for(let i=0;i<observations.length;i++){
  const {ix,z0,z1}=observations[i],z=z0+z1;
  const p=z>0?z1/z:null;
  for(let m=0;m<acc.length;m++){
   const a=acc[m],method=a.method,N=nom[method];
   const p0=(1-c.prior)*prod(N[0],ix),p1=c.prior*prod(N[1],ix),nomMass=p0+p1;
   let [lo,hi]=point(c,pt[method]??(method===9?box:l1),ix);
   // Point policies use the article kernel fallback prior on impossible observations.
   if(pt[method]&&nomMass===0)lo=hi=c.prior;
   const act=select(c,lo,hi,method===7?7:6);
   actions[m][i]=act;a.loss+=z0*loss(c,act,0)+z1*loss(c,act,1);
   if(reference&&act!==reference[m][i])a.switchEq+=z;
   if(previous&&act!==previous[m][i])a.switchPrev+=z;
   if(act===2)continue;
   a.nominal+=nomMass;
   if(m===m6index)for(let x=0;x<2;x++)for(let g=0;g<B;g++){let v=1;for(let j=0;j<B;j++)if(j!==g)v*=N[x][j][ix[j]];first[x][g][ix[g]]+=v;}
   if(z===0)continue;
   a.coverage+=z;if(act===0)a.miss+=z1;else a.false+=z0;
   const pm=act===0?theta-hi:lo-theta,rm=c.c-(act===0?c.b*hi:c.f+(c.d-c.f)*lo);
   a.preferenceMargin=a.preferenceMargin===null?pm:Math.min(a.preferenceMargin,pm);
   a.riskMargin=a.riskMargin===null?rm:Math.min(a.riskMargin,rm);
   const truePm=act===0?theta-p:p-theta,trueRm=c.c-(z0*loss(c,act,0)+z1*loss(c,act,1))/z;
   a.truePreferenceMargin=a.truePreferenceMargin===null?truePm:Math.min(a.truePreferenceMargin,truePm);
   a.trueRiskMargin=a.trueRiskMargin===null?trueRm:Math.min(a.trueRiskMargin,trueRm);
   if((z0*loss(c,act,0)+z1*loss(c,act,1))/z>c.c+1e-12)a.violation+=z;
   if(act===0?p>=theta:p<=theta)a.unsafePreference+=z;
  }
 }
 for(const a of acc){
  a.miss_given_threat=a.miss/c.prior;a.false_given_no_threat=a.false/(1-c.prior);a.error_given_auto=ratio(a.miss+a.false,a.coverage);
  a.lower=a.method===6&&l1Included?Math.max(0,a.nominal-(1-(1-radius/2)**B)):null;
  a.lower_tight=null;
  if(a.method===6&&l1Included){
   // Same event-specific first-order + product remainder bound as exactExt.
   const rem=Math.max(0,((1+radius)**B-1-B*radius)/2);
   let penalty=0;
   for(let x=0;x<2;x++){
    let d=0;
    for(let g=0;g<B;g++){
     const h=q[x][g].map((_,j)=>dot(first[x][g],T[g].map(row=>row[j])));
     d+=dot(h,q[x][g])+extrem(h.map(v=>-v),q[x][g],radius);
    }
    penalty+=(x?c.prior:1-c.prior)*(Math.max(0,d)+rem);
   }
   a.lower_tight=Math.max(a.lower,a.nominal-penalty,0);
  }
  a.intervalIncluded=a.method===6||a.method===7?l1Included:a.method===9?q.every((row,x)=>row.every((p,g)=>p.every((v,j)=>Math.abs(v-truth[x][g][j])<=boxRadius+1e-12))):null;
 }
 return {metrics:acc,actions};
}
export function decisionAnalytics(result,c,{radius=.1,boxRadius=.05,checkpoints=9}={}){
 if(!Number.isFinite(radius)||radius<0||radius>2||!Number.isFinite(boxRadius)||boxRadius<0||boxRadius>1||!Number.isInteger(checkpoints)||checkpoints<2||checkpoints>21)throw Error("Некорректные параметры анализа решений");
 const size=spaceSize(c),times=[...new Set([...Array.from({length:checkpoints},(_,i)=>Math.round(i*result.steps/(checkpoints-1))),...(result.pulse?[result.pulse.at,result.pulse.at+1]:[])])].sort((a,b)=>a-b);
 const meta={scope:"exact_fixed_synthetic_law_deterministic_radii",radius,boxRadius,size,checkpoints:times,methods:METHODS_P1,excluded:[],statisticalIntervals:null};
 if(result.mode!=="simplex")return {...meta,status:"not_applicable_linear",rows:[]};
 if(!result.rows.every(r=>r.simplexValid))return {...meta,status:"invalid_probability",rows:[]};
 if(size*(times.length+1)>600000)return {...meta,status:"work_limit",rows:[]};
 const B=c.groups.length,truth=split(result.target,B),G=c.groups.map(groupGeometry),T=transform(c,G),f=marginal(T,truth),shape=G.map(g=>g.pairs.length);
 const observations=Array.from({length:size},(_,i)=>{const ix=indices(shape,i);return {ix,z0:(1-c.prior)*prod(f[0],ix),z1:c.prior*prod(f[1],ix)}});
 const mass=sum(observations.map(o=>o.z0+o.z1));if(Math.abs(mass-1)>1e-8)throw Error("Нарушена нормировка контрольного закона");
 const eq=evalState(c,G,T,truth,truth,observations,radius,boxRadius,null,null),rows=[];let prev=null;
 for(const t of times){const r=evalState(c,G,T,split(result.rows[t].state,B),truth,observations,radius,boxRadius,eq.actions,prev);rows.push(...r.metrics.map(a=>({...a,t})));prev=r.actions;}
 return {...meta,status:"exact",mass,rows,equilibrium:eq.metrics};
}

// A single selected checkpoint and policy for every contextual KPI/table/chart.
export function decisionContext(decisions,t,method){
 if(decisions.status!=="exact")return null;
 const time=decisions.checkpoints.includes(t)?t:decisions.checkpoints.at(-1),id=decisions.methods.includes(method)?method:6;
 const row=decisions.rows.find(r=>r.t===time&&r.method===id),eq=decisions.equilibrium.find(r=>r.method===id),baseline=decisions.rows.find(r=>r.t===time&&r.method===3),oracle=decisions.rows.find(r=>r.t===time&&r.method===10);
 if(!row||!eq||!baseline||!oracle)return null;
 return {time,method:id,row,equilibrium:eq,lossDeltaEq:row.loss-eq.loss,coverageDeltaEq:row.coverage-eq.coverage,lossReductionM3:baseline.loss-row.loss,oracleGap:row.loss-oracle.loss};
}

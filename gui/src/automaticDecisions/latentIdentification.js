// E2.22. Partial identification of a latent full count J from (M,K).
// Unknown delivery probabilities are variables, never estimated from test labels.
import {groupGeometry,point} from "./extendedModel.js";
import {boundedLP} from "./boundedLP.js";
const sum=a=>a.reduce((s,v)=>s+v,0),clip=v=>Math.max(0,Math.min(1,v));
const seq=n=>Array.from({length:n},(_,i)=>i);
export function latentModel(n,hist,radius,mode,gamma,box=null){
 const G=groupGeometry(n),N=sum(hist);
 if(!Number.isInteger(n)||n<1||n>6||hist.length!==G.pairs.length||hist.some(v=>!Number.isSafeInteger(v)||v<0)||N<1||!Number.isFinite(radius)||radius<0||!["arbitrary","bounded","uniform"].includes(mode)||!Number.isFinite(gamma)||gamma<1||gamma>10000)throw Error("Некорректная латентная LP");
 const vars=[];
 if(mode==="uniform"){for(let j=0;j<=n;j++)for(let m=0;m<=n;m++)vars.push({j,m,i:null});}
 else G.pairs.forEach(([m,k],i)=>{for(let j=k;j<=k+n-m;j++)vars.push({j,m,i});});
 const A=[],b=[],add=(a,v)=>{A.push(a);b.push(v);},interval=(a,l,u)=>{add(a,u);add(a.map(v=>-v),-l);};
 interval(vars.map(()=>1),1,1);
 G.pairs.forEach(([m],i)=>{
  const a=vars.map(v=>mode==="uniform"?(v.m===m?G.H[i][v.j]:0):+(v.i===i));
  interval(a,clip(hist[i]/N-radius),clip(hist[i]/N+radius));
 });
 const strata=seq(n+1).map(m=>{
  const count=sum(hist.filter((_,i)=>G.pairs[i][0]===m)),l=Math.max(clip(count/N-radius),box?.[m]?.[0]??0),u=Math.min(clip(count/N+radius),box?.[m]?.[1]??1);
  // Known sensitivity assumption on each stratum's delivery probability.
  // Gamma=1 expresses independence of M,J, relaxed over uncertain P(M=m).
  const sLow=l/(l+gamma*(1-l)),sHigh=gamma*u/(1-u+gamma*u);
  const a=vars.map(v=>+(v.m===m));interval(a,l,u);
  if(mode!=="arbitrary")for(let j=0;j<=n;j++){
   add(vars.map(v=>v.j===j?+(v.m===m)-sHigh:0),0);
   add(vars.map(v=>v.j===j?sLow-+(v.m===m):0),0);
  }
  return {m,count,low:l,high:u,selectionLow:mode==="arbitrary"?0:sLow,selectionHigh:mode==="arbitrary"?1:sHigh};
 });
 return {G,N,vars,A,b,strata};
}
// Outer branch bounds for the original nonlinear selection odds constraints.
// At fixed marginal delivery probabilities the problem is an LP. An interval
// of such probabilities admits an outer LP by monotonicity of odds bounds.
// Numerical infeasibility cannot remove a node without a valid certificate.
export function latentGlobalMaximum(n,hist,radius,mode,gamma,h,{maxNodes=7,tolerance=1e-5}={}){
 if(!["bounded","uniform"].includes(mode)||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>31||!Number.isFinite(tolerance)||tolerance<1e-8||tolerance>.1||n>4||h.length!==n+1||h.some(v=>!Number.isFinite(v)))throw Error("Некорректная глобальная латентная задача");
 const root=latentModel(n,hist,radius,mode,gamma),initial=root.strata.map(s=>[s.low,s.high]),upper0=Math.max(...h),lower0=Math.min(...h),runs=[];
 let witness=null,best=null,iterations=0,empty=0;
 const sums=(M,x)=>{
  const p=Array(n+1).fill(0),q=p.slice(),w=seq(n+1).map(()=>p.slice());
  M.vars.forEach(({j,m},i)=>{const a=x[i];p[m]+=a;q[j]+=a;w[j][m]+=a;});
  let error=0;
  for(let j=0;j<=n;j++)for(let m=0;m<=n;m++){
   const a=w[j][m]*(1-p[m]),b=(q[j]-w[j][m])*p[m];
   error=Math.max(error,a-gamma*b,b-gamma*a);
  }
  return {p,error};
 };
 function candidate(M,r){
  if(!r.x||!Number.isFinite(r.violation)||r.violation>1e-8)return;
  const {p,error}=sums(M,r.x);
  if(error>1e-8)return;
  const value=sum(r.x.map((v,i)=>v*h[M.vars[i].j]));
  if(Number.isFinite(value)&&(best===null||value>best)){
   best=Math.min(upper0,Math.max(lower0,value));witness={value:best,violation:r.violation,oddsResidual:error,p,x:r.x.slice()};
  }
 }
 function node(box,parentUpper){
  iterations++;
  if(sum(box.map(a=>a[0]))>1+1e-10||sum(box.map(a=>a[1]))<1-1e-10){empty++;return null;}
  const M=latentModel(n,hist,radius,mode,gamma,box),c=M.vars.map(v=>h[v.j]),r=boundedLP(M.A,M.b,c);
  runs.push(r);candidate(M,r);
  if(r.x&&r.violation<=1e-8&&sums(M,r.x).error>1e-8){
   // Try the same marginal probabilities with exact fixed-stratum inequalities.
   const p=sums(M,r.x).p,N=sum(p),q=p.map(v=>v/N);
   if(N>0&&q.every((v,i)=>Number.isFinite(v)&&v>=box[i][0]&&v<=box[i][1])){
    const F=latentModel(n,hist,radius,mode,gamma,q.map(v=>[v,v])),t=boundedLP(F.A,F.b,F.vars.map(v=>h[v.j]));runs.push(t);candidate(F,t);
   }
  }
  // The conservative parent bound is retained when the new LP fails.
  const upper=Number.isFinite(r.upper)?Math.min(parentUpper,upper0,Math.max(lower0,r.upper)):parentUpper;
  return {box,upper:Math.max(lower0,upper),status:r.status};
 }
 let leaves=[node(initial,upper0)].filter(Boolean);
 while(leaves.length&&iterations+2<=maxNodes){
  leaves.sort((a,b)=>b.upper-a.upper);
  const a=leaves[0];
  if(best!==null&&a.upper-best<=tolerance)break;
  const widths=a.box.map(([l,u])=>u-l),i=widths.indexOf(Math.max(...widths));
  if(widths[i]<=1e-12)break;
  const [l,u]=a.box[i],mid=(l+u)/2,L=a.box.map(v=>v.slice()),R=a.box.map(v=>v.slice());
  L[i][1]=mid;R[i][0]=mid;
  const children=[node(L,a.upper),node(R,a.upper)].filter(Boolean);
  if(!children.length){ // Numerical normalization disagreement: keep parent bound.
   break;
  }
  leaves.splice(0,1,...children);
 }
 const upper=Math.min(upper0,Math.max(lower0,best??lower0,...leaves.map(v=>v.upper)));
 const gap=best===null?null:Math.max(0,upper-best);
 return {upper,inner:best,witness,gap,iterations,empty,solves:runs.length,pivots:sum(runs.map(r=>r.pivots??0)),withinTolerance:gap!==null&&gap<=tolerance,statuses:runs.reduce((a,r)=>(a[r.status]=(a[r.status]??0)+1,a),{}),rootUpper:Math.min(upper0,Number.isFinite(runs[0]?.upper)?runs[0].upper:upper0)};
}
export function identifyLatent(n,hist,radius,mode,gamma,options={}){
 const global=["boundedGlobal","uniformGlobal"].includes(mode),base=global?mode.replace("Global",""):mode,M=latentModel(n,hist,radius,base,gamma),statuses={},runs=[],globalRuns=[];
 function extrema(h){
  const lo=Math.min(...h),hi=Math.max(...h);
  if(lo===hi)return [lo,hi];
  if(global){
   const a=latentGlobalMaximum(n,hist,radius,base,gamma,h.map(v=>-v),options),b=latentGlobalMaximum(n,hist,radius,base,gamma,h,options);
   globalRuns.push(a,b);for(const r of [a,b])for(const [k,v] of Object.entries(r.statuses))statuses[k]=(statuses[k]??0)+v;
   const l=Math.max(lo,-a.upper),u=Math.min(hi,b.upper);return l<=u?[l,u]:[lo,hi];
  }
  const c=M.vars.map(v=>h[v.j]),a=boundedLP(M.A,M.b,c.map(v=>-v)),b=boundedLP(M.A,M.b,c);
  for(const z of [a,b]){statuses[z.status]=(statuses[z.status]??0)+1;runs.push(z);}
  if(!Number.isFinite(a.upper)||!Number.isFinite(b.upper))return [lo,hi];
  const l=Math.max(lo,-a.upper),u=Math.min(hi,b.upper);
  return l<=u?[l,u]:[lo,hi];
 }
 let components=seq(n+1).map(j=>extrema(seq(n+1).map(k=>+(j===k)))),likelihood=M.G.H.map(extrema);
 const feasible=runs.some(r=>r.x&&r.violation<=1e-7),failed=runs.some(r=>!Number.isFinite(r.upper)||r.status==="infeasible_numeric");
 const compatible=global?globalRuns.some(r=>r.witness!==null):feasible&&!failed;
 // No reliable feasible witness: do not infer a narrow interval from an
 // inconsistent model or a failed phase I. Escalate through vacuous bounds.
 if(!compatible){components=seq(n+1).map(()=>[0,1]);likelihood=M.G.H.map(h=>[Math.min(...h),Math.max(...h)]);}
 // A constant hypergeometric row is informative only about the
 // conditional delivery model; the policy explicitly assumes MCAR at test.
 const gaps=(global?globalRuns:runs).filter(r=>Number.isFinite(r.gap)).map(r=>r.gap);
 return {mode,gamma,N:M.N,variables:M.vars.length,constraints:M.b.length,strata:M.strata,components,likelihood,compatible,statuses,solves:global?sum(globalRuns.map(r=>r.solves)):runs.length,pivots:sum((global?globalRuns:runs).map(r=>r.pivots??0)),withinTolerance:(global?globalRuns:runs).filter(r=>r.withinTolerance).length,maxGap:gaps.length?Math.max(...gaps):null,...(global?{global:true,objectives:globalRuns.length,unresolved:globalRuns.filter(r=>!r.withinTolerance).length,nodes:sum(globalRuns.map(r=>r.iterations)),globalRuns}:{})};
}
export function fitLatentIdentification(c,hist,config){
 const mode=config.latentMask??"arbitrary",gamma=config.selectionGamma??2,global=["boundedGlobal","uniformGlobal"].includes(mode);
 if(c.groups.some(n=>n>6)||sum(c.groups.map(n=>(n+1)*(n+2)/2))>100)throw Error("Латентная LP: группы до 6 агентов, суммарно до 100 наблюдаемых категорий");
 if(global&&(c.groups.some(n=>n>4)||sum(c.groups.map(n=>(n+1)*(n+2)/2))>40))throw Error("Глобальная латентная область: группы до 4 агентов, суммарно до 40 наблюдаемых категорий");
 const E=2*sum(c.groups.map(n=>(n+1)*(n+2)/2+n+1)),N=hist.map(row=>sum(row[0])),r=N.map(v=>Math.sqrt(Math.log(4*E/c.alpha)/(2*v)));
 const fits=hist.map((row,x)=>row.map((a,g)=>identifyLatent(c.groups[g],a,r[x],mode,gamma,{maxNodes:config.latentGlobalNodes??7,tolerance:config.latentGlobalTolerance??1e-5})));
 const T={low:fits.map(row=>row.map(v=>v.likelihood.map(a=>a[0]))),high:fits.map(row=>row.map(v=>v.likelihood.map(a=>a[1])))};
 const priorRadius=Math.sqrt(Math.log(4/c.alpha)/(2*sum(N))),prior=N[1]/sum(N);
 return {fits,T,mode,gamma,radius:r,events:E,priorBounds:[clip(prior-priorRadius),clip(prior+priorRadius)],compatible:fits.every(row=>row.every(v=>v.compatible))};
}
export function latentPoint(c,F,ix){
 if(!F.compatible)return [0,1];
 const a=point({...c,prior:F.priorBounds[0]},F.T,ix),b=point({...c,prior:F.priorBounds[1]},F.T,ix);
 return a[0]<=b[1]?[a[0],b[1]]:[0,1];
}

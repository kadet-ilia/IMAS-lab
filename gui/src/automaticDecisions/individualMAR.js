// E2.22: individual-pattern MAR (coarsening at random within each labelled class).
// q_y is a full-vector law, r_o a response probability for a compatible pattern,
// z_o its observed mass. z_o = r_o * sum_{y compatible with o} q_y.
// McCormick relaxations give outer bounds; no numeric infeasibility pruning.
import {boundedLP} from "./boundedLP.js";
import {point} from "./extendedModel.js";
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),clip=v=>Math.max(0,Math.min(1,v));
export const individualIndex=a=>a.reduce((i,v)=>3*i+(v===null?0:v+1),0);
export function individualGeometry(n){
 if(!Number.isInteger(n)||n<1||n>3)throw Error("Индивидуальная MAR: 1–3 агента в группе");
 const digits=(i,b)=>seq(n).map((_,j)=>Math.floor(i/b**(n-j-1))%b);
 const full=seq(2**n).map(i=>digits(i,2)),patterns=seq(3**n).map(i=>digits(i,3).map(v=>v===0?null:v-1));
 const matches=patterns.map(o=>seq(full.length).filter(y=>o.every((v,j)=>v===null||v===full[y][j])));
 const byFull=full.map((_,y)=>seq(patterns.length).filter(o=>matches[o].includes(y)));
 return {n,full,patterns,matches,byFull};
}
export function individualMARModel(n,hist,radius,box=null){
 const G=individualGeometry(n),Y=G.full.length,O=G.patterns.length,N=sum(hist);
 if(hist.length!==O||hist.some(v=>!Number.isSafeInteger(v)||v<0)||N<1||!Number.isFinite(radius)||radius<0)throw Error("Некорректная MAR-гистограмма");
 const observed=hist.map(v=>[clip(v/N-radius),clip(v/N+radius)]);
 // Every fully observed vector supplies a lower bound. Every compatible
 // pattern supplies a possible completion, irrespective of MAR.
 const root=G.full.map((y,i)=>[observed[individualIndex(y)][0],Math.min(1,sum(G.byFull[i].map(o=>observed[o][1])))]);
 const Q=root.map(([l,u],i)=>[Math.max(l,box?.[i]?.[0]??0),Math.min(u,box?.[i]?.[1]??1)]);
 const dim=Y+2*O,A=[],b=[];
 const row=(entries)=>{const a=Array(dim).fill(0);for(const [i,v] of entries)a[i]+=v;return a;};
 const add=(a,v)=>{A.push(a);b.push(v);},interval=(a,l,u)=>{add(a,u);add(a.map(v=>-v),-l);};
 interval(row(seq(Y).map(y=>[y,1])),1,1);
 interval(row(seq(O).map(o=>[Y+O+o,1])),1,1);
 Q.forEach(([l,u],y)=>interval(row([[y,1]]),l,u));
 for(const list of G.byFull)interval(row(list.map(o=>[Y+o,1])),1,1);
 const strata=G.matches.map((ys,o)=>{
  const not=seq(Y).filter(y=>!ys.includes(y));
  const l=clip(Math.max(sum(ys.map(y=>Q[y][0])),1-sum(not.map(y=>Q[y][1])),observed[o][0]));
  const u=clip(Math.min(sum(ys.map(y=>Q[y][1])),1-sum(not.map(y=>Q[y][0]))));
  const [zl,zu]=observed[o],rl=u>0?clip(zl/u):0,ru=l>0?clip(zu/l):1;
  const r=Y+o,z=Y+O+o,S=ys.map(y=>[y,1]),sc=k=>S.map(([y,v])=>[y,k*v]);
  interval(row(S),l,u);interval(row([[r,1]]),rl,ru);interval(row([[z,1]]),zl,zu);
  // Four McCormick inequalities for z=r*S. No assumptions on vector exchangeability.
  add(row([...sc(rl),[r,l],[z,-1]]),l*rl);
  add(row([...sc(ru),[r,u],[z,-1]]),u*ru);
  add(row([...sc(-rl),[r,-u],[z,1]]),-u*rl);
  add(row([...sc(-ru),[r,-l],[z,1]]),-l*ru);
  // Also explicitly enforce the elementary completion inequalities.
  add(row([...sc(-1),[z,1]]),0);
  return {o,l,u,rl,ru,zl,zu};
 });
 return {G,Y,O,N,A,b,Q,root,strata,observed,dim};
}
// Exact arbitrary-MNAR completion comparator: each observed pattern
// can distribute its mass to any compatible full vector. Optimize the
// observed masses on their interval simplex by sorting the best rewards.
export function individualCompletionMaximum(n,hist,radius,h){
 const M=individualMARModel(n,hist,radius);
 if(h.length!==M.Y||h.some(v=>!Number.isFinite(v)))throw Error("Некорректный функционал завершения");
 const reward=M.G.matches.map(ys=>Math.max(...ys.map(y=>h[y]))),mass=M.observed.map(a=>a[0]);
 let rest=Math.max(0,1-sum(mass));
 for(const i of seq(M.O).sort((a,b)=>reward[b]-reward[a])){
  const d=Math.min(rest,M.observed[i][1]-mass[i]);mass[i]+=d;rest-=d;
 }
 if(rest>1e-8)throw Error("Несовместимая область наблюдаемых частот");
 return {upper:Math.min(Math.max(...h),sum(mass.map((v,i)=>v*reward[i]))+1e-12*(1+Math.max(...h.map(Math.abs)))),mass};
}
// General individual MNAR with finite within-pattern probability ratio.
// For each compatible pair (y,o), response r_{yo}, mass w_{yo}=q_y*r_{yo}.
// A pattern-specific auxiliary a_o imposes a_o<=r_{yo}<=Gamma*a_o;
// existence is equivalent to all pairwise probability ratios being bounded
// (including a common zero). This is a probability ratio, NOT an odds ratio.
export function individualMNARModel(n,hist,radius,gamma,box=null){
 const M=individualMARModel(n,hist,radius,box),{G,Y,O,Q,observed}=M;
 if(!Number.isFinite(gamma)||gamma<1||gamma>100)throw Error("Γ MNAR должно лежать в [1,100]");
 const cells=G.byFull.flatMap((os,y)=>os.map(o=>({y,o}))),C=cells.length,dim=Y+2*C+O,A=[],b=[];
 const row=entries=>{const a=Array(dim).fill(0);for(const [i,v] of entries)a[i]+=v;return a;};
 const add=(a,v)=>{A.push(a);b.push(v);},interval=(a,l,u)=>{add(a,u);add(a.map(v=>-v),-l);};
 interval(row(seq(Y).map(y=>[y,1])),1,1);
 Q.forEach(([l,u],y)=>interval(row([[y,1]]),l,u));
 for(let y=0;y<Y;y++){
  const ix=seq(C).filter(i=>cells[i].y===y);
  interval(row(ix.map(i=>[Y+i,1])),1,1);
  interval(row([[y,-1],...ix.map(i=>[Y+C+i,1])]),0,0);
 }
 for(let o=0;o<O;o++){
  const ix=seq(C).filter(i=>cells[i].o===o);
  interval(row(ix.map(i=>[Y+C+i,1])),...observed[o]);
 }
 cells.forEach(({y,o},i)=>{
  const [l,u]=Q[y],r=Y+i,w=Y+C+i,a=Y+2*C+o;
  add(row([[a,1],[r,-1]]),0);add(row([[r,1],[a,-gamma]]),0);
  // q in [l,u], response in [0,1]. Row/column sums strengthen this relaxation.
  add(row([[r,l],[w,-1]]),0);
  add(row([[y,1],[r,u],[w,-1]]),u);
  add(row([[r,-u],[w,1]]),0);
  add(row([[y,-1],[r,-l],[w,1]]),-l);
 });
 return {...M,A,b,dim,cells,C,gamma};
}
function witnessMNAR(M,q,h){
 if(q.some(v=>!Number.isFinite(v)||v< -1e-8))return null;
 q=q.map(v=>Math.max(0,v));const norm=sum(q);if(!(norm>0))return null;q=q.map(v=>v/norm);
 const {G,Y,O,cells,C,gamma}=M,dim=C+O,A=[],b=[];
 const row=entries=>{const a=Array(dim).fill(0);for(const [i,v] of entries)a[i]+=v;return a;};
 const add=(a,v)=>{A.push(a);b.push(v);},interval=(a,l,u)=>{add(a,u);add(a.map(v=>-v),-l);};
 for(let y=0;y<Y;y++)interval(row(seq(C).filter(i=>cells[i].y===y).map(i=>[i,1])),1,1);
 for(let o=0;o<O;o++)interval(row(seq(C).filter(i=>cells[i].o===o).map(i=>[i,q[cells[i].y]])),...M.observed[o]);
 cells.forEach(({o},i)=>{add(row([[C+o,1],[i,-1]]),0);add(row([[i,1],[C+o,-gamma]]),0);});
 const w=boundedLP(A,b,seq(dim).map(()=>0));
 if(!w.x||w.violation>1e-8)return null;
 const r=w.x.slice(0,C),a=w.x.slice(C),observed=seq(O).map(o=>sum(cells.map((v,i)=>v.o===o?q[v.y]*r[i]:0)));
 const residual=Math.max(0,...w.x.map(v=>-v),...r.map(v=>v-1),...cells.map(({o},i)=>Math.max(a[o]-r[i],r[i]-gamma*a[o])),...seq(Y).map(y=>Math.abs(sum(cells.map((v,i)=>v.y===y?r[i]:0))-1)),...observed.map((v,o)=>Math.max(M.observed[o][0]-v,v-M.observed[o][1])),Math.abs(sum(observed)-1));
 if(residual>1e-8)return null;
 return {q,r,a,observed,residual,value:sum(q.map((v,y)=>v*h[y]))};
}
// Given q, the exact MAR feasibility problem is linear in r. A witness is
// reported only after independently reconstructing all observed masses.
function witnessAt(M,q,h){
 const qsum=sum(q);
 if(!Number.isFinite(qsum)||qsum<=0||q.some(v=>!Number.isFinite(v)||v< -1e-8))return null;
 q=q.map(v=>Math.max(0,v));const norm=sum(q);q=q.map(v=>v/norm);
 const A=[],b=[],add=(a,v)=>{A.push(a);b.push(v);},interval=(a,l,u)=>{add(a,u);add(a.map(v=>-v),-l);};
 for(const list of M.G.byFull)interval(seq(M.O).map(o=>+list.includes(o)),1,1);
 const masses=M.G.matches.map(ys=>sum(ys.map(y=>q[y])));
 masses.forEach((v,o)=>interval(seq(M.O).map(i=>i===o?v:0),...M.observed[o]));
 const w=boundedLP(A,b,seq(M.O).map(()=>0));
 if(!w.x||w.violation>1e-8)return null;
 const r=w.x,observed=masses.map((v,o)=>v*r[o]);
 const residual=Math.max(0,...q.map(v=>-v),...r.map(v=>-v),...r.map(v=>v-1),...M.G.byFull.map(a=>Math.abs(sum(a.map(o=>r[o]))-1)),...observed.map((v,o)=>Math.max(M.observed[o][0]-v,v-M.observed[o][1])),Math.abs(sum(observed)-1));
 if(residual>1e-8)return null;
 return {q,r,observed,residual,value:sum(q.map((v,y)=>v*h[y]))};
}
export function individualMARMaximum(n,hist,radius,h,{maxNodes=7,tolerance=1e-5,calibrationRatio=1}={}){
 if(!Number.isFinite(calibrationRatio)||calibrationRatio<1||calibrationRatio>100)throw Error("Некорректное отношение вероятностей калибровочной доставки");
 const make=calibrationRatio===1?box=>individualMARModel(n,hist,radius,box):box=>individualMNARModel(n,hist,radius,calibrationRatio,box),root=make(null);
 if(h.length!==root.Y||h.some(v=>!Number.isFinite(v))||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>31||!Number.isFinite(tolerance)||tolerance<1e-8||tolerance>.1)throw Error("Некорректный бюджет MAR");
 const upper0=Math.min(Math.max(...h),individualCompletionMaximum(n,hist,radius,h).upper),lower0=Math.min(...h),statuses={};let iterations=0,solves=0,best=null,witness=null;
 // Ignorable observed-pattern likelihood is only a numerical starting
 // point. It is not accepted unless the separate feasibility LP succeeds.
 function tryQ(q){
  solves++;
  const w=(calibrationRatio===1?witnessAt:witnessMNAR)(root,q,h);
  if(w&&(best===null||w.value>best)){best=w.value;witness=w;}
 }
 let q=seq(root.Y).map(()=>1/root.Y);
 for(let t=0;t<300;t++){
  const next=seq(root.Y).map(()=>0);
  for(let o=0;o<root.O;o++){
   if(hist[o]===0)continue;
   const d=sum(root.G.matches[o].map(y=>q[y]));
   if(d>0)for(const y of root.G.matches[o])next[y]+=hist[o]*q[y]/d;
  }
  const norm=sum(next);if(!(norm>0))break;
  const z=next.map(v=>v/norm),delta=sum(z.map((v,y)=>Math.abs(v-q[y])));q=z;
  if(delta<=1e-12)break;
 }
 tryQ(q);
 function node(box,parent){
  iterations++;
  if(box.some(([l,u])=>l>u+1e-12)||sum(box.map(a=>a[0]))>1+1e-12||sum(box.map(a=>a[1]))<1-1e-12)return null;
  const M=make(box);
  const a=boundedLP(M.A,M.b,[...h,...seq(M.dim-M.Y).map(()=>0)]);
  solves++;statuses[a.status]=(statuses[a.status]??0)+1;
  if(a.x&&a.violation<=1e-8){
   tryQ(a.x.slice(0,M.Y));
  }
  // An unsuccessful LP must not imply that the nonlinear region is empty.
  const upper=Number.isFinite(a.upper)?Math.max(lower0,Math.min(parent,a.upper)):parent;
  return {box,upper};
 }
 let leaves=[node(root.Q,upper0)].filter(Boolean);
 while(leaves.length&&iterations+2<=maxNodes){
  leaves.sort((a,b)=>b.upper-a.upper);
  const a=leaves[0];if(best!==null&&a.upper-best<=tolerance)break;
  const widths=a.box.map(([l,u])=>u-l),i=widths.indexOf(Math.max(...widths));
  if(widths[i]<=1e-12)break;
  const [l,u]=a.box[i],mid=(l+u)/2,L=a.box.map(v=>v.slice()),R=a.box.map(v=>v.slice());
  L[i][1]=mid;R[i][0]=mid;
  const children=[node(L,a.upper),node(R,a.upper)].filter(Boolean);
  if(!children.length)break;
  leaves.splice(0,1,...children);
 }
 // If normalization fails or a numerical witness contradicts the outer
 // bound by more than tolerance, return the elementary outer bound.
 let upper=leaves.length?Math.min(upper0,Math.max(lower0,...leaves.map(v=>v.upper))):upper0;
 if(best!==null&&best>upper0+1e-8){best=null;witness=null;upper=upper0;}else if(best!==null&&best>upper+1e-8)upper=upper0;
 upper=Math.min(Math.max(...h),Math.max(upper,best??lower0));
 const gap=best===null?null:Math.max(0,upper-best);
 return {upper,inner:best,witness,gap,iterations,solves,statuses,withinTolerance:gap!==null&&gap<=tolerance};
}
export function identifyIndividualMAR(n,hist,radius,options={}){
 const gamma=options.calibrationRatio??1,arbitrary=options.arbitrary===true,M=gamma===1||arbitrary?individualMARModel(n,hist,radius):individualMNARModel(n,hist,radius,gamma),runs=[];
 function extrema(h){
  const lo=Math.min(...h),hi=Math.max(...h);
  if(lo===hi)return [lo,hi];
  if(arbitrary)return [Math.max(lo,-individualCompletionMaximum(n,hist,radius,h.map(v=>-v)).upper),Math.min(hi,individualCompletionMaximum(n,hist,radius,h).upper)];
  const a=individualMARMaximum(n,hist,radius,h.map(v=>-v),options),b=individualMARMaximum(n,hist,radius,h,options);
  runs.push(a,b);
  const l=Math.max(lo,-a.upper),u=Math.min(hi,b.upper);return l<=u?[l,u]:[lo,hi];
 }
 const components=seq(n+1).map(j=>extrema(M.G.full.map(y=>+(sum(y)===j))));
 const likelihood=M.G.matches.map(ys=>extrema(seq(M.Y).map(y=>+ys.includes(y))));
 const compatible=arbitrary||runs.some(r=>r.witness!==null);
 const gaps=runs.filter(r=>r.gap!==null).map(r=>r.gap),statuses={};
 for(const a of runs)for(const [k,v] of Object.entries(a.statuses))statuses[k]=(statuses[k]??0)+v;
 return {N:M.N,variables:arbitrary?0:M.dim,constraints:arbitrary?0:M.b.length,calibrationRatio:arbitrary?null:gamma,arbitrary,compatible,components:compatible?components:components.map(()=>[0,1]),likelihood:compatible?likelihood:M.G.matches.map(ys=>ys.length===M.Y?[1,1]:[0,1]),patterns:M.G.patterns,hist:hist.slice(),strata:M.strata,statuses,solves:sum(runs.map(r=>r.solves)),nodes:sum(runs.map(r=>r.iterations)),objectives:runs.length,withinTolerance:runs.filter(r=>r.withinTolerance).length,unresolved:runs.filter(r=>!r.withinTolerance).length,maxGap:gaps.length?Math.max(...gaps):null,runs};
}
export function fitIndividualMAR(c,train,config){
 const G=c.groups.map(individualGeometry),K=2*sum(G.map(g=>g.patterns.length)),M=[0,1].map(x=>train.filter(r=>r.x===x).length);
 if(K>80||M.some(v=>v<2))throw Error("MAR: не более 40 индивидуальных категорий суммарно, два класса");
 const tv=config.marLatentTV??0,priorShift=config.observedPriorShift??0,ratio=config.marDeliveryRatio??1,mode=config.latentMask??"marIndividual",calibrationRatio=mode==="mnarIndividual"?config.marCalibrationRatio??2:1,arbitrary=mode==="completionIndividual";
 if(!Number.isFinite(tv)||tv<0||tv>1||!Number.isFinite(priorShift)||priorShift<0||priorShift>1||!Number.isFinite(ratio)||ratio<1||ratio>100)throw Error("Некорректные внешние ограничения MAR");
 const hist=[0,1].map(()=>G.map(g=>seq(g.patterns.length).map(()=>0)));
 for(const row of train)row.agents.forEach((a,g)=>hist[row.x][g][individualIndex(a)]++);
 const radius=M.map(v=>Math.sqrt(Math.log(4*K/c.alpha)/(2*v)));
 const fits=hist.map((row,x)=>row.map((a,g)=>identifyIndividualMAR(c.groups[g],a,radius[x],{maxNodes:config.latentGlobalNodes??7,tolerance:config.latentGlobalTolerance??1e-5,calibrationRatio,arbitrary})));
 // A group latent TV shift changes any marginal event probability by <= tv.
 const T={low:fits.map(row=>row.map((v,g)=>v.likelihood.map((a,i)=>G[g].matches[i].length===G[g].full.length?1:clip(a[0]-tv)))),high:fits.map(row=>row.map(v=>v.likelihood.map(a=>clip(a[1]+tv))))};
 const N=sum(M),p=M[1]/N,r=Math.sqrt(Math.log(4/c.alpha)/(2*N));
 return {mode,calibrationRatio:arbitrary?null:calibrationRatio,fits,T,hist,radius,events:K,tv,ratio,priorShift,priorBounds:[clip(p-r-priorShift),clip(p+r+priorShift)],compatible:fits.every(row=>row.every(v=>v.compatible)),assumptions:(arbitrary?"Произвольная калибровочная MNAR; точные границы завершения на индивидуальных паттернах.":calibrationRatio===1?"Калибровочная MAR условно по X.":"Калибровочная MNAR с ограничением отношения вероятностей одного паттерна по совместимым полным векторам внутри класса.")+" iid, стабильные идентификаторы, без ошибок доставленных значений. Рабочая доставка: ограниченное отношение вероятностей данного паттерна по всем совместимым полным векторам и обоим классам, включая общий ноль. Независимые пары (Y,O) групп условно по X. TV-сдвиг латентного закона и приора задаётся извне."};
}
export function individualMARPoint(c,F,agents){
 if(!F.compatible)return [0,1];
 const ix=agents.map(individualIndex),K=F.ratio**agents.length,[a,b]=F.priorBounds;
 // The unknown response factors (conditional means for bounded MNAR) cancel when ratio=1. Otherwise their
 // product lies in [1/K,K]; absorb it into the prior odds for the event.
 const loPrior=a/(a+(1-a)*K),hiPrior=K*b/(1-b+K*b);
 const lo=point({...c,prior:loPrior},F.T,ix)[0],hi=point({...c,prior:hiPrior},F.T,ix)[1];
 return lo<=hi?[lo,hi]:[0,1];
}

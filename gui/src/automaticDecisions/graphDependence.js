// E2.21: tree factorization of class-conditional count laws.
// Structure discovery, parameter fitting and joint audit are disjoint.
// The tree approximation is NOT presumed to be the true joint law.
import {validateExt,spaceSize,groupGeometry,lawsExt,seedFor,draw} from "./extendedModel.js";
import {random,extrem} from "./kernel.js";
import {marginThresholds,initRobust,accumulateRobust} from "./robustnessResults.js";
import {jointIndex,jointState} from "./jointCalibration.js";
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),seq=n=>Array.from({length:n},(_,i)=>i),clip=v=>Math.max(0,Math.min(1,v));
const dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),tv=(a,b)=>sum(a.map((v,i)=>Math.abs(v-b[i])))/2;
const real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
const radius=(K,n,alpha)=>n?Math.min(1,Math.sqrt((K*Math.LN2+Math.log(1/alpha))/(2*n))):1;
const norm=a=>{const n=sum(a);return n?a.map(v=>v/n):a.map(()=>1/a.length);};
function cdf(a){let s=0;return a.map((v,i)=>i===a.length-1?1:clip(s+=v));}
function interval(F,i){return [i?F[i-1]:0,F[i]];}
function overlap(a,b){return Math.max(0,Math.min(a[1],b[1])-Math.max(a[0],b[0]));}
function pairLaw(a,b,eta){
 const A=cdf(a),B=cdf(b);return a.map((p,i)=>b.map((q,j)=>(1-eta)*p*q+eta*overlap(interval(A,i),interval(B,j))));
}
function topology(parent){
 const children=parent.map(()=>[]);parent.forEach((v,i)=>{if(v>=0)children[v].push(i);});
 const order=[0];for(let i=0;i<order.length;i++)order.push(...children[order[i]]);
 if(order.length!==parent.length)throw Error("Некорректное дерево");
 return {parent,children,order};
}
function pairHist(rows,shape,i,j){
 const h=Array.from({length:shape[i]},()=>Array(shape[j]).fill(0));
 for(const a of rows)h[a[i]][a[j]]++;return h;
}
function mutual(h){
 const n=sum(h.map(sum)),a=h.map(sum),b=h[0].map((_,j)=>sum(h.map(r=>r[j])));let v=0;
 for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)if(h[i][j])v+=h[i][j]/n*Math.log(h[i][j]*n/(a[i]*b[j]));
 return Math.max(0,v);
}
export function discoverTree(shape,rows,kind="learned"){
 const B=shape.length,weights=Array.from({length:B},()=>Array(B).fill(0)),parent=seq(B).map(i=>i-1);
 if(kind==="learned"){
  for(let i=0;i<B;i++)for(let j=i+1;j<B;j++)weights[i][j]=weights[j][i]=sum(rows.map(r=>mutual(pairHist(r,shape,i,j))))/2;
  const visited=new Set([0]);parent.fill(-1);
  while(visited.size<B){
   let best=null;for(const i of visited)for(let j=0;j<B;j++)if(!visited.has(j)&&(!best||weights[i][j]>best.w))best={i,j,w:weights[i][j]};
   parent[best.j]=best.i;visited.add(best.j);
  }
 }
 return {...topology(parent),weights,kind};
}
function marginalHist(rows,shape){
 const h=shape.map(n=>Array(n).fill(0));for(const row of rows)row.forEach((v,g)=>h[g][v]++);return h;
}
export function fitGraph(shape,tree,rows,alpha){
 // Confidence event includes every root and every conditional transition
 // row, in both classes. Conditional on the parent count, row observations
 // are iid from the true conditional law. Empty rows have radius one.
 const F=2*(1+sum(tree.parent.map(p=>p<0?0:shape[p]))),a=alpha/F;
 return rows.map(data=>{
  const hist=marginalHist(data,shape),root=norm(hist[0]),rootRadius=radius(shape[0],data.length,a),edge=shape.map(()=>null),edgeRadius=shape.map(()=>null),edgeN=shape.map(()=>null);
  for(const g of tree.order.slice(1)){
   const h=pairHist(data,shape,tree.parent[g],g);
   edge[g]=h.map(norm);edgeN[g]=h.map(sum);edgeRadius[g]=edgeN[g].map(n=>radius(shape[g],n,a));
  }
  const projectionRadius=1-(1-rootRadius)*prod(tree.order.slice(1).map(g=>1-Math.max(...edgeRadius[g])));
  return {root,rootRadius,edge,edgeRadius,edgeN,projectionRadius,N:data.length,alphaPerRow:a};
 });
}
export function treeMass(tree,L,js){
 return L.root[js[0]]*prod(tree.order.slice(1).map(g=>L.edge[g][js[tree.parent[g]]][js[g]]));
}
// Sum-product with point or interval messages. Maximization of each child
// message is independent (an outer envelope, not exact global optimization).
export function treeLikelihood(tree,L,H,robust=false){
 const lo=[],hi=[];
 for(const g of tree.order.slice().reverse()){
  const a=H[g].map((v,j)=>v*prod(tree.children[g].map(k=>lo[k][j]))),b=H[g].map((v,j)=>v*prod(tree.children[g].map(k=>hi[k][j])));
  if(g===0){
   if(!robust)return dot(L.root,a);
   return [clip(-extrem(a.map(v=>-v),L.root,2*L.rootRadius)-1e-13),clip(extrem(b,L.root,2*L.rootRadius)+1e-13)];
  }
  lo[g]=L.edge[g].map((q,i)=>robust?clip(-extrem(a.map(v=>-v),q,2*L.edgeRadius[g][i])-1e-13):dot(q,a));
  hi[g]=L.edge[g].map((q,i)=>robust?clip(extrem(b,q,2*L.edgeRadius[g][i])+1e-13):dot(q,b));
 }
}
export function trueGraphModel(q,eta,kind){
 const shape=q[0].map(a=>a.length),tree=topology(seq(shape.length).map(i=>i-1)),F=q.map(row=>row.map(cdf));
 const L=q.map(row=>({root:row[0],edge:row.map((b,g)=>g?pairLaw(row[g-1],b,eta).map((a,i)=>row[g-1][i]>0?norm(a):b.slice()):null)}));
 const coupling=F.map(row=>{
  const cuts=[...new Set([0,1,...row.flat()])].sort((a,b)=>a-b);
  return cuts.slice(1).map((h,i)=>({w:h-cuts[i],j:row.map(f=>draw(f,(cuts[i]+h)/2))})).filter(v=>v.w>0);
 });
 const cdfs=L.map(v=>v.edge.map(a=>a?.map(cdf)??null));
 const mass=(x,js)=>kind==="chain"?treeMass(tree,L[x],js):(1-eta)*prod(js.map((j,g)=>q[x][g][j]))+eta*Math.max(0,Math.min(...js.map((j,g)=>F[x][g][j]))-Math.max(...js.map((j,g)=>j?F[x][g][j-1]:0)));
 const likelihood=(x,H)=>kind==="chain"?treeLikelihood(tree,L[x],H):(1-eta)*prod(H.map((h,g)=>dot(h,q[x][g])))+eta*sum(coupling[x].map(a=>a.w*prod(a.j.map((j,g)=>H[g][j]))));
 const sample=(x,r)=>{
  if(kind==="chain"){const js=[draw(F[x][0],r())];for(let g=1;g<shape.length;g++)js.push(draw(cdfs[x][g][js[g-1]],r()));return js;}
  const shared=r()<eta,u=shared?r():0;return F[x].map(f=>draw(f,shared?u:r()));
 };
 const independentTVUpper=shape.length===1?0:kind==="chain"?1-(1-eta)**(shape.length-1):eta;
 return {tree,L,mass,likelihood,sample,independentTVUpper};
}
function exactProjection(shape,states,mass,tree){
 const root=Array(shape[0]).fill(0),edge=shape.map((n,g)=>g?Array.from({length:shape[tree.parent[g]]},()=>Array(n).fill(0)):null);
 for(let i=0;i<states.length;i++){
  const js=states[i],w=mass[i];root[js[0]]+=w;
  for(const g of tree.order.slice(1))edge[g][js[tree.parent[g]]][js[g]]+=w;
 }
 return {root:norm(root),edge:edge.map(a=>a?.map(norm)??null)};
}
export function auditGraph(shape,tree,laws,rows,alpha,truth,q){
 const K=prod(shape);
 if(K>4096)return null;
 const states=seq(K).map(i=>jointState(shape,i));
 return laws.map((L,x)=>{
  const hist=Array(K).fill(0);for(const js of rows[x])hist[jointIndex(shape,js)]++;
  const empirical=norm(hist),center=states.map(js=>treeMass(tree,L,js)),rad=radius(K,rows[x].length,alpha/2),distance=tv(empirical,center),directUpper=Math.min(1,distance+rad+1e-12);
  // Used for synthetic evaluation only, never for fitting or policy.
  const actual=states.map(js=>truth.mass(x,js)),projection=exactProjection(shape,states,actual,tree);
  const residualExact=tv(actual,states.map(js=>treeMass(tree,projection,js))),independentExact=tv(actual,states.map(js=>prod(js.map((j,g)=>q[x][g][j]))));
  return {N:rows[x].length,hist,distance,radius:rad,directUpper,residualUpper:Math.min(1,directUpper+L.projectionRadius),residualExact,independentExact,center};
 });
}
function posterior(c,b){
 const a=(1-c.prior)*b[0][1],d=(1-c.prior)*b[0][0],e=c.prior*b[1][0],f=c.prior*b[1][1];
 if(!a&&!f)return [0,1];if(!a)return [1,1];if(!f)return [0,0];return [e/(e+a),f/(f+d)];
}
export function graphBounds(tree,L,H,residual,audit=null){
 const a=prod(H.map(h=>Math.min(...h))),b=prod(H.map(h=>Math.max(...h))),osc=b-a;
 if(!osc)return [a,b];
 const [l,u]=treeLikelihood(tree,L,H,true),p=treeLikelihood(tree,L,H);
 let lo=Math.max(a,l-residual*osc-1e-12),hi=Math.min(b,u+residual*osc+1e-12);
 if(audit){
  // Independent full-joint audit gives a second, model-free enclosure.
  lo=Math.max(lo,p-audit.directUpper*osc-1e-12);
  hi=Math.min(hi,p+audit.directUpper*osc+1e-12);
 }
 if(lo>hi)return [a,b]; // do not exploit numerical inconsistency
 return [lo,hi];
}
export function validateGraph(raw){
 const c={depGraphTopology:"learned",depGraphStress:"quantile",depGraphResidual:.2,...raw},B=c.groups.length,shape=c.groups.map(n=>n+1),n=sum(shape),pairWork=shape.reduce((s,v,i)=>s+sum(shape.slice(i+1).map(w=>v*w)),0);
 if(!["learned","chain"].includes(c.depGraphTopology)||!["quantile","chain"].includes(c.depGraphStress)||!real(c.depGraphResidual,0,1)||c.m<60||c.m*B*B>2e7||pairWork>500000)throw Error("Графовая калибровка: M≥60, до 20 млн парных обновлений и 500000 ячеек");
 const evalN=spaceSize(c)<=300000&&spaceSize(c)*n*B<=150000000?spaceSize(c):c.depN;
 if(evalN*(n*n+sum(shape.map(v=>v*v)))>1.5e8)throw Error("Бюджет графового вывода: уменьшите размеры групп или объём MC");
 return c;
}
function bin(n,k,p){let a=1;for(let i=1;i<=Math.min(k,n-k);i++)a*= (n-i+1)/i;return a*p**k*(1-p)**(n-k);}
export function graphDependenceStudy(raw,unit,{dependenceTables,dependencePoint,select,loss}){
 const c=validateGraph(validateExt({...raw,stress:"none",eta:0,seed:seedFor(raw.seed,unit.rep)})),eta=unit.x;
 if(!real(eta,0,1))throw Error("Некорректная интенсивность зависимости");
 const q=lawsExt(c).nominal,G=c.groups.map(groupGeometry),shape=c.groups.map(n=>n+1),B=shape.length,K=prod(shape),size=spaceSize(c),truth=trueGraphModel(q,eta,c.depGraphStress);
 const seeds=[301201,301202,301203,301204].map(i=>seedFor(c.seed,i)),nD=Math.floor(c.m/4),nF=Math.floor(c.m/2),nA=c.m-nD-nF;
 const sample=(seed,n)=>{const r=random(seed);return [0,1].map(x=>seq(n).map(()=>truth.sample(x,r)));};
 const discovery=sample(seeds[0],nD),fit=sample(seeds[1],nF),audit=sample(seeds[2],nA),tree=discoverTree(shape,discovery,c.depGraphTopology),L=fitGraph(shape,tree,fit,c.alpha/2),A=auditGraph(shape,tree,L,audit,c.alpha/2,truth,q);
 // Baseline receives exactly the same total number of complete audits.
 const counts=[0,1].map(x=>marginalHist([...discovery[x],...fit[x],...audit[x]],shape)),base=dependenceTables(c,counts,0),rob=dependenceTables(c,counts,c.depBound);
 const sameChain=tree.parent.every((v,g)=>g===0||Math.abs(v-g)===1);
 const residualUpper=A?Math.max(...A.map(v=>v.residualExact)):B<=1||c.depGraphStress==="chain"&&sameChain?0:Math.min(1,B*truth.independentTVUpper);
 const independentUpper=A?Math.max(...A.map(v=>v.independentExact)):truth.independentTVUpper;
 const policies=[{name:"M6 независимость",valid:independentUpper<=1e-12,algo:base.algorithm},{name:"M6 + TV зависимости",valid:independentUpper<=c.depBound+1e-12,algo:rob.algorithm},{name:"M6: дерево + внешняя TV",valid:residualUpper<=c.depGraphResidual+1e-12,algo:"tree_interval"}];
 if(A)policies.push({name:"M6: дерево + независимый аудит",valid:true,algo:"audited_tree"});
 const metrics=policies.map(()=>({coverage:0,loss:0,miss:0,false:0,posteriorMass:0,width:0,violation:0,unsafePreference:0})),Lmax=Math.max(c.b,c.f,c.d,c.c),thresholds=marginThresholds(Lmax),robustDiagnostics=policies.map(()=>initRobust(Lmax));
 for(const r of robustDiagnostics){r.transitionMatrix=Array.from({length:3},()=>[0,0,0]);r.transitionScope="R1_to_variant_same_current_observation";}
 const obsShape=G.map(g=>g.pairs.length),delivery=G.map(g=>g.pairs.map(([m])=>bin(g.n,m,1-c.drop))),exact=size<=300000&&size*sum(shape)*B<=150000000;
 let mass=0;
 function add(ix,weight=null,x=null){
  const H=G.map((g,i)=>g.H[ix[i]]),p0=(1-c.prior)*truth.likelihood(0,H),p1=c.prior*truth.likelihood(1,H),z=p0+p1;
  if(!z)return;
  const w=weight??z*prod(ix.map((i,g)=>delivery[g][i])),p=p1/z;
  mass+=w;
  const bounds=[dependencePoint(c,base,ix),dependencePoint(c,rob,ix),posterior(c,L.map(v=>graphBounds(tree,v,H,c.depGraphResidual)))];
  if(A)bounds.push(posterior(c,L.map((v,j)=>graphBounds(tree,v,H,A[j].residualUpper,A[j]))));
  const baselineAction=select(c,...bounds[0]);
  bounds.forEach(([lo,hi],i)=>{
   const a=select(c,lo,hi),m=metrics[i],l0=x===null?1-p:+(x===0),l1=x===null?p:+(x===1);
   robustDiagnostics[i].transitionMatrix[baselineAction][a]+=w;
   accumulateRobust(robustDiagnostics[i],c,a,lo,hi,w*(1-p),w*p,thresholds);
   m.loss+=w*(l0*loss(c,a,0)+l1*loss(c,a,1));m.width+=w*(hi-lo);
   if(p>=lo-1e-10&&p<=hi+1e-10)m.posteriorMass+=w;
   if(a!==2){m.coverage+=w;if(a===0)m.miss+=w*l1;else m.false+=w*l0;
    const r=(1-p)*loss(c,a,0)+p*loss(c,a,1);if(r>c.c+1e-10)m.violation+=w;
    if(r>Math.min(c.b*p,c.f+(c.d-c.f)*p)+1e-10)m.unsafePreference+=w;
   }
  });
 }
 if(exact){for(let i=0;i<size;i++)add(jointState(obsShape,i));}
 else{
  const r=random(seeds[3]);for(let i=0;i<c.depN;i++){
   const x=+(r()<c.prior),js=truth.sample(x,r),ix=js.map((j,g)=>{let m=0,k=0;for(let v=0;v<c.groups[g];v++)if(r()<1-c.drop){m++;k+=+(v<j);}return m*(m+1)/2+k;});
   add(ix,1/c.depN,x);
  }
 }
 if(Math.abs(mass-1)>1e-7)throw Error("Нарушена нормировка графового тестового закона");
 const h=exact?0:Math.sqrt(Math.log(4*policies.length/c.alpha)/(2*c.depN)),maxLoss=Math.max(c.b,c.f,c.d,c.c);
 const summary=metrics.map((v,i)=>({...robustDiagnostics[i],...v,policyMode:"recalibrated",syntheticMembership:null,policy:policies[i].name,x:eta,rep:unit.rep,algorithm:policies[i].algo,assumptionsValid:policies[i].valid,evaluation:exact?"exact":"mc",N:exact?null:c.depN,depBound:i===0?0:i===1?c.depBound:i===2?c.depGraphResidual:Math.max(...A.map(a=>a.residualUpper)),coverageLow:clip(v.coverage-h),coverageHigh:clip(v.coverage+h),lossLow:Math.max(0,v.loss-maxLoss*h),lossHigh:Math.min(maxLoss,v.loss+maxLoss*h)}));
 return {unit,summary,counts,graph:{tree,laws:L,audit:A,seeds,discoveryN:nD,fitN:nF,auditN:nA,stress:c.depGraphStress,assumedResidual:c.depGraphResidual},scope:{latentSize:K,observationSize:size,discoveryN:nD,fitN:nF,auditN:nA,graphParent:tree.parent.join(","),graphStress:c.depGraphStress,graphResidualAssumed:c.depGraphResidual,graphResidualTrueUpper:residualUpper,graphResidualExact:!!A,independentTVUpper:independentUpper,actualTV:A?(1-c.prior)*A[0].independentExact+c.prior*A[1].independentExact:null,actualTV0:A?.[0].independentExact??null,actualTV1:A?.[1].independentExact??null,actualTVMax:A?Math.max(...A.map(v=>v.independentExact)):null,actualTVSpace:"joint_class_latent_counts",actualTVUpper:independentUpper,graphAuditAvailable:!!A,graphAuditUpper0:A?.[0].directUpper??null,graphAuditUpper1:A?.[1].directUpper??null,graphProjectionRadius0:L[0].projectionRadius,graphProjectionRadius1:L[1].projectionRadius},warning:"Дерево Чоу–Лю или фиксированная цепь; построение, оценивание и независимый аудит разделены. Интервальный вывод — внешняя оболочка, остаточная TV относится к проекции истинного закона на выбранное дерево. При K>4096 независимая совместная TV-калибровка недоступна: остаётся условная внешняя граница. Истинная остаточная TV используется только для оценки области применимости синтетического эксперимента. Гарантия условна по iid, стационарности, обменности внутри групп, MCAR и известному приору; не одновременная гарантия по серии."};
}

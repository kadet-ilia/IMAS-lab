// E2.20: piecewise-polynomial Bayes risk in (rho,delta).
// Conditional count laws are affine in rho on either side of zero for
// the common-shock/minimal-variance family. Quantile coupling is affine
// between CDF crossings. All sign enclosures below are numerical.
import {validateExt,spaceSize,groupGeometry,draw} from "./extendedModel.js";
import {lawAt} from "./interactionStudy.js";
import {bernsteinValue,conditionalRisk} from "./interactionRegions.js";
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i);
const clip=v=>Math.max(0,Math.min(1,v));
function comb(n,k){if(k<0||k>n)return 0;let v=1;for(let i=1;i<=Math.min(k,n-k);i++)v*=(n-i+1)/i;return v;}
function cdf(q){return q.map(a=>{let s=0;return a.map((v,i)=>i===a.length-1?1:clip(s+=v));});}
function couple(F){
 const cuts=[...new Set([0,1,...F.flat()])].sort((a,b)=>a-b);
 return cuts.slice(1).map((b,i)=>({w:b-cuts[i],j:F.map(f=>draw(f,(b+cuts[i])/2))})).filter(v=>v.w>0);
}
// Multiply Bernstein polynomials by an affine factor without power-basis
// conversion. Degree elevation of an affine function is exact in real arithmetic.
function product(a,b){
 let v=[1];
 for(let g=0;g<a.length;g++){
  const n=v.length,w=Array(n+1).fill(0);
  for(let j=0;j<n;j++){w[j]+=v[j]*a[g]*(n-j)/n;w[j+1]+=v[j]*b[g]*(j+1)/n;}
  v=w;
 }
 return v;
}
function split(a,t){
 let v=a.slice(),l=[v[0]],r=[v.at(-1)];
 for(let n=v.length-1;n>0;n--){for(let i=0;i<n;i++)v[i]=(1-t)*v[i]+t*v[i+1];l.push(v[0]);r.push(v[n-1]);}
 return [l,r.reverse()];
}
function restrict(a,l,h){const b=h===1?a:split(a,h)[0];return l===0?b:split(b,l/h)[1];}
function splitNet(net,axis){
 if(axis==="delta"){
  const parts=net.map(a=>split(a,.5));
  return [parts.map(v=>v[0]),parts.map(v=>v[1])];
 }
 const trans=seq(net[0].length).map(k=>net.map(a=>a[k])),parts=trans.map(a=>split(a,.5));
 return [0,1].map(side=>seq(net.length).map(j=>parts.map(v=>v[side][j])));
}
function knots(c,lo,hi){
 const base=[lo,...(lo<0&&hi>0?[0]:[]),hi],out=[lo];
 for(let z=1;z<base.length;z++){
  const l=base[z-1],h=base[z],a=lawAt(c,l,"shock").map(cdf),b=lawAt(c,h,"shock").map(cdf),cuts=[];
  if(c.interactionCross>0)for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++)for(let j=g+1;j<c.groups.length;j++)for(let k=0;k<a[x][g].length;k++)for(let v=0;v<a[x][j].length;v++){
   const dl=a[x][g][k]-a[x][j][v],dh=b[x][g][k]-b[x][j][v];
   if(dl*dh<0){const t=dl/(dl-dh),p=l+(h-l)*t;if(p>l&&p<h)cuts.push(p);}
  }
  out.push(...[...new Set(cuts)].sort((a,b)=>a-b),h);
 }
 return out;
}
function projection(c,G,rho){
 const q=lawAt(c,rho,"shock"),F=q.map(row=>row.map((a,g)=>G[g].H.map(h=>sum(h.map((v,j)=>v*a[j])))));
 return {F,C:c.interactionCross>0?q.map(row=>couple(cdf(row))):null};
}
export function surfaceStudy(raw,unit){
 const c=validateExt({...raw,stress:"none",eta:0}),G=c.groups.map(groupGeometry),B=G.length,N=sum(c.groups),size=spaceSize(c),cross=c.interactionCross;
 if(c.interactionLaw!=="shock"||B>5||N>30||size>20000||!Number.isFinite(cross)||cross<0||cross>1)throw Error("Непрерывная поверхность: общий шок, до 5 групп, 30 агентов и 20000 наблюдений");
 const lo=unit.rhoLo,hi=unit.rhoHi,dlo=c.dropFrom,dhi=c.dropTo;
 const shape=G.map(g=>g.pairs.length),combG=G.map(g=>g.pairs.map(([m])=>comb(g.n,m))),den=seq(N+1).map(k=>comb(N,k)),obs=[];
 for(let i=0;i<size;i++){
  let z=i;const ix=Array(B);for(let g=B-1;g>=0;g--){ix[g]=z%shape[g];z=Math.floor(z/shape[g]);}
  const k=N-sum(ix.map((v,g)=>G[g].pairs[v][0])),w=ix.reduce((v,j,g)=>v*combG[g][j],1)/den[k];
  obs.push({ix,k,w});
 }
 const parts=[],budget=5e6,workPerNode=size*(B*B+(cross>0?2*(N+2)*B:0)+1),maxDepth=Math.min(8,c.interactionDepth);
 let work=0,stableNodes=0,ambiguousNodes=0,unresolvedPolicy=0,witness=null,processedKnots=0;
 function emit(l,h,a,b,sign,lower,upper,reason,depth){
  parts.push({case:unit.case,rep:0,policy:"Байес (поверхность)",rhoLo:l,rhoHi:h,cross,from:a,to:b,sign,lower,upper,reason,depth});
 }
 function controls(l,h){
  const A=projection(c,G,l),Z=projection(c,G,h),R=seq(N+1).map(()=>Array(B+1).fill(0)),M=seq(N+1).map(()=>Array(B+1).fill(0));
  let ambiguous=0;
  for(const {ix,k,w} of obs){
   const p=[0,1].map(x=>{
    const f=product(ix.map((j,g)=>A.F[x][g][j]),ix.map((j,g)=>Z.F[x][g][j]));
    const cp=P=>cross?sum(P.C[x].map(a=>a.w*ix.reduce((v,j,g)=>v*G[g].H[j][a.j[g]],1))):0;
    const a=cp(A),b=cp(Z);
    return f.map((v,j)=>w*(x?c.prior:1-c.prior)*((1-cross)*v+cross*((1-j/B)*a+j/B*b)));
   });
   const risk=[p[1].map(v=>c.b*v),p[0].map((v,j)=>c.f*v+c.d*p[1][j]),p[0].map((v,j)=>c.c*(v+p[1][j]))];
   // A sufficient dominance test over the whole rho segment.
   // Numerical tolerance is solely for near-identical roundoff at ties.
   const a=[0,1,2].find(i=>risk.every(row=>row.every((v,j)=>risk[i][j]<=v+1e-14*Math.max(1,Math.abs(v),Math.abs(risk[i][j])))));
   if(a===undefined){ambiguous++;continue;}
   for(let j=0;j<=B;j++){R[k][j]+=risk[a][j];M[k][j]+=p[0][j]+p[1][j];}
  }
  if(!ambiguous&&M.some(row=>row.some(v=>Math.abs(v-1)>1e-8)))throw Error("Нарушена нормировка коэффициентов поверхности");
  return {R,ambiguous};
 }
 function classify(net,l,h,a,b,depth,original){
  const all=net.flat(),low=Math.min(...all),high=Math.max(...all),tol=1e-10;
  const sign=low>tol?"positive":high< -tol?"negative":Math.max(Math.abs(low),Math.abs(high))<=tol?"near_zero":null;
  if(sign||depth>=maxDepth||parts.length>=4096){
   emit(l,h,a,b,sign??"unresolved",low,high,sign?"coefficient_hull":"mixed_sign_hull",depth);
   if(sign==="positive"){
    const value=(rho,delta)=>bernsteinValue(original.R.map(row=>bernsteinValue(row,(rho-original.lo)/(original.hi-original.lo))),delta);
    const I=value(h,b)-value(h,a)-value(l,b)+value(l,a);
    if(!witness||I>witness.contrast)witness={rhoLo:l,rhoHi:h,from:a,to:b,contrast:I};
   }
   return;
  }
  const axis=(h-l)/(hi-lo)>=(b-a)/(dhi-dlo)?"rho":"delta",[x,y]=splitNet(net,axis);
  if(axis==="rho"){const mid=(l+h)/2;classify(x,l,mid,a,b,depth+1,original);classify(y,mid,h,a,b,depth+1,original);}
  else{const mid=(a+b)/2;classify(x,l,h,a,mid,depth+1,original);classify(y,l,h,mid,b,depth+1,original);}
 }
 function solve(l,h,depth){
  if(work+workPerNode>budget||h-l<1e-12||parts.length>=4096){emit(l,h,dlo,dhi,"unresolved",null,null,"budget_or_resolution",depth);return;}
  work+=workPerNode;const {R,ambiguous}=controls(l,h);
  if(ambiguous){
   ambiguousNodes++;
   if(depth>=maxDepth){unresolvedPolicy+=ambiguous;emit(l,h,dlo,dhi,"unresolved",null,null,"action_switch",depth);return;}
   const mid=(l+h)/2;solve(l,mid,depth+1);solve(mid,h,depth+1);return;
  }
  stableNodes++;
  const net=seq(B).map(j=>restrict(seq(N).map(k=>B*N/(h-l)*((R[k+1][j+1]-R[k+1][j])-(R[k][j+1]-R[k][j]))),dlo,dhi));
  classify(net,l,h,dlo,dhi,depth,{R,lo:l,hi:h});
 }
 const cuts=knots(c,lo,hi);
 for(let i=1;i<cuts.length;i++){processedKnots++;solve(cuts[i-1],cuts[i],0);}
 const fraction=sign=>sum(parts.filter(v=>v.sign===sign).map(v=>(v.rhoHi-v.rhoLo)*(v.to-v.from)))/((hi-lo)*(dhi-dlo));
 const a=conditionalRisk(c,lo,unit.seed,cross).risk,b=conditionalRisk(c,hi,unit.seed,cross).risk;
 const D=b.lossOracle.map((v,k)=>v-a.lossOracle[k]),contrast=bernsteinValue(D,dhi)-bernsteinValue(D,dlo);
 const row={case:unit.case,rep:0,policy:"Байес (поверхность)",rhoLo:lo,rhoHi:hi,cross,prior:c.prior,b:c.b,f:c.f,d:c.d,c:c.c,loss:bernsteinValue(b.lossOracle,dhi),coverage:bernsteinValue(b.coverageOracle,dhi),contrast,positive:fraction("positive"),negative:fraction("negative"),nearZero:fraction("near_zero"),unresolved:fraction("unresolved"),witnessRhoLo:witness?.rhoLo??null,witnessRhoHi:witness?.rhoHi??null,witnessFrom:witness?.from??null,witnessTo:witness?.to??null,witnessContrast:witness?.contrast??null,stableNodes,ambiguousNodes,unresolvedPolicy,processedKnots,work};
 if(Math.abs(row.positive+row.negative+row.nearZero+row.unresolved-1)>1e-8)throw Error("Нарушено покрытие поверхности");
 return {unit,modelConfig:c,coefficientsLow:a,coefficientsHigh:b,summary:[row],regions:parts,knots:cuts,warning:"Байесовская поверхность: смешанная производная по ρ,δ в областях доказуемо неизменного оптимального действия по коэффициентам. Границы численные, без интервальной арифметики; смена действия и исчерпание бюджета оставляют неразрешённые области. На линиях смены закона/действия производная может не существовать. M6 с перекалибровкой по непрерывной ρ не классифицируется."};
}

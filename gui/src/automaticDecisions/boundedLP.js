// Two-phase tableau simplex, bounded probability variables.
// Problem: max c*x, A*x<=b, x>=0. Every requested optimum must have
// a representative with x_i<=1 (all probability/absolute-deviation variables).
// A nonnegative multiplier plus a residual correction gives an outer bound
// even if the numerical dual is imperfect. No formal interval arithmetic.
const EPS=1e-10;
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export function boundedLP(A,b,c,{maxPivots=3000,tolerance=1e-7}={}){
 const m=b.length,n=c.length;
 if(!m||!n||A.length!==m||A.some(r=>r.length!==n||r.some(v=>!Number.isFinite(v)))||b.some(v=>!Number.isFinite(v))||c.some(v=>!Number.isFinite(v)))throw Error("Некорректная LP");
 const B=Array.from({length:m},(_,i)=>n+i),N=Array.from({length:n+1},(_,i)=>i===n?-1:i);
 const D=Array.from({length:m+2},()=>new Float64Array(n+2));
 for(let i=0;i<m;i++){for(let j=0;j<n;j++)D[i][j]=A[i][j];D[i][n]=-1;D[i][n+1]=b[i];}
 for(let j=0;j<n;j++)D[m][j]=-c[j];D[m+1][n]=1;
 let pivots=0;
 function pivot(r,s){
  if(++pivots>maxPivots)return false;
  const inv=1/D[r][s];
  for(let i=0;i<m+2;i++)if(i!==r&&D[i][s]!==0){
   const f=D[i][s]*inv;
   for(let j=0;j<n+2;j++)if(j!==s)D[i][j]-=D[r][j]*f;
  }
  for(let j=0;j<n+2;j++)if(j!==s)D[r][j]*=inv;
  for(let i=0;i<m+2;i++)if(i!==r)D[i][s]*=-inv;
  D[r][s]=inv;[B[r],N[s]]=[N[s],B[r]];return true;
 }
 function simplex(phase){
  const k=phase===1?m+1:m;
  for(;;){
   let s=-1;
   // Bland entering rule prevents cycling in exact arithmetic.
   for(let j=0;j<=n;j++)if((phase===1||N[j]!==-1)&&D[k][j]<-EPS&&(s<0||N[j]<N[s]))s=j;
   if(s<0)return "optimal";
   let r=-1;
   for(let i=0;i<m;i++)if(D[i][s]>EPS){
    const v=D[i][n+1]/D[i][s],w=r<0?Infinity:D[r][n+1]/D[r][s];
    if(r<0||v<w-EPS||Math.abs(v-w)<=EPS&&B[i]<B[r])r=i;
   }
   if(r<0)return "unbounded";
   if(!pivot(r,s))return "budget";
  }
 }
 let r=0;for(let i=1;i<m;i++)if(D[i][n+1]<D[r][n+1])r=i;
 if(D[r][n+1]<-EPS){
  if(!pivot(r,n))return {status:"budget",pivots};
  const phase=simplex(1);
  if(phase!=="optimal")return {status:"phase1_"+phase,pivots};
  if(D[m+1][n+1]<-EPS||Math.abs(D[m+1][n+1])>1e-7)return {status:"infeasible_numeric",pivots};
  r=B.indexOf(-1);
  if(r>=0){let s=-1;for(let j=0;j<=n;j++)if(N[j]!==-1&&Math.abs(D[r][j])>EPS&&(s<0||N[j]<N[s]))s=j;if(s>=0&&!pivot(r,s))return {status:"budget",pivots};}
 }
 const status=simplex(2),x=Array(n).fill(0);
 for(let i=0;i<m;i++)if(B[i]>=0&&B[i]<n)x[B[i]]=D[i][n+1];
 const y=Array(m).fill(0);
 for(let j=0;j<=n;j++)if(N[j]>=n)y[N[j]-n]=Math.max(0,D[m][j]);
 if(x.some(v=>!Number.isFinite(v))||y.some(v=>!Number.isFinite(v)))return {status:"nonfinite",pivots};
 // y>=0: c*x <= y*b + sum_i max(c_i-(A^T*y)_i,0) for x in [0,1].
 const residual=c.map((v,j)=>v-y.reduce((s,w,i)=>s+w*A[i][j],0));
 const correction=residual.reduce((s,v)=>s+Math.max(0,v),0),scale=1+Math.abs(dot(b,y))+correction+y.reduce((s,v)=>s+Math.abs(v),0)+c.reduce((s,v)=>s+Math.abs(v),0);
 const upper=dot(b,y)+correction+1e-12*scale*(m+n),value=dot(c,x);
 const violation=Math.max(0,...x.map(v=>-v),...x.map(v=>v-1),...A.map((a,i)=>dot(a,x)-b[i]));
 return {status,pivots,x,y,upper,value,violation,dualCorrection:correction,gap:Math.max(0,upper-value),withinTolerance:status==="optimal"&&violation<=tolerance&&upper>=value-tolerance&&upper-value<=tolerance};
}

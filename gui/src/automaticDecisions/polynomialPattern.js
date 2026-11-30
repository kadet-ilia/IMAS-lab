// Small interpretable library: constant, affine and degree-two polynomial.
// Selection uses discovery-only inner split; final confirmation never
// influences normalization, coefficients, or model family.
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function terms(D,degree){
 const t=[[]];if(degree>=1)for(let i=0;i<D;i++)t.push([i]);
 if(degree>=2)for(let i=0;i<D;i++)for(let j=i;j<D;j++)t.push([i,j]);return t;
}
function fit(rows,axes,degree){
 const center=axes.map(k=>mean(rows.map(r=>r.factors[k]))),scale=axes.map((k,i)=>Math.max(1e-12,...rows.map(r=>Math.abs(r.factors[k]-center[i])))),powers=terms(axes.length,degree),D=powers.length;
 const design=r=>powers.map(p=>p.reduce((v,i)=>v*(r.factors[axes[i]]-center[i])/scale[i],1)),A=Array.from({length:D},()=>Array(D+1).fill(0));
 for(const r of rows){const x=design(r);for(let i=0;i<D;i++){A[i][D]+=x[i]*r.gain;for(let j=0;j<D;j++)A[i][j]+=x[i]*x[j];}}
 for(let i=1;i<D;i++)A[i][i]+=1e-8*rows.length;
 for(let j=0;j<D;j++){
  let pivot=j;for(let i=j+1;i<D;i++)if(Math.abs(A[i][j])>Math.abs(A[pivot][j]))pivot=i;
  [A[j],A[pivot]]=[A[pivot],A[j]];const d=A[j][j];if(Math.abs(d)<1e-14)throw Error("Вырожденная аппроксимация");
  A[j]=A[j].map(v=>v/d);for(let i=0;i<D;i++)if(i!==j){const f=A[i][j];A[i]=A[i].map((v,k)=>v-f*A[j][k]);}
 }
 return {degree,axes,center,scale,powers,coefficients:A.map(a=>a[D])};
}
export function predictPolynomial(m,r){
 const z=m.axes.map((k,i)=>(r.factors[k]-m.center[i])/m.scale[i]);return m.powers.reduce((v,p,j)=>v+m.coefficients[j]*p.reduce((a,i)=>a*z[i],1),0);
}
function metrics(m,rows){const err=rows.map(r=>predictPolynomial(m,r)-r.gain),avg=mean(rows.map(r=>r.gain)),sse=err.reduce((s,v)=>s+v*v,0),sst=rows.reduce((s,r)=>s+(r.gain-avg)**2,0);return {N:rows.length,rmse:Math.sqrt(sse/rows.length),mae:mean(err.map(Math.abs)),r2:sst>0?1-sse/sst:null};}
export function polynomialPattern(discovery,confirmation,axes){
 if(discovery.length<20||confirmation.length<5)return null;
 const n=Math.floor(.7*discovery.length),train=discovery.slice(0,n),validation=discovery.slice(n),models=[0,1,2].filter(d=>terms(axes.length,d).length<=Math.floor(train.length/2)).map(degree=>{const m=fit(train,axes,degree);return {degree,...metrics(m,validation)};});
 const best=models.reduce((a,b)=>b.rmse<a.rmse-1e-10?b:a),model=fit(discovery,axes,best.degree);
 return {model,selection:models,discovery:metrics(model,discovery),confirmation:metrics(model,confirmation),scope:"Описательная полиномиальная аппроксимация в ограниченном базисе; не математическая закономерность и не независимая проспективная проверка."};
}

/* E2.2–E2.7: generalized grouped model, isolated from the article kernel. */
import {DEFAULTS,METHODS,extrem,boxExt,random,multinomial,match} from "./kernel.js";
import {initRobust,accumulateRobust,marginThresholds,lawDistance,tv} from "./robustnessResults.js";
export const EXT_VERSION="E2-extension-1.0";
export const BASE={...DEFAULTS,mode:"custom",m:2000,reps:3,drop:.4,stress:"none",eta:0,family:"l1",rhoScale:1};
export const STRESS=["none","drift","cross","mnar","nonexchangeable","biasedMask","contamination"];
export const FAMILIES=["l1","box","wasserstein","kl","moments"];
const sum=a=>a.reduce((s,v)=>s+v,0),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),seq=n=>Array.from({length:n},(_,i)=>i),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const seedFor=(s,i)=>((s+Math.imul(i+1,0x9e3779b9))>>>0)||1;
export function validateExt(raw={}){
 const c={...BASE,...raw},B=c.groups?.length,real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h,int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h;
 if(!int(B,1,20)||c.groups.some(n=>!int(n,1,50)))throw Error("1–20 групп по 1–50 агентов");
 if(!Array.isArray(c.u)||c.u.length!==2||c.u.some(a=>!Array.isArray(a)||a.length!==B||a.some(v=>!real(v,0,1)))||!Array.isArray(c.rho)||c.rho.length!==B||c.rho.some(v=>!real(v,0,1)))throw Error("Неверные групповые параметры");
 if(!int(c.m,1,100000)||!int(c.reps,1,30)||!int(c.seed,1,4294967295)||!real(c.prior,1e-8,1-1e-8)||!real(c.alpha,1e-8,1-1e-8)||!real(c.drop,0,1)||!real(c.eta,0,1)||!real(c.rhoScale,0,1)||!real(c.b,1e-8,1000)||!real(c.f,1e-8,1000)||!real(c.d,0,c.f)||c.d>=c.f||c.d>=c.b||!real(c.c,0,1000)||!STRESS.includes(c.stress)||!FAMILIES.includes(c.family))throw Error("Некорректные параметры расширенной модели");
 return c;
}
export function uniformGroups(B,n,c=BASE){return {groups:seq(B).map(()=>n),u:[0,1].map(x=>seq(B).map(g=>c.u[x][g%c.u[x].length])),rho:seq(B).map(g=>c.rho[g%c.rho.length])};}
const comb=(n,k)=>{if(k<0||k>n)return 0;let v=1;for(let i=1;i<=Math.min(k,n-k);i++)v=v*(n-i+1)/i;return v;};
const bin=(n,k,p)=>k<0||k>n?0:comb(n,k)*p**k*(1-p)**(n-k);
export function mixLaw(n,u,r){const q=seq(n+1).map(j=>(1-r)*bin(n,j,u));q[0]+=r*(1-u);q[n]+=r*u;return q.map(v=>v/sum(q));}
const geometryCache=new Map();
export function groupGeometry(n){
 if(!geometryCache.has(n)){const pairs=seq(n+1).flatMap(m=>seq(m+1).map(k=>[m,k])),H=pairs.map(([m,k])=>seq(n+1).map(j=>comb(j,k)*comb(n-j,m-k)/comb(n,m)));geometryCache.set(n,{n,pairs,H});}
 return geometryCache.get(n);
}
export function spaceSize(c){return c.groups.reduce((s,n)=>s*(n+1)*(n+2)/2,1);}
export function lawsExt(c,compound=null){
 const drift=compound?.drift??(c.stress==="drift"?c.eta:0),contamination=compound?.contamination??(c.stress==="contamination"?c.eta:0);
 const nominal=c.u.map(row=>row.map((u,g)=>mixLaw(c.groups[g],u,c.rho[g]*c.rhoScale))),test=nominal.map(row=>row.map(a=>a.slice())),cal=nominal.map(row=>row.map(a=>a.slice()));
 if(drift)test[1][0]=mixLaw(c.groups[0],(1-drift)*c.u[1][0]+drift*.45,c.rho[0]*c.rhoScale);
 if(contamination)for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++)cal[x][g]=cal[x][g].map((v,j)=>(1-contamination)*v+contamination*+(j===(x===0?c.groups[g]:0)));
 return {nominal,test,cal};
}
export function calibration(c,q,seed=c.seed){const r=random(seed);return q.map(row=>row.map(a=>multinomial(c.m,a,r)));}
export function l1Radius(c,n,M=c.m){return Math.min(2,Math.sqrt(2/M*Math.log((2**(n+1)-2)*2*c.groups.length/c.alpha)));}
export function boxRadiusExt(c,M=c.m){return Math.sqrt(Math.log(2*2*sum(c.groups.map(n=>n+1))/c.alpha)/(2*M));}
export function wasserRadius(c,M=c.m){return Math.min(1,Math.sqrt(Math.log(4*c.groups.length/c.alpha)/(2*M)));}
// W1 on normalized count j/n. Dual upper bound (conservative even at finite search precision).
export function wasserMax(h,p,r){
 if(r<=0)return dot(h,p);if(r>=1)return Math.max(...h);
 const n=h.length-1,range=Math.max(...h)-Math.min(...h);
 const dual=lambda=>{const d=lambda/n,left=h.slice(),right=h.slice();for(let i=1;i<h.length;i++)left[i]=Math.max(h[i],left[i-1]-d);for(let i=h.length-2;i>=0;i--)right[i]=Math.max(h[i],right[i+1]-d);return lambda*r+sum(p.map((a,i)=>a*Math.max(left[i],right[i])));};
 let l=0,u=n*range,best=Math.min(dual(l),dual(u));
 for(let k=0;k<40;k++){const a=(2*l+u)/3,b=(l+2*u)/3,fa=dual(a),fb=dual(b);best=Math.min(best,fa,fb);if(fa<fb)u=b;else l=a;}
 return Math.min(Math.max(...h),best+1e-13);
}
// Method-of-types radius for reverse KL D(q_hat || q). The dual follows
// from weighted AM-GM; any evaluated dual point gives a valid upper bound.
export function klRadius(c,n,M=c.m){return ((n+1)*Math.log(M+1)+Math.log(2*c.groups.length/c.alpha))/M;}
export function klMax(h,p,r){
 if(r<=0)return dot(h,p);
 const max=Math.max(...h),range=max-Math.min(...h);if(range===0)return max;
 const dual=nu=>nu-Math.exp(sum(p.map((v,i)=>v>0?v*Math.log(nu-h[i]):0))-r);
 let l=max+Math.max(1e-13,range*1e-13),u=max+2*range/Math.max(1e-12,-Math.expm1(-r)),best=max;
 for(let i=0;i<70;i++){const a=(2*l+u)/3,b=(l+2*u)/3,fa=dual(a),fb=dual(b);best=Math.min(best,fa,fb);if(fa<fb)u=b;else l=a;}
 return Math.min(max,best+1e-12);
}
export function momentRadius(c,M=c.m){return Math.sqrt(Math.log(8*c.groups.length/c.alpha)/(2*M));}
export function momentMax(h,p,r){
 const t=h.map((_,i)=>i/(h.length-1)),s=t.map(v=>v*v),a=dot(t,p),b=dot(s,p);
 const dual=(x,y)=>Math.max(...h.map((v,i)=>v-x*t[i]-y*s[i]))+x*a+y*b+r*(Math.abs(x)+Math.abs(y));
 let x=0,y=0,best=dual(0,0),step=Math.max(...h)-Math.min(...h);
 // Feasible dual upper estimates; no claim of exact LP optimum.
 for(let k=0;k<35&&step>1e-12;k++){let bx=x,by=y,old=best;for(const dx of [-step,0,step])for(const dy of [-step,0,step]){const v=dual(x+dx,y+dy);if(v<best){best=v;bx=x+dx;by=y+dy;}}x=bx;y=by;if(best===old)step/=2;}
 return Math.min(Math.max(...h),best+1e-12);
}
export function tables(c,counts,Ms=null){
 const G=c.groups.map(groupGeometry),B=c.groups.length;
 const sizes=Ms||[c.m,c.m];
 if(!Array.isArray(counts)||counts.length!==2||counts.some((row,x)=>!Array.isArray(row)||row.length!==B||row.some((a,g)=>!Array.isArray(a)||a.length!==c.groups[g]+1||a.some(v=>!Number.isSafeInteger(v)||v<0)||sum(a)!==sizes[x]||sizes[x]<1)))throw Error("Некорректные калибровочные счётчики");
 const hat=counts.map((row,x)=>row.map(a=>a.map(v=>v/sizes[x])));
 const r=(x,g)=>c.family==="l1"?l1Radius(c,c.groups[g],sizes[x]):c.family==="box"?boxRadiusExt(c,sizes[x]):c.family==="wasserstein"?wasserRadius(c,sizes[x]):c.family==="kl"?klRadius(c,c.groups[g],sizes[x]):momentRadius(c,sizes[x]);
 const fn=(h,p,x,g)=>c.family==="l1"?extrem(h,p,r(x,g)):c.family==="box"?boxExt(h,p,r(x,g)):c.family==="wasserstein"?wasserMax(h,p,r(x,g)):c.family==="kl"?klMax(h,p,r(x,g)):momentMax(h,p,r(x,g));
 const low=hat.map((row,x)=>row.map((p,g)=>G[g].H.map(h=>clamp(-fn(h.map(v=>-v),p,x,g),0,1))));
 const high=hat.map((row,x)=>row.map((p,g)=>G[g].H.map(h=>clamp(fn(h,p,x,g),0,1))));
 const tv=[0,1].map(x=>1-c.groups.reduce((v,n,g)=>v*(1-Math.min(1,c.family==="l1"?r(x,g)/2:c.family==="box"?(n+1)*r(x,g)/2:c.family==="wasserstein"?n*r(x,g):c.family==="kl"?Math.sqrt(r(x,g)/2):1)),1));
 return {G,hat,low,high,tvByClass:tv,D:(1-c.prior)*tv[0]+c.prior*tv[1],radii:[0,1].map(x=>seq(B).map(g=>r(x,g)))};
}
function logprod(row,ix){let v=0;for(let g=0;g<ix.length;g++){const p=row[g][ix[g]];if(p<=0)return -Infinity;v+=Math.log(p);}return v;}
function posterior(a,b,fallback){if(a===-Infinity&&b===-Infinity)return fallback;if(a===-Infinity)return 0;if(b===-Infinity)return 1;const z=b-a;return z>700?0:z< -700?1:1/(1+Math.exp(z));}
export function point(c,T,ix){
 const l=Math.log(c.prior),r=Math.log1p(-c.prior),u0=r+logprod(T.high[0],ix),u1=l+logprod(T.high[1],ix);
 if(u0===-Infinity&&u1===-Infinity)return [0,1];
 if(u0===-Infinity)return [1,1];if(u1===-Infinity)return [0,0];
 return [posterior(l+logprod(T.low[1],ix),u0,0),posterior(u1,r+logprod(T.low[0],ix),1)];
}
export function select(c,lo,hi,method=6){
 const theta=c.f/(c.b+c.f-c.d),w0=c.b*hi,w1=c.f+(c.d-c.f)*lo;
 return method===6?(hi<theta&&w0<=c.c?0:lo>theta&&w1<=c.c?1:2):(Math.min(w0,w1)<=c.c?(w1<w0?1:0):2);
}
export const loss=(c,a,x)=>a===2?c.c:a===0?c.b*x:x?c.d:c.f;
export function transform(c,G,test=false,compound=null){
 const mnar=test?(compound?.mnar??(c.stress==="mnar"?c.eta:0)):0,bias=test?(compound?.biasedMask??(c.stress==="biasedMask"?c.eta:0)):0;
 return G.map(({n,pairs,H})=>pairs.map(([m,k],i)=>seq(n+1).map(j=>{
  if(mnar){const pp=(1-c.drop)*(1-mnar)+.35*mnar,pn=(1-c.drop)*(1-mnar)+.75*mnar,prob=k=>bin(j,k,pp)*bin(n-j,m-k,pn),v=prob(k);return bias?(1-bias)*v+bias*+(k===Math.min(m,j))*sum(seq(m+1).map(prob)):v;}
  const hyper=H[i][j],biased=bias?((1-bias)*hyper+bias*+(k===Math.min(m,j))):hyper;
  return bin(n,m,1-c.drop)*biased;
 })));
}
export function marginal(T,q){return q.map(row=>row.map((p,g)=>T[g].map(h=>dot(h,p))));}
const cdf=a=>{let s=0;return a.map(v=>s=clamp(s+v,0,1));};
export function draw(F,u){let a=0,b=F.length-1;while(a<b){const m=(a+b)>>1;if(u<F[m])b=m;else a=m+1;}return a;}
function coupled(q){const F=q.map(cdf),cuts=[...new Set([0,1,...F.flat()])].sort((a,b)=>a-b);return cuts.slice(1).map((b,i)=>({w:b-cuts[i],j:F.map(f=>draw(f,(b+cuts[i])/2))})).filter(a=>a.w>0);}
function indices(shape,i){const ix=new Array(shape.length);for(let g=shape.length-1;g>=0;g--){ix[g]=i%shape[g];i=Math.floor(i/shape[g]);}return ix;}
function prob(row,ix){return row.reduce((v,a,g)=>v*a[ix[g]],1);}
// Same estimation rules as the frozen article kernel, generalized to B groups.
// Only used by the new comparison path; existing exactExt results stay unchanged.
function comparisonLaw(c,hat,id){
 return hat.map(row=>row.map((p,g)=>{
  const n=c.groups[g],j=seq(n+1);if(n===1)return p.slice();
  const raw=dot(j,p)/n,u=clamp(raw,1e-9,1-1e-9);
  const r=(dot(j.map(k=>k*(k-1)),p)/(n*(n-1))-u*u)/(u*(1-u));
  if(id===3)return mixLaw(n,clamp(raw,0,1),0);
  if(id===11)return mixLaw(n,u,clamp(r,0,1));
  const rho=clamp(r,0,.999999);
  if(rho<=1e-8)return mixLaw(n,u,0);
  // Log-domain recurrence prevents overflow for large groups / extreme marginals.
  const z=1/rho-1,a=u*z,b=(1-u)*z,logq=[0];
  for(let k=0;k<n;k++)logq.push(logq[k]+Math.log(n-k)-Math.log(k+1)+Math.log(a+k)-Math.log(b+n-k-1));
  const top=Math.max(...logq),q=logq.map(v=>Math.exp(v-top)),total=sum(q);
  return q.map(v=>v/total);
 }));
}
const comparisonAccumulator=()=>({coverage:0,loss:0,miss:0,false:0,true_positive:0,true_negative:0,violation:0});
function addComparison(r,c,a,z0,z1){
 const z=z0+z1,w=z0*loss(c,a,0)+z1*loss(c,a,1);r.loss+=w;
 if(a===2)return;
 r.coverage+=z;
 if(a===0){r.miss+=z1;r.true_negative+=z0;}else{r.false+=z0;r.true_positive+=z1;}
 if(z>0&&w/z>c.c+1e-12)r.violation+=z;
}
export function exactExt(raw,counts0=null,compareM7=false,compareMethods=false,analytics=null){
 const c=validateExt(raw),size=spaceSize(c);if(size>300000)throw Error("Точное перечисление ограничено 300 000 конфигураций");
 const compound=analytics?.compound??null,p2=!!analytics?.p2;
 const {nominal,test,cal}=lawsExt(c,compound),counts=counts0||calibration(c,cal),B=tables(c,counts),T=transform(c,B.G,true,compound),nomT=transform(c,B.G),f=marginal(T,test),fn=marginal(nomT,B.hat),cross=compound?.cross??(c.stress==="cross"?c.eta:0),cp=cross?test.map(coupled):null,shape=B.G.map(g=>g.pairs.length),maxLoss=Math.max(c.b,c.f,c.d,c.c);
 const m7={coverage:0,loss:0,miss:0,false:0};
 const comparison=compareMethods?Object.fromEntries(METHODS.map(id=>[id,comparisonAccumulator()])):null;
 const optimization=analytics?.optimization?Object.fromEntries(METHODS.map(id=>[id,comparisonAccumulator()])):null;
 const box=compareMethods?(c.family==="box"?B:tables({...c,family:"box"},counts)):null;
 const fitted=compareMethods?Object.fromEntries([3,8,11].map(id=>[id,marginal(nomT,comparisonLaw(c,B.hat,id))])):null;
 const pointPosterior=(law,ix)=>posterior(Math.log(c.prior)+logprod(law[1],ix),Math.log1p(-c.prior)+logprod(law[0],ix),c.prior);
 // Diagnostic matched-coverage policies: point estimators only, test-law mass
 // fixes admission threshold; this is not an operationally calibrated policy.
 const robust=!!analytics?.robustness,robustRows=robust&&comparison?Object.fromEntries(METHODS.map(id=>[id,initRobust(maxLoss)])):null,thresholds=marginThresholds(maxLoss),f0=robust?marginal(nomT,nominal):null;
 let actualTV=0;
 const evidence=p2&&comparison?Object.fromEntries(METHODS.map(id=>[id,{classAction:[[0,0,0],[0,0,0]],attainable:[false,false,false],representative:[null,null,null]}])):null;
 const monitorActions=analytics?.p2Monitor?new Uint8Array(size):null,matchedIdsP2=[3,4,8,11],mp=p2&&comparison?{z0:new Float64Array(size),z1:new Float64Array(size),p:Object.fromEntries(matchedIdsP2.map(id=>[id,new Float64Array(size)]))}:null;
 const clean=robust&&comparison&&(compound?.contamination>0||c.stress==="contamination"&&c.eta>0)&&!counts0?tables(c,calibration(c,nominal)):null,cleanBox=clean?(c.family==="box"?clean:tables({...c,family:"box"},calibration(c,nominal))):null,cleanNom=clean?marginal(nomT,clean.hat):null,cleanFit=clean?Object.fromEntries([3,8,11].map(id=>[id,marginal(nomT,comparisonLaw(c,clean.hat,id))])):null;
 if(robustRows)for(const id of METHODS){robustRows[id].transitionMatrix=Array.from({length:3},()=>[0,0,0]);robustRows[id].transitionScope="nominal_rule_to_current_on_current_test_law";}
 const matchedIds=[3,4,8,10,11],analysis=analytics&&!analytics.optimization&&!robust&&compareMethods?{z0:new Float64Array(size),z1:new Float64Array(size),p:Object.fromEntries(matchedIds.map(id=>[id,new Float64Array(size)])),transitions:Array.from({length:3},()=>[0,0,0]),referenceMass:0}:null;
 let reference=null;
 if(analysis&&analytics.baseline){
  const q=validateExt(analytics.baseline);
  if(q.stress!=="none"||c.stress!=="none"||JSON.stringify(q.groups)!==JSON.stringify(c.groups))throw Error("Несопоставимое пространство наблюдений для переходов");
  const law=lawsExt(q),countsRef=calibration(q,law.cal),tab=tables(q,countsRef),refLaw=marginal(transform(q,tab.G,true),law.test);
  reference={q,tab,law:refLaw};
 }
 let mass=0,coverage=0,loss0=0,miss=0,false0=0,posteriorMass=0,width=0,violation=0,nomCoverage=0,nomLoss=0,identityGap=0;
 // First-order event-specific L1 certificate, with the general B remainder.
 const first=[0,1].map(()=>B.G.map(g=>new Float64Array(g.pairs.length)));
 for(let i=0;i<size;i++){
  const ix=indices(shape,i),[lo,hi]=point(c,B,ix);if(lo>hi+1e-12)throw Error("Инвертированный интервал");
  const a=select(c,lo,hi),p=[0,1].map(x=>{const base=prob(f[x],ix);return !cross?base:(1-cross)*base+cross*sum(cp[x].map(v=>v.w*T.reduce((p0,t,g)=>p0*t[ix[g]][v.j[g]],1)));});
  const z0=(1-c.prior)*p[0],z1=c.prior*p[1],z=z0+z1,v0=(1-c.prior)*prob(fn[0],ix),v1=c.prior*prob(fn[1],ix);
  if(robust)actualTV+=(Math.abs(z0-(1-c.prior)*prob(f0[0],ix))+Math.abs(z1-c.prior*prob(f0[1],ix)))/2;
  if(comparison){
   const [blo,bhi]=point(c,box,ix),pnom=pointPosterior(fn,ix),ptrue=z>0?z1/z:c.prior;
   const acts={4:select(c,pnom,pnom),6:a,7:select(c,lo,hi,7),9:select(c,blo,bhi),10:select(c,ptrue,ptrue)};
   if(analysis){analysis.z0[i]=z0;analysis.z1[i]=z1;analysis.p[4][i]=pnom;analysis.p[10][i]=ptrue;}
   const bounds={4:[pnom,pnom],6:[lo,hi],7:[lo,hi],9:[blo,bhi],10:[ptrue,ptrue]};
   for(const id of [3,8,11]){const v=pointPosterior(fitted[id],ix);acts[id]=select(c,v,v);bounds[id]=[v,v];if(analysis)analysis.p[id][i]=v;}
   if(monitorActions)monitorActions[i]=acts[6];
   if(mp){mp.z0[i]=z0;mp.z1[i]=z1;for(const id of matchedIdsP2)mp.p[id][i]=bounds[id][0];}
   if(evidence)for(const id of METHODS){const e=evidence[id],a=acts[id];e.classAction[0][a]+=z0;e.classAction[1][a]+=z1;e.attainable[a]=true;if(e.representative[a]===null)e.representative[a]=i;}
   let refActs=null;
   if(robust){refActs={...acts};const p0=pointPosterior(f0,ix);refActs[10]=select(c,p0,p0);if(clean){const [l,h]=point(c,clean,ix),[bl,bh]=point(c,cleanBox,ix),v=pointPosterior(cleanNom,ix);Object.assign(refActs,{4:select(c,v,v),6:select(c,l,h),7:select(c,l,h,7),9:select(c,bl,bh)});for(const id of [3,8,11]){const p=pointPosterior(cleanFit[id],ix);refActs[id]=select(c,p,p);}}}
   for(const id of METHODS){addComparison(comparison[id],c,acts[id],z0,z1);if(optimization&&id!==10)addComparison(optimization[id],c,acts[id],v0,v1);if(robust){accumulateRobust(robustRows[id],c,acts[id],...bounds[id],z0,z1,thresholds);robustRows[id].transitionMatrix[refActs[id]][acts[id]]+=z;}}
   if(reference){
    const q=reference.q,[l,h]=point(q,reference.tab,ix),a0=select(q,l,h),w=(1-q.prior)*prob(reference.law[0],ix)+q.prior*prob(reference.law[1],ix);
    analysis.transitions[a0][a]+=w;analysis.referenceMass+=w;
   }
  }
  if(compareM7){const a7=select(c,lo,hi,7);m7.loss+=z0*loss(c,a7,0)+z1*loss(c,a7,1);if(a7!==2)m7.coverage+=z;if(a7===0)m7.miss+=z1;if(a7===1)m7.false+=z0;}
  mass+=z;loss0+=z0*loss(c,a,0)+z1*loss(c,a,1);nomLoss+=v0*loss(c,a,0)+v1*loss(c,a,1);
  if(a!==2){coverage+=z;nomCoverage+=v0+v1;if(a===0)miss+=z1;else false0+=z0;if(z>0&&(z0*loss(c,a,0)+z1*loss(c,a,1))/z>c.c+1e-12)violation+=z;
   if(c.family==="l1")for(let x=0;x<2;x++)for(let g=0;g<shape.length;g++){let v=1;for(let j=0;j<shape.length;j++)if(j!==g)v*=fn[x][j][ix[j]];first[x][g][ix[g]]+=v;}}
  if(z>0&&z1/z>=lo-1e-12&&z1/z<=hi+1e-12)posteriorMass+=z;
  width+=z*(hi-lo);
 }
 if(Math.abs(mass-1)>1e-8)throw Error("Нарушена нормировка тестового закона: "+mass);
 let lower=Math.max(0,nomCoverage-B.D),tight=lower;
 if(c.family==="l1"){
  let penalty=0;
  for(let x=0;x<2;x++){
   const e=B.radii[x],rem=Math.max(0,(e.reduce((a,v)=>a*(1+v),1)-1-sum(e))/2);
   let d=0;for(let g=0;g<c.groups.length;g++){const h=seq(c.groups[g]+1).map(j=>dot(first[x][g],nomT[g].map(row=>row[j])));d+=dot(h,B.hat[x][g])+extrem(h.map(v=>-v),B.hat[x][g],e[g]);}
   penalty+=(x?c.prior:1-c.prior)*(Math.max(0,d)+rem);
  }
  tight=Math.max(lower,nomCoverage-penalty,0);
 }
 if(c.stress==="nonexchangeable"||c.stress==="biasedMask")identityGap=c.eta*(1-nominal[0][0][0]-nominal[0][0].at(-1)); // first vs last agent, X=0
 const assumptionsValid=c.eta===0||c.stress==="none";
 let analytical=null;
 if(analysis){
  const z=analysis.z0.map((v,i)=>v+analysis.z1[i]),target=clamp(coverage,0,1),matched=[{method:6,...comparison[6]}],theta=c.f/(c.b+c.f-c.d);
  for(const id of matchedIds){
   const ps=analysis.p[id],accept=match(c,ps,z,target),r=comparisonAccumulator();
   for(let i=0;i<size;i++){const w=accept[i],p0=analysis.z0[i],p1=analysis.z1[i];addComparison(r,c,ps[i]>theta?1:0,p0*w,p1*w);r.loss+=c.c*(p0+p1)*(1-w);}
   if(Math.abs(r.coverage-target)>1e-8)throw Error("Нарушена равная автоматизация");
   matched.push({method:id,...r});
  }
  if(reference&&Math.abs(analysis.referenceMass-1)>1e-8)throw Error("Нарушена нормировка опорного закона");
  analytical={matched:matched.sort((a,b)=>a.method-b.method),target,matchedScope:"synthetic_test_mass_diagnostic",switching:reference?{method:6,reference:"planned_baseline_law",matrix:analysis.transitions,mass:sum(analysis.transitions.flatMap((r,i)=>r.filter((_,j)=>i!==j)))}:null};
 }
 let robustness=null;
 if(robust){
  const structural=compound?!(compound.cross>0&&c.groups.length>1)&&!(compound.mnar>0)&&!(compound.biasedMask>0):c.eta===0||["none","drift","contamination","nonexchangeable"].includes(c.stress)||(c.stress==="cross"&&c.groups.length===1);
  const distances=B.hat.map((row,x)=>row.map((p,g)=>{const d=lawDistance(c.family,p,test[x][g]);return Number.isFinite(d)?d:null;}));
  const included=structural&&distances.every((row,x)=>row.every((v,g)=>v!==null&&v<=B.radii[x][g]));
  const calibrationTVMax=Math.max(...cal.flatMap((row,x)=>row.map((q,g)=>tv(q,nominal[x][g]))));
  const byDesign=compound?!Object.values(compound).some(v=>v>0):c.eta===0||c.stress==="none"||c.stress==="nonexchangeable"||(c.stress==="cross"&&c.groups.length===1);
  robustness={actualTV:Math.min(1,actualTV),calibrationTVMax,structural,distances,included,certificateScope:included?(byDesign?"conditional_pointwise":"synthetic_membership_only"):"not_applicable"};
 }
 let p2Evidence=null;if(evidence&&mp){const z=mp.z0.map((v,i)=>v+mp.z1[i]),target=clamp(coverage,0,1),matched=[{method:6,...comparison[6]}],theta=c.f/(c.b+c.f-c.d);for(const id of matchedIdsP2){const ps=mp.p[id],accept=match(c,ps,z,target),r=comparisonAccumulator();for(let i=0;i<size;i++){const w=accept[i],p0=mp.z0[i],p1=mp.z1[i];addComparison(r,c,ps[i]>theta?1:0,p0*w,p1*w);r.loss+=c.c*(p0+p1)*(1-w);}if(Math.abs(r.coverage-target)>1e-8)throw Error("P2: matched coverage");matched.push({method:id,...r});}p2Evidence={actions:evidence,matched,matchedScope:"synthetic_test_mass_diagnostic",target,...(monitorActions?{monitorLaw:{joint:[Array.from(mp.z0),Array.from(mp.z1)],actions:Array.from(monitorActions)}}:{})};}
 return {version:EXT_VERSION,config:c,counts,size,coverage,loss:loss0,miss,false:false0,posteriorMass,width,violation,nomCoverage,nomLoss,lower,tight,upperRisk:Math.min(maxLoss,nomLoss+maxLoss*B.D),assumptionsValid,identityGap,radii:B.radii,...(optimization?{optimizationNominal:optimization,calibrationTV:B.tvByClass}:{}),...(compareM7?{m7}: {}),...(comparison?{comparison:METHODS.map(method=>({method,...comparison[method],...(robustRows?robustRows[method]:{})}))}:{}),...(analytical?{analytical}:{}),...(robustness?{robustness}:{}),...(p2Evidence?{p2Evidence}:{})};
}
// Sampling only grouped observations, without constructing a joint space. Uniform delivery renders
// identity order immaterial except in the explicitly combined nonexchangeability/biased mask stress.
export function sampler(c,q,r){
 const F=q.map(row=>row.map(cdf));
 return ()=>{const x=+(r()<c.prior),shared=c.stress==="cross"&&r()<c.eta,u=shared?r():0;
  const full=[],ix=c.groups.map((n,g)=>{const j=draw(F[x][g],shared?u:r());full.push(j);let m=0,k=0;
   const biased=c.stress==="biasedMask"&&r()<c.eta;
   if(biased){for(let i=0;i<n;i++)m+=+(r()<1-c.drop);k=Math.min(j,m);}
   else for(let i=0;i<n;i++){const y=i<j,p=c.stress==="mnar"?(1-c.drop)*(1-c.eta)+(y?.35:.75)*c.eta:1-c.drop;if(r()<p){m++;k+=+y;}}
   return m*(m+1)/2+k;
  });return {x,ix,full};
 };
}
export function simulateExt(raw,N,seed,counts0=null){
 const c=validateExt(raw);if(!Number.isInteger(N)||N<1||N>200000||!Number.isInteger(seed)||seed<1||seed>4294967295||seed===c.seed)throw Error("Некорректная тестовая выборка");
 const {test,cal}=lawsExt(c),counts=counts0||calibration(c,cal),T=tables(c,counts),next=sampler(c,test,random(seed)),hist=[[0,0,0],[0,0,0]];
 for(let i=0;i<N;i++){const {x,ix}=next(),a=select(c,...point(c,T,ix));hist[x][a]++;}
 const coverage=1-(hist[0][2]+hist[1][2])/N,miss=hist[1][0]/N,fp=hist[0][1]/N,L=c.b*miss+c.f*fp+c.d*hist[1][1]/N+c.c*(1-coverage);
 const h=Math.sqrt(Math.log(4/c.alpha)/(2*N)),maxLoss=Math.max(c.b,c.f,c.d,c.c);
 return {version:EXT_VERSION,config:c,counts,N,seed,hist,coverage,loss:L,miss,false:fp,coverageLow:clamp(coverage-h,0,1),coverageHigh:clamp(coverage+h,0,1),lossLow:clamp(L-maxLoss*h,0,maxLoss),lossHigh:clamp(L+maxLoss*h,0,maxLoss),size:spaceSize(c)};
}

// Frozen policy evaluator for large finite spaces. Exactly the same static
// methods as exactExt; M10 knows the nominal synthetic law only.
export function optimizationPolicyEvaluator(c,B,counts,methods,Ms=null){
 const T=transform(c,B.G),nom=marginal(T,B.hat),oracle=methods.includes(10)?marginal(T,lawsExt(c).nominal):null,box=methods.includes(9)&&c.family!=="box"?tables({...c,family:"box"},counts,Ms):B;
 const fitted=Object.fromEntries(methods.filter(id=>[3,8,11].includes(id)).map(id=>[id,marginal(T,comparisonLaw(c,B.hat,id))]));
 const pp=(law,ix)=>posterior(Math.log(c.prior)+logprod(law[1],ix),Math.log1p(-c.prior)+logprod(law[0],ix),c.prior);
 return (id,ix)=>{
  if(id===6||id===7)return select(c,...point(c,B,ix),id);
  if(id===9)return select(c,...point(c,box,ix));
  const q=pp(id===4?nom:id===10?oracle:fitted[id],ix);
  return select(c,q,q);
 };
}

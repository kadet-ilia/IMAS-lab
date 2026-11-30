// Global outer bounds for TV(Q, product of its own marginals).
// Each branch is a polyhedral relaxation; never interpret a numerical
// infeasibility status as a proof that a nonlinear branch is empty.
import {boundedLP} from "./boundedLP.js";
import {jointState} from "./jointCalibration.js";
import {extrem} from "./kernel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),seq=n=>Array.from({length:n},(_,i)=>i);
const tv=(a,b)=>sum(a.map((v,i)=>Math.abs(v-b[i])))/2;
const clip=v=>Math.max(0,Math.min(1,v));
function margins(q,L){const a=L.shape.map(n=>Array(n).fill(0));q.forEach((v,i)=>L.states[i].forEach((j,g)=>a[g][j]+=v));return a;}
function product(a,L){return L.states.map(js=>prod(js.map((j,g)=>a[g][j])));}
export function residualModel(hat,radii,epsilon){
 const shape=hat.map(a=>a.length),K=prod(shape);
 if(!shape.length||K>16||shape.some(n=>n<2)||radii.length!==shape.length||radii.some(v=>!Number.isFinite(v)||v<0||v>1)||!Number.isFinite(epsilon)||epsilon<0||epsilon>1||hat.some(a=>a.some(v=>!Number.isFinite(v)||v<0)||Math.abs(sum(a)-1)>1e-10))throw Error("Некорректная нелинейная TV-область");
 const L={hat,radii,epsilon:shape.length===1?0:epsilon,shape,K,states:seq(K).map(i=>jointState(shape,i))};
 L.center=product(hat,L);L.outerRadius=Math.min(1,L.epsilon+1-prod(radii.map(v=>1-v)));
 L.box=hat.map((a,g)=>a.map(v=>[clip(v-radii[g]),clip(v+radii[g])]));
 return L;
}
// Variables Q, P (relaxed product), residual absolute deviations, marginal
// deviations. Q and P share marginals. Product cell bounds are necessary;
// for two groups McCormick inequalities also couple cells to their marginals.
function lpModel(L,box){
 const K=L.K,n=3*K+sum(L.shape),A=[],b=[],row=()=>Array(n).fill(0),add=(a,v)=>{A.push(a);b.push(v);},eq=(a,v)=>{add(a,v);add(a.map(w=>-w),-v);};
 let a=row();for(let i=0;i<K;i++)a[i]=1;eq(a,1);
 a=row();for(let i=0;i<K;i++)a[K+i]=1;eq(a,1);
 const masks=L.shape.map((m,g)=>seq(m).map(j=>L.states.map(js=>+(js[g]===j))));
 let offset=3*K;
 for(let g=0;g<L.shape.length;g++){
  for(let j=0;j<L.shape[g];j++){
   const mask=masks[g][j],q=row();for(let i=0;i<K;i++)q[i]=mask[i];
   add(q,box[g][j][1]);add(q.map(v=>-v),-box[g][j][0]);
   a=q.slice();for(let i=0;i<K;i++)a[K+i]=-mask[i];eq(a,0);
   a=q.slice();a[offset+j]=-1;add(a,L.hat[g][j]);
   a=q.map(v=>-v);a[offset+j]=-1;add(a,-L.hat[g][j]);
  }
  a=row();for(let j=0;j<L.shape[g];j++)a[offset+j]=1;add(a,2*L.radii[g]);offset+=L.shape[g];
 }
 for(let i=0;i<K;i++){
  a=row();a[i]=1;a[K+i]=-1;a[2*K+i]=-1;add(a,0);
  a=row();a[i]=-1;a[K+i]=1;a[2*K+i]=-1;add(a,0);
  const bounds=L.states[i].map((j,g)=>box[g][j]),l=prod(bounds.map(v=>v[0])),u=prod(bounds.map(v=>v[1]));
  a=row();a[K+i]=1;add(a,u+1e-14);add(a.map(v=>-v),-l+1e-14);
  if(L.shape.length===2){
   const [[l1,u1],[l2,u2]]=bounds,[j,k]=L.states[i],m1=masks[0][j],m2=masks[1][k];
   const cut=(v1,v2,lower)=>{
    const a=row(),s=lower?1:-1;for(let t=0;t<K;t++)a[t]=s*(v2*m1[t]+v1*m2[t]);a[K+i]=-s;add(a,s*v1*v2+1e-14);
   };
   cut(l1,l2,true);cut(u1,u2,true);cut(l1,u2,false);cut(u1,l2,false);
  }
 }
 a=row();for(let i=0;i<K;i++)a[2*K+i]=1;add(a,2*L.epsilon);
 return {A,b,n};
}
function normalized(a){const q=a.map(v=>Math.max(0,v)),n=sum(q);return n>0&&Number.isFinite(n)?q.map(v=>v/n):null;}
// Transport mass between two values of a single coordinate within each
// fiber. This repairs its marginal without changing any other marginal.
function repairMargin(q,L,g,target){
 const n=L.shape[g],actual=margins(q,L)[g],diff=actual.map((v,j)=>v-target[j]),stride=prod(L.shape.slice(g+1));
 for(let a=0;a<n;a++)if(diff[a]>0)for(let b=0;b<n;b++)if(diff[b]<0&&diff[a]>0){
  let need=Math.min(diff[a],-diff[b]);
  for(let i=0;i<L.K&&need>1e-16;i++)if(L.states[i][g]===a&&q[i]>0){
   const d=Math.min(q[i],need);q[i]-=d;q[i+(b-a)*stride]+=d;need-=d;diff[a]-=d;diff[b]+=d;
  }
 }
}
function feasible(candidate,L){
 const q=normalized(candidate);if(!q)return L.center;
 // Make each marginal feasible, then retract to the product of those
 // very marginals. The latter preserves them and enforces residual TV.
 for(let g=0;g<L.shape.length;g++){
  const m=margins(q,L)[g],r=tv(m,L.hat[g]),s=r?Math.min(1,Math.max(0,L.radii[g]-1e-12)/r):1;
  repairMargin(q,L,g,L.hat[g].map((v,j)=>v+s*(m[j]-v)));
 }
 const p=product(margins(q,L),L),r=tv(q,p),s=r?Math.min(1,Math.max(0,L.epsilon-1e-12)/r):1;
 const z=normalized(p.map((v,i)=>v+s*(q[i]-v)));
 if(!z||margins(z,L).some((m,g)=>tv(m,L.hat[g])>L.radii[g]+1e-10)||tv(z,product(margins(z,L),L))>L.epsilon+1e-10)return L.center;
 return z;
}
function splitBox(box){
 let best=null;for(let g=0;g<box.length;g++)for(let j=0;j<box[g].length;j++){const [l,h]=box[g][j],w=h-l;if(!best||w>best.w)best={g,j,l,h,w};}
 if(!best||best.w<=1e-10)return null;
 const {g,j,l,h}=best,m=(l+h)/2,copy=()=>box.map(a=>a.map(v=>v.slice())),a=copy(),b=copy();a[g][j][1]=m;b[g][j][0]=m;return [a,b];
}
const impossible=box=>box.some(a=>sum(a.map(v=>v[0]))>1+1e-12||sum(a.map(v=>v[1]))<1-1e-12);
export function residualUpper(h,L,{maxNodes=7,tolerance=1e-6}={}){
 if(h.length!==L.K||h.some(v=>!Number.isFinite(v))||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>31||!Number.isFinite(tolerance)||tolerance<=0)throw Error("Некорректная задача глобальных границ");
 const min=Math.min(...h),max=Math.max(...h),osc=max-min;
 if(!osc)return {upper:max,lower:max,gap:0,nodes:0,pivots:0,statuses:{constant:1},withinTolerance:true};
 const f=h.map(v=>(v-min)/osc),outer=clip(extrem(f,L.center,2*L.outerRadius)+1e-12);
 let lower=Math.max(0,dot(f,L.center)-1e-12),nodes=0,pivots=0,statuses={},queue=[];
 function node(box,parentUpper){
  if(impossible(box))return;
  const M=lpModel(L,box),c=f.concat(Array(M.n-L.K).fill(0)),v=boundedLP(M.A,M.b,c,{maxPivots:1500,tolerance:tolerance/osc});nodes++;pivots+=v.pivots;statuses[v.status]=(statuses[v.status]??0)+1;
  if(v.x)lower=Math.max(lower,dot(f,feasible(v.x.slice(0,L.K),L))-1e-10);
  // A finite corrected dual bound is safe for the relaxation. Preserve
  // parent upper on failure, including numerical infeasibility.
  let upper=Number.isFinite(v.upper)?Math.min(parentUpper,v.upper):parentUpper;
  if(!Number.isFinite(upper)||upper<lower-1e-8)upper=parentUpper;
  queue.push({box,upper:Math.max(lower,upper)});
 }
 node(L.box,outer);
 while(nodes+2<=maxNodes&&queue.length){
  queue.sort((a,b)=>b.upper-a.upper);
  if((queue[0].upper-lower)*osc<=tolerance)break;
  const top=queue[0],parts=splitBox(top.box);if(!parts)break;
  queue.shift();for(const box of parts)node(box,top.upper);
 }
 const u=Math.min(max,min+osc*Math.max(lower,...queue.map(v=>v.upper))),l=Math.max(min,Math.min(u,min+osc*lower));
 return {upper:u,lower:l,gap:u-l,nodes,pivots,statuses,withinTolerance:u-l<=tolerance};
}
export function residualLikelihood(h,L,options){
 const a=residualUpper(h.map(v=>-v),L,options),b=residualUpper(h,L,options);
 return {bounds:[-a.upper,b.upper],gap:Math.max(a.gap,b.gap),lowerGap:a.gap,upperGap:b.gap,nodes:a.nodes+b.nodes,pivots:a.pivots+b.pivots,withinTolerance:a.withinTolerance&&b.withinTolerance,statuses:[a.statuses,b.statuses]};
}

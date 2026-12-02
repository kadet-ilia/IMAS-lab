// E2.43: exact bivariate Bernstein certificates, including MNAR and
// shared group shock indicator. Only open cells have derivative claims.
import {validateExactInteraction,rat,decimal,rationalOps as R} from "./interactionExact.js";
import {groupGeometry,spaceSize} from "./extendedModel.js";
import {jointState} from "./jointCalibration.js";
const {add,sub,mul,div,cmp,Z,O,sum,prod,seq,comb,split,restrict,report}=R;
const half=rat(1n,2n),scale=(a,n)=>mul(a,rat(BigInt(n))),mid=(a,b)=>mul(add(a,b),half);
const vadd=(a,b)=>a.map((v,i)=>add(v,b[i])),vscale=(a,s)=>a.map(v=>mul(v,s));
const zeros=n=>seq(n).map(()=>Z),net0=(b,n)=>seq(b+1).map(()=>zeros(n+1));
const nadd=(a,b)=>a.map((v,i)=>vadd(v,b[i])),nsub=(a,b)=>a.map((v,i)=>v.map((w,j)=>sub(w,b[i][j]))),nscale=(a,s)=>a.map(v=>vscale(v,s));
const trans=a=>seq(a[0].length).map(k=>a.map(v=>v[k]));
function product(a,b){
 const m=a.length-1,n=b.length-1,out=zeros(m+n+1);
 for(let i=0;i<=m;i++)for(let j=0;j<=n;j++)out[i+j]=add(out[i+j],mul(mul(a[i],b[j]),rat(comb(m,i)*comb(n,j),comb(m+n,i+j))));
 return out;
}
const power=(a,n)=>{let b=[O];for(let i=0;i<n;i++)b=product(b,a);return b;};
const multiply=a=>a.reduce(product,[O]);
const eval1=(a,t)=>split(a,t)[0].at(-1);
export function tensorValue(a,r,d){return eval1(a.map(v=>eval1(v,d)),r);}
function restrictNet(a,l,h,d,e){return trans(trans(a.map(v=>restrict(v,d,e))).map(v=>restrict(v,l,h)));}
function splitNet(a,axis){const t=axis===1?a:trans(a),parts=t.map(v=>split(v,half));return [0,1].map(side=>axis===1?parts.map(v=>v[side]):trans(parts.map(v=>v[side])));}
function extrema(a){const v=a.flat();return [v.reduce((x,y)=>cmp(x,y)<0?x:y),v.reduce((x,y)=>cmp(x,y)>0?x:y)];}
function sign(lo,hi){return cmp(lo,Z)>0?"positive":cmp(hi,Z)<0?"negative":cmp(lo,Z)===0&&cmp(hi,Z)===0?"zero":cmp(lo,Z)>=0?"nonnegative":cmp(hi,Z)<=0?"nonpositive":"unresolved";}
export const TENSOR_DEFAULTS={tensorDepth:5,tensorCross:0,tensorPositive:1,tensorNegative:1};
export function validateTensor(raw){
 const c=validateExactInteraction({...TENSOR_DEFAULTS,...raw});
 if(!Number.isInteger(c.tensorDepth)||c.tensorDepth<0||c.tensorDepth>7||c.groups.length>3||c.groups.some(n=>n>3)||spaceSize(c)>1000||["tensorCross","tensorPositive","tensorNegative"].some(k=>!Number.isFinite(c[k])||c[k]<0||c[k]>1))throw Error("Точная поверхность: до 3 групп по 3 агента, глубина 0–7, параметры доставки и зависимости 0–1");
 return c;
}
// Conditional on group shock indicator: independent bit law or a common bit.
// Each individual delivery is independent given the bit values. MNAR if a!=b.
function groupPolynomials(n,m,k,u,a,b){
 const p=[u,mul(u,sub(O,a))],q=[sub(O,u),mul(sub(O,u),sub(O,b))],z=[Z,add(mul(u,a),mul(sub(O,u),b))];
 const independent=vscale(multiply([power(p,k),power(q,m-k),power(z,n-m)]),rat(comb(n,m)*comb(m,k)));
 let shared=zeros(n+1);
 if(k===m)shared=vadd(shared,vscale(product(power([O,sub(O,a)],m),power([Z,a],n-m)),mul(u,rat(comb(n,m)))));
 if(k===0)shared=vadd(shared,vscale(product(power([O,sub(O,b)],m),power([Z,b],n-m)),mul(sub(O,u),rat(comb(n,m)))));
 return [independent,shared];
}
// Mixture: probability cross of one common Bernoulli(rho) switch for
// all groups, otherwise independent group switches. Marginal rho unchanged.
// This induces dependence of group count laws, not necessarily bit covariance.
function jointNet(a,cross,N){
 const B=a.length,out=net0(B,N);
 for(let mask=0;mask<2**B;mask++){
  const bits=seq(B).map(g=>(mask>>g)&1),k=bits.reduce((s,v)=>s+v,0);
  out[k]=vadd(out[k],vscale(multiply(bits.map((v,g)=>a[g][v])),rat(1n,comb(B,k))));
 }
 const low=multiply(a.map(v=>v[0])),high=multiply(a.map(v=>v[1]));
 return out.map((v,k)=>vadd(vscale(v,sub(O,cross)),vscale(vadd(vscale(low,rat(BigInt(B-k),BigInt(B))),vscale(high,rat(BigInt(k),BigInt(B)))),cross)));
}
// Strict superiority to every smaller ID on the OPEN cell is required.
// A nonnegative Bernstein polynomial with at least one positive coefficient
// is strictly positive in the interior. No claim for coverage on cell edges.
function stableAction(risks){
 for(let a=0;a<3;a++){
  let ok=true;
  for(let b=0;b<3;b++)if(a!==b){const [l,h]=extrema(nsub(risks[b],risks[a]));if(cmp(l,Z)<0||(b<a&&cmp(h,Z)===0)){ok=false;break;}}
  if(ok)return a;
 }
 return null;
}
function mixed(a,r0,r1,d0,d1){
 const B=a.length-1,N=a[0].length-1, factor=div(rat(BigInt(B*N)),mul(sub(r1,r0),sub(d1,d0)));
 return seq(B).map(i=>seq(N).map(k=>mul(factor,sub(sub(a[i+1][k+1],a[i+1][k]),sub(a[i][k+1],a[i][k])))));
}
export function tensorStudy(raw){
 const c=validateTensor(raw),G=c.groups.map(groupGeometry),B=G.length,N=c.groups.reduce((s,n)=>s+n,0),shape=G.map(g=>g.pairs.length),size=spaceSize(c),u=c.u.map(a=>a.map(decimal)),pi=decimal(c.prior),cross=decimal(c.tensorCross),a=decimal(c.tensorPositive),b=decimal(c.tensorNegative);
 const bounds=[c.rhoFrom,c.rhoTo,c.dropFrom,c.dropTo].map(decimal),area=mul(sub(bounds[1],bounds[0]),sub(bounds[3],bounds[2])),cost=[[Z,decimal(c.f),decimal(c.c)],[decimal(c.b),decimal(c.d),decimal(c.c)]];
 const pre=u.map(row=>row.map((v,g)=>G[g].pairs.map(([m,k])=>groupPolynomials(G[g].n,m,k,v,a,b))));
 let mass=[net0(B,N),net0(B,N)],obs=[],corners=seq(4).map(()=>[Z,Z]);
 for(let i=0;i<size;i++){
  const ix=jointState(shape,i),p=[0,1].map(x=>nscale(jointNet(ix.map((v,g)=>pre[x][g][v]),cross,N),x?pi:sub(O,pi)));
  for(let x=0;x<2;x++)mass[x]=nadd(mass[x],p[x]);
  const m=nadd(p[0],p[1]),r=seq(3).map(j=>nadd(nscale(p[0],cost[0][j]),nscale(p[1],cost[1][j])));
  for(let j=0;j<4;j++){
   const rho=bounds[j>>1],delta=bounds[2+(j&1)],v=r.map(t=>tensorValue(t,rho,delta)),act=v.reduce((s,w,k)=>cmp(w,v[s])<0?k:s,0);
   corners[j][0]=add(corners[j][0],v[act]);if(act!==2)corners[j][1]=add(corners[j][1],tensorValue(m,rho,delta));
  }
  obs.push({i,m:restrictNet(m,...bounds),r:r.map(v=>restrictNet(v,...bounds))});
 }
 for(let x=0;x<2;x++)if(mass[x].flat().some(v=>cmp(v,x?pi:sub(O,pi))))throw Error("Нарушена нормировка тензора");
 const regions=[],stableCounts={stable:0,unresolved:0},areas={loss:{},coverage:{}},contrasts=[0,1].map(j=>sub(sub(corners[3][j],corners[2][j]),sub(corners[1][j],corners[0][j])));let work=0;
 function visit(box,unresolved,risk,coverage,actions,depth){
  const [l,h,d,e]=box,next=[],acts=actions.slice();
  work+=unresolved.length;
  for(const z of unresolved){const a=stableAction(z.r);if(a===null){next.push(z);continue;}acts.push([z.i,a]);risk=nadd(risk,z.r[a]);if(a!==2)coverage=nadd(coverage,z.m);}
  let cert=null;
  if(!next.length){
   const v=[risk,coverage].map(t=>extrema(mixed(t,...box)));
   cert=v.map(([lo,hi])=>({sign:sign(lo,hi),lower:report(lo),upper:report(hi)}));
  }
  if(depth===c.tensorDepth||(!next.length&&cert.every(v=>v.sign!=="unresolved"))){
   const weight=div(mul(sub(h,l),sub(e,d)),area),status=next.length?"unresolved_policy":"stable_policy";stableCounts[next.length?"unresolved":"stable"]++;
   const metrics=cert??seq(2).map(()=>({sign:"unresolved",lower:null,upper:null}));
   for(let j=0;j<2;j++){const A=areas[j?"coverage":"loss"],s=metrics[j].sign;A[s]=add(A[s]??Z,weight);}
   regions.push({rhoLo:report(l),rhoHi:report(h),from:report(d),to:report(e),weight:report(weight),depth,status,ambiguous:next.length,loss:metrics[0],coverage:metrics[1],actions:next.length?null:acts.sort((a,b)=>a[0]-b[0]).map(v=>v[1])});
   return;
  }
  // With MCAR the optimal action is independent of delta in the interior.
  // When action dominance is unresolved, refine rho only under MCAR.
  const axis=next.length&&c.tensorPositive===c.tensorNegative?0:cmp(div(sub(h,l),sub(bounds[1],bounds[0])),div(sub(e,d),sub(bounds[3],bounds[2])))>=0?0:1;
  const cut=mid(box[2*axis],box[2*axis+1]),boxes=[box.slice(),box.slice()];boxes[0][2*axis+1]=cut;boxes[1][2*axis]=cut;
  const rr=splitNet(risk,axis),cc=splitNet(coverage,axis),parts=[[],[]];
  for(const z of next){const m=splitNet(z.m,axis),r=z.r.map(v=>splitNet(v,axis));for(let j=0;j<2;j++)parts[j].push({i:z.i,m:m[j],r:r.map(v=>v[j])});}
  for(let j=0;j<2;j++)visit(boxes[j],parts[j],rr[j],cc[j],acts,depth+1);
 }
 visit(bounds,obs,net0(B,N),net0(B,N),[],0);
 const summary=["loss","coverage"].map((metric,j)=>{
  const A=areas[metric];if(cmp(sum(Object.values(A)),O))throw Error("Нарушено точное покрытие поверхности");
  const val=k=>report(A[k]??Z).value;
  return {policy:"Байес: точная поверхность",metric,contrast:report(contrasts[j]).value,sign:report(contrasts[j]).sign,positive:val("positive"),negative:val("negative"),zero:val("zero"),nonnegative:val("nonnegative"),nonpositive:val("nonpositive"),unresolved:val("unresolved"),stableCells:stableCounts.stable,unresolvedPolicyCells:stableCounts.unresolved,work};
 });
 return {summary,regions,areas:Object.fromEntries(Object.entries(areas).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([s,a])=>[s,report(a)]))])),corners:corners.map(v=>v.map(report)),contrasts:contrasts.map(report),appliedModel:c,size,warning:"Рациональные тензоры Бернштейна. Знак смешанной производной только внутри открытых ячеек с неизменной байесовской политикой; на границах возможны переключения и разрывы автоматизации. Неопределённые ячейки не классифицируются. tensorCross — смесь общих и независимых индикаторов группового шока, не межгрупповая корреляция битов. MNAR: вероятности пропуска 1 и 0 равны delta*tensorPositive и delta*tensorNegative. M6 не классифицируется."};
}

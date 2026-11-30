// E2.20: exact conditional integration by total number of missing reports.
// Bernstein coefficients classify the sign of a finite rho-difference's
// derivative in delta. No finite differences in delta are used for that task.
import {validateExt,spaceSize,groupGeometry,calibration,tables,point,select,loss,seedFor,draw} from "./extendedModel.js";
import {lawAt} from "./interactionStudy.js";
import {random} from "./kernel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),clip=v=>Math.max(0,Math.min(1,v));
const real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h,int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h;
function comb(n,k){if(k<0||k>n)return 0;let v=1;for(let i=1;i<=Math.min(k,n-k);i++)v*= (n-i+1)/i;return v;}
function coupling(q){
 const F=q.map(a=>{let s=0;return a.map((v,i)=>i===a.length-1?1:clip(s+=v));});
 const cuts=[...new Set([0,1,...F.flat()])].sort((a,b)=>a-b);
 return cuts.slice(1).map((b,i)=>({w:b-cuts[i],j:F.map(f=>draw(f,(b+cuts[i])/2))})).filter(v=>v.w>0);
}
export function bernsteinValue(a,t){
 let v=a.slice();
 for(let n=v.length-1;n>0;n--)for(let i=0;i<n;i++)v[i]=(1-t)*v[i]+t*v[i+1];
 return v[0];
}
function split(a,t){
 let v=a.slice(),l=[v[0]],r=[v.at(-1)];
 for(let n=v.length-1;n>0;n--){for(let i=0;i<n;i++)v[i]=(1-t)*v[i]+t*v[i+1];l.push(v[0]);r.push(v[n-1]);}
 return [l,r.reverse()];
}
function restrict(a,l,h){const b=h===1?a:split(a,h)[0];return l===0?b:split(b,l/h)[1];}
export function classifyBernstein(a,l=0,h=1,depth=8,tolerance=1e-10){
 if(!a.length||a.some(v=>!Number.isFinite(v))||!real(l,0,1)||!real(h,l,1)||l===h||!int(depth,0,12)||!real(tolerance,0,1))throw Error("Некорректная классификация Бернштейна");
 const out=[];
 function walk(b,x,y,d){
  const lower=Math.min(...b),upper=Math.max(...b);
  const sign=lower>tolerance?"positive":upper< -tolerance?"negative":Math.max(Math.abs(lower),Math.abs(upper))<=tolerance?"near_zero":null;
  if(sign||d===depth){out.push({from:x,to:y,lower,upper,sign:sign??"unresolved",depth:d});return;}
  const [a,c]=split(b,.5),m=(x+y)/2;walk(a,x,m,d+1);walk(c,m,y,d+1);
 }
 walk(restrict(a,l,h),l,h,0);return out;
}
// Conditional on total K missing, every size allocation has weight
// product_g C(n_g,m_g) / C(N,K). Given allocation, apply H to full counts.
// Delivery is independent of X and reports, common delta across groups.
export function conditionalRisk(raw,rho,seed,cross=0){
 const c=validateExt({...raw,stress:"none",eta:0}),q=lawAt(c,rho,c.interactionLaw),G=c.groups.map(groupGeometry),B=G.length,N=sum(c.groups),size=spaceSize(c);
 if(size>300000||!real(cross,0,1))throw Error("Размер или зависимость вне области");
 const counts=calibration(c,q,seed),T=tables(c,counts),F=q.map(row=>row.map((a,g)=>G[g].H.map(h=>sum(h.map((v,j)=>v*a[j]))))),C=cross?q.map(coupling):null;
 const shapes=G.map(g=>g.pairs.length),weights=G.map(g=>g.pairs.map(([m])=>comb(g.n,m))),den=seq(N+1).map(k=>comb(N,k));
 const result={mass:seq(N+1).map(()=>0),lossM6:seq(N+1).map(()=>0),lossOracle:seq(N+1).map(()=>0),coverageM6:seq(N+1).map(()=>0),coverageOracle:seq(N+1).map(()=>0)};
 const policyM6=new Uint8Array(size),policyOracle=new Uint8Array(size),support=new Uint8Array(size);
 for(let i=0;i<size;i++){
  let z=i;const ix=Array(B);for(let g=B-1;g>=0;g--){ix[g]=z%shapes[g];z=Math.floor(z/shapes[g]);}
  const k=N-sum(ix.map((v,g)=>G[g].pairs[v][0])),w=ix.reduce((v,j,g)=>v*weights[g][j],1)/den[k];
  const p=[0,1].map(x=>{
   const independent=ix.reduce((v,j,g)=>v*F[x][g][j],1);
   const full=cross?sum(C[x].map(a=>a.w*ix.reduce((v,j,g)=>v*G[g].H[j][a.j[g]],1))):independent;
   return (x?c.prior:1-c.prior)*w*((1-cross)*independent+cross*full);
  });
  const mass=sum(p),a=select(c,...point(c,T,ix)),risk=[c.b*p[1],c.f*p[0]+c.d*p[1],c.c*mass],best=Math.min(...risk),b=risk.indexOf(best);
  policyM6[i]=a;policyOracle[i]=b;support[i]=+(mass>0);
  result.mass[k]+=mass;result.lossM6[k]+=p[0]*loss(c,a,0)+p[1]*loss(c,a,1);result.lossOracle[k]+=best;
  result.coverageM6[k]+=mass*+(a!==2);result.coverageOracle[k]+=mass*+(b!==2);
 }
 if(result.mass.some(v=>Math.abs(v-1)>1e-8)||result.lossOracle.some((v,k)=>v>result.lossM6[k]+1e-9))throw Error("Нарушена условная нормировка или оптимальность Байеса");
 return {counts,risk:result,policyM6,policyOracle,support,N,size};
}
export function validateRegions(raw){
 const c=validateExt({...raw,stress:"none",eta:0}),mode=c.interactionRegionMode??"fixed";
 if(!["fixed","search","surface"].includes(mode)||!["shock","beta"].includes(c.interactionLaw)||!real(c.rhoFrom,-1,1)||!real(c.rhoTo,c.rhoFrom,1)||c.rhoFrom===c.rhoTo||!real(c.dropFrom,0,1)||!real(c.dropTo,c.dropFrom,1)||c.dropFrom===c.dropTo||!int(c.interactionLevels,2,15)||!int(c.interactionDepth,0,10)||!real(c.interactionCross,0,1)||!int(c.interactionCases,16,128))throw Error("Некорректная область взаимодействия");
 if(mode==="search"&&c.rhoFrom<0)throw Error("Глобальный поиск с изменяемыми маргиналями требует неотрицательной корреляции");
 lawAt(c,c.rhoFrom,c.interactionLaw);
 if(mode==="surface"&&(c.interactionLaw!=="shock"||c.groups.length>5||sum(c.groups)>30||spaceSize(c)>20000))throw Error("Поверхность: общий шок, до 5 групп, 30 агентов и 20000 наблюдений");
 const cases=mode==="search"?c.interactionCases:c.interactionLevels-1,N=sum(c.groups),size=spaceSize(c),reps=mode==="surface"?1:c.reps;
 if(size>300000||N>100||cases*reps>512||2*cases*reps*size*(c.interactionCross>0?N+2:1)>5e7)throw Error("Бюджет классификации: до 512 единиц, 100 агентов, 300000 наблюдений и 50 млн операций условной проекции");
 return c;
}
export function regionPlan(raw){
 const c=validateRegions(raw),r=random(seedFor(c.seed,280001)),cases=[];
 if(c.interactionRegionMode==="search"){
  for(let i=0;i<c.interactionCases;i++){
   const u0=c.groups.map(()=>.02+.76*r()),u1=u0.map(v=>v+(1-v)*(.05+.9*r())),b=.5+7.5*r(),f=.5+7.5*r(),d=.95*Math.min(b,f)*r(),a=c.rhoFrom+(c.rhoTo-c.rhoFrom)*r(),z=c.rhoFrom+(c.rhoTo-c.rhoFrom)*r();
   const rhoLo=Math.min(a,z),rhoHi=Math.max(a,z);
   cases.push({rhoLo,rhoHi,values:{u:[u0,u1],prior:.05+.9*r(),b,f,d,c:.1+2.9*r(),interactionCross:c.interactionCross*r()}});
  }
 }else for(let i=0;i<c.interactionLevels-1;i++)cases.push({rhoLo:c.rhoFrom+(c.rhoTo-c.rhoFrom)*i/(c.interactionLevels-1),rhoHi:c.rhoFrom+(c.rhoTo-c.rhoFrom)*(i+1)/(c.interactionLevels-1),values:{}});
 return cases.flatMap((v,i)=>seq(c.interactionRegionMode==="surface"?1:c.reps).map(rep=>({kind:"interactionRegion",case:i+1,rep,...v,seed:seedFor(c.seed,281000+i*c.reps+rep)})));
}
export function regionPoint(raw,unit){
 const c=validateExt({...raw,...unit.values,stress:"none",eta:0}),cross=c.interactionCross??0;
 const a=conditionalRisk(c,unit.rhoLo,unit.seed,cross),b=conditionalRisk(c,unit.rhoHi,unit.seed,cross),N=a.N,summary=[],regions=[];
 const shared=sum(Array.from(a.support,(v,i)=>v&&b.support[i]?1:0));
 for(const name of ["M6","Oracle"]){
  const A=a.risk["loss"+name],B=b.risk["loss"+name],D=B.map((v,i)=>v-A[i]),derivative=D.slice(1).map((v,i)=>N*(v-D[i])),parts=classifyBernstein(derivative,c.dropFrom,c.dropTo,c.interactionDepth);
  const sign=p=>p.reduce((s,v)=>s+v.to-v.from,0)/(c.dropTo-c.dropFrom),p=a["policy"+name],q=b["policy"+name];
  const switched=sum(Array.from(p,(v,i)=>a.support[i]&&b.support[i]&&v!==q[i]?1:0)),contrast=bernsteinValue(D,c.dropTo)-bernsteinValue(D,c.dropFrom);
  const best=parts.filter(v=>v.sign==="positive").sort((x,y)=>y.lower*(y.to-y.from)-x.lower*(x.to-x.from))[0];
  const witness=best?{from:best.from,to:best.to,contrast:bernsteinValue(D,best.to)-bernsteinValue(D,best.from)}:null;
  summary.push({case:unit.case,rep:unit.rep,policy:name==="Oracle"?"Байес":"M6",rhoLo:unit.rhoLo,rhoHi:unit.rhoHi,cross,prior:c.prior,b:c.b,f:c.f,d:c.d,c:c.c,loss:bernsteinValue(B,c.dropTo),coverage:bernsteinValue(b.risk["coverage"+name],c.dropTo),contrast,positive:sign(parts.filter(v=>v.sign==="positive")),negative:sign(parts.filter(v=>v.sign==="negative")),nearZero:sign(parts.filter(v=>v.sign==="near_zero")),unresolved:sign(parts.filter(v=>v.sign==="unresolved")),sharedSupport:shared,actionChanges:switched,witnessFrom:witness?.from??null,witnessTo:witness?.to??null,witnessContrast:witness?.contrast??null});
  regions.push(...parts.map(v=>({case:unit.case,rep:unit.rep,policy:name==="Oracle"?"Байес":"M6",rhoLo:unit.rhoLo,rhoHi:unit.rhoHi,cross,...v})));
 }
 return {unit,modelConfig:c,countsLow:a.counts,countsHigh:b.counts,coefficientsLow:a.risk,coefficientsHigh:b.risk,summary,regions,warning:"Классификация численная по выпуклой оболочке коэффициентов Бернштейна, без интервальной арифметики. Фиксированная пара ρ; не классификация всех ρ внутри интервала. M6 использует произведение маргиналей и при cross>0 не имеет прежней гарантии. Поиск конечный, не глобальная оптимизация."};
}
export function regionSummary(records){return {rows:records.flatMap(r=>r.summary),aux:records.flatMap(r=>r.regions)};}

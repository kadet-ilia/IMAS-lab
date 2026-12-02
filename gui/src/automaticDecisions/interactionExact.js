// E2.43: exact rational finite contrasts and policy-switch decomposition.
// No float tolerance determines the sign. Decimal inputs are canonical strings.
import {validateExt,spaceSize,groupGeometry,seedFor,calibration,tables,point,select} from "./extendedModel.js";
import {lawAt} from "./interactionStudy.js";
import {jointState} from "./jointCalibration.js";
export const EXACT_INTERACTION_DEFAULTS={exactDepth:5};
const abs=a=>a<0n?-a:a;
function gcd(a,b){a=abs(a);b=abs(b);while(b){const t=a%b;a=b;b=t;}return a||1n;}
export function rat(n,d=1n){if(d===0n)throw Error("Нулевой знаменатель");if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return [n/g,d/g];}
export function decimal(v){if(!Number.isFinite(v))throw Error("Неконечный параметр");const [a,b="0"]=String(v).toLowerCase().split("e"),neg=a.startsWith("-"),s=neg?a.slice(1):a,[i,f=""]=s.split("."),e=Number(b)-f.length,n=BigInt(i+f)*(neg?-1n:1n);return e>=0?rat(n*10n**BigInt(e)):rat(n,10n**BigInt(-e));}
const add=(a,b)=>rat(a[0]*b[1]+b[0]*a[1],a[1]*b[1]),sub=(a,b)=>rat(a[0]*b[1]-b[0]*a[1],a[1]*b[1]),mul=(a,b)=>rat(a[0]*b[0],a[1]*b[1]),div=(a,b)=>rat(a[0]*b[1],a[1]*b[0]),cmp=(a,b)=>{const v=a[0]*b[1]-b[0]*a[1];return v<0n?-1:v>0n?1:0;};
const Z=rat(0n),O=rat(1n),sum=a=>a.reduce(add,Z),prod=a=>a.reduce(mul,O),seq=n=>Array.from({length:n},(_,i)=>i),pow=(a,n)=>rat(a[0]**BigInt(n),a[1]**BigInt(n));
function comb(n,k){if(k<0||k>n)return 0n;let v=1n;for(let i=1;i<=Math.min(k,n-k);i++)v=v*BigInt(n-i+1)/BigInt(i);return v;}
function bin(n,k,p){return k<0||k>n?Z:mul(rat(comb(n,k)),mul(pow(p,k),pow(sub(O,p),n-k)));}
function law(n,u,r){return seq(n+1).map(j=>add(mul(sub(O,r),bin(n,j,u)),mul(r,j===0?sub(O,u):j===n?u:Z)));}
function number(a){if(a[0]===0n)return 0;const n=abs(a[0]).toString(),d=a[1].toString();return (a[0]<0n?-1:1)*Number(n.slice(0,16))/Number(d.slice(0,16))*10**(Math.max(0,n.length-16)-Math.max(0,d.length-16));}
// De Casteljau subdivision with exact rational arithmetic.
function split(a,t){const v=a.slice(),l=[v[0]],r=[v.at(-1)];for(let n=v.length-1;n>0;n--){for(let i=0;i<n;i++)v[i]=add(mul(sub(O,t),v[i]),mul(t,v[i+1]));l.push(v[0]);r.push(v[n-1]);}return [l,r.reverse()];}
function restrict(a,l,h){const b=cmp(h,O)===0?a:split(a,h)[0];return cmp(l,Z)===0?b:split(b,div(l,h))[1];}
export function exactBernsteinRegions(a,l,h,depth=5){
 if(!a.length||!Number.isInteger(depth)||depth<0||depth>8||cmp(l,Z)<0||cmp(h,O)>0||cmp(l,h)>=0)throw Error("Некорректный интервал");
 const out=[];
 function visit(b,x,y,d){
  const lo=b.reduce((u,v)=>cmp(u,v)<0?u:v),hi=b.reduce((u,v)=>cmp(u,v)>0?u:v);
  const sign=cmp(lo,Z)>0?"positive":cmp(hi,Z)<0?"negative":cmp(lo,Z)===0&&cmp(hi,Z)===0?"zero":cmp(lo,Z)>=0?"nonnegative":cmp(hi,Z)<=0?"nonpositive":null;
  if(sign||d===depth){out.push({from:report(x),to:report(y),lower:report(lo),upper:report(hi),sign:sign??"unresolved",depth:d});return;}
  const [a,c]=split(b,rat(1n,2n)),m=div(add(x,y),rat(2n));visit(a,x,m,d+1);visit(c,m,y,d+1);
 }
 visit(restrict(a,l,h),l,h,0);return out;
}
function report(a){return {value:number(a),numerator:String(a[0]),denominator:String(a[1]),sign:a[0]>0n?"positive":a[0]<0n?"negative":"zero"};}
export function validateExactInteraction(raw){const c=validateExt({...EXACT_INTERACTION_DEFAULTS,...raw,stress:"none",eta:0,family:"l1"});if(!Number.isInteger(c.exactDepth)||c.exactDepth<0||c.exactDepth>8||c.groups.length>4||c.groups.some(n=>n>4)||spaceSize(c)>10000||!Number.isFinite(c.rhoFrom)||!Number.isFinite(c.rhoTo)||c.rhoFrom<0||c.rhoTo>1||c.rhoFrom>=c.rhoTo||!Number.isFinite(c.dropFrom)||!Number.isFinite(c.dropTo)||c.dropFrom<0||c.dropTo>1||c.dropFrom>=c.dropTo)throw Error("Точные контрасты: 1–4 группы по 1–4 агента, до 10000 состояний, 0≤ρ₀<ρ₁≤1, 0≤δ₀<δ₁≤1");return c;}
export function exactInteractionStudy(raw,rep=0,providedCounts=null){
 const c=validateExactInteraction(raw),G=c.groups.map(groupGeometry),shape=G.map(g=>g.pairs.length),S=spaceSize(c),N=c.groups.reduce((s,n)=>s+n,0),u=c.u.map(row=>row.map(decimal)),prior=decimal(c.prior),cost=[[Z,decimal(c.f),decimal(c.c)],[decimal(c.b),decimal(c.d),decimal(c.c)]];
 const rho=[c.rhoFrom,c.rhoTo],drop=[c.dropFrom,c.dropTo],seed=seedFor(c.seed,430001+rep);
 const counts=providedCounts??rho.map(r=>calibration(c,lawAt(c,r,"shock"),seed));
 if(!Array.isArray(counts)||counts.length!==2||counts.some(a=>!Array.isArray(a)||a.length!==2||a.some(row=>!Array.isArray(row)||row.length!==c.groups.length||row.some((v,g)=>!Array.isArray(v)||v.length!==c.groups[g]+1||v.some(n=>!Number.isSafeInteger(n)||n<0)||v.reduce((s,n)=>s+n,0)!==c.m))))throw Error("Некорректные полные частоты парной калибровки");
 const M=counts.map(v=>tables(c,v)),Q=rho.map(r=>u.map(row=>row.map((p,g)=>law(c.groups[g],p,decimal(r)))));
 const P=Q.map(q=>q.map(row=>row.map((a,g)=>G[g].pairs.map(([m,k])=>sum(a.map((v,j)=>mul(v,rat(comb(j,k)*comb(G[g].n-j,m-k),comb(G[g].n,m)))))))));
 const mask=drop.map(d=>G.map(g=>g.pairs.map(([m])=>bin(g.n,m,sub(O,decimal(d))))));
 // Endpoint policy independent of delta because common MCAR factor cancels.
 // Bayes ties are resolved by smallest action ID; zero mass does not affect risk.
 const risk=Array.from({length:2},()=>Array.from({length:2},()=>Array.from({length:2},()=>[Z,Z]))); // policy endpoint, law endpoint, drop endpoint, [Bayes,M6]
 const cov=Array.from({length:2},()=>Array.from({length:2},()=>Array.from({length:2},()=>[Z,Z])));
 const mass=[[Z,Z],[Z,Z]],switchMass=[Z,Z],switchVariation=[Z,Z],localBounds=[[Z,Z],[Z,Z]],conditionalBounds=[[Z,Z],[Z,Z]],A=[[],[]],B=[[],[]];
 const coef=()=>seq(2).map(()=>seq(2).map(()=>seq(N+1).map(()=>[Z,Z]))),CR=coef(),CC=coef(),CM=seq(2).map(()=>seq(N+1).map(()=>Z));
 const uniform=seq(N+1).map(k=>comb(N,k));
 for(let i=0;i<S;i++){
  const ix=jointState(shape,i),p=P.map(row=>row.map((a,x)=>mul(x?prior:sub(O,prior),prod(ix.map((v,g)=>a[g][v]))))),r=p.map(v=>seq(3).map(a=>sum(v.map((w,x)=>mul(w,cost[x][a]))))),actions=r.map(v=>v.reduce((best,w,a)=>cmp(w,v[best])<0?a:best,0)),m6=M.map(t=>select(c,...point(c,t,ix)));
  A[0].push(actions[0]);A[1].push(actions[1]);B[0].push(m6[0]);B[1].push(m6[1]);
  const delivered=ix.map((v,g)=>G[g].pairs[v][0]),k=N-delivered.reduce((s,n)=>s+n,0),wConditional=rat(delivered.reduce((s,m,g)=>s*comb(G[g].n,m),1n),uniform[k]);
  for(let l=0;l<2;l++){const z=mul(wConditional,sum(p[l]));CM[l][k]=add(CM[l][k],z);for(let a=0;a<2;a++)for(let j=0;j<2;j++){const act=j?m6[a]:actions[a];CR[a][l][k][j]=add(CR[a][l][k][j],mul(wConditional,r[l][act]));if(act!==2)CC[a][l][k][j]=add(CC[a][l][k][j],z);}}
  const weights=mask.map(row=>prod(ix.map((v,g)=>row[g][v]))),wd=sub(weights[1],weights[0]),absolute=rat(abs(wd[0]),wd[1]);
  for(let j=0;j<2;j++)if((j?m6:actions)[0]!== (j?m6:actions)[1])switchVariation[j]=add(switchVariation[j],div(mul(absolute,add(sum(p[0]),sum(p[1]))),rat(2n)));
  for(let j=0;j<2;j++){
   const [a,b]=j?m6:actions;
   if(a===b)continue;
   const absRat=v=>rat(abs(v[0]),v[1]);
   const classwise=sum([0,1].flatMap(l=>[0,1].map(x=>mul(p[l][x],absRat(sub(cost[x][b],cost[x][a]))))));
   const conditional=sum([0,1].map(l=>absRat(sub(r[l][b],r[l][a]))));
   localBounds[j][0]=add(localBounds[j][0],div(mul(absolute,classwise),rat(2n)));
   conditionalBounds[j][0]=add(conditionalBounds[j][0],div(mul(absolute,conditional),rat(2n)));
   if((a!==2)!==(b!==2)){
    const term=div(mul(absolute,add(sum(p[0]),sum(p[1]))),rat(2n));
    localBounds[j][1]=add(localBounds[j][1],term);conditionalBounds[j][1]=add(conditionalBounds[j][1],term);
   }
  }
  for(let d=0;d<2;d++){
   const w=weights[d];
   for(let l=0;l<2;l++){
    const z=mul(w,sum(p[l]));mass[l][d]=add(mass[l][d],z);
    for(let a=0;a<2;a++)for(let j=0;j<2;j++){
     const act=j?m6[a]:actions[a];risk[a][l][d][j]=add(risk[a][l][d][j],mul(w,r[l][act]));
     if(act!==2)cov[a][l][d][j]=add(cov[a][l][d][j],z);
    }
    if(l===1){if(actions[0]!==actions[1])switchMass[0]=add(switchMass[0],div(z,rat(2n)));if(m6[0]!==m6[1])switchMass[1]=add(switchMass[1],div(z,rat(2n)));}
   }
  }
 }
 if(CM.flat().some(v=>cmp(v,O)!==0)||mass.flat().some(v=>cmp(v,O)!==0))throw Error("Нарушена точная нормировка");
 const summary=[],trace=[],exact=[],regions=[],coefficients=[];
 for(let j=0;j<2;j++){
  const name=j?"M6":"Байес";
  for(const [metric,T] of [["loss",risk],["coverage",cov]]){
   const f=(a,l)=>sub(T[a][l][1][j],T[a][l][0][j]),total=sub(f(1,1),f(0,0)),structural=sub(f(0,1),f(0,0)),switching=sub(f(1,1),f(0,1)),reverseStructural=sub(f(1,1),f(1,0)),reverseSwitch=sub(f(1,0),f(0,0));
   if(cmp(total,add(structural,switching))||cmp(total,add(reverseStructural,reverseSwitch)))throw Error("Нарушена декомпозиция");
   const symmetric=div(add(structural,reverseStructural),rat(2n)),policy=div(add(switching,reverseSwitch),rat(2n));
   const amplitude=metric==="loss"?cost.flat().reduce((a,b)=>cmp(a,b)>0?a:b):O;
   const switchBound=mul(amplitude,switchVariation[j]),absolutePolicy=rat(abs(policy[0]),policy[1]),absoluteStructural=rat(abs(symmetric[0]),symmetric[1]);
   if(cmp(absolutePolicy,switchBound)>0)throw Error("Нарушена верхняя граница эффекта переключения");
   const localBound=localBounds[j][metric==="loss"?0:1],conditionalBound=conditionalBounds[j][metric==="loss"?0:1];
   if(cmp(absolutePolicy,conditionalBound)>0||cmp(conditionalBound,localBound)>0||cmp(localBound,switchBound)>0)throw Error("Нарушена вложенность границ смены политики");
   const signStable=cmp(absoluteStructural,switchBound)>0,signStableLocal=cmp(absoluteStructural,localBound)>0,signStableConditional=cmp(absoluteStructural,conditionalBound)>0;
   const C=metric==="loss"?CR:CC,D=seq(N+1).map(k=>sub(C[1][1][k][j],C[0][0][k][j])),F=seq(N+1).map(k=>div(add(sub(C[0][1][k][j],C[0][0][k][j]),sub(C[1][1][k][j],C[1][0][k][j])),rat(2n))),P=D.map((v,k)=>sub(v,F[k]));
   const derivative=a=>a.slice(1).map((v,k)=>mul(rat(BigInt(N)),sub(v,a[k])));
   // Independent sufficient sign test for either fixed endpoint policy.
   const fixed0=seq(N+1).map(k=>sub(C[0][1][k][j],C[0][0][k][j])),fixed1=seq(N+1).map(k=>sub(C[1][1][k][j],C[1][0][k][j]));
   const B0=derivative(fixed0),B1=derivative(fixed1),lo=decimal(drop[0]),hi=decimal(drop[1]);
   const derivativeSets={total:derivative(D),structural:derivative(F),switching:derivative(P),fixed0:B0,fixed1:B1};
   for(const [component,control] of Object.entries(derivativeSets)){
    coefficients.push({policy:name,metric,component,control:control.map(report)});
    regions.push(...exactBernsteinRegions(control,lo,hi,c.exactDepth).map(v=>({rep,policy:name,metric,component,...v})));
   }
   const evalAt=(a,t)=>split(a,t)[0].at(-1),contrastOf=a=>sub(evalAt(a,hi),evalAt(a,lo));
   if(cmp(contrastOf(D),total)||cmp(contrastOf(F),symmetric)||cmp(contrastOf(P),policy))throw Error("Контраст и полином не совпадают");
   const row={rep,policy:name,metric,contrast:number(total),structural:number(symmetric),switching:number(policy),sign:report(total).sign,structuralSign:report(symmetric).sign,switchSign:report(policy).sign,switchMass:number(switchMass[j]),forwardStructural:number(structural),reverseStructural:number(reverseStructural),switchBound:number(switchBound),localBound:number(localBound),conditionalBound:number(conditionalBound),signStable,signStableLocal,signStableConditional};
   summary.push(row);exact.push({...row,total:report(total),structuralExact:report(symmetric),switchExact:report(policy),switchBoundExact:report(switchBound),localBoundExact:report(localBound),conditionalBoundExact:report(conditionalBound)});
   for(let a=0;a<2;a++)for(let l=0;l<2;l++)for(let d=0;d<2;d++)trace.push({rep,policy:name,metric,policyRho:rho[a],rho:rho[l],drop:drop[d],value:number(T[a][l][d][j]),exact:report(T[a][l][d][j])});
  }
 }
 return {summary,trace,exact,regions,coefficients,counts,seed,calibrationDesign:providedCounts?"provided_nested":"standard",actions:{oracle:A,m6:B},size:S,N,appliedModel:c,warning:"Точный рациональный знак для десятичных параметров, общий шок с неотрицательной ρ, независимые группы, MCAR. Политика M6 формируется Float64 и затем фиксируется как дискретный массив действий; точность знака относится к оценке этой политики, не к её калибровке. Симметричная декомпозиция усредняет два порядка замены. Точная классификация производной по δ для фиксированной пары ρ; нулевые и неразрешённые области сохраняются. Не является классификацией смешанной производной по всем ρ внутри прямоугольника."};
}

// Shared exact arithmetic for E2.43 tensor certificates.
export const rationalOps={add,sub,mul,div,cmp,Z,O,sum,prod,seq,pow,comb,bin,split,restrict,report};

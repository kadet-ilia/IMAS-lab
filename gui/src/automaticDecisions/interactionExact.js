// E2.43: exact rational finite contrasts and policy-switch decomposition.
// No float tolerance determines the sign. Decimal inputs are canonical strings.
import {validateExt,spaceSize,groupGeometry,seedFor,calibration,tables,point,select} from "./extendedModel.js";
import {lawAt} from "./interactionStudy.js";
import {jointState} from "./jointCalibration.js";
export const EXACT_INTERACTION_DEFAULTS={};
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
function report(a){return {value:number(a),numerator:String(a[0]),denominator:String(a[1]),sign:a[0]>0n?"positive":a[0]<0n?"negative":"zero"};}
export function validateExactInteraction(raw){const c=validateExt({...raw,stress:"none",eta:0,family:"l1"});if(c.groups.length>4||c.groups.some(n=>n>4)||spaceSize(c)>10000||!Number.isFinite(c.rhoFrom)||!Number.isFinite(c.rhoTo)||c.rhoFrom<0||c.rhoTo>1||c.rhoFrom>=c.rhoTo||!Number.isFinite(c.dropFrom)||!Number.isFinite(c.dropTo)||c.dropFrom<0||c.dropTo>1||c.dropFrom>=c.dropTo)throw Error("Точные контрасты: 1–4 группы по 1–4 агента, до 10000 состояний, 0≤ρ₀<ρ₁≤1, 0≤δ₀<δ₁≤1");return c;}
export function exactInteractionStudy(raw,rep=0){
 const c=validateExactInteraction(raw),G=c.groups.map(groupGeometry),shape=G.map(g=>g.pairs.length),S=spaceSize(c),N=c.groups.reduce((s,n)=>s+n,0),u=c.u.map(row=>row.map(decimal)),prior=decimal(c.prior),cost=[[Z,decimal(c.f),decimal(c.c)],[decimal(c.b),decimal(c.d),decimal(c.c)]];
 const rho=[c.rhoFrom,c.rhoTo],drop=[c.dropFrom,c.dropTo],seed=seedFor(c.seed,430001+rep);
 const counts=rho.map(r=>calibration(c,lawAt(c,r,"shock"),seed)),M=counts.map(v=>tables(c,v)),Q=rho.map(r=>u.map(row=>row.map((p,g)=>law(c.groups[g],p,decimal(r)))));
 const P=Q.map(q=>q.map(row=>row.map((a,g)=>G[g].pairs.map(([m,k])=>sum(a.map((v,j)=>mul(v,rat(comb(j,k)*comb(G[g].n-j,m-k),comb(G[g].n,m)))))))));
 const mask=drop.map(d=>G.map(g=>g.pairs.map(([m])=>bin(g.n,m,sub(O,decimal(d))))));
 // Endpoint policy independent of delta because common MCAR factor cancels.
 // Bayes ties are resolved by smallest action ID; zero mass does not affect risk.
 const risk=Array.from({length:2},()=>Array.from({length:2},()=>Array.from({length:2},()=>[Z,Z]))); // policy endpoint, law endpoint, drop endpoint, [Bayes,M6]
 const cov=Array.from({length:2},()=>Array.from({length:2},()=>Array.from({length:2},()=>[Z,Z])));
 const mass=[[Z,Z],[Z,Z]],switchMass=[Z,Z],A=[[],[]],B=[[],[]];
 for(let i=0;i<S;i++){
  const ix=jointState(shape,i),p=P.map(row=>row.map((a,x)=>mul(x?prior:sub(O,prior),prod(ix.map((v,g)=>a[g][v]))))),r=p.map(v=>seq(3).map(a=>sum(v.map((w,x)=>mul(w,cost[x][a]))))),actions=r.map(v=>v.reduce((best,w,a)=>cmp(w,v[best])<0?a:best,0)),m6=M.map(t=>select(c,...point(c,t,ix)));
  A[0].push(actions[0]);A[1].push(actions[1]);B[0].push(m6[0]);B[1].push(m6[1]);
  for(let d=0;d<2;d++){
   const w=prod(ix.map((v,g)=>mask[d][g][v]));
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
 if(mass.flat().some(v=>cmp(v,O)!==0))throw Error("Нарушена точная нормировка");
 const summary=[],trace=[],exact=[];
 for(let j=0;j<2;j++){
  const name=j?"M6":"Байес";
  for(const [metric,T] of [["loss",risk],["coverage",cov]]){
   const f=(a,l)=>sub(T[a][l][1][j],T[a][l][0][j]),total=sub(f(1,1),f(0,0)),structural=sub(f(0,1),f(0,0)),switching=sub(f(1,1),f(0,1)),reverseStructural=sub(f(1,1),f(1,0)),reverseSwitch=sub(f(1,0),f(0,0));
   if(cmp(total,add(structural,switching))||cmp(total,add(reverseStructural,reverseSwitch)))throw Error("Нарушена декомпозиция");
   const symmetric=div(add(structural,reverseStructural),rat(2n)),policy=div(add(switching,reverseSwitch),rat(2n));
   const row={rep,policy:name,metric,contrast:number(total),structural:number(symmetric),switching:number(policy),sign:report(total).sign,structuralSign:report(symmetric).sign,switchSign:report(policy).sign,switchMass:number(switchMass[j]),forwardStructural:number(structural),reverseStructural:number(reverseStructural)};
   summary.push(row);exact.push({...row,total:report(total),structuralExact:report(symmetric),switchExact:report(policy)});
   for(let a=0;a<2;a++)for(let l=0;l<2;l++)for(let d=0;d<2;d++)trace.push({rep,policy:name,metric,policyRho:rho[a],rho:rho[l],drop:drop[d],value:number(T[a][l][d][j]),exact:report(T[a][l][d][j])});
  }
 }
 return {summary,trace,exact,counts,seed,actions:{oracle:A,m6:B},size:S,N,appliedModel:c,warning:"Точный рациональный знак для десятичных параметров, общий шок с неотрицательной ρ, независимые группы, MCAR. Политика M6 формируется Float64 и затем фиксируется как дискретный массив действий; точность знака относится к оценке этой политики, не к её калибровке. Симметричная декомпозиция усредняет два порядка замены. Это конечные прямоугольники, не сертификат знака производной во всех внутренних точках."};
}

// E2.43: arbitrary joint observed-law corners, exact bilinear interpolation.
// Parameters are interpolation coordinates, NOT necessarily rho and drop.
import {validateExt,spaceSize} from "./extendedModel.js";
import {jointSafeLaws,JC_DEFAULTS} from "./jointSafeCertificate.js";
import {rat,decimal,rationalOps as R} from "./interactionExact.js";
const {add,sub,mul,div,cmp,Z,O,sum,seq,report}=R;
const half=rat(1n,2n),mid=(a,b)=>mul(add(a,b),half);
const minimum=a=>a.reduce((x,y)=>cmp(x,y)<=0?x:y),maximum=a=>a.reduce((x,y)=>cmp(x,y)>=0?x:y);
const dot=(a,b)=>sum(a.map((x,i)=>mul(x,b[i])));
const sign=a=>report(a).sign;
export const JI_DEFAULTS={jiDepth:7,jiCorners:""};
function parse(raw,K){
 if(raw===""||raw===null)return null;
 let a=raw;
 if(typeof raw==="string"){try{a=JSON.parse(raw);}catch{throw Error("E2.43: некорректный JSON четырёх законов");}}
 if(!Array.isArray(a)||a.length!==4||a.some(row=>!Array.isArray(row)||row.length!==2||row.some(v=>!Array.isArray(v)||v.length!==K||v.some(x=>!Number.isSafeInteger(x)||x<0||x>1000000000)||v.every(x=>x===0))))throw Error("E2.43: четыре угла 00,01,10,11, по два массива целочисленных весов полного совместного наблюдения");
 return a;
}
export function validateJointInteraction(raw){
 const c=validateExt({...JI_DEFAULTS,...raw,stress:"none",eta:0,family:"l1"}),K=spaceSize(c);
 if(K>512||!Number.isInteger(c.jiDepth)||c.jiDepth<0||c.jiDepth>10||K*2**c.jiDepth>300000)throw Error("E2.43: до 512 клеток, глубина 0–10, бюджет 300000 клеток анализа");
 parse(c.jiCorners,K);return c;
}
export function jointCornerWeights(c){
 const a=parse(c.jiCorners,spaceSize(c));
 if(a)return a;
 return seq(4).map(j=>jointSafeLaws({...JC_DEFAULTS,...c,jcHidden:j>>1?.65:0,jcMask:j&1?.55:0}).source.map(v=>v.map(p=>Math.round(p*1e8))));
}
const bary=(t,s)=>[mul(sub(O,t),sub(O,s)),mul(sub(O,t),s),mul(t,sub(O,s)),mul(t,s)];
const at=(q,t,s)=>dot(q,bary(t,s));
const delta=q=>sub(sub(q[3],q[2]),sub(q[1],q[0]));
const boxCorners=([l,h,d,e])=>[[l,d],[l,e],[h,d],[h,e]];
function argmin(a){return a.reduce((i,v,j)=>cmp(v,a[i])<0?j:i,0);}
function fixedAction(p,r){
 // Require strict preference over other automatic action on every corner
 // with positive mass, and weak risk <= escalation. Zero-mass corners
 // impose no posterior restriction.
 const positive=seq(4).filter(j=>cmp(p[j],Z)>0);
 if(!positive.length)return 2;
 for(const a of [0,1])if(positive.every(j=>cmp(r[a][j],r[1-a][j])<0&&cmp(r[a][j],r[2][j])<=0))return a;
 return 2;
}
function stableAction(r,box){
 const Q=boxCorners(box);
 for(const a of [0,1,2]){
  let ok=true;
  for(const b of [0,1,2])if(a!==b){
   const z=Q.map(([t,s])=>at(r[b].map((v,j)=>sub(v,r[a][j])),t,s));
   if(cmp(minimum(z),Z)<0||(b<a&&cmp(maximum(z),Z)===0)){ok=false;break;}
  }
  if(ok)return a;
 }
 return null;
}
export function jointInteractionStudy(raw){
 const c=validateJointInteraction(raw),weights=jointCornerWeights(c),K=spaceSize(c),pi=decimal(c.prior),cost=[[Z,decimal(c.f),decimal(c.c)],[decimal(c.b),decimal(c.d),decimal(c.c)]];
 const P=weights.map(w=>w.map((a,x)=>{const total=a.reduce((s,v)=>s+BigInt(v),0n),px=x?pi:sub(O,pi);return a.map(v=>mul(px,rat(BigInt(v),total)));}));
 const cells=seq(K).map(i=>{
  const mass=P.map(p=>add(p[0][i],p[1][i])),risk=seq(3).map(a=>P.map(p=>add(mul(p[0][i],cost[0][a]),mul(p[1][i],cost[1][a]))));
  return {mass,risk,fixed:fixedAction(mass,risk)};
 });
 const names=["loss","coverage"],metrics=(A,j)=>[sum(cells.map((z,i)=>z.risk[A[i]][j])),sum(cells.map((z,i)=>A[i]===2?Z:z.mass[j]))];
 const fixed=cells.map(z=>z.fixed),F=seq(4).map(j=>metrics(fixed,j)),B=seq(4).map(j=>metrics(cells.map(z=>argmin(z.risk.map(v=>v[j]))),j));
 const regions=[],areas=names.map(()=>({positive:Z,negative:Z,zero:Z,unresolved:Z}));
 function visit(box,depth,known){
  const A=known.map((a,i)=>a===null?stableAction(cells[i].risk,box):a),n=A.filter(a=>a===null).length;
  if(n&&depth<c.jiDepth){
   const axis=depth%2,cut=mid(box[2*axis],box[2*axis+1]),left=box.slice(),right=box.slice();left[2*axis+1]=cut;right[2*axis]=cut;
   visit(left,depth+1,A);visit(right,depth+1,A);return;
  }
  const weight=mul(sub(box[1],box[0]),sub(box[3],box[2]));
  const der=n?null:[sum(cells.map((z,i)=>delta(z.risk[A[i]]))),sum(cells.map((z,i)=>A[i]===2?Z:delta(z.mass)))];
  names.forEach((_,j)=>{const s=der?sign(der[j]):"unresolved";areas[j][s]=add(areas[j][s],weight);});
  regions.push({box:box.map(report),weight:report(weight),depth,ambiguous:n,actions:n?null:A,derivative:der?.map(report)??null});
 }
 visit([Z,O,Z,O],0,seq(K).map(()=>null));
 if(areas.some(v=>cmp(sum(Object.values(v)),O)))throw Error("E2.43: нарушено точное покрытие");
 const summary=[...names.map((metric,j)=>({policy:"Байес: совместный закон",metric,contrast:report(delta(B.map(v=>v[j]))).value,sign:sign(delta(B.map(v=>v[j]))),...Object.fromEntries(Object.entries(areas[j]).map(([k,v])=>[k,report(v).value]))})),...names.map((metric,j)=>{const d=delta(F.map(v=>v[j]));return {policy:"Фиксированный робастный допуск",metric,contrast:report(d).value,sign:sign(d),positive:+(cmp(d,Z)>0),negative:+(cmp(d,Z)<0),zero:+(cmp(d,Z)===0),unresolved:0};})];
 return {appliedModel:c,weights,K,summary,fixed,regions,areas:areas.map(a=>Object.fromEntries(Object.entries(a).map(([k,v])=>[k,report(v)]))),corners:{bayes:B.map(v=>v.map(report)),fixed:F.map(v=>v.map(report))},warning:"Произвольные полные совместные законы в четырёх углах; билинейная выпуклая интерполяция. Координаты не являются корреляцией и пропусками без отдельного физического обоснования. Точный рациональный знак смешанной производной только внутри открытых ячеек с постоянной байесовской политикой. Фиксированный робастный допуск проверяется по углам всей поверхности; не является M6 с эмпирической калибровкой. Неразрешённые области сохраняются."};
}

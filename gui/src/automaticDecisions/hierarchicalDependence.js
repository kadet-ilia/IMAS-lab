/* E2.39. Audited regimes, residual dependence and localized conditional shift.
 The auxiliary regime is observed in calibration, not at decision time.
 All compared methods receive the same complete class-conditional audit. */
import {validateExt,spaceSize,groupGeometry,mixLaw,transform,seedFor,select,loss,tables,point} from "./extendedModel.js";
import {random,multinomial,extrem} from "./kernel.js";
import {jointState,jointCalibration,jointLikelihood} from "./jointCalibration.js";
import {posteriorRange} from "./priorShift.js";
export const HIER_DEFAULTS={hierWeight0:.25,hierWeight1:.75,hierSeparation:.45,hierResidual:.02,hierResidualBound:.02,hierShift:.03,hierShiftBound:.03};
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),clip=v=>Math.max(0,Math.min(1,v)),seq=n=>Array.from({length:n},(_,i)=>i),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),tv=(a,b)=>sum(a.map((v,i)=>Math.abs(v-b[i])))/2;
const real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
export function validateHierarchy(raw){
 const c=validateExt({...HIER_DEFAULTS,...raw,stress:"none",eta:0,family:"l1"}),K=prod(c.groups.map(n=>n+1)),S=spaceSize(c);
 if(!Object.keys(HIER_DEFAULTS).every(k=>real(c[k],0,1))||K>4096||S*K>3000000||c.m<100)throw Error("Иерархия: M≥100, до 4096 полных состояний и 3 млн произведений");
 return c;
}
export function radiusTV(K,N,a){
 if(!Number.isInteger(K)||K<2||!Number.isInteger(N)||N<0||!real(a,1e-15,1-1e-15))throw Error("Некорректная TV-калибровка");
 return N?Math.min(1,Math.sqrt((K*Math.LN2+Math.log(1/a))/(2*N))):1;
}
const normalize=a=>{const n=sum(a);return n?a.map(v=>v/n):a.map(()=>1/a.length);};
const cdf=a=>{let s=0;return a.map(v=>clip(s+=v));};
function correlated(q,states,eta){
 const F=q.map(cdf);
 return states.map(js=>(1-eta)*prod(js.map((j,g)=>q[g][j]))+eta*Math.max(0,Math.min(...js.map((j,g)=>F[g][j]))-Math.max(...js.map((j,g)=>j?F[g][j-1]:0))));
}
function mixture(w,q){return q[0].map((v,i)=>w[0]*v+w[1]*q[1][i]);}
function check(a){if(a.some(v=>!Number.isFinite(v)||v<0)||Math.abs(sum(a)-1)>1e-8)throw Error("Нарушена нормировка");}
export function fitHierarchy(shape,counts,alpha){
 const K=prod(shape),states=seq(K).map(i=>jointState(shape,i)),B=shape.length,a=alpha/(2*(1+2*B));
 if(counts.length!==2||counts.some(r=>r.length!==2||r.some(q=>q.length!==K||q.some(v=>!Number.isSafeInteger(v)||v<0))||sum(r.map(sum))<1))throw Error("Некорректные полные частоты с режимами");
 return counts.map(row=>{
  const n=row.map(sum),N=sum(n),weights=n.map(v=>v/N),weightRadius=radiusTV(2,N,a);
  const laws=row.map(r=>{const hist=shape.map(k=>Array(k).fill(0));for(let i=0;i<K;i++)states[i].forEach((j,g)=>hist[g][j]+=r[i]);return hist.map(normalize);});
  const radii=n.map(Nz=>shape.map(k=>radiusTV(k,Nz,a)));
  return {n,N,weights,weightRadius,laws,radii,alphaPerRow:a};
 });
}
export function boundedExpectation(h,q,r){
 const a=Math.min(...h),b=Math.max(...h);
 if(a===b)return [a,b];
 return [Math.max(a,-extrem(h.map(v=>-v),q,2*r)-1e-13*(b-a)),Math.min(b,extrem(h,q,2*r)+1e-13*(b-a))];
}
// Residual TV is defined around product of actual marginals within each regime.
// Local shift changes only g=0 in class 1; the residual allowance is valid
// for the target regime law as an externally supplied assumption.
export function hierarchyLikelihood(H,L,residual,localShift=0){
 const small=prod(H.map(h=>Math.min(...h))),big=prod(H.map(h=>Math.max(...h))),osc=big-small;
 if(!osc)return [small,big];
 const bounds=L.laws.map((row,z)=>{
  const t=row.map((q,g)=>boundedExpectation(H[g],q,Math.min(1,L.radii[z][g]+(g===0?localShift:0))));
  return [Math.max(small,prod(t.map(a=>a[0]))-residual*osc),Math.min(big,prod(t.map(a=>a[1]))+residual*osc)];
 });
 return [Math.max(small,boundedExpectation(bounds.map(a=>a[0]),L.weights,L.weightRadius)[0]),Math.min(big,boundedExpectation(bounds.map(a=>a[1]),L.weights,L.weightRadius)[1])];
}
export function hierarchicalStudy(raw,rep=0){
 const c=validateHierarchy(raw),shape=c.groups.map(n=>n+1),K=prod(shape),S=spaceSize(c),G=c.groups.map(groupGeometry),T=transform(c,G),states=seq(K).map(i=>jointState(shape,i)),obsShape=G.map(g=>g.pairs.length);
 const weights=[[1-c.hierWeight0,c.hierWeight0],[1-c.hierWeight1,c.hierWeight1]];
 // Observed regime affects individual conditional count laws, without changing
 // the class-conditioned mixture weights during the source-to-target shift.
 const q=c.u.map((row,x)=>[0,1].map(z=>row.map((u,g)=>mixLaw(c.groups[g],(1-c.hierSeparation)*u+c.hierSeparation*z,c.rho[g]*c.rhoScale))));
 const qt=q.map(row=>row.map(a=>a.map(v=>v.slice())));
 for(let z=0;z<2;z++)qt[1][z][0]=q[1][z][0].map((v,j)=>(1-c.hierShift)*v+c.hierShift*q[0][z][0][j]);
 const src=q.map(row=>row.map(a=>correlated(a,states,c.hierResidual))),dst=qt.map(row=>row.map(a=>correlated(a,states,c.hierResidual)));
 for(const a of [...src.flat(),...dst.flat()])check(a);
 const source=src.map((r,x)=>mixture(weights[x],r)),target=dst.map((r,x)=>mixture(weights[x],r));
 const seed=seedFor(c.seed,390001+rep),r=random(seed),counts=src.map((row,x)=>{
  const h=multinomial(c.m,row.flatMap((p,z)=>p.map(v=>weights[x][z]*v)),r);return [h.slice(0,K),h.slice(K)];
 });
 const totals=counts.map(row=>row[0].map((v,i)=>v+row[1][i])),L=fitHierarchy(shape,counts,c.alpha/2),J=jointCalibration(shape,totals,c.alpha/2);
 // The global baseline is the complete-joint TV region from the same audit.
 // Transfer source to target using a valid coupling bound:
 // With nonzero shift allowance, triangle inequality around the source and
 // target product mixtures gives localShift + 2*residual. If the declared
 // shift is zero the model additionally presumes full joint stationarity.
 const shiftTransfer=c.hierShiftBound===0?0:Math.min(1,c.hierShiftBound+2*c.hierResidualBound);
 const flat=J.map(a=>a.marginals),flatCounts=totals.map(row=>{const out=shape.map(n=>Array(n).fill(0));row.forEach((v,i)=>states[i].forEach((j,g)=>out[g][j]+=v));return out;}),flatBounds=tables({...c,alpha:c.alpha/2},flatCounts);
 const trueResidual=dst.map((row,x)=>row.map((a,z)=>tv(a,states.map(js=>prod(js.map((j,g)=>qt[x][z][g][j]))))));
 const trueShift=qt[1].map((a,z)=>tv(a[0],q[1][z][0]));
 const trueTransfer=tv(source[1],target[1]);
 const scope=c.hierShift<=c.hierShiftBound+1e-12&&c.hierResidual<=c.hierResidualBound+1e-12;
 // A zero declared shift requires identical source and target by assumption.
 // Hierarchical validity is conditional on externally justified residual/shift bounds.
 const policies=["Точечная независимость","M6: независимые группы","Совместный закон + TV","Иерархическая модель","Пересечение иерархии и TV","Байес: известный закон"];
 const rows=policies.map(policy=>({policy,rep,coverage:0,loss:0,fn:0,fp:0,posteriorMass:0,width:0,violation:0,unsafePreference:0}));
 let mass=0,intersectionsEmpty=0,maxNestingError=0;const probes=[],probeIndices=new Set([0,Math.floor(S/3),Math.floor(2*S/3),S-1]);
 const diagnostics={narrowerHierarchyMass:0,narrowerIntersectionMass:0};
 for(let i=0;i<S;i++){
  const ix=jointState(obsShape,i),H=G.map((g,k)=>g.H[ix[k]]),h=states.map(js=>prod(js.map((j,g)=>H[g][j]))),loH=Math.min(...h),hiH=Math.max(...h),osc=hiH-loH;
  const mask=prod(ix.map((v,g)=>{const j=H[g].findIndex(x=>x>0);return j<0?0:T[g][v][j]/H[g][j];}));
  const p=target.map(a=>dot(h,a)),z0=(1-c.prior)*p[0],z1=c.prior*p[1],z=z0+z1,w=mask*z;
  if(!w)continue;
  mass+=w;const exact=z1/z;
  const f=flat.map(row=>prod(row.map((q,g)=>dot(q,H[g]))));
  const A=J.map((j,x)=>jointLikelihood(h,{...j,radius:Math.min(1,j.radius+(x?shiftTransfer:0))}));
  const B=L.map((v,x)=>hierarchyLikelihood(H,v,c.hierResidualBound,x?c.hierShiftBound:0));
  const I=A.map((a,x)=>{const l=Math.max(a[0],B[x][0]),u=Math.min(a[1],B[x][1]);if(l>u){intersectionsEmpty++;return [loH,hiH];}return [l,u];});
  const post=b=>posteriorRange([c.prior,c.prior],b.map(a=>a[0]),b.map(a=>a[1]));
  const intervals=[post(f.map(v=>[v,v])),point(c,flatBounds,ix),post(A),post(B),post(I),[exact,exact]];
  if(probeIndices.has(i))probes.push({i,H,h,p,A,B,I,posterior:intervals.slice(2,5)});
  if(intervals[3][1]-intervals[3][0]<intervals[2][1]-intervals[2][0]-1e-10)diagnostics.narrowerHierarchyMass+=w;
  if(intervals[4][1]-intervals[4][0]<intervals[2][1]-intervals[2][0]-1e-10)diagnostics.narrowerIntersectionMass+=w;
  if(I.every((a,x)=>a[0]>=A[x][0]&&a[1]<=A[x][1]))maxNestingError=Math.max(maxNestingError,intervals[4][1]-intervals[4][0]-(intervals[2][1]-intervals[2][0]));
  intervals.forEach(([l,u],j)=>{
   const risks=[c.b*exact,c.f+(c.d-c.f)*exact,c.c],a=j===5?risks.indexOf(Math.min(...risks)):select(c,l,u),m=rows[j],risk=(1-exact)*loss(c,a,0)+exact*loss(c,a,1);
   m.loss+=w*risk;m.width+=w*(u-l);if(exact>=l-1e-10&&exact<=u+1e-10)m.posteriorMass+=w;
   if(a!==2){m.coverage+=w;if(a===0)m.fn+=w*exact/c.prior;else m.fp+=w*(1-exact)/(1-c.prior);if(risk>c.c+1e-10)m.violation+=w;if(risk>Math.min(c.b*exact,c.f+(c.d-c.f)*exact)+1e-10)m.unsafePreference+=w;}
  });
 }
 if(Math.abs(mass-1)>1e-8)throw Error("Нарушена нормировка тестового закона");
 const summary=rows.map((v,i)=>({...v,certificateApplicable:i<2?"not_claimed":i===5?"oracle_control":scope?"conditional_on_joint_event":"not_claimed"}));
 const fitIncluded=L.every((v,x)=>tv(v.weights,weights[x])<=v.weightRadius+1e-12&&v.laws.every((r,z)=>r.every((a,g)=>tv(a,q[x][z][g])<=v.radii[z][g]+1e-12))),jointIncluded=J.every((v,x)=>tv(v.hat,source[x])<=v.radius+1e-12);
 if(scope&&fitIncluded&&jointIncluded&&(intersectionsEmpty||maxNestingError>1e-9||summary.slice(2,5).some(v=>v.posteriorMass<1-1e-8||v.violation>1e-8||v.unsafePreference>1e-8)||summary[4].coverage+1e-8<Math.max(summary[2].coverage,summary[3].coverage)))throw Error("Нарушена совместная гарантия на контрольном событии");
 return {summary,trace:L.flatMap((v,x)=>v.n.map((n,z)=>({rep,x,regime:z,N:n,weight:v.weights[z],weightRadius:v.weightRadius,maxGroupRadius:Math.max(...v.radii[z])}))),counts,fit:L,joint:J.map(v=>({radius:v.radius,N:v.N})),seed,scope,fitIncluded,jointIncluded,probes,actualResidual:trueResidual,actualShift:trueShift,actualTransfer:trueTransfer,shiftTransfer,intersectionsEmpty,maxNestingError,diagnostics,appliedModel:{...Object.fromEntries(Object.keys(HIER_DEFAULTS).map(k=>[k,c[k]])),groups:c.groups,u:c.u,rho:c.rho,rhoScale:c.rhoScale,prior:c.prior,drop:c.drop,m:c.m,alpha:c.alpha,b:c.b,f:c.f,d:c.d,c:c.c},warning:"Режим Z размечен только в полной калибровке. Два режима, неизменные веса, MCAR, известный prior; остаточная TV и локальный сдвиг заданы извне. Совместное доверительное событие 1−α. Непустые интервалы не подтверждают внешние предпосылки. Сравнение на одинаковом аудите. Независимая точечная модель и идеальный Байес — контрольные, без новой гарантии. M14 и динамическое выявление скрытых режимов здесь не реализованы."};
}

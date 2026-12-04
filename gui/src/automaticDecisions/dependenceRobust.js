// E2.21: TV residual dependence around the product of true marginal laws.
// Exact extrema on a joint TV outer ball for small problems; product envelope
// for large ones. Intersection of outer interval bounds is conservative.
import {validateExt,spaceSize,groupGeometry,lawsExt,calibration,tables,transform,marginal,select,loss,seedFor,draw,sampler} from "./extendedModel.js";
import {random,extrem} from "./kernel.js";
import {tv,marginThresholds,initRobust,accumulateRobust} from "./robustnessResults.js";
import {jointCalibration,jointIndex,jointLikelihood} from "./jointCalibration.js";
import {validateGraph,graphDependenceStudy} from "./graphDependence.js";
import {residualModel,residualLikelihood} from "./residualGlobal.js";
import {intersectionLaw,intersectionLikelihood,intersectionLPModel,intersectionLPLikelihood} from "./jointIntersection.js";
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),clip=v=>Math.min(1,Math.max(0,v)),seq=n=>Array.from({length:n},(_,i)=>i);
function index(shape,i){const a=shape.map(()=>0);for(let g=shape.length-1;g>=0;g--){a[g]=i%shape[g];i=Math.floor(i/shape[g]);}return a;}
function posterior(c,l,u){const a=(1-c.prior)*u[0],b=c.prior*u[1],d=(1-c.prior)*l[0],e=c.prior*l[1];if(a===0&&b===0)return [0,1];if(!a)return [1,1];if(!b)return [0,0];return [e/(e+a),b/(b+d)];}
export function dependenceTables(c,counts,bound){
 if(!Number.isFinite(bound)||bound<0||bound>1)throw Error("Граница TV должна быть в [0,1]");
 const T=tables({...c,family:"l1"},counts),B=c.groups.length,shape=c.groups.map(n=>n+1),K=prod(shape);
 const residual=B===1?0:bound,rad=T.radii.map(a=>Math.min(1,residual+1-prod(a.map(v=>1-v/2))));
 const exact=K<=5000&&K*spaceSize(c)<=3000000;
 const states=exact?seq(K).map(i=>index(shape,i)):null,center=exact?T.hat.map(row=>states.map(ix=>prod(ix.map((j,g)=>row[g][j])))):null;
 const min=T.G.map(g=>g.H.map(h=>Math.min(...h))),max=T.G.map(g=>g.H.map(h=>Math.max(...h)));
 return {T,residual,rad,states,center,min,max,algorithm:exact?"joint_tv_outer":"product_envelope"};
}
export function dependencePoint(c,D,ix){
 const {T,residual,rad,states,center,min,max}=D,small=prod(ix.map((i,g)=>min[g][i])),big=prod(ix.map((i,g)=>max[g][i])),osc=big-small;
 const h=states?states.map(js=>prod(js.map((j,g)=>T.G[g].H[ix[g]][j]))):null,lo=[],hi=[];
 for(let x=0;x<2;x++){
  let a=Math.max(small,prod(ix.map((i,g)=>T.low[x][g][i]))-residual*osc),b=Math.min(big,prod(ix.map((i,g)=>T.high[x][g][i]))+residual*osc);
  if(h){a=Math.max(a,-extrem(h.map(v=>-v),center[x],2*rad[x]));b=Math.min(b,extrem(h,center[x],2*rad[x]));}
  // Round outward to absorb small floating-point errors, but preserve exact
  // constants (including all missing and impossible observations).
  if(osc===0){a=small;b=big;}else{a=Math.max(small,a-1e-13*osc);b=Math.min(big,b+1e-13*osc);}
  if(a>b+1e-10)throw Error("Несогласованные внешние границы");
  lo.push(Math.min(a,b));hi.push(Math.max(a,b));
 }
 return posterior(c,lo,hi);
}
function coupling(q){
 const F=q.map(a=>{let s=0;return a.map(v=>clip(s+=v));}),cuts=[...new Set([0,1,...F.flat()])].sort((a,b)=>a-b);
 return cuts.slice(1).map((b,i)=>({w:b-cuts[i],j:F.map(f=>draw(f,(b+cuts[i])/2))})).filter(v=>v.w>0);
}
export function validateDependence(c){
 if(c.family!=="l1")throw Error("E2.21 использует только L1 калибровку");
 if(!Number.isFinite(c.depBound)||c.depBound<0||c.depBound>1||!Number.isInteger(c.depN)||c.depN<1000||c.depN>50000)throw Error("Некорректные параметры TV или Монте-Карло");
 // Limit repeated kernel evaluations and common-shock support size.
 if(!["fixed","joint","intersection","intersectionLP","graph","residualGlobal"].includes(c.depCalibration??"fixed"))throw Error("Некорректный режим TV");
 if(c.depCalibration==="graph")validateGraph(c);
 if(c.depCalibration==="residualGlobal"){const K=prod(c.groups.map(n=>n+1)),nodes=c.depGlobalNodes??7,tol=c.depLPTolerance;if(K>16||spaceSize(c)>300||K*spaceSize(c)*nodes>60000||!Number.isInteger(nodes)||nodes<1||nodes>31||!Number.isFinite(tol)||tol<1e-8||tol>.01)throw Error("Глобальная TV: до 16 латентных состояний, 300 наблюдений, 1–31 узел, бюджет 60000 произведений");}
 if(c.depCalibration==="intersectionLP"&&(prod(c.groups.map(n=>n+1))>32||prod(c.groups.map(n=>n+1))*spaceSize(c)>12000||!Number.isFinite(c.depLPTolerance)||c.depLPTolerance<1e-8||c.depLPTolerance>.01))throw Error("LP пересечения: до 32 латентных состояний, 12000 произведений, допуск 1e-8–0,01");
 if(c.depCalibration==="intersection"&&(prod(c.groups.map(n=>n+1))>128||prod(c.groups.map(n=>n+1))*spaceSize(c)>50000))throw Error("Пересечение TV: до 128 латентных состояний и 50000 произведений");
 if(["joint","intersection","intersectionLP"].includes(c.depCalibration)&&(prod(c.groups.map(n=>n+1))>5000||prod(c.groups.map(n=>n+1))*spaceSize(c)>3000000))throw Error("Совместная калибровка: уменьшите пространство состояний (до 3 млн произведений)");
 const work=Math.min(spaceSize(c),c.depN)*c.groups.reduce((s,n)=>s+n+1,0)*c.groups.length;
 if(work>150000000)throw Error("Слишком большой объём вычислений; уменьшите число групп или тестовую выборку");
 return c;
}
export function dependenceStudy(raw,unit){
 if(raw.depCalibration==="graph"){validateDependence(raw);return graphDependenceStudy(raw,unit,{dependenceTables,dependencePoint,select,loss});}
 const c=validateDependence(validateExt({...raw,stress:"none",eta:0,seed:seedFor(raw.seed,unit.rep)})),eta=unit.x,q=lawsExt(c).nominal,counts=calibration(c,q),base=dependenceTables(c,counts,0),rob=dependenceTables(c,counts,c.depBound),G=base.T.G,T=transform(c,G),f=marginal(T,q),cp=q.map(coupling),shape=G.map(g=>g.pairs.length),size=spaceSize(c);
 if(!Number.isFinite(eta)||eta<0||eta>1)throw Error("Некорректная интенсивность стресса");
 // Separate complete audits drawn at this eta. Not a guarantee under shift.
 const jointShape=c.groups.map(n=>n+1),K=prod(jointShape),jointSeed=seedFor(c.seed,301002);
 const global=c.depCalibration==="residualGlobal"?base.T.hat.map((a,x)=>residualModel(a,base.T.radii[x].map(v=>v/2),rob.residual)):null;
 let globalNodes=0,globalPivots=0,globalCalls=0,globalWithinTolerance=0,globalGap=0,globalWeightedGap=0;
 let joint=null,jointCounts=null,jointStates=null,intersection=null;let maxDualGap=0,weightedDualGap=0,lpCalls=0,lpWithinTolerance=0,lpPivots=0,lpStatuses={};let lpModels=null;
 if(["joint","intersection","intersectionLP"].includes(c.depCalibration)){
  const rng=random(jointSeed);jointCounts=q.map(row=>{
   const F=row.map(a=>{let z=0;return a.map(v=>clip(z+=v));}),hist=Array(K).fill(0);
   for(let i=0;i<c.m;i++){const shared=rng()<eta,u=shared?rng():0;const js=F.map(f=>draw(f,shared?u:rng()));hist[jointIndex(jointShape,js)]++;}
   return hist;
  });
  joint=jointCalibration(jointShape,jointCounts,c.alpha);
  if(["intersection","intersectionLP"].includes(c.depCalibration))intersection=intersectionLaw(jointShape,jointCounts,c.alpha);
  if(c.depCalibration==="intersectionLP")lpModels=intersection.map(intersectionLPModel);
  jointStates=seq(K).map(i=>index(jointShape,i));
 }
 const trueMass=(x,ix)=>{const a=prod(ix.map((i,g)=>f[x][g][i]));if(!eta)return a;return (1-eta)*a+eta*sum(cp[x].map(v=>v.w*prod(ix.map((i,g)=>T[g][i][v.j[g]]))));};
 // Exact integration for moderate support; independent test sample otherwise.
 // Selection of algorithm is deterministic and independent of observed outcomes.
 const actualTVClass=cp.map((row,x)=>eta*Math.max(0,1-sum(row.map(v=>Math.min(v.w,prod(v.j.map((j,g)=>q[x][g][j])))))));
 const actualTV=(1-c.prior)*actualTVClass[0]+c.prior*actualTVClass[1],actualTVMax=Math.max(...actualTVClass);
 const marginalIncluded=base.T.hat.every((row,x)=>row.every((p,g)=>2*tv(p,q[x][g])<=base.T.radii[x][g]));
 const couplingMass=cp.map(row=>new Map(row.map(v=>[jointIndex(jointShape,v.j),v.w]))),trueJoint=jointStates?q.map((row,x)=>jointStates.map((js,i)=>(1-eta)*prod(js.map((j,g)=>row[g][j]))+eta*(couplingMass[x].get(i)??0))):null;
 const jointIncluded=joint?joint.every((v,x)=>tv(v.hat,trueJoint[x])<=v.radius):null;
 const intersectionIncluded=intersection?intersection.every((v,x)=>tv(v.hat,trueJoint[x])<=v.radius&&v.marginals.every((p,g)=>tv(p,q[x][g])<=v.marginalRadii[g])):null;
 const Lmax=Math.max(c.b,c.f,c.d,c.c),thresholds=marginThresholds(Lmax),robustDiagnostics=Array.from({length:intersection?4:joint||global?3:2},()=>initRobust(Lmax));
 const exact=size<=300000&&size*c.groups.reduce((s,n)=>s+n+1,0)*c.groups.length<=150000000,metrics=Array(intersection?4:joint||global?3:2).fill(0).map(()=>({coverage:0,loss:0,miss:0,false:0,posteriorMass:0,width:0,violation:0,unsafePreference:0})),Ds=intersection?[base,rob,null,null]:joint||global?[base,rob,null]:[base,rob];
 for(const r of robustDiagnostics){r.transitionMatrix=Array.from({length:3},()=>[0,0,0]);r.transitionScope="R1_to_variant_same_current_observation";}
 let mass=0;const testSeed=seedFor(c.seed,301001);
 function add(ix,p0,p1,weight,x=null){
  const z=p0+p1;if(z<=0)return;const p=p1/z;mass+=weight;let baselineAction=null;
  Ds.forEach((D,i)=>{const bounds=D?dependencePoint(c,D,ix):global?(()=>{const h=global[0].states.map(js=>prod(js.map((j,g)=>G[g].H[ix[g]][j]))),v=global.map(L=>residualLikelihood(h,L,{maxNodes:c.depGlobalNodes??7,tolerance:c.depLPTolerance})),gap=Math.max(...v.map(a=>a.gap));globalGap=Math.max(globalGap,gap);globalWeightedGap+=weight*gap;for(const a of v){globalNodes+=a.nodes;globalPivots+=a.pivots;globalCalls++;globalWithinTolerance+=+a.withinTolerance;}const z=posterior(c,v.map(a=>a.bounds[0]),v.map(a=>a.bounds[1])),b=dependencePoint(c,rob,ix),lo=Math.max(z[0],b[0]),hi=Math.min(z[1],b[1]);return lo<=hi?[lo,hi]:b;})():(()=>{const h=jointStates.map(js=>prod(js.map((j,g)=>G[g].H[ix[g]][j]))),v=i===3?intersection.map((q,j)=>lpModels?intersectionLPLikelihood(h,q,lpModels[j],c.depLPTolerance):intersectionLikelihood(h,q)):joint.map(q=>({bounds:jointLikelihood(h,q),gap:0}));if(i===3){const gap=Math.max(...v.map(a=>a.gap));maxDualGap=Math.max(maxDualGap,gap);weightedDualGap+=weight*gap;if(lpModels)for(const r of v){lpCalls++;lpWithinTolerance+=+r.withinTolerance;lpPivots+=r.iterations;for(const st of r.status)lpStatuses[st]=(lpStatuses[st]??0)+1;}}return posterior(c,v.map(a=>a.bounds[0]),v.map(a=>a.bounds[1]));})(),[lo,hi]=bounds,a=select(c,lo,hi),m=metrics[i],l0=x===null?p0/z:+(x===0),l1=x===null?p1/z:+(x===1);
   if(i===0)baselineAction=a;robustDiagnostics[i].transitionMatrix[baselineAction][a]+=weight;
   accumulateRobust(robustDiagnostics[i],c,a,lo,hi,weight*(1-p),weight*p,thresholds);
   m.loss+=weight*(l0*loss(c,a,0)+l1*loss(c,a,1));m.width+=weight*(hi-lo);
   if(p>=lo-1e-10&&p<=hi+1e-10)m.posteriorMass+=weight;
   if(a!==2){m.coverage+=weight;if(a===0)m.miss+=weight*l1;else m.false+=weight*l0;
    const r=(1-p)*loss(c,a,0)+p*loss(c,a,1);
    if(r>c.c+1e-10)m.violation+=weight;
    if(r>Math.min(c.b*p,c.f+(c.d-c.f)*p)+1e-10)m.unsafePreference+=weight;
   }
  });
 }
 if(exact){for(let i=0;i<size;i++){const ix=index(shape,i),p0=(1-c.prior)*trueMass(0,ix),p1=c.prior*trueMass(1,ix);add(ix,p0,p1,p0+p1);}}
 else{const next=sampler({...c,stress:"cross",eta},q,random(testSeed));for(let i=0;i<c.depN;i++){const {ix,x}=next();add(ix,(1-c.prior)*trueMass(0,ix),c.prior*trueMass(1,ix),1/c.depN,x);}}
 if(Math.abs(mass-1)>1e-7)throw Error("Нарушена нормировка тестовой меры");
 // eta is an upper bound on TV of the mixture, not the exact residual TV.
 const inScope=c.groups.length===1||eta<=c.depBound+1e-12;
 const summary=metrics.map((v,i)=>{const valid=i>=2&&!global||c.groups.length===1||eta<=(i?c.depBound:0)+1e-12,h=exact?0:Math.sqrt(Math.log(2*metrics.length*7/c.alpha)/(2*c.depN)),L=Math.max(c.b,c.f,c.d,c.c);const inclusion=i===3?intersectionIncluded:i===2&&!global?jointIncluded:marginalIncluded&&actualTVMax<=(i?c.depBound:0)+1e-12;return {...robustDiagnostics[i],...v,syntheticMembership:inclusion,policyMode:i>=2&&!global?"recalibrated":"fixed",policy:i===3?(lpModels?"M6: LP пересечения TV":"M6: пересечение TV"):i===2?(global?"M6: глобальная остаточная TV":"M6: совместная калибровка"):i?"M6 + TV зависимости":"M6 независимость",x:eta,rep:unit.rep,depBound:i>=2&&!global?Math.max(...(i===3?intersection:joint).map(q=>q.residualUpper)):i?rob.residual:0,assumptionsValid:valid,algorithm:i===3?(lpModels?"joint_marginal_lp":"joint_marginal_dual"):i===2?(global?"nonlinear_residual_outer":"audited_joint_tv"):Ds[i].algorithm,evaluation:exact?"exact":"mc",N:exact?null:c.depN,coverageLow:clip(v.coverage-h),coverageHigh:clip(v.coverage+h),lossLow:Math.max(0,v.loss-L*h),lossHigh:Math.min(L,v.loss+L*h)};});
 return {unit,summary,counts,testSeed,jointCounts,jointSeed,joint,intersection:intersection?.map(({states,...q})=>q)??null,scope:{inScope,assumedTV:rob.residual,actualTVUpper:c.groups.length===1?0:eta,actualTV,actualTV0:actualTVClass[0],actualTV1:actualTVClass[1],actualTVMax,marginalIncluded,jointIncluded,intersectionIncluded,actualTVSpace:"joint_class_latent_counts",outerRadii:rob.rad,latentSize:K,observationSize:size,...(joint?{jointN:c.m,empiricalTV0:joint[0].empiricalTV,empiricalTV1:joint[1].empiricalTV,residualUpper0:joint[0].residualUpper,residualUpper1:joint[1].residualUpper,jointRadius:joint[0].radius}: {}),...(intersection?{maxDualGap,weightedDualGap,intersectionRadius:intersection[0].radius}: {}),...(lpModels?{lpCalls,lpWithinTolerance,lpPivots,lpStatuses,lpTolerance:c.depLPTolerance}: {}),...(global?{globalCalls,globalNodes,globalPivots,globalWithinTolerance,globalGap,globalWeightedGap,globalTolerance:c.depLPTolerance}: {})},warning:"Внешняя TV-граница задаётся; совместная калибровка (если включена) использует отдельные полные аудиты из стационарного закона при данном η, а не будущие тестовые метки. Гарантии отдельных политик не являются общей гарантией по сетке. Точные экстремумы относятся к внешнему TV-шару, не к пересечению всех совместных маргинальных ограничений. Режим intersection добавляет внешние двойственные границы пересечения совместного и маргинальных TV-шаров; остаточный разрыв указан, точность оптимизации не заявляется. Режим intersectionLP решает полную LP-задачу с прямой и двойственной границами; если допуск не достигнут, сохраняются внешние границы, а не неподтверждённый оптимум. Режим residualGlobal ограничивает исходную нелинейную область по собственным маргиналям с внешними LP-релаксациями и глобальным разрывом; недостижение допуска не означает точного решения. MC-интервалы условны по калибровке; не являются одновременной гарантией по сетке."};
}

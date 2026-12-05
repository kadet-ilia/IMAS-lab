/* E2 sensitivity P2: noise-corrected pick-freeze and conditional Shapley. */
import {random,compute,METHODS} from "./kernel.js";
import {validLimits,plannedBlockCoverage} from "./sensitivityScientific.js";
import {RESEARCH_SCHEMA,rankEvidence,profileDifferences,rankAgreement,domainEvidence} from "./sensitivityResearch.js";
import {validateExt,spaceSize,seedFor,exactExt} from "./extendedModel.js";
import {decorateSensitivity,sensitivityMetrics,pairedContrast} from "./sensitivityResults.js";
export const P2_MODES=["globalP2","dependentP2","factorialP2","scenarioP2"];
export const P2_VERSION="sensitivity-p2-1";
export const P2_DEFAULTS={p2Factors:JSON.stringify([{id:"prior",min:.05,max:.65,law:"uniform"},{id:"drop",min:0,max:.8,law:"uniform"},{id:"m",min:100,max:2000,law:"uniform"},{id:"c",min:.5,max:2,law:"uniform"}],null,2),p2Alternative:"",p2N:16,p2R:3,p2Bootstrap:199,p2CI:.05,p2Tol:.1,p2MaxWidth:.4,p2Kappa:.8,p2ScenarioM:"500,2000,5000"};
const finite=Number.isFinite,seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null,integer=(x,l,h)=>Number.isInteger(x)&&x>=l&&x<=h,real=(x,l,h)=>finite(x)&&x>=l&&x<=h;
const variance=a=>{if(a.length<2)return null;const m=mean(a);return sum(a.map(v=>(v-m)**2))/(a.length-1);};
export const P2_METRICS=["loss","coverage","fn","fp","correctAuto","autoError","violation","tight","upperRisk"];
export const P2_LABELS={prior:"π",drop:"δ",m:"M",alpha:"α калибровки",rhoScale:"Множитель ρ",b:"Цена пропуска b",f:"Цена ложного реагирования f",d:"Цена верного реагирования d",c:"Цена эскалации c",B:"Число групп",nAll:"Агентов в каждой группе"};
export function factorLabel(id){const [k,g]=id.split(":");return P2_LABELS[id]??({u0:"u₀",u1:"u₁",rho:"ρ",n:"n"}[k]??k)+" (группа "+g+")";}
function spec(c,id){
 const fixed={prior:[1e-8,1-1e-8],drop:[0,1],m:[1,100000,true],alpha:[1e-8,1-1e-8],rhoScale:[0,1],b:[1e-8,1000],f:[1e-8,1000],d:[0,1000],c:[0,1000],B:[1,20,true],nAll:[1,50,true]};
 if(Object.hasOwn(fixed,id))return fixed[id];
 const match=/^(u0|u1|rho|n):([1-9][0-9]*)$/.exec(id);
 if(!match||+match[2]>c.groups.length)throw Error("Неизвестный фактор: "+id);
 return match[1]==="n"?[1,50,true]:[0,1];
}
function parseFactors(c,raw){
 let a;try{a=typeof raw==="string"?JSON.parse(raw):raw;}catch{throw Error("Факторы P2: некорректный JSON");}
 if(!Array.isArray(a)||a.length<2||a.length>(c.experiment==="dependentP2"?5:8)||new Set(a.map(v=>v?.id)).size!==a.length)throw Error("P2: 2–8 различных факторов; для Шепли не более 5");
 const f=a.map(v=>{if(typeof v?.id!=="string")throw Error("Требуется id фактора");const [lo,hi,discrete]=spec(c,v.id),law=v.law??"uniform",levels=v.levels??2;
  if(!real(v.min,lo,hi)||!real(v.max,lo,hi)||v.min>=v.max||!["uniform","triangular","loguniform"].includes(law)||law==="loguniform"&&v.min<=0||discrete&&(law!=="uniform"||!Number.isInteger(v.min)||!Number.isInteger(v.max))||!integer(levels,2,7))throw Error("Недопустимый диапазон/закон: "+v.id);
  if(discrete&&levels>v.max-v.min+1&&c.experiment==="factorialP2")throw Error("Повторные дискретные уровни: "+v.id);
  return {id:v.id,min:v.min,max:v.max,law,levels,discrete:!!discrete};
 });
 if(c.experiment==="dependentP2"&&f.slice(0,2).some(v=>v.discrete))throw Error("Первые два зависимых фактора должны быть непрерывными");
 const ids=f.map(v=>v.id),has=k=>ids.includes(k),bound=(k,side)=>f.find(v=>v.id===k)?.[side]??c[k];
 if(bound("d","max")>=Math.min(bound("b","min"),bound("f","min")))throw Error("Во всём прямоугольнике требуется d<min(b,f)");
 if(has("B")&&ids.some(k=>k.includes(":"))||has("nAll")&&ids.some(k=>k.startsWith("n:")))throw Error("Конфликт структурных факторов");
 const nMax=f.find(v=>v.id==="B")?.max??c.groups.length,nAll=f.find(v=>v.id==="nAll")?.max,groups=seq(nMax).map(i=>nAll??f.find(v=>v.id==="n:"+(i+1))?.max??c.groups[i%c.groups.length]);
 if(spaceSize({groups})>300000)throw Error("Максимальная структура превышает предел точного перечисления");
 return f;
}
export function p2Profiles(c){
 const a=parseFactors(c,c.p2Factors),profiles=[{name:"base",factors:a}];
 if(c.p2Alternative&&String(c.p2Alternative).trim()){const b=parseFactors(c,c.p2Alternative);if(a.map(x=>x.id).join("|")!==b.map(x=>x.id).join("|"))throw Error("Альтернативный профиль должен сохранять порядок и ID факторов");profiles.push({name:"alternative",factors:b});}
 return profiles;
}
export function quantile(f,u){
 if(f.discrete)return Math.min(f.max,f.min+Math.floor(u*(f.max-f.min+1)));
 if(f.law==="loguniform")return Math.exp(Math.log(f.min)+u*Math.log(f.max/f.min));
 if(f.law==="triangular")u=u<.5?Math.sqrt(u/2):1-Math.sqrt((1-u)/2);
 return f.min+(f.max-f.min)*u;
}
export function applyFactors(c,values){
 const a={...c,groups:c.groups.slice(),u:c.u.map(v=>v.slice()),rho:c.rho.slice(),stress:"none",eta:0,mode:"custom"};
 if(finite(values.B)){a.groups=seq(values.B).map(i=>c.groups[i%c.groups.length]);a.u=c.u.map(v=>seq(values.B).map(i=>v[i%v.length]));a.rho=seq(values.B).map(i=>c.rho[i%c.rho.length]);}
 if(finite(values.nAll))a.groups=a.groups.map(()=>values.nAll);
 for(const [id,v] of Object.entries(values)){if(id==="B"||id==="nAll")continue;const [k,g]=id.split(":");if(g){const i=+g-1;if(k==="n")a.groups[i]=v;else if(k==="rho")a.rho[i]=v;else a.u[k==="u0"?0:1][i]=v;}else a[k]=v;}
 return validateExt(a);
}
// FGM copula C(u,v)=uv[1+k(1-u)(1-v)]. Conditional CDF v+a*v*(1-v).
export function conditionalFGM(u,w,k){
 let lo=0,hi=1,a=k*(1-2*u);
 for(let i=0;i<54;i++){const m=(lo+hi)/2;if(m+a*m*(1-m)<w)lo=m;else hi=m;}
 return (lo+hi)/2;
}
export function drawJoint(d,r,k=0){const u=seq(d).map(()=>r());if(k)u[1]=conditionalFGM(u[0],u[1],k);return u;}
export function drawConditional(a,mask,r,k=0){const d=a.length,h=drawJoint(d,r,k),p=!!(mask&1),q=!!(mask&2);for(let i=0;i<d;i++)if(mask&(1<<i))h[i]=a[i];if(k&&p!==q){const fixed=p?0:1;h[1-fixed]=conditionalFGM(a[fixed],r(),k);}return h;}
const pop=m=>{let n=0;for(;m;m>>>=1)n+=m&1;return n;};
export function masksFor(d,dependent){const all=(1<<d)-1;if(dependent)return seq(all+1).slice(1,-1);const a=[];for(let i=0;i<d;i++){a.push(1<<i,all^(1<<i));for(let j=i+1;j<d;j++)a.push((1<<i)|(1<<j));}return [...new Set(a)].filter(m=>m!==all).sort((x,y)=>x-y);}
const values=(f,u)=>Object.fromEntries(f.map((v,i)=>[v.id,quantile(v,u[i])]));
const calSeed=(c,i,j)=>seedFor(c.seed,2000000+i*32+j);
export function scenarioSizes(c){const m=String(c.p2ScenarioM).split(",").map(x=>x.trim()).map(x=>x?Number(x):NaN);if(!m.length||m.length>7||new Set(m).size!==m.length||m.some(x=>!integer(x,1,100000)))throw Error("M для S1–S8: 1–7 различных целых значений");return m;}
export function validateP2(c){
 if(!integer(c.p2R,2,16)||!integer(c.p2N,8,256)||!integer(c.p2Bootstrap,99,999)||!real(c.p2CI,.001,.2)||!real(c.p2Kappa,-1,1))throw Error("Некорректные N, R, bootstrap, CI или параметр копулы");
 if(!real(c.p2Tol,.001,2)||!real(c.p2MaxWidth,.001,10))throw Error("Некорректные пороги диагностической точности");
 if(["scenarioP2","factorialP2"].includes(c.experiment)&&(!real(c.requiredCoverage,0,1)||!real(c.riskLimit,0,1000)||!real(c.safeFN,0,1)||!real(c.safeFP,0,1)))throw Error("Некорректные ограничения рационального выбора");
 if(c.experiment==="scenarioP2"){const m=scenarioSizes(c);if(c.groups.length!==3||c.groups.some(n=>n<2||n>30)||spaceSize(c)>300000||m.length*8*c.p2R*spaceSize(c)>150000000)throw Error("S1–S8: три группы по 2–30 агентов, точное перечисление и бюджет");return c;}
 const profiles=p2Profiles(c);let work=0,bootstrapWork=0,calibrationWork=0;
 for(const p of profiles){const f=p.factors,d=f.length,n=c.experiment==="factorialP2"?f.reduce((s,v)=>s*v.levels,1):c.p2N*(2+masksFor(d,c.experiment==="dependentP2").length);
  if(c.experiment==="factorialP2"&&n>450)throw Error("Факторный план: не более 450 точек на профиль");
  const max=applyFactors(c,Object.fromEntries(f.map(v=>[v.id,v.max]))),states=spaceSize(max);
  work+=n*c.p2R*states;
  calibrationWork+=n*c.p2R*max.m*max.groups.length*2;
  if(c.experiment!=="factorialP2")bootstrapWork+=c.p2N*c.p2Bootstrap*(1+masksFor(d,c.experiment==="dependentP2").length)*METHODS.length*P2_METRICS.length;
  if(n*c.p2R>10000)throw Error("Более 10000 вычислений на профиль; уменьшите N, R или размерность");
 }
 if(work>150000000)throw Error("Расчётный бюджет превышает 150 млн перечислений состояний; уменьшите план или структуру");
 if(calibrationWork>1000000000||bootstrapWork>150000000)throw Error("Превышен бюджет калибровочных генераций или bootstrap; уменьшите N, R, M, размерность или число профилей");
 return c;
}
export function p2Plan(c){
 validateP2(c);
 if(c.experiment==="scenarioP2")return scenarioSizes(c).flatMap(m=>seq(8).map(i=>({kind:"sensitivityP2",scenario:i+1,m})));
 const units=[];
 for(const p of p2Profiles(c)){
  const f=p.factors,d=f.length,dep=c.experiment==="dependentP2",k=dep?c.p2Kappa:0;
  if(c.experiment==="factorialP2"){
   let grid=[{}];for(const v of f){const levels=seq(v.levels).map(i=>{const x=v.min+(v.max-v.min)*i/(v.levels-1);return v.discrete?Math.round(x):x;});grid=grid.flatMap(o=>levels.map(x=>({...o,[v.id]:x})));}
   for(let i=0;i<grid.length;i++)units.push({kind:"sensitivityP2",profile:p.name,i,points:[{tag:"point",values:grid[i]}]});
  }else{
   const masks=masksFor(d,dep),r=random(seedFor(c.seed,1900001));
   for(let i=0;i<c.p2N;i++){const a=drawJoint(d,r,k),b=drawJoint(d,r,k),points=[{tag:"A",values:values(f,a)},{tag:"B",values:values(f,b)}];
    for(const mask of masks){const u=dep?drawConditional(a,mask,r,k):b.map((v,j)=>mask&(1<<j)?a[j]:v);points.push({tag:String(mask),values:values(f,u)});}
    units.push({kind:"sensitivityP2",profile:p.name,i,points});
   }
  }
 }
 return units;
}
export function evaluateP2(c,unit){
 const points=[];
 if(unit.scenario){
  for(let rep=0;rep<c.p2R;rep++){const conf={...c,mode:"custom",series:"fixed",scenario:unit.scenario,scenarioParameters:null,m:unit.m},r=compute(conf,{s:unit.scenario,rep,m:unit.m,series:"fixed"}),rows=r.rows.fixed.map(v=>({...sensitivityMetrics(v,c.prior),tight:v.method===6&&r.certificateContext.assumptionsByDesign?r.certificateContext.lower_tight:null,violation:v.method===6?r.certificateContext.risk_violation_mass:null,upperRisk:null,certificateScope:v.method===6&&r.certificateContext.assumptionsByDesign?"conditional_pointwise":"not_claimed"}));points.push({tag:"scenario",rep,comparison:rows,counts:r.counts,certificate:r.certificateContext});}
 }else for(const p of unit.points)for(let rep=0;rep<c.p2R;rep++){
  const conf={...applyFactors(c,p.values),seed:calSeed(c,c.experiment==="factorialP2"?0:unit.i,rep)},r=exactExt(conf,null,false,true),v=decorateSensitivity({},r);
  points.push({tag:p.tag,rep,seed:conf.seed,values:p.values,comparison:v.comparison,counts:r.counts});
 }
 return {unit,points};
}
const metricArray=(block,tag,id,metric,R)=>{const a=block.points.filter(v=>v.tag===tag).sort((x,y)=>x.rep-y.rep);if(a.length!==R||a.some((v,i)=>v.rep!==i))return null;const v=a.map(r=>r.comparison.find(x=>x.method===id)?.[metric]);return v.every(finite)?v:null;};
export function correctedHalf(a,b){if(a.length!==b.length||a.length<2||!a.every(finite)||!b.every(finite))return null;const d=a.map((v,i)=>v-b[i]);return (mean(d)**2-variance(d)/d.length)/2;}
export function blockStats(block,id,metric,d,R,dependent){
 const a=metricArray(block,"A",id,metric,R),b=metricArray(block,"B",id,metric,R);
 if(!a||!b)return null;
 const h={},all=(1<<d)-1;
 for(const mask of masksFor(d,dependent)){const v=metricArray(block,String(mask),id,metric,R);if(!v)return null;h[mask]=correctedHalf(a,v);}
 return {v:correctedHalf(a,b),noise:(variance(a)+variance(b))/2,h,all};
}
export function estimateIndices(blocks,d,dependent){
 const all=(1<<d)-1,v=mean(blocks.map(x=>x.v)),noise=mean(blocks.map(x=>x.noise)),cache=new Map([[0,0],[all,1]]),closed=m=>{if(!cache.has(m))cache.set(m,1-mean(blocks.map(x=>x.h[m]))/v);return cache.get(m);};
 const factors=seq(d).map(i=>({i,first:null,total:null,shapley:null})),pairs=[];
 if(!finite(v)||v<=1e-20)return {v,noise,factors,pairs:dependent?[]:seq(d).flatMap(i=>seq(d).filter(j=>j>i).map(j=>({i,j,second:null})))};
 if(dependent){
  const fact=n=>n<=1?1:n*fact(n-1);
  for(const f of factors){const bit=1<<f.i;let s=0;for(let mask=0;mask<=all;mask++)if(!(mask&bit)){const k=pop(mask);s+=fact(k)*fact(d-k-1)/fact(d)*(closed(mask|bit)-closed(mask));}f.shapley=s;}
 }else{
  for(const f of factors){const bit=1<<f.i;f.first=closed(bit);f.total=1-closed(all^bit);}
  for(let i=0;i<d;i++)for(let j=i+1;j<d;j++)pairs.push({i,j,second:closed((1<<i)|(1<<j))-factors[i].first-factors[j].first});
 }
 return {v,noise,factors,pairs};
}
function percentile(a,p){const v=a.filter(finite).sort((x,y)=>x-y);if(!v.length)return null;const k=p*(v.length-1),i=Math.floor(k);return v[i]+(v[Math.min(i+1,v.length-1)]-v[i])*(k-i);}
export function bootstrapIndices(blocks,d,dependent,B,alpha,seed,retainSamples=false){
 const est=estimateIndices(blocks,d,dependent),r=random(seed),samples=[];
 for(let b=0;b<B;b++)samples.push(estimateIndices(seq(blocks.length).map(()=>blocks[Math.floor(r()*blocks.length)]),d,dependent));
 const interval=(v,access)=>{const a=samples.map(access).filter(finite);return {low:finite(v)&&a.length>=Math.ceil(.9*B)?percentile(a,alpha/2):null,high:finite(v)&&a.length>=Math.ceil(.9*B)?percentile(a,1-alpha/2):null,valid:a.length,requested:B};};
 const factors=est.factors.map((f,i)=>({...f,...Object.fromEntries((dependent?["shapley"]:["first","total"]).flatMap(k=>{const t=interval(f[k],s=>s.factors[i][k]);return [[k+"Low",t.low],[k+"High",t.high],[k+"Valid",t.valid]];}))}));
 const pairs=est.pairs.map((p,i)=>{const t=interval(p.second,s=>s.pairs[i]?.second);return {...p,secondLow:t.low,secondHigh:t.high,secondValid:t.valid};});
 const key=dependent?"shapley":"total",point=est.factors.map(f=>f[key]),draws=samples.map(s=>s.factors.map(f=>f[key]));
 return {...est,factors,pairs,rank:rankEvidence(point,draws,alpha,B),...(retainSamples?{rankSamples:{point,samples:draws}}:{})};
}
function aggregatePoint(c,block,tag){
 const a=block.points.filter(v=>v.tag===tag).sort((x,y)=>x.rep-y.rep),rows=[];
 if(a.length!==c.p2R||a.some((r,i)=>r.rep!==i))return rows;
 for(const id of METHODS){const v=a.map(x=>x.comparison.find(t=>t.method===id)),base=a.map(x=>x.comparison.find(t=>t.method===6));if(v.length!==c.p2R||v.some(x=>!x))continue;
  const row={method:id,reps:v.length};for(const metric of P2_METRICS){const z=v.map(x=>x[metric]);row[metric]=z.every(finite)?mean(z):null;}
  const d=pairedContrast(v.map((x,i)=>finite(x.loss)&&finite(base[i]?.loss)?x.loss-base[i].loss:null),c.p2CI);
  Object.assign(row,{deltaLoss:d.effect,deltaLow:d.low,deltaHigh:d.high,scope:v.every(x=>x.certificateScope==="conditional_pointwise")?"conditional_pointwise":"not_claimed"});rows.push(row);
 }return rows;
}
export function rationalPoint(rows,limits){
 const expected=METHODS.filter(id=>id!==10),available=expected.flatMap(id=>{const a=rows.filter(v=>v.method===id);return a.length===1&&["coverage","loss","fn","fp"].every(k=>finite(a[0][k]))?a:[];});
 const allEvaluated=available.length===expected.length;
 const detail={evaluatedMethods:available.length,plannedMethods:expected.length,criterion:"mean_synthetic_metrics"};
 if(!validLimits(limits))return {...detail,status:"not_evaluated",methods:[],loss:null};
 const feasible=available.filter(v=>v.coverage>=limits.coverage&&v.loss<=limits.loss&&v.fn<=limits.fn&&v.fp<=limits.fp);
 if(!feasible.length)return {...detail,status:allEvaluated?"no_empirical_candidate":"not_evaluated",methods:[],loss:null};
 const best=Math.min(...feasible.map(v=>v.loss));return {...detail,status:allEvaluated?"empirical_mean_only":"empirical_partial_candidates",methods:feasible.filter(v=>Math.abs(v.loss-best)<=1e-10).map(v=>v.method),loss:best};
}
export function summarizeP2(c,records,withBootstrap=true){
 const rows=[],pairs=[],convergence=[],domains=[],ranks=[],profileComparisons=[],bootstrapByProfile=new Map(),profiles=c.experiment==="scenarioP2"?[]:p2Profiles(c),complete=plannedBlockCoverage(records,p2Plan(c),u=>JSON.stringify([u.scenario??null,u.m??null,u.profile??null,u.i??null]));
 if(c.experiment==="factorialP2"||c.experiment==="scenarioP2"){
  for(const block of records){const u=block.unit,tag=u.scenario?"scenario":"point",a=aggregatePoint(c,block,tag),loc=u.scenario?{scenario:u.scenario,m:u.m}:{profile:u.profile,point:u.i,values:JSON.stringify(u.points[0].values)};
   rows.push(...a.map(v=>({...loc,...v})));
   const limits={coverage:c.requiredCoverage,loss:c.riskLimit,fn:c.safeFN,fp:c.safeFP};domains.push({...loc,...rationalPoint(a,limits),limits});
  }return {rows,aux:domains,p2:{version:P2_VERSION,complete,domains,profiles,kind:c.experiment,research:{schema:RESEARCH_SCHEMA,domain:domainEvidence(p2Plan(c),records,c.p2R,{coverage:c.requiredCoverage,loss:c.riskLimit,fn:c.safeFN,fp:c.safeFP})}}};
 }
 const dep=c.experiment==="dependentP2";
 for(const p of profiles){const d=p.factors.length,blocks=records.filter(r=>r.unit.profile===p.name).sort((a,b)=>a.unit.i-b.unit.i);
  for(const method of METHODS)for(const metric of P2_METRICS){
   const data=blocks.map(r=>blockStats(r,method,metric,d,c.p2R,dep)).filter(Boolean);if(!blocks.length)continue;
   // Do not infer unconditional sensitivity by deleting blocks where a metric is undefined.
   const allDefined=data.length===blocks.length, usable=allDefined&&data.length>=2;
   const estimate=usable?(complete&&withBootstrap?bootstrapIndices(data,d,dep,c.p2Bootstrap,c.p2CI,seedFor(c.seed,2200000+method*100+P2_METRICS.indexOf(metric)),profiles.length>1):estimateIndices(data,d,dep)):estimateIndices([],d,dep);
   const common={profile:p.name,method,metric,N:data.length,plannedN:c.p2N,R:c.p2R,complete:complete&&data.length===c.p2N,variance:estimate.v,calibrationVariance:estimate.noise,scope:usable?"noise_corrected_mean_response":"undefined_metric_on_design",intervalScope:usable&&complete&&withBootstrap?"block_bootstrap_pointwise":"not_estimated"};
   const half=usable&&data.length>=4?estimateIndices(data.slice(0,Math.floor(data.length/2)),d,dep):null,k=dep?"shapley":"total";
   for(const f of estimate.factors){
    const previous=half?.factors[f.i]?.[k],change=finite(f[k])&&finite(previous)?Math.abs(f[k]-previous):null,width=finite(f[k+"Low"])&&finite(f[k+"High"])?f[k+"High"]-f[k+"Low"]:null;
    const inconsistent=dep?!finite(f.shapley)||f.shapley< -1e-10||f.shapley>1+1e-10:!finite(f.first)||!finite(f.total)||f.first< -1e-10||f.first>1+1e-10||f.total< -1e-10||f.total>1+1e-10||f.first>f.total+1e-10;
    const diagnostic=!usable?"undefined_metric":!finite(f[k])?"nonpositive_variance":!complete||!withBootstrap?"preliminary":data.length<32?"insufficient_blocks":inconsistent?"index_inconsistency":!finite(width)||!finite(change)?"no_interval":change<=c.p2Tol&&width<=c.p2MaxWidth?"diagnostic_pass":"diagnostic_not_met";
    rows.push({...common,factor:p.factors[f.i].id,...f,changeHalf:change,intervalWidth:width,diagnostic});
   }
   if(estimate.rank){const rr=rows.filter(r=>r.profile===p.name&&r.method===method&&r.metric===metric),rank=estimate.rank,diagnosticPass=rr.length===d&&rr.every(r=>r.diagnostic==="diagnostic_pass");ranks.push({profile:p.name,method,metric,factors:p.factors.map(f=>f.id),...rank,diagnosticPass,leader:diagnosticPass&&rank.leader!==null?p.factors[rank.leader].id:null,status:diagnosticPass?rank.status:"diagnostic_not_met"});}
   if(estimate.rankSamples)bootstrapByProfile.set(JSON.stringify([p.name,method,metric]),estimate.rankSamples);
   for(const q of estimate.pairs)pairs.push({...common,factor1:p.factors[q.i].id,factor2:p.factors[q.j].id,...q});
   if(usable)for(const n of [...new Set([Math.floor(data.length/4),Math.floor(data.length/2),data.length])].filter(n=>n>=2)){const e=estimateIndices(data.slice(0,n),d,dep);for(const f of e.factors)convergence.push({profile:p.name,method,metric,factor:p.factors[f.i].id,N:n,first:f.first,total:f.total,shapley:f.shapley,variance:e.v});}
  }
 }
 const profileEffects=[];
 if(profiles.length>1)for(const method of METHODS)for(const metric of P2_METRICS){const a=bootstrapByProfile.get(JSON.stringify(["base",method,metric])),b=bootstrapByProfile.get(JSON.stringify(["alternative",method,metric]));if(a&&b)profileComparisons.push({method,metric,factors:profiles[0].factors.map(f=>f.id),agreement:rankAgreement(a.point,b.point),differences:profileDifferences(a,b,c.p2CI,c.p2Bootstrap)}); }
 if(profiles.length>1)for(const a of rows.filter(r=>r.profile==="base")){const b=rows.find(r=>r.profile==="alternative"&&r.method===a.method&&r.metric===a.metric&&r.factor===a.factor),k=dep?"shapley":"total";if(b)profileEffects.push({method:a.method,metric:a.metric,factor:a.factor,base:a[k],alternative:b[k],delta:finite(a[k])&&finite(b[k])?b[k]-a[k]:null,scope:"descriptive_distribution_comparison"});}
 return {rows,aux:pairs,p2:{version:P2_VERSION,complete,kind:c.experiment,profiles,pairs,convergence,profileEffects,research:{schema:RESEARCH_SCHEMA,ranks,profileComparisons},diagnosticCriteria:{minBlocks:32,maxChange:c.p2Tol,maxWidth:c.p2MaxWidth,scope:"heuristic_not_proof",theoreticalOrderCheck:true}}};
}

// E2.24/E2.26. All candidate partitions observe the SAME agent identities.
// Selection, count calibration, validation and test are chronologically separate.
import {validateExt,lawsExt,draw,tables,point,select,loss,seedFor} from "./extendedModel.js";
import {conditionalGraph,partitionGraph,originalPartition} from "./groupDiscovery.js";
import {random} from "./kernel.js";
import {pairedRisk} from "./pairedRisk.js";
import {centeredGain,economicPayback,validateEconomics,annuity} from "./structureEconomics.js";
import {evolvePartitions} from "./partitionEvolution.js";
import {OPT_DEFAULTS,structureBounds,finiteObjectiveGap} from "./optimizationP0.js";
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),mean=a=>sum(a)/a.length,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b,int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const canonical=p=>p.map(g=>g.slice().sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0]),key=p=>JSON.stringify(canonical(p));
export function partitionDistance(a,b){
 const by=p=>{const m=new Map();p.forEach((g,i)=>g.forEach(j=>m.set(j,i)));return m;},A=by(a),B=by(b),ids=[...A.keys()];
 if(ids.length!==B.size||ids.some(i=>!B.has(i)))throw Error("Несовместимые разбиения");
 let d=0,n=0;for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){n++;d+=+((A.get(ids[i])===A.get(ids[j]))!==(B.get(ids[i])===B.get(ids[j])));}
 return n?d/n:0;
}
export function enumeratePartitions(N,maxSize){
 if(!int(N,2,6)||!int(maxSize,1,N))throw Error("Точное перечисление: 2–6 агентов");
 const result=[],visit=(i,p)=>{if(i===N){result.push(p.map(g=>g.slice()));return;}for(const g of p)if(g.length<maxSize){g.push(i);visit(i+1,p);g.pop();}p.push([i]);visit(i+1,p);p.pop();};visit(0,[]);return result;
}
// Bounded deterministic neighbourhood around graph-derived seeds. Only
// discovery data choose the candidates; calibration/validation remain separate.
export function partitionNeighbours(p,maxSize){
 const out=[];
 for(let a=0;a<p.length;a++){
  for(let b=a+1;b<p.length;b++)if(p[a].length+p[b].length<=maxSize)out.push(canonical(p.filter((_,i)=>i!==a&&i!==b).concat([p[a].concat(p[b])])));
  for(const id of p[a]){
   if(p[a].length>1)out.push(canonical(p.map((g,i)=>i===a?g.filter(v=>v!==id):g).concat([[id]])));
   for(let b=0;b<p.length;b++)if(b!==a&&p[b].length<maxSize)out.push(canonical(p.map((g,i)=>i===a?g.filter(v=>v!==id):i===b?g.concat(id):g).filter(g=>g.length)));
  }
 }
 return [...new Map(out.map(v=>[key(v),v])).values()];
}
function candidates(graph,original,c,active=original){
 const N=graph.N,max=c.structMax,valid=p=>p.every(g=>g.length<=max),list=[original,active,seq(N).map(i=>[i])];
 if(c.structSearch==="exact")list.push(...enumeratePartitions(N,max));
 else for(const t of [.001,.005,.01,.025,.05,.1,.2,.4])list.push(partitionGraph(graph,t,"complete",max));
 const seeds=[...new Map(list.filter(valid).map(p=>[key(p),canonical(p)])).values()];
 if(c.structSearch!=="local")return seeds;
 const pool=[...new Map(seeds.flatMap(p=>partitionNeighbours(p,max)).filter(valid).map(p=>[key(p),p])).values()].filter(p=>!seeds.some(q=>key(q)===key(p)));
 pool.sort((a,b)=>residual(graph,a)-residual(graph,b)||key(a).localeCompare(key(b)));
 return seeds.concat(pool.slice(0,Math.max(0,64-seeds.length)));
}
export function validateStructure(c,dynamic=false){
 const N=sum(c.groups);
 if(c.family!=="l1"||!int(N,2,12)||!int(c.structMax,Math.max(...c.groups),N)||!["exact","graph","local","nsga2"].includes(c.structSearch)||c.structSearch==="exact"&&N>6||!int(c.structBlock,80,4000)||!int(c.structTest,100,10000)||!int(c.structReps,1,30)||![c.structRiskWeight,c.structCoverageWeight,c.structDependenceWeight,c.structCostWeight,c.structReconfWeight??0].every(v=>real(v,0,100))||c.structRiskWeight+c.structCoverageWeight+c.structDependenceWeight+c.structCostWeight+(c.structReconfWeight??0)<=0)throw Error("Структура: L1, 2–12 агентов; точный перебор до 6; допустимый размер группы и ненулевые веса");
 if(c.structSearch==="nsga2"&&(!int(c.structPopulation,12,64)||!int(c.structGenerations,1,30)||!int(c.structEvolutionBudget,c.structPopulation,512)||!real(c.structMutation,0,1)))throw Error("Некорректные параметры NSGA-II");
 const K0=c.structSearch==="exact"?enumeratePartitions(N,c.structMax).length:c.structSearch==="local"?64:c.structSearch==="nsga2"?c.structEvolutionBudget:11;
 const K=!dynamic&&N<=6&&c.structSearch!=="exact"?K0+enumeratePartitions(N,c.structMax).length:K0;
 if(dynamic&&(!int(c.structPeriod,50,2000)||!int(c.structDwell,0,20000)||!real(c.structReconf,0,1000)||!real(c.structHysteresis,0,100)||c.groups.length<2))throw Error("Некорректные параметры реконфигурации");
 if(dynamic&&(!["legacy","holdout","variance","sequential","selective","economic"].includes(c.structGate??"legacy")||["holdout","variance"].includes(c.structGate)&&c.structPeriod<c.structBlock))throw Error("Для независимого контрольного блока период пересмотра должен быть не меньше размера блока");
 if(dynamic&&["sequential","selective","economic"].includes(c.structGate)&&(!int(c.structCheck,20,1000)||!int(c.structEvidenceMax,c.structCheck,10000)||!int(c.structPaybackHorizon,1,20000)))throw Error("Некорректный последовательный контроль реконфигурации");
 if(dynamic&&(!["periodic","event"].includes(c.structTrigger??"periodic")||c.structTrigger==="event"&&(!["sequential","selective","economic"].includes(c.structGate)||!int(c.structTriggerWindow,20,2000)||!real(c.structTriggerAlpha,1e-6,.5))))throw Error("Событийный пересмотр требует последовательного допуска, окна аудитов и бюджета тревоги");
 if(dynamic&&["selective","economic"].includes(c.structGate)&&(!real(c.structAuditBase,.05,1)||!real(c.structAuditDisagree,c.structAuditBase,1)||!real(c.structAuditCost??0,0,1000)))throw Error("Вероятность случайного аудита должна быть положительной; вероятность аудита при расхождении не меньше базовой");
 if(dynamic&&c.structGate==="economic")validateEconomics(c);
 const updates=dynamic?1+Math.ceil(c.steps/c.structPeriod):1;
 if(K*c.structBlock*updates*c.structReps*N*(dynamic?2:1)>50000000||c.structTest*K*c.structReps>5000000)throw Error("Превышен бюджет сравнения разбиений; уменьшите число повторов или блоки");
 return c;
}
function source(c,seed){
 const q=lawsExt(c).nominal,F=q.map(row=>row.map(a=>{let s=0;return a.map(v=>s+=v);})),r=random(seed),N=sum(c.groups);
 return (time,changed=false)=>{
  const x=+(r()<c.prior),a=[];
  for(let g=0;g<c.groups.length;g++){
   const j=draw(F[x][g],r()),v=seq(c.groups[g]).map(i=>+(i<j));
   for(let i=v.length-1;i>0;i--){const k=Math.floor(r()*(i+1));[v[i],v[k]]=[v[k],v[i]];}a.push(...v);
  }
  // Reassign identities, preserving all individual marginals if u is uniform.
  const full=changed?a.map((_,i)=>a[(i+1)%N]):a;
  const observed=full.map(y=>r()<c.drop?null:y);
  return {time,x,full,observed};
 };
}
const graphOf=(rows,N)=>conditionalGraph(rows.map(r=>({x:r.x,agents:[r.full]})),N);
function fit(c,p,rows){
 const groups=p.map(g=>g.length),M=[0,0],counts=[0,1].map(()=>groups.map(n=>seq(n+1).map(()=>0)));
 for(const r of rows){M[r.x]++;p.forEach((g,i)=>counts[r.x][i][sum(g.map(j=>r.full[j]))]++);}
 if(M.some(n=>n<2))return null;
 const conf={...c,groups,u:[0,1].map(()=>groups.map(()=>.5)),rho:groups.map(()=>0),m:Math.max(...M)};
 return {conf,p,T:tables(conf,counts,M),counts,M,fitFirst:rows[0].time,fitLast:rows.at(-1).time};
}
function action(model,r){
 if(!model)return 2;
 const ix=model.p.map(g=>{let m=0,k=0;for(const j of g){const v=r.observed[j];if(v!==null){m++;k+=v;}}return m*(m+1)/2+k;});
 return select(model.conf,...point(model.conf,model.T,ix));
}
function score(c,model,rows){
 let cov=0,L=0,miss=0,fp=0;
 for(const r of rows){const a=action(model,r);cov+=+(a!==2);L+=loss(c,a,r.x);miss+=+(a===0&&r.x===1);fp+=+(a===1&&r.x===0);}
 return {coverage:cov/rows.length,loss:L/rows.length,miss:miss/rows.length,false:fp/rows.length,N:rows.length};
}
function residual(graph,p){
 const group=new Map();p.forEach((g,i)=>g.forEach(j=>group.set(j,i)));
 return sum(graph.edges.filter(e=>group.get(e.i)!==group.get(e.j)).map(e=>e.cmi))/graph.edges.length;
}
export function paretoFlags(rows,fields){
 return rows.map(a=>!rows.some(b=>b!==a&&fields.every(k=>b[k]<=a[k]+1e-12)&&fields.some(k=>b[k]<a[k]-1e-12)));
}
export function chooseStructure(c,discovery,calibration,validation,original,active=original){
 const N=sum(c.groups),Lmax=Math.max(c.b,c.f,c.d,c.c),graph=graphOf(discovery,N),holdout=graphOf(calibration,N);
 let ps=candidates(graph,original,c,active),evolution=null;
 if(c.structSearch==="nsga2"){
  const cut=Math.floor(discovery.length/2),train=discovery.slice(0,cut),check=discovery.slice(cut);
  // Only discovery data influence evolution. Even the graph objective is
  // computed on discovery, never on final calibration/validation.
  if([0,1].every(x=>train.filter(r=>r.x===x).length>=2)){
   const seed=seedFor(c.seed,105000+((discovery.at(-1).time+20000)>>>0));
   evolution=evolvePartitions({N,max:c.structMax,seeds:ps,population:c.structPopulation,generations:c.structGenerations,budget:c.structEvolutionBudget,mutation:c.structMutation,rng:random(seed),neighbours:partitionNeighbours,objective:p=>{
    const v=score(c,fit(c,p,train),check);
    return [v.loss/Lmax,1-v.coverage,residual(graph,p),(c.agentCost*N+c.groupCost*p.length)/Math.max(1,c.agentCost*N+c.groupCost*N),...((c.structReconfWeight??0)>0?[partitionDistance(p,active)]:[])];
   }});
   ps=evolution.partitions;evolution={seed,evaluated:evolution.evaluated,history:evolution.history,searchFitLast:train.at(-1).time,searchScoreLast:check.at(-1).time};
  }else evolution={status:"insufficient_discovery_classes",evaluated:ps.length,history:[]};
 }
 const K=ps.length;
 // Only describes validation uncertainty under iid stationary validation
 // observations, conditional on discovery and calibration. No M6 field certificate.
 const h=Math.sqrt(Math.log(2*K/c.alpha)/(2*validation.length));
 const models=ps.map(p=>fit(c,p,calibration));
 if(models.some(m=>!m))throw Error("Недостаточно аудитов одного класса для калибровки");
 const rows=ps.map((p,i)=>{
  const v=score(c,models[i],validation),riskUpper=Math.min(Lmax,v.loss+Lmax*h),coverageLower=Math.max(0,v.coverage-h),dependence=residual(holdout,p),cost=c.agentCost*N+c.groupCost*p.length,dist=partitionDistance(p,active);
  const designNorm=(cost/(Math.max(1,c.agentCost*N+c.groupCost*N)));
  const objective=c.structRiskWeight*riskUpper/Lmax+c.structCoverageWeight*(1-coverageLower)+c.structDependenceWeight*dependence+c.structCostWeight*designNorm+(c.structReconfWeight??0)*dist;
  return {id:i,partition:p.map(g=>g.map(j=>j+1).join(",")).join(" | "),groups:p.length,...v,riskUpper,coverageLower,dependence,cost,dist,objective};
 });
 const fullFlags=paretoFlags(rows.map(r=>({...r,nonCoverage:1-r.coverageLower})),["riskUpper","nonCoverage","dependence","cost",...((c.structReconfWeight??0)>0?["dist"]:[])]);
 rows.forEach((r,i)=>r.pareto=fullFlags[i]);
 const best=rows.reduce((a,b)=>b.objective<a.objective-1e-12?b:a).id,cmi=rows.reduce((a,b)=>b.dependence<a.dependence-1e-12?b:a).id;
 return {rows,models,best,cmi,evolution,original:ps.findIndex(p=>key(p)===key(original)),active:ps.findIndex(p=>key(p)===key(active)),graph,holdout,h,discoveryLast:discovery.at(-1).time,calibrationLast:calibration.at(-1).time,validationLast:validation.at(-1).time};
}
const split=(a,b)=>[a.slice(0,b),a.slice(b,2*b),a.slice(2*b,3*b)];
// Fixed, fresh block and paired loss differences in [-Lmax,Lmax].
// One-sided Hoeffding, union over prescheduled looks, conditional on training.
// A future benefit is NOT certified across nonstationary regimes.
export function paybackGate(differences,Lmax,alpha,looks,charge,horizon){
 if(!differences.length||!Number.isFinite(Lmax)||Lmax<=0||differences.some(v=>!Number.isFinite(v)||Math.abs(v)>Lmax+1e-10)||!real(alpha,1e-12,1-1e-12)||!int(looks,1,1e9)||!real(charge,0,1e9)||!int(horizon,1,1e9))throw Error("Некорректный контрольный блок");
 const average=mean(differences),radius=Lmax*Math.sqrt(2*Math.log(looks/alpha)/differences.length),lower=Math.max(-Lmax,average-radius),required=charge/horizon;
 return {N:differences.length,mean:average,radius,lower,required,accepted:lower>required};
}
// Exact post-search benchmark on the SAME validation data, with a common
// multiplicity correction over the complete universe. It never changes S.best.
// The raw empirical Pareto front is a finite reference, not the true-risk front.
export function comparePartitionFront(c,S,calibration,validation,active){
 const N=sum(c.groups),Lmax=Math.max(c.b,c.f,c.d,c.c),all=enumeratePartitions(N,c.structMax),K=all.length;
 const h=Math.sqrt(Math.log(4*K/c.alpha)/(2*validation.length)),den=Math.max(1,c.agentCost*N+c.groupCost*N);
 const W=[c.structRiskWeight,c.structCoverageWeight,c.structDependenceWeight,c.structCostWeight,c.structReconfWeight??0],dimensions=W[4]>0?5:4;
 const found=new Set(S.models.map(m=>key(m.p)));
 const t0=performance.now(),rows=all.map(p=>{
  const v=score(c,fit(c,p,calibration),validation),dependence=residual(S.holdout,p),cost=c.agentCost*N+c.groupCost*p.length,dist=partitionDistance(p,active);
  const values=[Math.min(1,v.loss/Lmax+h),1-Math.max(0,v.coverage-h),dependence,cost/den,dist];
  return {partition:p.map(g=>g.map(j=>j+1).join(",")).join(" | "),key:key(p),found:found.has(key(p)),loss:v.loss,coverage:v.coverage,dependence,cost,dist,values};
 });
 const searchMs=performance.now()-t0,front=a=>a.filter(r=>!a.some(q=>q!==r&&q.values.slice(0,dimensions).every((v,i)=>v<=r.values[i]+1e-12)&&q.values.slice(0,dimensions).some((v,i)=>v<r.values[i]-1e-12)));
 const exact=front(rows),subset=rows.filter(r=>r.found),approx=front(subset),norm=rows[0].values.map((_,i)=>Math.max(1e-12,Math.max(...rows.map(r=>r.values[i]))-Math.min(...rows.map(r=>r.values[i]))));
 // One-sided normalized additive epsilon: how far the found front must
 // be translated to weakly dominate the exact empirical front.
 const epsilon=Math.max(0,...exact.map(r=>Math.min(...approx.map(q=>Math.max(0,...q.values.slice(0,dimensions).map((v,i)=>(v-r.values[i])/norm[i]))))));
 const objective=(r,w)=>sum(r.values.map((v,i)=>v*w[i]));
 const best=(a,w)=>a.reduce((p,q)=>objective(q,w)<objective(p,w)-1e-12?q:p);
 const exactBest=best(rows,W),foundBest=best(subset,W);
 const patterns=[{label:"Исходные веса",w:W},...W.slice(0,dimensions).flatMap((_,i)=>[.5,2].map(m=>({label:["Риск","Эскалация","CMI","Стоимость","Реконфигурация"][i]+" × "+m,w:W.map((v,j)=>j===i?v*m:v)})))];
 const sensitivity=patterns.map(({label,w})=>{const e=best(rows,w),a=best(subset,w);return {label,weights:w,exactPartition:e.partition,foundPartition:a.partition,exactObjective:objective(e,w),foundObjective:objective(a,w),regret:Math.max(0,objective(a,w)-objective(e,w))};});
 return {universe:K,found:subset.length,exactFront:exact.length,foundFront:approx.length,exactFrontFound:exact.filter(r=>r.found).length,epsilon,regret:Math.max(0,objective(foundBest,W)-objective(exactBest,W)),exactBest:exactBest.partition,foundBest:foundBest.partition,commonRadius:h,benchmarkMs:searchMs,dimensions,sensitivity,objectiveRows:rows,referenceFront:exact.map(r=>({partition:r.partition,found:r.found,loss:r.loss,coverage:r.coverage,dependence:r.dependence,cost:r.cost,dist:r.dist})),approximateFront:approx.map(r=>({partition:r.partition,loss:r.loss,coverage:r.coverage,dependence:r.dependence,cost:r.cost,dist:r.dist}))};
}
// Descriptive empirical TV on the independent test block. Uses full audited
// vectors, never the missing observations. Finite-sample upward bias is not
// a statistical rejection or a certificate of model assumptions.
export function structureDiagnostics(p,rows){
 const binom=(n,k)=>{let v=1;for(let i=1;i<=k;i++)v=v*(n-i+1)/i;return v;};
 return [0,1].map(x=>{
  const data=rows.filter(r=>r.x===x),N=data.length;
  if(!N)return {x,N,jointTV:null,exchangeability:[]};
  const joint=new Map(),marg=p.map(()=>new Map()),vectors=p.map(()=>new Map());
  for(const r of data){
   const bits=p.map(g=>g.map(j=>r.full[j]).join("")),counts=bits.map(v=>v.split("").reduce((a,b)=>a+Number(b),0)),k=counts.join(",");
   joint.set(k,(joint.get(k)??0)+1);
   counts.forEach((v,g)=>{marg[g].set(v,(marg[g].get(v)??0)+1);vectors[g].set(bits[g],(vectors[g].get(bits[g])??0)+1);});
  }
  let overlap=0;for(const [k,v] of joint){const a=k.split(",").map(Number);overlap+=Math.min(v/N,a.reduce((z,j,g)=>z*(marg[g].get(j)??0)/N,1));}
  return {x,N,jointTV:Math.max(0,Math.min(1,1-overlap)),exchangeability:p.map((g,i)=>{let o=0;for(const [bits,v] of vectors[i]){const k=bits.split("").reduce((a,b)=>a+Number(b),0);o+=Math.min(v/N,(marg[i].get(k)??0)/N/binom(g.length,k));}return {group:i+1,size:g.length,tv:Math.max(0,Math.min(1,1-o))};})};
 });
}
export function structureStudy(raw,unit){
 const c=validateStructure(validateExt({...raw,stress:"none",eta:0})),seed=seedFor(c.seed,101000+unit.rep*2),testSeed=seedFor(c.seed,101001+unit.rep*2),gen=source(c,seed),testGen=source(c,testSeed),n=c.structBlock,original=originalPartition(c.groups),history=seq(3*n).map(i=>gen(i)),test=seq(c.structTest).map(i=>testGen(3*n+i)),t0=performance.now(),S=chooseStructure(c,...split(history,n),original),searchMs=performance.now()-t0;
 const ids=[S.original,S.cmi,S.best],names=["Исходная структура","Минимум остаточной CMI","Многокритериальный выбор"],summary=ids.map((id,i)=>({policy:names[i],candidate:id,partition:S.rows[id].partition,...score(c,S.models[id],test),validationObjective:S.rows[id].objective,dependence:S.rows[id].dependence,cost:S.rows[id].cost,certified:false}));
 const benchmark=sum(c.groups)<=6&&c.structSearch!=="exact"?comparePartitionFront(c,S,split(history,n)[1],split(history,n)[2],original):null;
 const diagnostics=ids.flatMap((id,i)=>structureDiagnostics(S.models[id].p,test).map(v=>({policy:names[i],...v})));
 return {unit,summary,trace:S.rows,candidates:S.rows,evolution:S.evolution,benchmark,diagnostics,searchMs,chosen:ids,seed,testSeed,split:{discovery:n,calibration:n,validation:n,test:c.structTest},counts:ids.map(i=>S.models[i].counts),warning:"Сравнение на общих агентных наблюдениях. Группировка по CMI не доказывает независимость или обменность. NSGA-II использует только поисковый блок; итоговая калибровка и валидация выполняются для замороженного архива. Оптимальность глобального фронта не гарантируется. Валидационные границы условны при iid, не являются сертификатом M6. Тест не использован при выборе."};
}
// Candidate and current policy frozen at proposal. Only genuinely later,
// released audits enter the evidence sequence. Prescheduled checkpoints use
// a union budget over ALL possible proposals and looks; no optional reuse.
export function sequentialPayback(differences,Lmax,alpha,proposals,check,maxN,charge,horizon){
 const n=differences.length;
 if(!int(check,2,10000)||!int(maxN,check,20000)||n>maxN||!(n===maxN||n%check===0))throw Error("Незапланированная проверка реконфигурации");
 const looks=Math.ceil(maxN/check)*proposals;
 return {...pairedRisk(differences,Lmax,alpha,looks,charge,horizon),looks};
}
// Compare conditional pair moments using only released, random base audits.
export function structureTrigger(c,initial,N){
 const pairs=[];for(let i=0;i<N;i++)for(let j=i+1;j<N;j++)pairs.push([i,j]);
 const reference=[0,1].map(x=>initial.filter(r=>r.x===x)),recent=[[],[]],F=2*pairs.length,H=c.steps+1;
 const moments=a=>pairs.map(([i,j])=>a.length?mean(a.map(r=>r.full[i]*r.full[j])):0);
 const ref=reference.map(moments),threshold=n=>Math.sqrt(Math.log(4*F*H/c.structTriggerAlpha)/(2*n));
 let first=null,signal=null,looks=0;
 return {
  push(row,t){
   const x=row.x,a=recent[x];a.push(row);if(a.length>c.structTriggerWindow)a.shift();
   if(a.length<c.structTriggerWindow||!reference[x].length)return;
   looks++;const b=moments(a),bound=threshold(a.length)+threshold(reference[x].length);
   let best=null;for(let k=0;k<pairs.length;k++){
    const distance=Math.abs(b[k]-ref[x][k]);if(distance>bound&&(!best||distance>best.distance))best={t,x,pair:pairs[k].slice(),distance,bound,referenceN:reference[x].length,window:a.length};
   }
   if(best){if(first===null)first=t;signal=best;}
  },
  take(){const v=signal;signal=null;return v;},
  status(){return {first,looks,pending:signal,referenceN:reference.map(a=>a.length),recentN:recent.map(a=>a.length)};}
 };
}
export function dynamicStructure(raw,unit){
 const c=validateStructure(validateExt({...raw,stress:"none",eta:0}),true),n=c.structBlock,seed=seedFor(c.seed,102000+unit.rep*2),testSeed=seedFor(c.seed,102001+unit.rep*2),gen=source(c,seed),stream=source(c,testSeed),original=originalPartition(c.groups),history=seq((["holdout","variance"].includes(c.structGate)?4:3)*n).map(i=>gen(i-(["holdout","variance"].includes(c.structGate)?4:3)*n)),pending=[],events=[],trace=[],updates=[],switchAt=Math.floor(c.steps*c.changeAt);
 const gated=["holdout","variance"].includes(c.structGate),historyLength=(gated?4:3)*n,looks=Math.max(1,Math.floor((c.steps-1)/c.structPeriod)),initial=chooseStructure(c,...split(history,n),original),fixed=initial.models[initial.best];let active=fixed,staticRefit=fixed,released=0,lastChange=0,changes=0,cost=0;
 const economic=c.structGate==="economic",selective=economic||c.structGate==="selective",sequential=selective||c.structGate==="sequential",eventMode=c.structTrigger==="event";let proposal=null,lastSearch=0,commitment=null,holdUntil=0,searchCost=0;const operatingCost=[0,0,0],realizations=[];const proposals=[],trigger=eventMode?structureTrigger(c,history,sum(c.groups)):null;
 const auditSeed=seedFor(c.seed,103000+unit.rep),auditRng=random(auditSeed),audit={requested:0,training:0,released:0,trainingReleased:0,pairedReleased:0,knownZero:0,weightedLabels:0,costByPolicy:[0,0,0],extraCost:0};
 const acc=seq(3).map(()=>({L:0,cov:0,miss:0,fp:0}));let block=seq(3).map(()=>({L:0,cov:0})),blockN=0;
 for(let t=0;t<c.steps;t++){
  while(released<pending.length&&pending[released].reveal<=t){
   const entry=pending[released++],row=entry.row;
   if(!selective||entry.training){history.push(row);if(history.length>historyLength)history.shift();if(trigger)trigger.push(row,t);}
   if(selective){audit.released+=+entry.audited;audit.trainingReleased+=+entry.training;}
   if(proposal&&entry.time>=proposal.at&&proposal.differences.length<c.structEvidenceMax&&(!selective||entry.proposalAt===proposal.at)){
    // A non-audited disagreement contributes zero to the Horvitz–Thompson
    // estimate. Agreement has zero difference even with unknown X.
    const d=economic?centeredGain(c,entry.currentAction,entry.nextAction,entry.audited,entry.row?.x,entry.propensity):selective?(entry.audited&&!entry.same?(loss(c,entry.currentAction,row.x)-loss(c,entry.nextAction,row.x))/entry.propensity:0):loss(c,action(proposal.current,row),row.x)-loss(c,action(proposal.next,row),row.x);
    proposal.differences.push(d);if(economic)proposal.times.push(entry.time);
    if(selective){audit.pairedReleased++;audit.knownZero+=+entry.same;audit.weightedLabels+=+(entry.audited&&!entry.same);proposal.record.audits+=+entry.audited;proposal.record.knownZero+=+entry.same;}
    proposal.last=entry.time;if(proposal.first===null)proposal.first=entry.time;
   }
  }
  let charge=0,searchCharge=0,acceptedNow=false;
  if(commitment&&t>=holdUntil){commitment.record.complete=true;commitment=null;}
  if(sequential&&proposal){
   const N=proposal.differences.length;
   if(N>=2&&N!==proposal.checked&&(N%c.structCheck===0||N===c.structEvidenceMax)){
    const H=Math.min(c.structPaybackHorizon,c.steps-t,economic?c.structEconomyStableHorizon:c.steps);
    const gate=economic?economicPayback(c,proposal.differences,proposal.times,t,H,proposal.charge+proposal.record.extraAuditCost+proposal.record.searchCost,c.structEconomyGroupCost*(proposal.current.p.length-proposal.next.p.length),looks):sequentialPayback(proposal.differences,Math.max(c.b,c.f,c.d,c.c)/(selective?c.structAuditDisagree:1),c.alpha,looks,c.structCheck,c.structEvidenceMax,proposal.charge+(selective?proposal.record.extraAuditCost:0),H);
    proposal.checked=N;proposal.record.checks.push({...gate,t,first:proposal.first,last:proposal.last,...(selective?{audits:proposal.record.audits,knownZero:proposal.record.knownZero,extraAuditCost:proposal.record.extraAuditCost,propensity:c.structAuditDisagree}: {})});
    if(gate.accepted){
     active=proposal.next;acceptedNow=true;charge=proposal.charge;cost+=charge;changes++;lastChange=t;
     if(economic){holdUntil=t+H;const record={proposal:proposal.at,start:t,endExclusive:holdUntil,horizon:H,from:key(proposal.current.p),to:key(proposal.next.p),switchCost:charge,searchCost:proposal.record.searchCost,extraAuditCost:proposal.record.extraAuditCost,forecastLower:gate.lowerNPV,forecastUpper:gate.upperNPV,forecastDecisionGainLower:gate.lower,riskCap:gate.riskCap,decisionGain:0,operatingGain:0,discountedGain:0,realizedNPV:-gate.charge,requests:0,complete:false};realizations.push(record);commitment={current:proposal.current,next:proposal.next,record,weight:1};}
     proposal.record.status="accepted";proposal.record.finished=t;proposal=null;
    }else if(N===c.structEvidenceMax||economic&&gate.rejected){proposal.record.status=economic&&gate.rejected?"economic_rejected":"rejected";proposal.record.finished=t;proposal=null;}
   }
  }
  if(sequential&&t>0&&t%c.structPeriod===0){const block=split(history,n)[1];if([0,1].every(x=>block.filter(r=>r.x===x).length>=2))staticRefit=fit(c,fixed.p,block);}
  const eligible=eventMode?t-lastSearch>=c.structPeriod&&trigger.status().pending!==null:t>0&&t%c.structPeriod===0;
  if(eligible&&(!sequential||!proposal&&!acceptedNow)&&charge===0&&(!economic||t>=holdUntil)){
   const parts=split(history,n);
   if(parts.every(a=>[0,1].every(x=>a.filter(r=>r.x===x).length>=2))){
    lastSearch=t;const triggerEvidence=trigger?.take()??null;
    if(economic){searchCharge=c.structEconomySearchCost;searchCost+=searchCharge;}
    const S=chooseStructure(c,...parts,original,active.p),current=S.rows[S.active],Lmax=Math.max(c.b,c.f,c.d,c.c),penalty=v=>c.structRiskWeight*c.structReconf*v.dist/(c.structPeriod*Lmax);
    const projectH=Math.min(c.structPaybackHorizon??c.structPeriod,c.steps-t,economic?c.structEconomyStableHorizon:c.steps);
    const discountSum=economic?annuity(projectH,c.structEconomyDiscount).value:1;
    const economicScore=v=>v.loss+c.structEconomyGroupCost*v.groups+(v.id===current.id?0:(c.structReconf*v.dist+c.structEconomyFixedCost+searchCharge)/discountSum);
    const best=economic?S.rows.reduce((a,b)=>economicScore(b)<economicScore(a)-1e-12?b:a,current):S.rows.reduce((a,b)=>b.objective+penalty(b)<a.objective+penalty(a)-1e-12?b:a);
    const candidate=best.id!==current.id&&t-lastChange>=c.structDwell&&(economic?economicScore(current)-economicScore(best)>c.structHysteresis*Lmax:current.objective-best.objective-penalty(best)>c.structHysteresis);
    // Last block was never used by discovery, fitting or candidate selection.
    // Period >= block ensures it is fresh relative to all previous looks.
    let gate=null;
    if(gated&&candidate){const hold=history.slice(3*n),differences=hold.map(r=>loss(c,action(S.models[current.id],r),r.x)-loss(c,action(S.models[best.id],r),r.x));gate={...(c.structGate==="variance"?pairedRisk:paybackGate)(differences,Lmax,c.alpha,looks,c.structReconf*best.dist,Math.min(c.structPeriod,c.steps-t)),first:hold[0].time,last:hold.at(-1).time};}
    const changed=!sequential&&candidate&&(!gated||gate.accepted);
    if(changed){charge=c.structReconf*best.dist;cost+=charge;changes++;lastChange=t;}
    active=S.models[changed?best.id:current.id];staticRefit=fit(c,fixed.p,parts[1]);
    if(sequential&&candidate){
     const record={at:t,status:"collecting",from:key(active.p),to:key(S.models[best.id].p),charge:c.structReconf*best.dist+(economic?c.structEconomyFixedCost:0),fitLast:active.fitLast,validationLast:S.validationLast,checks:[],...(economic?{searchCost:searchCharge,discoveryGain:economicScore(current)-economicScore(best),currentGroups:active.p.length,nextGroups:S.models[best.id].p.length}:{}),...(selective?{audits:0,knownZero:0,extraAuditCost:0}: {})};
     proposals.push(record);proposal={at:t,current:active,next:S.models[best.id],charge:record.charge,differences:[],times:[],checked:0,first:null,last:null,record};
    }
    updates.push({t,changed,charge,candidate,gate,...(economic?{searchCharge,projectedHorizon:projectH}:{}),...(eventMode?{trigger:triggerEvidence}:{}),evolution:S.evolution,selected:key(active.p),previous:current.partition,chosen:S.rows[changed?best.id:current.id].partition,objective:S.rows[changed?best.id:current.id].objective,discoveryLast:S.discoveryLast,calibrationLast:S.calibrationLast,validationLast:S.validationLast,released});
   }
  }
  const r=stream(t,unit.shift>0&&t>=switchAt),models=[fixed,staticRefit,active],actions=models.map(m=>action(m,r));
  const runCharges=economic?models.map(m=>c.structEconomyGroupCost*m.p.length):[0,0,0];
  if(commitment){const z=commitment.record,d=loss(c,action(commitment.current,r),r.x)-loss(c,action(commitment.next,r),r.x),g=c.structEconomyGroupCost*(commitment.current.p.length-commitment.next.p.length);z.decisionGain+=d;z.operatingGain+=g;z.discountedGain+=commitment.weight*(d+g);z.realizedNPV=z.discountedGain-z.switchCost-z.searchCost-z.extraAuditCost;z.requests++;commitment.weight*=c.structEconomyDiscount;if(t+1===holdUntil)z.complete=true;}
  actions.forEach((a,i)=>{const L=loss(c,a,r.x)+runCharges[i]+(i===2?charge+searchCharge:0);operatingCost[i]+=runCharges[i];acc[i].L+=L;acc[i].cov+=+(a!==2);acc[i].miss+=+(a===0&&r.x===1);acc[i].fp+=+(a===1&&r.x===0);block[i].L+=L;block[i].cov+=+(a!==2);});
  let auditEvent={};
  if(selective){
   const currentAction=proposal?action(proposal.current,r):null,nextAction=proposal?action(proposal.next,r):null,same=currentAction===nextAction;
   // One independent uniform draw: the base subset is an unbiased
   // training sample; additional audits target disagreements only.
   const u=auditRng(),propensity=proposal&&!same?c.structAuditDisagree:c.structAuditBase,training=u<c.structAuditBase,audited=u<propensity;
   audit.requested+=+audited;audit.training+=+training;
   const price=c.structAuditCost??0,charges=[0,training?price:0,audited?price:0];
   charges.forEach((v,i)=>{audit.costByPolicy[i]+=v;acc[i].L+=v;block[i].L+=v;});
   if(audited&&!training){audit.extraCost+=price;if(proposal)proposal.record.extraAuditCost+=price;}
   pending.push({time:t,row:audited?r:null,reveal:t+Math.max(1,c.delay),training,audited,propensity,same,currentAction,nextAction,proposalAt:proposal?.at??null});
   auditEvent={audited,training,propensity,auditCharges:charges,proposalAt:proposal?.at??null,agreement:proposal?same:null,...(economic?{currentAction,nextAction}: {})};
  }else pending.push({time:t,row:r,reveal:t+Math.max(1,c.delay)});
  events.push({t,actions,x:r.x,totalLosses:actions.map((a,i)=>loss(c,a,r.x)+runCharges[i]+(i===2?charge+searchCharge:0)+(auditEvent.auditCharges?.[i]??0)),partition:key(active.p),charge,released,fitLast:active.fitLast,...(economic?{searchCharge,runCharges,holdUntil,realization:commitment?.record.proposal??null,realizedDecisionGain:commitment?loss(c,action(commitment.current,r),r.x)-loss(c,action(commitment.next,r),r.x):null,realizedOperatingGain:commitment?c.structEconomyGroupCost*(commitment.current.p.length-commitment.next.p.length):null}:{}),...auditEvent});blockN++;
  if((t+1)%c.structPeriod===0||t===c.steps-1){trace.push({t:t+1,fixedLoss:block[0].L/blockN,refitLoss:block[1].L/blockN,regroupLoss:block[2].L/blockN,regroupCoverage:block[2].cov/blockN,groups:active.p.length,changes,released,...(economic?{searchCost,operatingCost:operatingCost[2],committed:+(t<holdUntil),netRealized:sum(realizations.map(v=>v.realizedNPV))}:{}),...(eventMode?{searches:updates.length,triggerAlarm:+(trigger.status().first!==null),triggerLooks:trigger.status().looks}:{}),...(selective?{auditRequested:audit.requested,auditReleased:audit.released,auditTraining:audit.trainingReleased}: {})});block=seq(3).map(()=>({L:0,cov:0}));blockN=0;}
 }
 if(economic&&proposal){proposal.record.status="horizon_exhausted";proposal.record.finished=c.steps;}
 const summary=["Фиксированная структура и модель","Фиксированная структура + калибровка","Динамическая перегруппировка"].map((policy,i)=>({policy,rep:unit.rep,shift:unit.shift,coverage:acc[i].cov/c.steps,loss:acc[i].L/c.steps,miss:acc[i].miss/c.steps,false:acc[i].fp/c.steps,changes:i===2?changes:0,reconfCost:i===2?cost:0,decisionLoss:(acc[i].L-(i===2?cost+searchCost:0)-operatingCost[i]-(selective?audit.costByPolicy[i]:0))/c.steps,...(economic?{searchCost:i===2?searchCost:0,operatingCost:operatingCost[i],netRealized:i===2?sum(realizations.map(v=>v.realizedNPV)):0,completedCommitments:i===2?realizations.filter(v=>v.complete).length:0}:{}),...(selective?{auditRate:(i===0?0:i===1?audit.training:audit.requested)/c.steps,trainingAuditRate:(i===0?0:audit.training)/c.steps,auditCost:audit.costByPolicy[i],auditCostPerRequest:audit.costByPolicy[i]/c.steps}: {}),...(eventMode?{searches:i===2?updates.length:0,triggerFirst:i===2?trigger.status().first:null}:{}),certified:false}));
 return {unit,summary,trace,updates,events,proposals,seed,testSeed,...(economic?{economics:{searchCost,operatingCost,realizations,holdUntil,discount:c.structEconomyDiscount,stableHorizon:c.structEconomyStableHorizon,drift:c.structEconomyDrift}}:{}),...(eventMode?{trigger:trigger.status()}:{}),...(selective?{audit:{...audit,seed:auditSeed,base:c.structAuditBase,disagree:c.structAuditDisagree}}:{}),switchAt,released,initialPartition:key(fixed.p),warning:"Смена зависимости моделируется циклической перестановкой идентичностей агентов. Все три политики видят одни наблюдения; аудиты восстанавливают полные счётчики после фиксированной задержки. Режим selective использует случайную базовую разметку для обучения и дополнительную разметку расхождений с известной вероятностью и заданной ценой; парный выигрыш оценивается по всем запросам с обратным взвешиванием. Истинные метки неразмеченных запросов используются только для синтетической итоговой оценки, не для обучения или допуска. Гистерезис и минимальное время между изменениями. В событийном режиме поиск запускает сигнал по условным парным моментам полных случайных аудитов; минимальный интервал между поисками сохранён. Допуск проверяется только на будущих аудитах после замораживания кандидата. Последовательный режим фиксирует две политики на время независимого накопления и выделяет бюджет всем запланированным проверкам. Опциональный свежий четвёртый блок проверяет парную экономию после цены реконфигурации; при сдвиге не гарантирует будущей окупаемости. При нестационарности границы валидации — эвристический критерий, не сертификат."+(economic?" Экономический режим: центрированная HT-оценка, двусторонний последовательный допуск, дисконтирование, цена поиска, смены, аудита и эксплуатации. Фиксированный горизонт после принятия; реализованная NPV относительно замороженной текущей политики вычисляется только для синтетической оценки. Ограничения на стационарность/TV-дрейф и прогноз горизонта задаются извне; не являются полевой гарантией.":"")};
}

// E2.45 reuses the physical stream and partition neighbourhood, not the legacy decision model.
export {source as structureSource,candidates as structureCandidates,residual as structureResidual};

// P0 static selection. Keep the historical structureStudy/dynamicStructure
// entry points for the frozen reference campaigns; the live optimization
// experiment uses this constrained version.
export function constrainedStructureStudy(raw,unit){
 const c=validateStructure(validateExt({...OPT_DEFAULTS,...raw,stress:"none",eta:0})),N=sum(c.groups),L=Math.max(c.b,c.f,c.d,c.c);
 const seed=seedFor(c.seed,101000+unit.rep*2),testSeed=seedFor(c.seed,101001+unit.rep*2),gen=source(c,seed),testGen=source(c,testSeed),n=c.structBlock,original=originalPartition(c.groups);
 const [discovery,calibration,validation]=split(seq(3*n).map(i=>gen(i)),n);
 const test=seq(c.structTest).map(i=>testGen(3*n+i)),start=performance.now();
 const S=chooseStructure(c,discovery,calibration,validation,original);
 const conditional=(model,rows)=>{
  const v=score(c,model,rows),N1=rows.filter(r=>r.x===1).length,N0=rows.length-N1;
  return {...v,N0,N1,fn:N1?v.miss*rows.length/N1:null,fp:N0?v.false*rows.length/N0:null};
 };
 const exact=N<=6?enumeratePartitions(N,c.structMax):null,K=exact?.length??S.models.length,alpha=c.alpha/(2*c.structReps);
 const calc=(model,base)=>{const v=structureBounds(c,{...base,...conditional(model,validation)},K,alpha);return {...v,objective:c.structRiskWeight*v.upperRisk/L+c.structCoverageWeight*(1-v.tight)+c.structDependenceWeight*v.dependence+c.structCostWeight*v.cost/Math.max(1,c.agentCost*N+c.groupCost*N)+(c.structReconfWeight??0)*v.dist};};
 const candidates=S.rows.map((r,i)=>calc(S.models[i],r));
 const pick=rows=>rows.filter(r=>r.status==="feasible").sort((a,b)=>a.upperRisk-b.upperRisk||a.cost-b.cost||a.objective-b.objective||a.partition.localeCompare(b.partition))[0]??null;
 const valid=candidates.filter(r=>r.status==="feasible"),flags=paretoFlags(valid.map(r=>({...r,nonCoverage:1-r.tight})),["upperRisk","nonCoverage","dependence","cost",...((c.structReconfWeight??0)>0?["dist"]:[])]);
 candidates.forEach(r=>r.pareto=false);valid.forEach((r,i)=>r.pareto=flags[i]);
 const best=pick(candidates),ids=[S.original,S.cmi,best?.id??null],names=["Исходная структура (контроль)","Минимум остаточной CMI (контроль)","Оптимизация с ограничениями"];
 const summary=ids.map((id,i)=>{
  if(id===null)return {policy:names[i],candidate:null,selected:false,status:"no_certified_candidate",loss:null,coverage:null,fn:null,fp:null,certified:false};
  const v=candidates[id],metrics=conditional(S.models[id],test);
  return {policy:names[i],candidate:id,partition:v.partition,...metrics,validationObjective:v.objective,dependence:v.dependence,cost:v.cost,status:v.status,selected:i===2,certified:false,tight:v.tight,upperRisk:v.upperRisk,fnUpper:v.fnUpper,fpUpper:v.fpUpper,robustRadius:v.robustRadius,certificateScope:v.certificateScope};
 });
 let gain=null;
 if(best){
  const A=S.models[S.original],B=S.models[best.id],diff=test.map(r=>loss(c,action(A,r),r.x)-loss(c,action(B,r),r.x)),m=mean(diff),h=L*Math.sqrt(2*Math.log(2/alpha)/diff.length);
  gain={mean:m,lo:Math.max(-L,m-h),hi:Math.min(L,m+h),N:diff.length,scope:"independent_test_paired_hoeffding"};
  Object.assign(summary[2],{gain:gain.mean,gainLow:gain.lo,gainHigh:gain.hi});
 }
 const searchMs=performance.now()-start,diagnostics=ids.flatMap((id,i)=>id===null?[]:structureDiagnostics(S.models[id].p,test).map(v=>({policy:names[i],...v})));
 // Small-N exact constrained benchmark: common validation radius and same
 // gates/objective. Reference does not enter selected policy or test.
 let benchmark=null;
 if(exact&&c.structSearch!=="exact"){
  const all=exact.map((partition,id)=>{
   const model=fit(c,partition,calibration),cost=c.agentCost*N+c.groupCost*partition.length,dependence=residual(S.holdout,partition),dist=partitionDistance(partition,original);
   const v=calc(model,{id,partition:partition.map(g=>g.map(j=>j+1).join(",")).join(" | "),cost,dependence,dist});
   const objective=c.structRiskWeight*v.upperRisk/L+c.structCoverageWeight*(1-v.tight)+c.structDependenceWeight*dependence+c.structCostWeight*cost/Math.max(1,c.agentCost*N+c.groupCost*N)+(c.structReconfWeight??0)*dist;
   return {...v,objective};
  });
  const exactBest=pick(all),V=all.filter(r=>r.status==="feasible"),F=paretoFlags(V.map(r=>({...r,nonCoverage:1-r.tight})),["upperRisk","nonCoverage","dependence","cost",...((c.structReconfWeight??0)>0?["dist"]:[])]),front=V.filter((_,i)=>F[i]),found=new Set(candidates.map(r=>r.partition));
  benchmark={universe:all.length,found:candidates.length,exactFront:front.length,foundFront:candidates.filter(r=>r.pareto).length,exactFrontFound:front.filter(r=>found.has(r.partition)).length,regret:best?finiteObjectiveGap(best.upperRisk,exactBest?.upperRisk??null):null,exactBest:exactBest?.partition??null,foundBest:best?.partition??null,referenceFront:front,scope:"finite_constrained_bound_objective"};
 }
 const optimization={bestId:best?.id??null,objective:best?.upperRisk??null,objectiveGap:best?(c.structSearch==="exact"?0:benchmark?.regret??null):null,trueRiskGap:null,status:!best?"no_certified_candidate":c.structSearch==="exact"?"exact_finite_bound_objective":benchmark?"bounded_by_exact_reference":"best_found",universe:exact?.length??null,evaluated:candidates.length,operationalApproval:false};
 return {unit,summary,trace:candidates,candidates,cmiGraph:S.holdout,evolution:S.evolution,benchmark,diagnostics,searchMs,chosen:ids,seed,testSeed,split:{discovery:n,calibration:n,validation:n,test:c.structTest},counts:ids.map(i=>i===null?null:S.models[i].counts),gain,optimization,warning:"P0: фиксированные правила, независимая iid валидация, одновременные границы риска/автоматизации/FN/FP; затем независимый тест. CMI не доказывает независимость. Веса используются только при равных границе потерь и стоимости; обязательные ограничения не компенсируются. Предметная безопасность и устойчивость не подтверждены. Исторический неограниченный эксперимент сохранён отдельно."};
}

// P1 optional comparison of the four search archives, only where the exact
// partition universe is known. Every algorithm uses the same fixed data and
// common validation radius over that universe; no test outcomes in comparison.
export function compareConstrainedSearches(c,unit,primary){
 return ["exact","graph","local","nsga2"].map(algorithm=>{
  const r=algorithm===c.structSearch?primary:constrainedStructureStudy({...c,structSearch:algorithm},unit);
  const v=r.optimization,b=r.benchmark,front=r.candidates.filter(x=>x.pareto&&x.status==="feasible");
  return {algorithm,rep:unit.rep,status:v.status,objective:v.objective,gap:v.objectiveGap,universe:v.universe,evaluated:v.evaluated,front:front.length,exactFront:b?.exactFront??(algorithm==="exact"?front.length:null),exactFrontFound:b?.exactFrontFound??(algorithm==="exact"?front.length:null),selected:r.summary.find(x=>x.selected)?.partition??null,searchMs:r.searchMs,seed:r.seed,testSeed:r.testSeed,scope:"same_frozen_blocks_common_validation_universe_not_equal_work"};
 });
}

// Frozen discovery archive for P2; never reads validation or test observations.
export function optimizationArchive(c,discovery,original,budget,seed){
 const N=sum(c.groups),graph=graphOf(discovery,N),cfg={...c,structMax:Math.min(N,c.structMax)},L=Math.max(c.b,c.f,c.d,c.c);
 let ps=candidates(graph,original,cfg),evolution=null;
 if(cfg.structSearch==="exact")return {partitions:ps,graph,evolution,full:true};
 if(cfg.structSearch==="nsga2"){
  const cut=Math.floor(discovery.length/2),train=discovery.slice(0,cut),check=discovery.slice(cut);
  if([0,1].every(x=>train.filter(r=>r.x===x).length>=2)){
   const r=evolvePartitions({N,max:cfg.structMax,seeds:ps.slice(0,budget),population:Math.min(cfg.structPopulation,budget),generations:cfg.structGenerations,budget,mutation:cfg.structMutation,rng:random(seed),neighbours:partitionNeighbours,objective:p=>{
    const v=score(cfg,fit(cfg,p,train),check);
    return [v.loss/L,1-v.coverage,residual(graph,p),(cfg.agentCost*N+cfg.groupCost*p.length)/Math.max(1,cfg.agentCost*N+cfg.groupCost*N)];
   }});
   ps=r.partitions;evolution=r.history;
  }
 }
 return {partitions:ps.slice(0,budget),graph,evolution,full:false};
}
export {fit as fitOptimizationPartition};

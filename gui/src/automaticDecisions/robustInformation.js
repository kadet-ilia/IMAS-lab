// E2.46: static hidden class, joint ternary potential responses, finite resources.
// Robust rectangular continuation and exact evaluation of fixed policies on a
// common class-conditional TV outer set are deliberately separate.
import {validateExt,lawsExt,loss,select,seedFor,draw} from "./extendedModel.js";
import {random,multinomial} from "./kernel.js";
import {oneSidedBinomial,technicalAllowed,SAFE_DEFAULTS} from "./safeDecision.js";
export const VOI_DEFAULTS={voiSources:"",voiTime:6,voiUnits:6,voiTV:0,voiShift:0.1,voiReps:1,voiGlobal:"pointwise"};
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),clip=x=>Math.max(0,Math.min(1,x)),real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h,int=(v,l,h)=>Number.isSafeInteger(v)&&v>=l&&v<=h;
const mix=(c,a)=>(1-c.prior)*a[0]+c.prior*a[1],EPS=1e-10;
const digits=(i,b,N)=>seq(N).map(g=>Math.floor(i/b**g)%b);
const norm=a=>{const s=sum(a);if(!(s>0)||Math.abs(s-1)>1e-8||a.some(v=>!Number.isFinite(v)||v<0))throw Error("Некорректный вероятностный закон");return a.map(v=>v/s);};
export function validateVOI(raw){
 const c=validateExt({...SAFE_DEFAULTS,...VOI_DEFAULTS,...raw,stress:"none",eta:0}),N=sum(c.groups);
 if(!int(N,1,6)||!int(c.m,100,100000)||!int(c.queryBudget,0,6)||!int(c.voiTime,0,60)||!int(c.voiUnits,0,1000)||!real(c.queryCost,0,1000)||!real(c.waitCost,0,1000)||!real(c.safetyRisk,0,1000)||!real(c.safeRiskCap,0,1000)||!int(c.safeMinDelivered,0,N)||typeof c.safeAction0!=="boolean"||typeof c.safeAction1!=="boolean"||!real(c.safeFN,0,1)||!real(c.safeFP,0,1)||!["pointwise","class_errors"].includes(c.voiGlobal)||!real(c.voiTV,0,1)||!real(c.voiShift,0,1)||!int(c.voiReps,1,30)||!int(c.steps,100,20000))throw Error("E2.46: 1–6 агентов, допустимые бюджеты и параметры безопасности");
 let A;try{A=typeof c.voiSources==="string"?(c.voiSources.trim()?JSON.parse(c.voiSources):null):c.voiSources;}catch{throw Error("Некорректный JSON источников E2.46");}
 if(A===null||A===undefined)A=seq(N).map(i=>({name:"Агент "+(i+1),cost:c.queryCost,delay:1,units:1,drop0:c.drop,drop1:c.drop}));
 if(!Array.isArray(A)||A.length!==N)throw Error("Спецификация должна содержать по одному источнику на агента");
 A=A.map((a,i)=>({...a,name:a?.name??"Агент "+(i+1),drop0:a?.drop0??c.drop,drop1:a?.drop1??c.drop}));
 if(A.some(a=>typeof a.name!=="string"||!a.name.trim()||a.name.length>80||!real(a.cost,0,1000)||!int(a.delay,1,60)||!int(a.units,1,1000)||!real(a.drop0,0,1)||!real(a.drop1,0,1))||new Set(A.map(a=>a.name)).size!==N)throw Error("Некорректные характеристики индивидуальных источников");
 const level=c.alpha/(8*4**N);if(level<1e-14||level>.5)throw Error("Уровень отдельной границы вне численного диапазона");
 return {...c,voiSources:JSON.stringify(A),sources:A};
}
// Group model generates full binary vectors; source-specific missingness may
// depend on the class. Calibration and decision models do not factorize.
export function potentialLaw(c){
 const N=c.sources.length,S=3**N,q=lawsExt(c).nominal,P=[seq(S).map(()=>0),seq(S).map(()=>0)],comb=(n,k)=>{let r=1;for(let j=1;j<=k;j++)r=r*(n-j+1)/j;return r;};
 for(let x=0;x<2;x++)for(let i=0;i<2**N;i++){
  const bits=digits(i,2,N);let off=0,p=1;
  for(let g=0;g<c.groups.length;g++){const n=c.groups[g],k=sum(bits.slice(off,off+n));off+=n;p*=q[x][g][k]/comb(n,k);}
  if(p===0)continue;
  for(let mask=0;mask<2**N;mask++){let z=0,w=p;for(let j=0;j<N;j++){const d=x?c.sources[j].drop1:c.sources[j].drop0,missing=!!(mask>>j&1);z+=(missing?2:bits[j])*3**j;w*=missing?d:1-d;}P[x][z]+=w;}
 }
 return P.map(norm);
}
export function eventTable(c,counts){
 const N=c.sources.length,S=3**N,H=4**N;
 if(!Array.isArray(counts)||counts.length!==2||counts.some(a=>a.length!==S||a.some(v=>!int(v,0,c.m))||sum(a)!==c.m))throw Error("Некорректные полные калибровочные счётчики");
 const states=seq(H).map(i=>{const a=digits(i,4,N),asked=a.map((v,j)=>v?j:-1).filter(j=>j>=0),time=sum(asked.map(j=>c.sources[j].delay)),units=sum(asked.map(j=>c.sources[j].units)),cost=sum(asked.map(j=>c.sources[j].cost+c.waitCost*c.sources[j].delay));return {id:i,a,asked,time,units,cost,delivered:a.filter(v=>v===1||v===2).length,n:[0,0]};});
 // Each complete response contributes to every subset of asked sources.
 for(let i=0;i<S;i++){const a=digits(i,3,N);for(let mask=0;mask<2**N;mask++){let id=0;for(let j=0;j<N;j++)if(mask>>j&1)id+=(a[j]+1)*4**j;for(let x=0;x<2;x++)states[id].n[x]+=counts[x][i];}}
 const level=c.alpha/(8*H),statTV=Math.min(1,Math.sqrt((S*Math.log(2)+Math.log(4/c.alpha))/(2*c.m))),radius=Math.min(1,statTV+c.voiTV),cache=new Map();
 function cp(k){if(!cache.has(k))cache.set(k,oneSidedBinomial(k,c.m,level));return cache.get(k);}
 for(const s of states){
  s.box=s.n.map(k=>s.id===0?[1,1]:[Math.max(0,k/c.m-radius,cp(k)[0]-c.voiTV),Math.min(1,k/c.m+radius,cp(k)[1]+c.voiTV)]);
  s.mass=[mix(c,s.box.map(a=>a[0])),mix(c,s.box.map(a=>a[1]))];s.nominalMass=mix(c,s.n)/c.m;
  const [l0,h0]=s.box[0],[l1,h1]=s.box[1],a=c.prior*l1+(1-c.prior)*h0,b=c.prior*h1+(1-c.prior)*l0;
  s.lo=a>0?c.prior*l1/a:0;s.hi=b>0?c.prior*h1/b:1;
  const nominal=s.nominalMass>0?c.prior*s.n[1]/(c.m*s.nominalMass):c.prior;
  const cap=Math.min(c.c,c.safetyRisk,c.safeRiskCap),act=select({...c,c:cap},s.lo,s.hi);
  s.stop=technicalAllowed(c,act,s.delivered)?act:2;
  s.stopUpper=s.stop===2?c.c:s.stop===0?c.b*s.hi:c.f+(c.d-c.f)*s.lo;
  s.stopLower=s.stop===2?c.c:s.stop===0?c.b*s.lo:c.f+(c.d-c.f)*s.hi;
  s.stopNominal=(1-nominal)*loss(c,s.stop,0)+nominal*loss(c,s.stop,1);
 }
 return {states,level,statTV,radius};
}
// Conditional outcome intervals are obtained from joint child masses and their
// complement in the parent; zero denominators never imply certain evidence.
export function queryBox(c,T,id,j){
 const s=T.states[id],next=seq(3).map(y=>id+(y+1)*4**j),a=next.map(i=>T.states[i]);
 const lo=a.map((v,i)=>{const others=sum(a.map((w,k)=>k===i?0:w.mass[1])),d=v.mass[0]+others;return Math.max(0,d>0?v.mass[0]/d:0,s.mass[1]>0?v.mass[0]/s.mass[1]:0);});
 const hi=a.map((v,i)=>{const others=sum(a.map((w,k)=>k===i?0:w.mass[0])),d=v.mass[1]+others;return Math.min(1,d>0?v.mass[1]/d:1,s.mass[0]>0?v.mass[1]/s.mass[0]:1);});
 // A conservative fallback for an inconsistent confidence region (including
 // numerical roundoff). No automatic permission is created by this fallback.
 const invalid=lo.some((v,i)=>v>hi[i]+EPS)||sum(lo)>1+EPS||sum(hi)<1-EPS;
 const p=s.nominalMass>0?norm(a.map(v=>v.nominalMass/s.nominalMass)):[1/3,1/3,1/3];
 return {next,lo:invalid?[0,0,0]:lo,hi:invalid?[1,1,1]:hi,p,invalid};
}
export function boxExtreme(values,lo,hi,maximize=true){
 const p=lo.slice(),order=seq(p.length).sort((a,b)=>(maximize?values[b]-values[a]:values[a]-values[b])||a-b);let r=1-sum(p);
 for(const i of order){const d=Math.min(Math.max(0,r),Math.max(0,hi[i]-p[i]));p[i]+=d;r-=d;}
 if(Math.abs(r)>1e-8)throw Error("Пустая условная область");
 // Floating point outward padding is numerical protection, not interval arithmetic.
 return dot(p,values)+(maximize?1:-1)*EPS*Math.max(1,...values.map(Math.abs));
}
export function tvExtreme(p,v,r,maximize=true){
 if(!maximize)return -tvExtreme(p,v.map(x=>-x),r,true);
 const order=seq(p.length).sort((a,b)=>v[a]-v[b]||a-b),q=p.slice(),top=order.at(-1);let rest=Math.min(r,1-q[top]);
 for(const j of order){if(j===top||rest<=0)break;const d=Math.min(q[j],rest);q[j]-=d;q[top]+=d;rest-=d;}
 return dot(q,v);
}
export function allowedQueries(c,s){return seq(c.sources.length).filter(j=>!s.a[j]&&s.asked.length<c.queryBudget&&s.time+c.sources[j].delay<=c.voiTime&&s.units+c.sources[j].units<=c.voiUnits);}
const MODES=["stop","cyclic_nominal","active_nominal","cyclic_robust","active_robust"];
export function solveVOI(c,T,mode){
 const robust=mode.endsWith("robust"),cyclic=mode.startsWith("cyclic"),nodes=Array(T.states.length).fill(null),evalCache=new Map();
 function solve(id){
  if(nodes[id])return nodes[id];const s=T.states[id],sv=robust?s.stopUpper:s.stopNominal;
  let best={id,value:sv,action:s.stop,query:null,options:[],stopUpper:s.stopUpper,stopLower:s.stopLower,stopNominal:s.stopNominal};
  let A=mode==="stop"?[]:allowedQueries(c,s);
  if(cyclic)A=A.slice(0,1);
  for(const j of A){
   const b=queryBox(c,T,id,j),v=b.next.map(k=>solve(k).value),cost=c.sources[j].cost+c.waitCost*c.sources[j].delay,upper=cost+boxExtreme(v,b.lo,b.hi),value=robust?upper:cost+dot(b.p,v);
   const op={query:j,cost,value,upper,lo:b.lo,hi:b.hi,p:b.p,next:b.next,invalid:b.invalid};best.options.push(op);
   if(value<best.value-1e-9)best={...best,value,action:null,query:j};
  }
  nodes[id]=best;return best;
 }
 const root=solve(0);
 // Same rectangular adversary evaluates every frozen policy, including nominal.
 function bound(id,maximize){
  const k=id+":"+maximize;if(evalCache.has(k))return evalCache.get(k);
  const a=solve(id),s=T.states[id];let v;
  if(a.query===null)v=maximize?s.stopUpper:s.stopLower;
  else{const b=queryBox(c,T,id,a.query),src=c.sources[a.query];v=src.cost+c.waitCost*src.delay+boxExtreme(b.next.map(i=>bound(i,maximize)),b.lo,b.hi,maximize);}
  evalCache.set(k,v);return v;
 }
 const rectangularUpper=bound(0,true),rectangularLower=bound(0,false);
 const rootOptions=root.options.map(op=>{
  const b=queryBox(c,T,0,op.query),queryUpper=op.cost+boxExtreme(b.next.map(i=>bound(i,true)),b.lo,b.hi),queryLower=op.cost+boxExtreme(b.next.map(i=>bound(i,false)),b.lo,b.hi,false);
  return {...op,queryUpper,queryLower,minimaxVOI:root.stopUpper-queryUpper,uniformVOILower:root.stopLower-queryUpper};
 });
 return {mode,root,rootOptions,nodes,rectangularUpper,rectangularLower};
}
export function executeVOI(c,P,full){
 let id=0,queries=0,time=0,units=0,cost=0;const queried=[];
 for(;;){const node=P.nodes[id];if(!node)throw Error("Неопределённая ветвь политики");if(node.query===null)return {id,action:node.action,queries,time,units,cost,queried};
  const j=node.query,src=c.sources[j];if(queried.includes(j)||queries>=c.queryBudget||time+src.delay>c.voiTime||units+src.units>c.voiUnits)throw Error("Нарушение ресурса");
  queried.push(j);queries++;time+=src.delay;units+=src.units;cost+=src.cost+c.waitCost*src.delay;id+=(full[j]+1)*4**j;
 }
}
function outcomeTable(c,P){
 return seq(3**c.sources.length).map(i=>executeVOI(c,P,digits(i,3,c.sources.length)));
}
function policyMetrics(c,T,results,P){
 const A=[0,1].map(x=>[0,1,2].map(a=>sum(P[x].map((p,i)=>results[i].action===a?p:0))));
 const terminal=new Map();
 for(let i=0;i<results.length;i++){const r=results[i],v=terminal.get(r.id)??[0,0];for(let x=0;x<2;x++)v[x]+=P[x][i];terminal.set(r.id,v);}
 let violation=0,unsafe=0;
 for(const [id,p] of terminal){const s=T.states[id],a=s.stop,m=mix(c,p);if(a===2||m<=0)continue;
  const posterior=c.prior*p[1]/m,risk=(1-posterior)*loss(c,a,0)+posterior*loss(c,a,1),other=(1-posterior)*loss(c,1-a,0)+posterior*loss(c,1-a,1);
  if(risk>Math.min(c.c,c.safetyRisk,c.safeRiskCap)+1e-9||risk>=other||!technicalAllowed(c,a,s.delivered))violation+=m;
  if(posterior<s.lo-1e-9||posterior>s.hi+1e-9)unsafe+=m;
 }
 return {loss:mix(c,P.map((p,x)=>dot(p,results.map(r=>loss(c,r.action,x)+r.cost)))),decisionLoss:mix(c,A.map((p,x)=>dot(p,[0,1,2].map(a=>loss(c,a,x))))),coverage:mix(c,A.map(a=>a[0]+a[1])),fn:A[1][0],fp:A[0][1],miss:c.prior*A[1][0],false:(1-c.prior)*A[0][1],queries:mix(c,P.map(p=>dot(p,results.map(r=>r.queries)))),delay:mix(c,P.map(p=>dot(p,results.map(r=>r.time)))),units:mix(c,P.map(p=>dot(p,results.map(r=>r.units)))),violation,posteriorViolation:unsafe};
}
function fixedBounds(c,T,results,hat){
 const v=[0,1].map(x=>results.map(r=>loss(c,r.action,x)+r.cost)),a=results.map(r=>+(r.action!==2)),fn=results.map(r=>+(r.action===0)),fp=results.map(r=>+(r.action===1));
 const worst=mix(c,hat.map((p,x)=>tvExtreme(p,v[x],T.radius))),best=mix(c,hat.map((p,x)=>tvExtreme(p,v[x],T.radius,false)));
 return {fixedUpper:worst,fixedLower:best,fnUpper:tvExtreme(hat[1],fn,T.radius),fpUpper:tvExtreme(hat[0],fp,T.radius),coverageLower:mix(c,hat.map(p=>tvExtreme(p,a,T.radius,false)))};
}
export function robustVOIStudy(raw,rep=0){
 const c=validateVOI(raw),calSeed=seedFor(c.seed,146000+3*rep),testSeed=seedFor(c.seed,146001+3*rep),truth=potentialLaw(c),rng=random(calSeed),counts=truth.map(p=>multinomial(c.m,p,rng)),hat=counts.map(a=>a.map(v=>v/c.m)),T=eventTable(c,counts);
 // Shift is a fixed mixture with the law under inverted responses (0/1),
 // missing remains missing. Actual TV is audited, never passed to solver.
 const N=c.sources.length,S=3**N,flip=i=>sum(digits(i,3,N).map((v,j)=>(v===2?2:1-v)*3**j)),stress=truth.map(p=>norm(p.map((v,i)=>(1-c.voiShift)*v+c.voiShift*p[flip(i)])));
 const policies=MODES.map(mode=>{const p=solveVOI(c,T,mode),results=outcomeTable(c,p),bounds=fixedBounds(c,T,results,hat),eligible=c.voiGlobal!=="class_errors"||bounds.fnUpper<=c.safeFN+EPS&&bounds.fpUpper<=c.safeFP+EPS;
  return {...p,results,...bounds,eligible,upper:Math.min(bounds.fixedUpper,p.rectangularUpper),nominal:policyMetrics(c,T,results,hat),actual:policyMetrics(c,T,results,truth),stressed:policyMetrics(c,T,results,stress)};
 });
 // Include structural all-escalation even if an automatic stop is admissible.
 const esc={mode:"escalate",root:{id:0,query:null,action:2,value:c.c},rootOptions:[],nodes:[{id:0,query:null,action:2,value:c.c}],rectangularUpper:c.c,rectangularLower:c.c};
 const er=outcomeTable(c,esc);
 // Structural escalation must not reuse the state's automatic action in audit.
 const metricEsc=P=>({loss:c.c,decisionLoss:c.c,coverage:0,fn:0,fp:0,miss:0,false:0,queries:0,delay:0,units:0,violation:0,posteriorViolation:0});
 policies.push({...esc,results:er,...fixedBounds(c,T,er,hat),eligible:true,upper:c.c,nominal:metricEsc(hat),actual:metricEsc(truth),stressed:metricEsc(stress)});
 const eligible=policies.filter(p=>p.eligible),rank=(a,b)=>a.fixedUpper-b.fixedUpper||a.rectangularUpper-b.rectangularUpper||MODES.indexOf(a.mode)-MODES.indexOf(b.mode);
 const selected=eligible.slice().sort(rank)[0],rectSelected=eligible.slice().sort((a,b)=>a.rectangularUpper-b.rectangularUpper||rank(a,b))[0];
 const tv=P=>P.map((p,x)=>sum(p.map((v,i)=>Math.abs(v-hat[x][i])))/2),shiftTV=stress.map((p,x)=>sum(p.map((v,i)=>Math.abs(v-truth[x][i])))/2);
 const audit=P=>{const masses=eventTableMass(P,N),outside=T.states.some((s,i)=>s.box.some((b,x)=>masses[x][i]<b[0]-1e-9||masses[x][i]>b[1]+1e-9));return {tv:tv(P),eventContained:!outside,tvContained:tv(P).every(v=>v<=T.radius+1e-9)};};
 const nominalAudit=audit(truth),stressAudit=audit(stress);
 const cdf=truth.map(p=>{let s=0;return p.map(v=>s+=v);}),rg=random(testSeed),acc=policies.map(()=>0),trace=[];
 for(let i=0;i<c.steps;i++){const x=+(rg()<c.prior),k=draw(cdf[x],rg());policies.forEach((p,j)=>{const r=p.results[k];acc[j]+=loss(c,r.action,x)+r.cost;});if((i+1)%Math.max(1,Math.floor(c.steps/50))===0||i+1===c.steps)trace.push({t:i+1,immediateLoss:acc[0]/(i+1),passiveLoss:acc[1]/(i+1),activeLoss:acc[2]/(i+1),robustLoss:acc[4]/(i+1),selectedLoss:acc[policies.indexOf(selected)]/(i+1)});}
 const summary=policies.map((p,i)=>({policy:p.mode,...p.actual,nominalValue:p.nominal.loss,mcLoss:acc[i]/c.steps,stressLoss:p.stressed.loss,stressCoverage:p.stressed.coverage,stressViolation:p.stressed.violation,fixedUpper:p.fixedUpper,fixedLower:p.fixedLower,rectangularUpper:p.rectangularUpper,rectangularLower:p.rectangularLower,upper:p.upper,fnUpper:p.fnUpper,fpUpper:p.fpUpper,coverageLower:p.coverageLower,eligible:p.eligible,selected:p===selected,rectSelected:p===rectSelected,rootQuery:p.root.query,states:p.nodes.filter(Boolean).length,unsafe:p.actual.violation}));
 return {appliedModel:c,rep,summary,trace,counts,truth,stress,hat,states:T.states,level:T.level,statTV:T.statTV,radius:T.radius,policies,selected:selected.mode,rectSelected:rectSelected.mode,calSeed,testSeed,nominalAudit,stressAudit,shiftTV,externalTVValid:shiftTV.every(v=>v<=c.voiTV+1e-9),warning:"E2.46: статическое состояние в течение запроса, один запрос на источник; полный совместный закон потенциальных ответов (включая отсутствие ответа). Две разные постановки: прямоугольная оболочка условных вероятностей и фиксированная классовая TV-область. Выбор среди конечного семейства по точному TV-критерию; не глобальный фиксированный минимакс. CP+TV для поточечного допуска, общий статистический бюджет на все истории. Дрейф задаётся внешней TV-границей; истинный закон используется только после построения политик. Гарантия условна, не сертификат сквозной обработки оператором."};
}
function eventTableMass(P,N){
 const out=[seq(4**N).map(()=>0),seq(4**N).map(()=>0)];
 for(let i=0;i<3**N;i++){const a=digits(i,3,N);for(let mask=0;mask<2**N;mask++){let id=0;for(let j=0;j<N;j++)if(mask>>j&1)id+=(a[j]+1)*4**j;for(let x=0;x<2;x++)out[x][id]+=P[x][i];}}
 return out;
}

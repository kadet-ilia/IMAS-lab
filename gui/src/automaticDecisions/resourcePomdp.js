// E2.28: resource-constrained selection under a changing hidden common regime.
// Risk vectors are unnormalized joint masses conditional on initial Z.
// The mixture weight is unknown but fixed; no independent rectangularization.
import {loss} from "./extendedModel.js";
const int=(x,l,h)=>Number.isInteger(x)&&x>=l&&x<=h,real=(x,l,h)=>Number.isFinite(x)&&x>=l&&x<=h;
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),clip=x=>Math.max(0,Math.min(1,x)),band=(x,r)=>[clip(x-r),clip(x+r)];
const weighted=(a,w)=>(1-w)*a[0]+w*a[1];
const worst=(a,W)=>Math.max(...W.map(w=>weighted(a,w)));
const stateX=i=>i%2,stateZ=i=>i>>1;
class Budget extends Error{}
export function validateResourcePomdp(c){
 if(!int(c.pomdpHorizon,1,30)||!int(c.pomdpResourceDepth,1,10)||!int(c.pomdpControlNodes,1000,250000)||!int(c.pomdpResourceBudget,0,10000)||!int(c.pomdpResourceQueries,0,30)||!real(c.pomdpTolerance,1e-6,1000)||typeof c.pomdpRepeat!=="boolean"||typeof c.pomdpIntervention!=="boolean"||![c.p01,c.p10,c.transitionRadius,c.pomdpRegimePrior,c.pomdpRegimeRadius,c.pomdpRegime01,c.pomdpRegime10].every(v=>real(v,0,1))||!real(c.waitCost,0,1000)||!real(c.safetyRisk,0,1000)||!Array.isArray(c.pomdpAgents)||!int(c.pomdpAgents.length,1,6))throw Error("Ресурсная POMDP: 1–30 тактов, 1–6 источников, конечные целочисленные бюджеты");
 if(c.pomdpIntervention&&(!int(c.pomdpControlDelay,1,10)||!real(c.pomdpControlCost,0,1000)||![c.pomdpControlP01,c.pomdpControlP10,c.pomdpControlRadius].every(v=>real(v,0,1))))throw Error("Некорректное действие сдерживания");
 const names=new Set(["Ожидание","Сдерживание"]);
 for(const a of c.pomdpAgents){
  if(!a||typeof a.name!=="string"||!a.name.trim()||a.name.length>80||names.has(a.name)||![a.u0,a.u1,a.availability,a.radius].every(v=>real(v,0,1))||!int(a.delay,1,10)||!real(a.cost,0,1000)||["p01","p10","transitionRadius"].some(k=>a[k]!==undefined&&!real(a[k],0,1)))throw Error("Некорректные вероятности, задержка или стоимость источника");
  for(const [k,l,h] of [["quota",0,30],["capacity",1,1000],["initialTokens",0,a.capacity??30],["refill",0,1000],["units",1,1000],["cooldown",0,30],["initialBusy",0,30]])if(a[k]!==undefined&&!int(a[k],l,h))throw Error("Некорректный ресурс источника: "+k);
  for(const k of ["regimeU0","regimeU1","regimeAvailability","regimeP01","regimeP10"])if(a[k]!==undefined&&(!Array.isArray(a[k])||a[k].length!==2||a[k].some(v=>!real(v,0,1))))throw Error("Два значения вероятности в скрытых режимах: "+k);
  for(const [k,center] of [["regimeU0",a.u0],["regimeU1",a.u1],["regimeP01",a.p01??c.p01],["regimeP10",a.p10??c.p10]])if(a[k]&&a[k].some(v=>Math.abs(v-center)>(k.startsWith("regimeU")?a.radius:a.transitionRadius??c.transitionRadius)+1e-12))throw Error("Вероятность режима вне заданного интервала: "+k);
  if(a.busy!==undefined&&(!Array.isArray(a.busy)||a.busy.length>30||a.busy.some((v,i)=>!Array.isArray(v)||v.length!==2||!int(v[0],0,30)||!int(v[1],1,30)||v[0]>=v[1]||i>0&&v[0]<a.busy[i-1][1])))throw Error("busy: непересекающиеся упорядоченные интервалы [начало,конец) в тактах");
  names.add(a.name);
 }
 return c;
}
function transition(a,c){
 // X and Z transitions independent conditional on current (X,Z), action.
 const M=seq(4).map(i=>seq(4).map(j=>{
  const z=stateZ(i),x=stateX(i),nextX=stateX(j),nextZ=stateZ(j),q=x?1-a.P10[z]:a.P01[z],r=z?1-c.pomdpRegime10:c.pomdpRegime01;
  return (nextX?q:1-q)*(nextZ?r:1-r);
 }));
 let T=seq(4).map(i=>seq(4).map(j=>+(i===j)));
 for(let t=0;t<a.delay;t++)T=T.map(row=>seq(4).map(j=>sum(row.map((v,k)=>v*M[k][j]))));
 return T;
}
export function resourceActions(c){
 const rates=(p,q,r)=>({P01:band(p,r),P10:band(q,r).reverse()});
 const a=[{kind:"wait",name:"Ожидание",delay:1,cost:0,...rates(c.p01,c.p10,c.transitionRadius)}];
 c.pomdpAgents.forEach((v,index)=>{
  const p=v.p01??c.p01,q=v.p10??c.p10,r=v.transitionRadius??c.transitionRadius,capacity=v.capacity??30;
  a.push({...v,kind:"query",index,quota:Math.min(c.pomdpRepeat?30:1,v.quota??30),capacity,initialTokens:v.initialTokens??capacity,refill:v.refill??0,units:v.units??1,cooldown:v.cooldown??0,initialBusy:v.initialBusy??0,busy:v.busy??[],P01:v.regimeP01??band(p,r),P10:v.regimeP10??band(q,r).reverse(),U0:v.regimeU0??band(v.u0,v.radius),U1:v.regimeU1??band(v.u1,v.radius).reverse(),AV:v.regimeAvailability??[v.availability,v.availability]});
 });
 if(c.pomdpIntervention)a.push({kind:"control",name:"Сдерживание",delay:c.pomdpControlDelay,cost:c.pomdpControlCost,...rates(c.pomdpControlP01,c.pomdpControlP10,c.pomdpControlRadius)});
 return a.map(v=>({...v,T:transition(v,c),O:seq(4).map(i=>{
  if(v.kind!=="query")return [1];
  const z=stateZ(i),u=(stateX(i)?v.U1:v.U0)[z],av=v.AV[z];
  return [av*(1-u),av*u,1-av];
 })}));
}
export function initialResources(c,A){
 const a=A.filter(v=>v.kind==="query");
 return {time:0,budget:c.pomdpResourceBudget,queries:c.pomdpResourceQueries,tokens:a.map(v=>v.initialTokens),counts:a.map(()=>0),ready:a.map(v=>v.initialBusy)};
}
export function resourceBlocks(c,a,r){
 const v=[];
 if(r.time+a.delay>c.pomdpHorizon)v.push("horizon");
 if(a.kind!=="query")return v;
 const i=a.index;
 if(r.queries<=0)v.push("queryBudget");
 if(r.budget<a.units)v.push("unitBudget");
 if(r.tokens[i]<a.units)v.push("tokens");
 if(r.counts[i]>=a.quota)v.push("quota");
 if(r.time<r.ready[i])v.push("cooldown");
 if(a.busy.some(([l,h])=>r.time<h&&r.time+a.delay>l))v.push("busy");
 return v;
}
export function resourceAllowed(c,a,r){return resourceBlocks(c,a,r).length===0;}
export function advanceResources(c,A,a,r){
 if(!resourceAllowed(c,a,r))throw Error("Недопустимый запрос по ресурсу или горизонту");
 const z={time:r.time+a.delay,budget:r.budget,queries:r.queries,tokens:r.tokens.slice(),counts:r.counts.slice(),ready:r.ready.slice()};
 if(a.kind==="query"){z.budget-=a.units;z.queries--;z.tokens[a.index]-=a.units;z.counts[a.index]++;z.ready[a.index]=z.time+a.cooldown;}
 for(const v of A)if(v.kind==="query")z.tokens[v.index]=Math.min(v.capacity,z.tokens[v.index]+v.refill*a.delay);
 return z;
}
export function initialMass(c){return [[1-c.prior,c.prior,0,0],[0,0,1-c.prior,c.prior]];}
export function massSuccessors(a,m){
 const pred=m.map(row=>seq(4).map(j=>sum(row.map((v,i)=>v*a.T[i][j]))));
 return seq(a.O[0].length).map(y=>pred.map(row=>row.map((v,j)=>v*a.O[j][y])));
}
export function mixtureInterval(m,W){
 const p=W.map(w=>{const s=seq(4).map(i=>weighted([m[0][i],m[1][i]],w)),den=sum(s);return den>0?(s[1]+s[3])/den:null;}).filter(v=>v!==null);
 return p.length?[clip(Math.min(...p)),clip(Math.max(...p))]:[0,1];
}
function safe(c,I){
 const [l,h]=I,r0=c.b*h,r1=c.f+(c.d-c.f)*l,e=8*Number.EPSILON*Math.max(1,c.b,c.f,c.d,c.safetyRisk),a=r0+e<c.f+(c.d-c.f)*h&&r0<=c.safetyRisk?0:r1+e<c.b*l&&r1<=c.safetyRisk?1:2;
 return a===2?[2]:[2,a];
}
const charge=(c,a)=>a.cost+c.waitCost*a.delay;
function terminalValues(c,a,m){return m.map(row=>sum(row.map((v,j)=>v*loss(c,a,stateX(j)))));}
function stopFront(c,m,r,W){
 const I=mixtureInterval(m,W);
 return safe(c,I).map(a=>({values:terminalValues(c,a,m),plan:{type:"stop",a,t:r.time,I,resource:r}}));
}
// Optimistic continuation: perfect observation of X,Z at every decision,
// no quotas, cooldown, tokens or global query budget. This is a relaxation,
// not a candidate policy. Nonterminal costs and controlled transitions remain.
function fullyObserved(c,A){
 const V=Array.from({length:c.pomdpHorizon+1},()=>Array(4).fill(0));
 for(let t=0;t<=c.pomdpHorizon;t++)for(let i=0;i<4;i++){
  V[t][i]=Math.min(...[0,1,2].map(a=>loss(c,a,stateX(i))));
  for(const a of A)if(a.delay<=t)V[t][i]=Math.min(V[t][i],charge(c,a)+sum(a.T[i].map((p,j)=>p*V[t-a.delay][j])));
 }
 return V;
}
// Depth means number of nonterminal actions, not elapsed time. At the
// cutoff an upper problem must stop, a lower problem receives oracle value.
// Thus exact front solutions at successively deeper depths give bounds.
export function resourceFront(c,A,depth,optimistic=false){
 const W=band(c.pomdpRegimePrior,c.pomdpRegimeRadius),V=optimistic?fullyObserved(c,A):null;
 let nodes=0,attempts=0,maxFront=0;
 function add(F,v){
  if(++attempts>c.pomdpControlNodes*6||F.length>=512)throw new Budget("frontier");
  const dom=(a,b)=>a.every((x,j)=>x<=b[j]);
  if(F.some(w=>dom(w.values,v.values)))return;
  for(let i=F.length-1;i>=0;i--)if(dom(v.values,F[i].values))F.splice(i,1);
  F.push(v);maxFront=Math.max(maxFront,F.length);
 }
 function solve(m,r,d){
  if(++nodes>c.pomdpControlNodes)throw new Budget("nodes");
  const I=mixtureInterval(m,W),F=[];
  if(m.every(v=>sum(v)===0))return [{values:[0,0],plan:{type:"stop",a:2,t:r.time,I,resource:r}}];
  for(const v of stopFront(c,m,r,W))add(F,v);
  const allowed=A.map((a,i)=>[a,i]).filter(([a])=>resourceAllowed(c,a,r));
  if(!d){
   if(optimistic&&allowed.length){
    const future=V[c.pomdpHorizon-r.time];
    add(F,{values:m.map(row=>sum(row.map((v,j)=>v*future[j]))),plan:null});
   }
   return F;
  }
  for(const [a,i] of allowed){
   const next=advanceResources(c,A,a,r),kids=massSuccessors(a,m),root=m.map(row=>sum(row)*charge(c,a));
   let C=[{values:root,plans:[]}];
   for(const mm of kids){
    const child=solve(mm,next,d-1),D=[];
    for(const z of C)for(const v of child)add(D,{values:z.values.map((p,j)=>p+v.values[j]),plans:optimistic?[]:[...z.plans,v.plan]});
    C=D;
   }
   for(const z of C)add(F,{values:z.values,plan:optimistic?null:{type:"action",i,t:r.time,I,resource:r,children:z.plans}});
  }
  return F;
 }
 const F=solve(initialMass(c),initialResources(c,A),depth),best=F.reduce((a,b)=>worst(b.values,W)<worst(a.values,W)?b:a),nominal=F.reduce((a,b)=>weighted(b.values,c.pomdpRegimePrior)<weighted(a.values,c.pomdpRegimePrior)?b:a);
 return {best,nominal,value:worst(best.values,W),nodes,attempts,maxFront};
}
const metricKeys=["decisionLoss","acquisitionCost","waitingCost","coverage","miss","false","terminalThreat","delay","queries","controls","units","missing","unsafe"];
const zero=n=>({...Object.fromEntries(metricKeys.map(k=>[k,0])),agentCounts:Array(n).fill(0),agentUnits:Array(n).fill(0)});
export function evaluateResourcePolicy(c,A,plan){
 const W=band(c.pomdpRegimePrior,c.pomdpRegimeRadius),N=c.pomdpAgents.length,out=[zero(N),zero(N)],maxCounts=Array(N).fill(0);let paths=0,nodes=0,maxUnits=0,maxQueries=0,maxTime=0;const blocks=new Map();
 function walk(v,m,r){
  nodes++;const I=mixtureInterval(m,W);
  if(v.t!==r.time||JSON.stringify(v.resource)!==JSON.stringify(r))throw Error("Несогласованное ресурсное состояние политики");
  if(m.some(row=>sum(row)>0))for(const a of A.filter(v=>v.kind==="query"))for(const reason of resourceBlocks(c,a,r)){const key=a.name+"|"+reason,q=blocks.get(key)??{agent:a.name,reason,conditional:[0,0]};m.forEach((row,z)=>q.conditional[z]+=sum(row));blocks.set(key,q);}
  if(v.type==="stop"){
   if(!safe(c,I).includes(v.a))throw Error("Терминальный допуск нарушен");
   paths++;maxUnits=Math.max(maxUnits,c.pomdpResourceBudget-r.budget);maxQueries=Math.max(maxQueries,c.pomdpResourceQueries-r.queries);maxTime=Math.max(maxTime,r.time);r.counts.forEach((x,i)=>maxCounts[i]=Math.max(maxCounts[i],x));
   for(let z=0;z<2;z++){
    const row=m[z],q=out[z],mass=sum(row);q.decisionLoss+=terminalValues(c,v.a,[row])[0];q.coverage+=mass*(v.a!==2);q.terminalThreat+=row[1]+row[3];q.miss+=(row[1]+row[3])*(v.a===0);q.false+=(row[0]+row[2])*(v.a===1);
   }
   return;
  }
  const a=A[v.i];if(!a||!resourceAllowed(c,a,r))throw Error("Политика нарушает ресурсное ограничение");
  const kids=massSuccessors(a,m),next=advanceResources(c,A,a,r);
  if(v.children.length!==kids.length)throw Error("Некорректное число ветвей");
  for(let z=0;z<2;z++){
   const q=out[z],p=sum(m[z]);q.acquisitionCost+=p*a.cost;q.waitingCost+=p*c.waitCost*a.delay;q.delay+=p*a.delay;
   if(a.kind==="query"){q.queries+=p;q.units+=p*a.units;q.agentCounts[a.index]+=p;q.agentUnits[a.index]+=p*a.units;q.missing+=sum(kids[2][z]);}
   if(a.kind==="control")q.controls+=p;
  }
  kids.forEach((mm,y)=>walk(v.children[y],mm,next));
 }
 walk(plan,initialMass(c),initialResources(c,A));
 out.forEach(v=>v.loss=v.decisionLoss+v.acquisitionCost+v.waitingCost);
 const mix=w=>{const z=zero(N);for(const k of [...metricKeys,"loss"])z[k]=weighted(out.map(v=>v[k]),w);for(const k of ["agentCounts","agentUnits"])z[k]=seq(N).map(i=>weighted(out.map(v=>v[k][i]),w));return z;};
 const endpoint=W.map(mix),nominal=mix(c.pomdpRegimePrior),stress=endpoint.reduce((a,b)=>b.loss>a.loss?b:a);
 return {conditional:out,endpoint,nominal,stress,worst:Math.max(...endpoint.map(v=>v.loss)),paths,nodes,maxUnits,maxQueries,maxTime,maxCounts,blocked:[...blocks.values()].map(v=>({...v,nominal:weighted(v.conditional,c.pomdpRegimePrior)}))};
}
export function resourcePomdp(c,unit={kind:"pomdp"}){
 validateResourcePomdp(c);
 const A=resourceActions(c),W=band(c.pomdpRegimePrior,c.pomdpRegimeRadius),m=initialMass(c),r=initialResources(c,A),F=stopFront(c,m,r,W),initial=F.reduce((a,b)=>worst(b.values,W)<worst(a.values,W)?b:a),H=c.pomdpHorizon,limit=Math.min(H,c.pomdpResourceDepth);
 const eps=2e-10*Math.max(1,Math.max(c.b,c.f,c.d,c.c)+H*(c.waitCost+Math.max(...A.map(a=>a.cost))));
 const optimistic=fullyObserved(c,A)[H],base=m.map(row=>sum(row.map((v,j)=>v*optimistic[j])));
 let lower=Math.max(0,worst(base,W)-eps),upper=worst(initial.values,W),best=initial,nominal=initial,one=initial,depth=0,visited=0,history=[];
 for(let d=1;d<=limit;d++){
  const row={depth:d};
  try{
   const u=resourceFront(c,A,d);visited+=u.nodes;row.upperNodes=u.nodes;row.upperFront=u.maxFront;row.restrictedValue=u.value;
   if(d===1)one=u.best;
   if(u.value<upper){upper=u.value;best=u.best;}
   if(weighted(u.nominal.values,c.pomdpRegimePrior)<weighted(nominal.values,c.pomdpRegimePrior))nominal=u.nominal;
   depth=d;
   if(d===H)lower=Math.max(lower,u.value-eps);
   else{
    try{const l=resourceFront(c,A,d,true);visited+=l.nodes;row.lowerNodes=l.nodes;row.lowerFront=l.maxFront;lower=Math.max(lower,l.value-eps);}
    catch(e){if(!(e instanceof Budget))throw e;row.lowerBudget=e.message;}
   }
  }catch(e){if(!(e instanceof Budget))throw e;row.upperBudget=e.message;history.push({...row,lower,upper,gap:Math.max(0,upper-lower)});break;}
  if(lower>upper+10*eps)throw Error("Нарушена вложенность ресурсных минимаксных границ");
  history.push({...row,lower,upper,gap:Math.max(0,upper-lower)});
  if(upper-lower<=c.pomdpTolerance)break;
 }
 lower=Math.min(lower,upper);
 const policies=[["Немедленное решение",initial],["Один шаг",one],["Номинальная политика смеси",nominal],["Ресурсный минимакс",best]];
 const evals=policies.map(([policy,v])=>({policy,v,z:evaluateResourcePolicy(c,A,v.plan)}));
 const summary=evals.map(({policy,v,z})=>{
  if(Math.abs(z.worst-worst(v.values,W))>eps*10)throw Error("Не совпадают значения фронта и политики");
  const {agentCounts,agentUnits,...n}=z.nominal;
  return {policy,firstAction:v.plan.type==="stop"?["Не реагировать","Реагировать","Эскалация"][v.plan.a]:A[v.plan.i].name,...n,stressLoss:z.stress.loss,stressCoverage:z.stress.coverage,stressMiss:z.stress.miss,stressFalse:z.stress.false,stressUnsafe:z.stress.unsafe,upperRisk:z.worst,gap:z.worst-n.loss,maxUnits:z.maxUnits,maxQueries:z.maxQueries,maxTime:z.maxTime,certified:false};
 });
 const agentStats=evals.flatMap(({policy,z})=>c.pomdpAgents.map((a,i)=>({policy,agent:a.name,nominalQueries:z.nominal.agentCounts[i],stressQueries:z.stress.agentCounts[i],nominalUnits:z.nominal.agentUnits[i],maxQueries:z.maxCounts[i],quota:A[i+1].quota})));
 return {unit,summary,trace:summary,agentStats,states:visited,lowerBound:lower,upperBound:upper,optimalityGap:upper-lower,resources:{actions:A,mixture:W,prior:c.pomdpRegimePrior,regimeTransition:[c.pomdpRegime01,c.pomdpRegime10],initial:r,history,depth,limit,status:upper-lower<=c.pomdpTolerance?"tolerance":"budget",fullDepth:depth===H,tolerance:c.pomdpTolerance,initialEligibility:A.filter(a=>a.kind==="query").map(a=>({agent:a.name,eligible:resourceAllowed(c,a,r),reasons:resourceBlocks(c,a,r).join(", ")})),policyStats:evals.map(({policy,z})=>({policy,...z}))},plans:{immediate:initial.plan,one:one.plan,nominal:nominal.plan,selected:best.plan},warning:"Ресурсная POMDP: один последовательный запрос, детерминированные публичные ограничения на каждой ветви, меняющийся скрытый общий режим. Неопределённа только его начальная вероятность; условные законы переходов/наблюдений заданы. Риск политики точно вычисляется по двум концам смеси, нижняя граница — оптимистический полностью наблюдаемый хвост. При неполной глубине остаётся разрыв, при полном перечислении детерминированный минимакс точен с численной погрешностью float64. Нет эксплуатации, межзаявочной очереди, случайного скрытого внешнего ресурса или оптимизации рандомизированных политик."};
}

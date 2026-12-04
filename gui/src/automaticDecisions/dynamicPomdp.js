// E2.27/E2.28. Finite-horizon, two-state, serial acquisition, exact
// enumeration of histories. Robust value is an upper bound obtained by
// rectangularizing belief and observation ambiguity at every public history.
import {validateExt,loss} from "./extendedModel.js";
import {validateControlled,controlledPomdp} from "./controlledPomdp.js";
import {validateResourcePomdp,resourcePomdp} from "./resourcePomdp.js";
import {validateLongPomdp,longPomdp} from "./longPomdp.js";
const clip=x=>Math.max(0,Math.min(1,x)),sum=a=>a.reduce((s,v)=>s+v,0),int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
export const DEFAULT_AGENTS=[
 {name:"IDS",u0:.12,u1:.86,availability:.95,delay:1,cost:.035,radius:.03},
 {name:"EDR",u0:.06,u1:.92,availability:.82,delay:2,cost:.055,radius:.025},
 {name:"SIEM",u0:.22,u1:.76,availability:.99,delay:1,cost:.015,radius:.04},
 {name:"Аудит",u0:.03,u1:.96,availability:.75,delay:3,cost:.08,radius:.02}
];
export const POLICIES=["Немедленная робастная","Случайный запрос","Циклический DP","Жадный робастный","Номинальный DP","Робастный DP"];
const band=(v,r)=>[clip(v-r),clip(v+r)];
export function validateDynamicPomdp(c){
 if(c.pomdpAmbiguity==="long")return validateLongPomdp(c);
 if(c.pomdpAmbiguity==="resources")return validateResourcePomdp(c);
 if(c.pomdpAmbiguity==="controlled")return validateControlled(c);
 if(!int(c.pomdpHorizon,1,5)||!real(c.p01,0,1)||!real(c.p10,0,1)||!real(c.transitionRadius,0,1)||!real(c.waitCost,0,1000)||!real(c.safetyRisk,0,1000)||!Array.isArray(c.pomdpAgents)||c.pomdpAgents.length<1||c.pomdpAgents.length>6)throw Error("POMDP: горизонт 1–5, от 1 до 6 источников, вероятности в [0,1]");
 if(!["rectangle","fixed","continuous","latent"].includes(c.pomdpAmbiguity??"rectangle")||["fixed","continuous","latent"].includes(c.pomdpAmbiguity)&&(c.pomdpHorizon>3||c.pomdpAgents.length>3))throw Error("Фиксированный неизвестный закон: горизонт до 3, не более 3 источников");
 if(c.pomdpAmbiguity==="continuous"&&(!int(c.pomdpBoxes,16,2048)||!int(c.pomdpRefinements,1,6)||!real(c.pomdpTolerance,1e-6,1000)))throw Error("Некорректный бюджет непрерывной минимаксной задачи");
 if(c.pomdpAmbiguity==="latent"&&(!real(c.pomdpRegimePrior,0,1)||!real(c.pomdpRegimeRadius,0,1)))throw Error("Некорректная вероятность скрытого режима");
 if(c.pomdpRepeat!==undefined&&typeof c.pomdpRepeat!=="boolean")throw Error("Некорректный режим повторных запросов");
 const names=new Set();
 for(const a of c.pomdpAgents){
  if(!a||typeof a.name!=="string"||!a.name.trim()||a.name.length>80||names.has(a.name)||![a.u0,a.u1,a.availability,a.radius].every(v=>real(v,0,1))||!int(a.delay,1,5)||!real(a.cost,0,1000))throw Error("Источник: уникальное имя, u0,u1,availability,radius в [0,1], delay 1–5, cost 0–1000");
  if(c.pomdpAmbiguity==="latent")for(const [field,center] of [["regimeU0",a.u0],["regimeU1",a.u1]])if(a[field]!==undefined&&(!Array.isArray(a[field])||a[field].length!==2||a[field].some(v=>!real(v,0,1)||Math.abs(v-center)>a.radius+1e-12)))throw Error("Вероятности двух режимов должны лежать в заданных интервалах источника");
  names.add(a.name);
 }
 // Upper bound on number of distinct histories expanded by exhaustive DP.
 const A=c.pomdpAgents;
 function work(mask,t){let n=1;if(t<1)return n;n+=work(mask,t-1);for(let i=0;i<A.length;i++)if((c.pomdpRepeat||!(mask&(1<<i)))&&A[i].delay<=t)n+=3*work(mask|(1<<i),t-A[i].delay);return n;}
 if(work(0,c.pomdpHorizon)>100000)throw Error("Более 100000 узлов дерева; уменьшите горизонт или число источников");
 return c;
}
export function predict(p,a,b,steps=1){for(let i=0;i<steps;i++)p=(1-p)*a+p*(1-b);return clip(p);}
export function predictInterval(interval,A,B,steps=1){
 let [l,u]=interval;for(let i=0;i<steps;i++){const vals=[l,u].flatMap(p=>A.flatMap(a=>B.map(b=>(1-p)*a+p*(1-b))));l=clip(Math.min(...vals));u=clip(Math.max(...vals));}return [l,u];
}
function post(p,q0,q1){const z=(1-p)*q0+p*q1;return z>0?p*q1/z:null;}
export function posteriorInterval([l,u],A,B){
 // Monotone fractional update, with impossible branches treated as
 // uninformative if the corresponding extremum has zero denominator.
 const vals=[l,u].flatMap(p=>A.flatMap(a=>B.map(b=>post(p,a,b)))).filter(v=>v!==null);
 return vals.length?[clip(Math.min(...vals)),clip(Math.max(...vals))]:[0,1];
}
function obsProbability(p,u0,u1){return (1-p)*u0+p*u1;}
function observation(p,[u0,u1],y){if(y===2)return p;return post(p,y?u0:1-u0,y?u1:1-u1)??p;}
const prob=(p,a)=>[(1-obsProbability(p,a.u0,a.u1))*a.availability,obsProbability(p,a.u0,a.u1)*a.availability,1-a.availability];
function empty(N){return {loss:0,decisionLoss:0,acquisitionCost:0,waitingCost:0,coverage:0,miss:0,false:0,terminalThreat:0,delay:0,queries:0,unsafe:0,agentCounts:Array(N).fill(0)};}
function terminalMetrics(c,a,p){
 const v=empty(c.pomdpAgents.length);v.loss=v.decisionLoss=(1-p)*loss(c,a,0)+p*loss(c,a,1);v.coverage=+(a!==2);v.terminalThreat=p;v.miss=a===0?p:0;v.false=a===1?1-p:0;v.unsafe=+(a!==2&&v.loss>c.safetyRisk+1e-10);return v;
}
function combine(c,values,weights,agent,delay,cost){
 const v=empty(c.pomdpAgents.length);
 for(let i=0;i<values.length;i++)if(weights[i]>0){for(const k of Object.keys(v))if(k!=="agentCounts")v[k]+=weights[i]*values[i][k];v.agentCounts.forEach((_,j)=>v.agentCounts[j]+=weights[i]*values[i].agentCounts[j]);}
 v.acquisitionCost+=cost;v.waitingCost+=c.waitCost*delay;v.loss+=cost+c.waitCost*delay;v.delay+=delay;if(agent!==null){v.queries++;v.agentCounts[agent]++;}return v;
}
const lower=(a,b,k)=>b[k]<a[k]-1e-12?b:a;
function safeActions(c,I){
 // Strict preference is fail-closed near a numerical tie. At the closed
 // cost boundary only, allow a few ulps for binary rounding (e.g. 3*.2).
 const [l,h]=I,r0=c.b*h,r1=c.f+(c.d-c.f)*l,eps=8*Number.EPSILON*Math.max(c.b,c.f,c.d),costOK=r=>r<=c.safetyRisk+8*Number.EPSILON*Math.max(Math.abs(r),Math.abs(c.safetyRisk));
 const safe=r0+eps<c.f+(c.d-c.f)*h&&costOK(r0)?0:r1+eps<c.b*l&&costOK(r1)?1:2;
 return safe===2?[2]:[2,safe];
}
function terminal(c,I,p,s){
 const actions=safeActions(c,I);
 const rows=actions.map(a=>({type:"stop",a,upper:Math.max(...I.map(q=>(1-q)*loss(c,a,0)+q*loss(c,a,1))),nom:terminalMetrics(c,a,p),stress:terminalMetrics(c,a,s)}));
 return {n:rows.reduce((a,b)=>b.nom.loss<a.nom.loss-1e-12?b:a),r:rows.reduce((a,b)=>lower(a,b,"upper"))};
}
function robustExpectation(values,weights,lo1,hi1,av){
 if(av===null)return values[0];
 return (1-av)*values[2]+Math.max((av-lo1)*values[0]+lo1*values[1],(av-hi1)*values[0]+hi1*values[1]);
}
export function dynamicPomdp(raw,unit={kind:"pomdp"}){
 if(raw.pomdpAmbiguity==="long")return longPomdp(validateExt({...raw,stress:"none",eta:0}),unit);
 if(raw.pomdpAmbiguity==="resources")return resourcePomdp(validateExt({...raw,stress:"none",eta:0}),unit);
 if(raw.pomdpAmbiguity==="controlled")return controlledPomdp(validateExt({...raw,stress:"none",eta:0}),unit);
 const c=validateDynamicPomdp(validateExt({...raw,stress:"none",eta:0})),A=band(c.p01,c.transitionRadius),B=band(c.p10,c.transitionRadius),agents=c.pomdpAgents,stressAgents=agents.map(a=>({...a,u0:band(a.u0,a.radius)[1],u1:band(a.u1,a.radius)[0]})),stressTransition=[A[1],B[0]];
 let nodes=0;
 function solve(mask,t,I,p,s){
  nodes++;const stop=terminal(c,I,p,s),choices=POLICIES.map((_,j)=>j===2||j===4?stop.n:stop.r);
  if(t===0)return {choices,stop};
  const options=[];
  for(const i of [null,...agents.map((_,j)=>j)]){
   if(i!==null&&((!c.pomdpRepeat&&(mask&(1<<i)))||agents[i].delay>t))continue;
   const a=i===null?null:agents[i],d=a?a.delay:1,cost=a?a.cost:0,ip=predictInterval(I,A,B,d),pn=predict(p,c.p01,c.p10,d),ps=predict(s,...stressTransition,d);
   let kids,wn,ws,lo1=0,hi1=0,av=null;
   if(a){
    av=a.availability;const U=band(a.u0,a.radius),V=band(a.u1,a.radius),sr=stressAgents[i],q=ip.flatMap(x=>U.flatMap(u=>V.map(v=>obsProbability(x,u,v))));lo1=av*Math.min(...q);hi1=av*Math.max(...q);
    wn=prob(pn,a);ws=prob(ps,sr);
    const intervals=[posteriorInterval(ip,U.map(v=>1-v).reverse(),V.map(v=>1-v).reverse()),posteriorInterval(ip,U,V),ip];
    kids=intervals.map((v,y)=>solve(mask|(1<<i),t-d,v,observation(pn,[a.u0,a.u1],y),observation(ps,[sr.u0,sr.u1],y)));
   }else{kids=[solve(mask,t-d,ip,pn,ps)];wn=ws=[1];}
   const make=(k,terminalOnly=false)=>{
    const children=kids.map(r=>terminalOnly?r.stop.r:r.choices[k]),upper=cost+c.waitCost*d+robustExpectation(children.map(v=>v.upper),wn,lo1,hi1,av);
    return {type:i===null?"wait":"query",agent:i,delay:d,cost,upper,nom:combine(c,children.map(v=>v.nom),wn,i,d,cost),stress:combine(c,children.map(v=>v.stress),ws,i,d,cost),children};
   };
   options.push({i,make});
  }
  // Random baseline: uniform over available source identities, with robust
  // stopping. Nature may observe the chosen source. No wait-only action.
  const queries=options.filter(v=>v.i!==null);
  if(queries.length){
   const qs=queries.map(v=>v.make(1)),w=qs.map(()=>1/qs.length),r={type:"random",upper:sum(qs.map(v=>v.upper))/qs.length,nom:combine(c,qs.map(v=>v.nom),w,null,0,0),stress:combine(c,qs.map(v=>v.stress),w,null,0,0),children:qs};
   choices[1]=lower(choices[1],r,"upper");
  }
  let greedyScore=stop.r.upper;
  for(const o of options){
   if(o.i===null||o===queries[0]){const v=o.make(2);if(v.nom.loss<choices[2].nom.loss-1e-12)choices[2]=v;}
   const one=o.make(3,true);if(one.upper<greedyScore-1e-12){greedyScore=one.upper;choices[3]=o.make(3);}
   const n=o.make(4);if(n.nom.loss<choices[4].nom.loss-1e-12)choices[4]=n;
   choices[5]=lower(choices[5],o.make(5),"upper");
  }
  return {choices,stop};
 }
 const root=solve(0,c.pomdpHorizon,[c.prior,c.prior],c.prior,c.prior),R=root.choices,lowerBound=R[4].nom.loss,upperBound=R[5].upper;
 if(lowerBound>upperBound+1e-9||R.some(v=>v.nom.loss>v.upper+1e-8||v.stress.loss>v.upper+1e-8||v.nom.unsafe>1e-9||v.stress.unsafe>1e-9))throw Error("Нарушена оценка робастного риска");
 const actionName=v=>v.type==="stop"?["Не реагировать","Реагировать","Эскалация"][v.a]:v.type==="query"?agents[v.agent].name:v.type==="wait"?"Ожидание":"Равномерный выбор";
 const summary=R.map((v,i)=>({policy:POLICIES[i],firstAction:actionName(v),...Object.fromEntries(Object.entries(v.nom).filter(([k])=>k!=="agentCounts")),stressLoss:v.stress.loss,stressCoverage:v.stress.coverage,stressMiss:v.stress.miss,stressFalse:v.stress.false,stressUnsafe:v.stress.unsafe,upperRisk:v.upper,gap:v.upper-v.nom.loss,certified:false}));
 const fixedScenario=c.pomdpAmbiguity==="fixed"?fixedScenarioMinimax(c):null;
 if(fixedScenario&&(fixedScenario.minimax>upperBound+1e-8||fixedScenario.minimax<lowerBound-1e-8))throw Error("Нарушена вложенность минимаксных границ");
 const continuous=c.pomdpAmbiguity==="continuous"?continuousMinimax(c,R[5],lowerBound,upperBound):null;
 const latent=c.pomdpAmbiguity==="latent"?dependentSourceMinimax(c,R[5]):null;
 const agentStats=R.flatMap((v,i)=>agents.map((a,j)=>({policy:POLICIES[i],agent:a.name,nominalQueries:v.nom.agentCounts[j],stressQueries:v.stress.agentCounts[j]})));
 const plan=(v,t)=>({action:actionName(v),type:v.type,t,upper:v.upper,nominal:v.nom.loss,...(v.children?{children:v.children.map((w,j)=>({observation:v.type==="query"?["0","1","нет доставки"][j]:"без наблюдения",...plan(w,t+(v.delay??0))}))}:{})});
 return {unit,summary,trace:summary,agentStats,fixedScenario,continuous,latent,states:nodes,lowerBound,upperBound,optimalityGap:upperBound-lowerBound,transition:{nominal:[c.p01,c.p10],bounds:[A,B],stress:stressTransition},agents,stressAgents,plans:{nominal:plan(R[4],0),robust:plan(R[5],0)},warning:"Точное перечисление конечного дерева для номинальной модели и прямоугольной интервальной оболочки. Робастная верхняя граница консервативна для фиксированного неизвестного закона в заданных интервалах; это не точный minimax исходной не-прямоугольной задачи. Интервалы заданы извне, не оценены статистически. Источники условно независимы при данном текущем состоянии; повторные запросы опциональны: независимые новые измерения условно по текущему состоянию и закону; сведения измеряются при доставке. Промежуточных решений во время ожидания нет. Все результаты — точные ожидания в двух синтетических законах, не полевой сертификат."};
}


// Non-rectangular finite-scenario deterministic minimax, exact Pareto enumeration.
// The same scenario is used on every branch and every time step; safety is the
// common rectangular belief gate so deterministic policy classes remain comparable.
export function fixedScenarioMinimax(raw,supplied=null,mix=null){
 const c=validateDynamicPomdp(validateExt({...raw,pomdpAmbiguity:"fixed",stress:"none",eta:0})),A=band(c.p01,c.transitionRadius),B=band(c.p10,c.transitionRadius),agents=c.pomdpAgents;
 const scenarios=supplied??[{name:"Номинальный",transition:[c.p01,c.p10],agents},{name:"Стресс",transition:[A[1],B[0]],agents:agents.map(a=>({...a,u0:band(a.u0,a.radius)[1],u1:band(a.u1,a.radius)[0]}))},{name:"Обратный угол",transition:[A[0],B[1]],agents:agents.map(a=>({...a,u0:band(a.u0,a.radius)[0],u1:band(a.u1,a.radius)[1]}))}];
 if(!Array.isArray(scenarios)||scenarios.length<1||scenarios.length>9)throw Error("Недопустимое число фиксированных сценариев");
 let nodes=0,attempts=0,maxFront=0;
 const dominates=(a,b)=>a.every((v,i)=>v<=b[i]);
 function add(front,v){
  if(++attempts>1000000||front.length>1024)throw Error("Фронт фиксированных сценариев превысил точный бюджет; уменьшите горизонт");
  if(front.some(w=>dominates(w.values,v.values)))return;
  for(let i=front.length-1;i>=0;i--)if(dominates(v.values,front[i].values))front.splice(i,1);
  front.push(v);maxFront=Math.max(maxFront,front.length);
 }
 function solve(mask,t,I,ps,masses){
  if(mix)I=mixturePosterior(ps,masses,mix.bounds);
  nodes++;const F=[];
  for(const a of safeActions(c,I))add(F,{values:ps.map(p=>(1-p)*loss(c,a,0)+p*loss(c,a,1)),plan:{type:"stop",a}});
  if(!t)return F;
  for(const i of [null,...agents.map((_,j)=>j)]){
   if(i!==null&&((!c.pomdpRepeat&&(mask&(1<<i)))||agents[i].delay>t))continue;
   const a=i===null?null:agents[i],d=a?a.delay:1,cost=(a?a.cost:0)+c.waitCost*d,ip=predictInterval(I,A,B,d),pn=ps.map((p,j)=>predict(p,...scenarios[j].transition,d));
   let children,weights;
   if(a){
    const U=band(a.u0,a.radius),V=band(a.u1,a.radius);
    const intervals=[posteriorInterval(ip,U.map(v=>1-v).reverse(),V.map(v=>1-v).reverse()),posteriorInterval(ip,U,V),ip];
    const sa=scenarios.map(v=>v.agents[i]);
    weights=sa.map((v,j)=>prob(pn[j],v));
    children=intervals.map((v,y)=>solve(mask|(1<<i),t-d,v,pn.map((p,j)=>observation(p,[sa[j].u0,sa[j].u1],y)),masses.map((m,j)=>m*weights[j][y])));
   }else{weights=scenarios.map(()=>[1]);children=[solve(mask,t-d,ip,pn,masses)];}
   let C=[{values:scenarios.map(()=>cost),plans:[]}];
   for(let y=0;y<children.length;y++){
    const next=[];
    for(const z of C)for(const w of children[y])add(next,{values:z.values.map((v,j)=>v+weights[j][y]*w.values[j]),plans:[...z.plans,w.plan]});
    C=next;
   }
   for(const z of C)add(F,{values:z.values,plan:{type:a?"query":"wait",agent:i,delay:d,children:z.plans}});
  }return F;
 }
 const frontier=solve(0,c.pomdpHorizon,[c.prior,c.prior],scenarios.map(()=>c.prior),scenarios.map(()=>1));
 const weighted=(v,w)=>(1-w)*v[0]+w*v[1],criterion=v=>mix?Math.max(...mix.bounds.map(w=>weighted(v,w))):Math.max(...v);
 const best=frontier.reduce((a,b)=>criterion(b.values)<criterion(a.values)?b:a);
 const nominal=mix?frontier.reduce((a,b)=>weighted(b.values,mix.prior)<weighted(a.values,mix.prior)?b:a):null;
 return {minimax:criterion(best.values),...(mix?{mixtureRisk:weighted(best.values,mix.prior),endpointRisks:mix.bounds.map(w=>weighted(best.values,w)),nominalMixtureRisk:weighted(nominal.values,mix.prior),nominalPlan:nominal.plan,nominalWorstRisk:criterion(nominal.values)}:{}),scenarioLosses:scenarios.map((v,i)=>({scenario:v.name,loss:best.values[i]})),scenarios,plan:best.plan,frontier:frontier.map(v=>v.values),nodes,attempts,maxFront,scope:"Точный минимум максимума по заданному конечному множеству фиксированных законов для детерминированных политик с общим интервальным допуском. Нижняя граница непрерывной задачи только в этом классе политик; не гарантия худшего случая вне заданного множества законов. Рандомизация не оптимизируется."};
}


// E2.27: deterministic minimax with a single, continuously uncertain
// parameter vector, constant for the complete history. The finite-scenario
// Pareto solver supplies lower bounds; a covering of parameter boxes
// supplies upper bounds for explicit feasible policies.
function parameterBox(c){
 return [band(c.p01,c.transitionRadius),band(c.p10,c.transitionRadius),...c.pomdpAgents.flatMap(a=>[band(a.u0,a.radius),band(a.u1,a.radius)])];
}
function nominalVector(c){return [c.p01,c.p10,...c.pomdpAgents.flatMap(a=>[a.u0,a.u1])];}
function scenarioAt(c,v,name){
 return {name,transition:v.slice(0,2),agents:c.pomdpAgents.map((a,i)=>({...a,u0:v[2+2*i],u1:v[3+2*i]}))};
}
function stripPolicy(v){
 return v.type==="stop"?{type:"stop",a:v.a}:{type:v.type,agent:v.agent??null,delay:v.delay,children:v.children.map(stripPolicy)};
}
export function fixedPolicyRisk(c,plan,theta){
 const law=scenarioAt(c,theta,"");
 function value(v,p){
  if(v.type==="stop")return (1-p)*loss(c,v.a,0)+p*loss(c,v.a,1);
  const a=v.type==="query"?law.agents[v.agent]:null,d=v.delay,pn=predict(p,...law.transition,d);
  if(!a)return c.waitCost*d+value(v.children[0],pn);
  const w=prob(pn,a);
  return a.cost+c.waitCost*d+sum(w.map((z,y)=>z>0?z*value(v.children[y],observation(pn,[a.u0,a.u1],y)):0));
 }
 return value(plan,c.prior);
}
// Under maximal coupling, until the first mismatch, the two runs share
// public actions and the hidden state. A transition mismatch has probability
// at most max(|dp01|,|dp10|); a delivered Bernoulli mismatch is bounded by
// availability*max(|du0|,|du1|). Use a pathwise union bound.
function couplingRadius(c,plan,half){
 const transition=Math.max(half[0],half[1]);
 function visit(v){
  if(v.type==="stop")return {delta:0,cost:0};
  const a=v.type==="query"?c.pomdpAgents[v.agent]:null,k=a?2+2*v.agent:0;
  const local=v.delay*transition+(a?a.availability*Math.max(half[k],half[k+1]):0),children=v.children.map(visit);
  return {delta:Math.min(1,local+Math.max(...children.map(w=>w.delta))),cost:c.waitCost*v.delay+(a?a.cost:0)+Math.max(...children.map(w=>w.cost))};
 }
 const v=visit(plan);
 return v.delta*(Math.max(c.b,c.f,c.d,c.c)+v.cost);
}
export function worstFixedPolicy(c,plan,box=parameterBox(c),cap=Infinity){
 let evaluated=0,best=-Infinity,arg=null;
 const Lmax=Math.max(c.b,c.f,c.d,c.c)+c.pomdpHorizon*(c.waitCost+Math.max(...c.pomdpAgents.map(a=>a.cost)));
 const pad=1e-10*Math.max(1,Lmax);
 function cell(bounds){
  const center=bounds.map(([l,u])=>(l+u)/2),half=bounds.map(([l,u])=>(u-l)/2),value=fixedPolicyRisk(c,plan,center);
  evaluated++;if(value>best){best=value;arg=center;}
  return {bounds,center,upper:Math.min(cap,Lmax,value+couplingRadius(c,plan,half)+pad)};
 }
 const cells=[cell(box.map(a=>a.slice()))];
 while(evaluated+2<=c.pomdpBoxes){
  cells.sort((a,b)=>b.upper-a.upper);
  const top=cells[0];if(top.upper-best<=c.pomdpTolerance)break;
  // Split the widest active dimension; zero-width dimensions remain fixed.
  const widths=top.bounds.map(([l,u])=>u-l),i=widths.indexOf(Math.max(...widths));
  if(widths[i]<=1e-12)break;
  cells.shift();
  const left=top.bounds.map(a=>a.slice()),right=top.bounds.map(a=>a.slice()),mid=top.center[i];
  left[i][1]=mid;right[i][0]=mid;
  cells.push(cell(left),cell(right));
 }
 const upper=Math.max(...cells.map(v=>v.upper));
 if(best>upper+2*pad)throw Error("Нарушена верхняя граница фиксированной политики");
 return {lower:Math.max(0,best-pad),upper:Math.max(best,upper),arg,evaluated,remainingBoxes:cells.length};
}
export function continuousMinimax(c,robust,nominalLower,rectangularUpper){
 const box=parameterBox(c),nom=nominalVector(c),stress=box.map((a,i)=>a[i%2===0?1:0]),opposite=box.map((a,i)=>a[i%2===0?0:1]);
 const vectors=[...new Map([nom,stress,opposite].map(v=>[JSON.stringify(v),v])).values()];
 let lower=nominalLower,bestPlan=stripPolicy(robust),best=worstFixedPolicy(c,bestPlan,box,rectangularUpper),status="budget",history=[];
 const pad=1e-10*Math.max(1,Math.max(c.b,c.f,c.d,c.c)+c.pomdpHorizon*(c.waitCost+Math.max(...c.pomdpAgents.map(a=>a.cost))));
 const append=v=>{if(vectors.some(w=>w.every((z,i)=>Math.abs(z-v[i])<=1e-12)))return false;vectors.push(v);return true;};
 if(best.upper-lower<=c.pomdpTolerance)status="tolerance";
 for(let i=0;i<c.pomdpRefinements&&status!=="tolerance";i++){
  let finite;
  try{finite=fixedScenarioMinimax(c,vectors.map((v,j)=>scenarioAt(c,v,"S"+j)));}
  catch(e){if(!String(e.message).includes("Фронт фиксированных сценариев"))throw e;status="pareto_budget";break;}
  lower=Math.max(lower,finite.minimax-pad);
  const check=worstFixedPolicy(c,finite.plan,box);
  if(check.upper<best.upper){best=check;bestPlan=finite.plan;}
  history.push({iteration:i+1,scenarios:vectors.length,finiteMinimax:finite.minimax,policyLower:check.lower,policyUpper:check.upper,globalLower:lower,globalUpper:best.upper,boxes:check.evaluated,frontier:finite.frontier.length});
  if(lower>best.upper+2*pad)throw Error("Несовместимые границы непрерывного минимакса");
  if(best.upper-lower<=c.pomdpTolerance){status="tolerance";break;}
  if(i+1<c.pomdpRefinements&&!append(check.arg)&&!append(best.arg)){status="box_resolution";break;}
 }
 return {lowerBound:Math.min(lower,best.upper),upperBound:best.upper,optimalityGap:Math.max(0,best.upper-lower),status,tolerance:c.pomdpTolerance,parameterBox:box,scenarioVectors:vectors,history,plan:bestPlan,worstPolicy:best,scope:"Ограниченный по бюджету непрерывный минимакс детерминированных политик с общим интервальным допуском. Нижняя граница — конечное множество сценариев; верхняя — риск допустимой политики на непрерывном параллелепипеде по покрытию и связке. Параметры фиксированы на всей траектории. Достижение допуска означает численный разрыв не больше заданного; иначе возвращаются границы без заявления оптимальности. Округление float64 не является формальной интервальной арифметикой."};
}


// The hidden regime Z is sampled ONCE. Conditional on Z, X is a Markov
// chain with known transition rates and emissions are independent given X,Z.
// Posterior risk is fractional linear in P(Z=1) for every fixed history.
export function mixturePosterior(ps,masses,bounds){
 const vals=bounds.map(w=>{const a=(1-w)*masses[0],b=w*masses[1],den=a+b;return den>0?(a*ps[0]+b*ps[1])/den:null;}).filter(v=>v!==null);
 return vals.length?[clip(Math.min(...vals)),clip(Math.max(...vals))]:[0,1];
}
export function dependentSourceMinimax(c,independentRobust){
 const prior=c.pomdpRegimePrior,bounds=band(prior,c.pomdpRegimeRadius);
 const scenarios=[0,1].map(z=>({name:"Скрытый режим "+z,transition:[c.p01,c.p10],agents:c.pomdpAgents.map(a=>({...a,u0:(a.regimeU0??band(a.u0,a.radius))[z],u1:(a.regimeU1??band(a.u1,a.radius).slice().reverse())[z]}))}));
 const v=fixedScenarioMinimax(c,scenarios,{prior,bounds});
 const plan=stripPolicy(independentRobust),baseline=scenarios.map(l=>fixedPolicyRisk(c,plan,[...l.transition,...l.agents.flatMap(a=>[a.u0,a.u1])]));
 const weighted=(a,w)=>(1-w)*a[0]+w*a[1],baselineWorst=Math.max(...bounds.map(w=>weighted(baseline,w)));
 // The independent rectangular policy is safe for these two regimes:
 // each emission is inside its original interval and transitions are nominal.
 if(v.minimax>baselineWorst+1e-8)throw Error("Нарушена вложенность допустимых политик скрытого режима");
 const covariance=[0,1].flatMap(x=>c.pomdpAgents.flatMap((a,i)=>c.pomdpAgents.slice(i+1).map((b,j)=>{
  const k=i+j+1,field=x?"u1":"u0",d1=scenarios[1].agents[i][field]-scenarios[0].agents[i][field],d2=scenarios[1].agents[k][field]-scenarios[0].agents[k][field];
  return {x,source1:a.name,source2:b.name,covariance:prior*(1-prior)*d1*d2};
 })));
 return {...v,prior,bounds,baselineRegimeLosses:baseline,baselineMixtureRisk:weighted(baseline,prior),baselineWorst,improvement:baselineWorst-v.minimax,covariance,scope:"Точный детерминированный минимакс двух скрытых постоянных режимов по интервалу их априорной смеси. Переходы X известны и общие; transitionRadius применяется только в прежней интервальной политике сравнения. Допуск рассчитывается по истории и всем вероятностям смеси, а не по наблюдаемому Z. Сравнение прежней политики выполнено на тех же двух законах. Корреляции обусловлены общим Z; повторные измерения независимы лишь условно по X,Z. Не учитываются смена скрытого режима, неопределённые внутри режима параметры и рандомизированные политики."};
}

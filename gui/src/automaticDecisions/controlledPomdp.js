// E2.27: action-dependent controlled hidden Markov process.
// Two complementary bounds: a relaxed nominal belief DP (lower) and a
// safe outward-quantized interval-state DP (upper). A fixed-law box search
// can tighten the latter without rectangularizing the uncertainty in evaluation.
import {loss} from "./extendedModel.js";
const clip=x=>Math.max(0,Math.min(1,x)),sum=a=>a.reduce((s,v)=>s+v,0),int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const band=(v,r)=>[clip(v-r),clip(v+r)],seq=n=>Array.from({length:n},(_,i)=>i);
const pad=2e-12;
class Budget extends Error{}
export function controlActions(c){
 const actions=[{name:"Ожидание",kind:"wait",delay:1,cost:0,p01:c.p01,p10:c.p10,tr:c.transitionRadius}];
 c.pomdpAgents.forEach((a,i)=>actions.push({...a,kind:"query",index:i,p01:a.p01??c.p01,p10:a.p10??c.p10,tr:a.transitionRadius??c.transitionRadius}));
 if(c.pomdpIntervention)actions.push({name:"Сдерживание",kind:"control",delay:c.pomdpControlDelay,cost:c.pomdpControlCost,p01:c.pomdpControlP01,p10:c.pomdpControlP10,tr:c.pomdpControlRadius});
 return actions.map(a=>({...a,A:band(a.p01,a.tr),B:band(a.p10,a.tr),...(a.kind==="query"?{U:band(a.u0,a.radius),V:band(a.u1,a.radius)}:{})}));
}
export function validateControlled(c){
 if(!int(c.pomdpHorizon,1,30)||!int(c.pomdpGrid,8,80)||!int(c.pomdpGridRefine,1,3)||!int(c.pomdpControlNodes,1000,250000)||!["rectangle","continuous"].includes(c.pomdpControlMode)||!int(c.pomdpBoxes,16,2048)||!int(c.pomdpRefinements,1,6)||!real(c.pomdpTolerance,1e-6,1000)||typeof c.pomdpIntervention!=="boolean"||typeof c.pomdpRepeat!=="boolean"||!real(c.p01,0,1)||!real(c.p10,0,1)||!real(c.transitionRadius,0,1)||!real(c.waitCost,0,1000)||!real(c.safetyRisk,0,1000)||!Array.isArray(c.pomdpAgents)||!int(c.pomdpAgents.length,1,6))throw Error("Управляемая POMDP: горизонт 1–30, сетка 8–80, 1–6 источников, конечный бюджет");
 if(c.pomdpIntervention&&(!int(c.pomdpControlDelay,1,10)||!real(c.pomdpControlCost,0,1000)||![c.pomdpControlP01,c.pomdpControlP10,c.pomdpControlRadius].every(v=>real(v,0,1))))throw Error("Некорректное действие сдерживания");
 const names=new Set(["Ожидание","Сдерживание"]);
 for(const a of c.pomdpAgents){
  if(!a||typeof a.name!=="string"||!a.name.trim()||a.name.length>80||names.has(a.name)||![a.u0,a.u1,a.radius,a.availability].every(v=>real(v,0,1))||!int(a.delay,1,10)||!real(a.cost,0,1000)||["p01","p10","transitionRadius"].some(k=>a[k]!==undefined&&!real(a[k],0,1)))throw Error("Некорректный источник управляемой POMDP");
  names.add(a.name);
 }
 return c;
}
export function controlledPredict(p,a,b,d){for(let i=0;i<d;i++)p=(1-p)*a+p*(1-b);return clip(p);}
export function intervalPredict(I,A,B,d){
 let [l,u]=I;
 for(let i=0;i<d;i++){const v=[l,u].flatMap(p=>A.flatMap(a=>B.map(b=>(1-p)*a+p*(1-b))));l=clip(Math.min(...v));u=clip(Math.max(...v));}
 return [l,u];
}
export function intervalPosterior(I,U,V){
 const v=I.flatMap(p=>U.flatMap(a=>V.map(b=>{const z=(1-p)*a+p*b;return z>0?p*b/z:null;}))).filter(x=>x!==null);
 return v.length?[clip(Math.min(...v)),clip(Math.max(...v))]:[0,1];
}
function safe(c,I){
 const [l,h]=I,r0=c.b*h,r1=c.f+(c.d-c.f)*l,e=8*Number.EPSILON*Math.max(1,c.b,c.f,c.d,c.safetyRisk),a=r0+e<c.f+(c.d-c.f)*h&&r0<=c.safetyRisk?0:r1+e<c.b*l&&r1<=c.safetyRisk?1:2;
 return a===2?[2]:[2,a];
}
function risk(c,a,p){return (1-p)*loss(c,a,0)+p*loss(c,a,1);}
function stop(c,I){return safe(c,I).map(a=>({type:"stop",a,upper:Math.max(...I.map(p=>risk(c,a,p)))})).reduce((a,b)=>b.upper<a.upper-1e-13?b:a);}
const stopName=a=>["Не реагировать","Реагировать","Эскалация"][a];
const prob=(p,u,v)=>(1-p)*u+p*v;
function obs(p,a){
 const z=prob(p,a.u0,a.u1),w=[a.availability*(1-z),a.availability*z,1-a.availability];
 return {w,p:[z===1?p:p*(1-a.u1)/(1-z),z===0?p:p*a.u1/z,p].map(clip)};
}
function successors(I,a){
 const ip=intervalPredict(I,a.A,a.B,a.delay);
 if(a.kind!=="query")return {I:[ip],lo1:0,hi1:0};
 const q=ip.flatMap(p=>a.U.flatMap(u=>a.V.map(v=>prob(p,u,v))));
 return {I:[intervalPosterior(ip,a.U.map(v=>1-v),a.V.map(v=>1-v)),intervalPosterior(ip,a.U,a.V),ip],lo1:a.availability*Math.min(...q),hi1:a.availability*Math.max(...q)};
}
const maskNext=(c,mask,a)=>c.pomdpRepeat||a.kind!=="query"?mask:mask|(1<<a.index);
const allowed=(c,mask,t,a)=>a.delay<=t&&(a.kind!=="query"||c.pomdpRepeat||!(mask&(1<<a.index)));
const immediate=(c,a)=>a.cost+c.waitCost*a.delay;
const quantize=(I,K)=>[Math.max(0,Math.floor(I[0]*K)),Math.min(K,Math.ceil(I[1]*K))];
function maxExpect(a,S,v){
 if(a.kind!=="query")return v[0];
 const q=a.availability;
 return (1-q)*v[2]+Math.max((q-S.lo1)*v[0]+S.lo1*v[1],(q-S.hi1)*v[0]+S.hi1*v[1]);
}
// State is a public interval on an outward rounded grid. Impossible
// observations may expand to [0,1]; zero-probability branches carry no mass.
export function gridUpper(c,actions,K){
 const memo=new Map();let visited=0;
 function solve(mask,t,[l,u]){
  const key=[mask,t,l,u].join(":");if(memo.has(key))return key;
  if(++visited>c.pomdpControlNodes)throw new Budget("grid budget");
  const I=[l/K,u/K];let v={...stop(c,I),t,mask,I};
  for(let i=0;i<actions.length;i++){
   const a=actions[i];if(!allowed(c,mask,t,a))continue;
   const S=successors(I,a),children=S.I.map(J=>solve(maskNext(c,mask,a),t-a.delay,quantize(J,K))),upper=immediate(c,a)+maxExpect(a,S,children.map(k=>memo.get(k).upper));
   if(upper<v.upper-1e-13)v={type:"action",i,children,upper,t,mask,I};
  }
  memo.set(key,v);return key;
 }
 const root=solve(0,c.pomdpHorizon,quantize([c.prior,c.prior],K));
 // Export only policy-reachable states, not all counterfactual DP states.
 const reachable=new Map();
 function keep(k){if(reachable.has(k))return;const v=memo.get(k);reachable.set(k,v);v.children?.forEach(keep);}
 keep(root);
 return {root,states:Object.fromEntries(reachable),upper:memo.get(root).upper,visited,K};
}
// Exact unrounded interval-envelope recursion for short horizons. This is
// the exact value of the *envelope game*, not the fixed-law robust optimum.
export function exactRectangle(c,actions){
 let visited=0;
 function solve(mask,t,I){
  if(++visited>c.pomdpControlNodes)throw new Budget("rectangle tree budget");
  let best=stop(c,I);
  for(let i=0;i<actions.length;i++){
   const a=actions[i];if(!allowed(c,mask,t,a))continue;
   const S=successors(I,a),children=S.I.map(J=>solve(maskNext(c,mask,a),t-a.delay,J)),upper=immediate(c,a)+maxExpect(a,S,children.map(v=>v.upper));
   if(upper<best.upper-1e-13)best={type:"action",i,children,upper};
  }
  return best;
 }
 const plan=solve(0,c.pomdpHorizon,[c.prior,c.prior]);return {plan,value:plan.upper,visited};
}
export function controlParameterBox(actions){
 return actions.flatMap(a=>[a.A,a.B,...(a.kind==="query"?[a.U,a.V]:[])]);
}
function vectorLaw(actions,theta){
 let k=0;
 return actions.map(a=>{const z={...a,p01:theta[k++],p10:theta[k++]};if(a.kind==="query"){z.u0=theta[k++];z.u1=theta[k++];}return z;});
}
function nominalVector(actions){return actions.flatMap(a=>[a.p01,a.p10,...(a.kind==="query"?[a.u0,a.u1]:[])]);}
// With known parameters and relaxed terminal safety the optimal finite POMDP
// value is concave in p (minimum of affine risks). Interpolation between
// lower grid values therefore stays a lower bound. Induction at all actions.
export function nominalLower(c,law,K){
 const memo=new Map();let visited=0;
 function interp(mask,t,p){
  const x=clip(p)*K,l=Math.floor(x),u=Math.min(K,l+1),w=x-l;
  return (1-w)*solve(mask,t,l)+w*solve(mask,t,u);
 }
 function solve(mask,t,j){
  const key=[mask,t,j].join(":");if(memo.has(key))return memo.get(key);
  if(++visited>c.pomdpControlNodes)throw new Budget("lower budget");
  const p=j/K;let v=Math.min(...[0,1,2].map(a=>risk(c,a,p)));
  for(const a of law){
   if(!allowed(c,mask,t,a))continue;
   const pn=controlledPredict(p,a.p01,a.p10,a.delay),nextMask=maskNext(c,mask,a),nextT=t-a.delay;
   let z=immediate(c,a);
   if(a.kind==="query"){const q=obs(pn,a);z+=sum(q.w.map((w,y)=>w>0?w*interp(nextMask,nextT,q.p[y]):0));}
   else z+=interp(nextMask,nextT,pn);
   v=Math.min(v,z);
  }
  memo.set(key,v);return v;
 }
 return {value:Math.max(0,interp(0,c.pomdpHorizon,c.prior)),visited};
}
function view(policy){
 return policy.states?{root:policy.root,get:k=>policy.states[k]}:{root:policy,get:v=>v};
}
const metrics=["loss","decisionLoss","acquisitionCost","waitingCost","coverage","miss","false","terminalThreat","delay","queries","controls","unsafe"];
function zeros(n){return { ...Object.fromEntries(metrics.map(k=>[k,0])),agentCounts:Array(n).fill(0)};}
function add(z,v,w){for(const k of metrics)z[k]+=w*v[k];v.agentCounts.forEach((x,i)=>z.agentCounts[i]+=w*x);}
export function evaluateControlled(c,actions,policy,theta){
 const law=vectorLaw(actions,theta),V=view(policy),memo=new Map(),N=c.pomdpAgents.length;
 function solve(key){
  if(memo.has(key))return memo.get(key);
  const v=V.get(key);let pair;
  if(v.type==="stop")pair=[0,1].map(x=>{const z=zeros(N);z.loss=z.decisionLoss=loss(c,v.a,x);z.coverage=+(v.a!==2);z.terminalThreat=x;z.miss=+(v.a===0&&x===1);z.false=+(v.a===1&&x===0);return z;});
  else{
   const a=law[v.i],kids=v.children.map(solve);
   pair=[0,1].map(x=>{
    const z=zeros(N),pn=controlledPredict(x,a.p01,a.p10,a.delay);
    for(const state of [0,1]){
     const w=state?pn:1-pn;
     if(a.kind==="query"){
      const u=state?a.u1:a.u0,weights=[a.availability*(1-u),a.availability*u,1-a.availability];
      weights.forEach((q,y)=>add(z,kids[y][state],w*q));
     }else add(z,kids[0][state],w);
    }
    z.acquisitionCost+=a.cost;z.waitingCost+=c.waitCost*a.delay;z.loss+=immediate(c,a);z.delay+=a.delay;
    if(a.kind==="query"){z.queries++;z.agentCounts[a.index]++;}
    if(a.kind==="control")z.controls++;
    return z;
   });
  }
  memo.set(key,pair);return pair;
 }
 const z=zeros(N),r=solve(V.root);add(z,r[0],1-c.prior);add(z,r[1],c.prior);return z;
}
// Exact finite-scenario deterministic minimax with unrounded common safety
// gate. Pareto pruning is safe since all scenario branch weights are >=0.
export function controlledFinite(c,actions,vectors){
 const laws=vectors.map(v=>vectorLaw(actions,v));let attempts=0,maxFront=0,nodes=0;
 function add(front,v){
  if(++attempts>c.pomdpControlNodes*4||front.length>512)throw new Budget("finite Pareto budget");
  const dominates=(a,b)=>a.every((x,j)=>x<=b[j]);
  if(front.some(w=>dominates(w.values,v.values)))return;
  for(let i=front.length-1;i>=0;i--)if(dominates(v.values,front[i].values))front.splice(i,1);
  front.push(v);maxFront=Math.max(maxFront,front.length);
 }
 function solve(mask,t,I,ps){
  if(++nodes>c.pomdpControlNodes)throw new Budget("finite tree budget");
  const F=[];for(const a of safe(c,I))add(F,{values:ps.map(p=>risk(c,a,p)),plan:{type:"stop",a}});
  for(let i=0;i<actions.length;i++){
   const a=actions[i];if(!allowed(c,mask,t,a))continue;
   const S=successors(I,a),q=laws.map((l,j)=>{const a=l[i],p=controlledPredict(ps[j],a.p01,a.p10,a.delay);return a.kind==="query"?obs(p,a):{w:[1],p:[p]};});
   let C=[{values:ps.map(()=>immediate(c,a)),plans:[]}];
   for(let y=0;y<S.I.length;y++){
    const child=solve(maskNext(c,mask,a),t-a.delay,S.I[y],q.map(v=>v.p[y])),next=[];
    for(const u of C)for(const v of child)add(next,{values:u.values.map((z,j)=>z+q[j].w[y]*v.values[j]),plans:[...u.plans,v.plan]});
    C=next;
   }
   for(const v of C)add(F,{values:v.values,plan:{type:"action",i,children:v.plans}});
  }return F;
 }
 const F=solve(0,c.pomdpHorizon,[c.prior,c.prior],vectors.map(()=>c.prior)),criterion=v=>Math.max(...v.values),best=F.reduce((a,b)=>criterion(b)<criterion(a)?b:a);
 return {value:criterion(best),plan:best.plan,values:best.values,nodes,attempts,maxFront};
}
function coupling(c,actions,policy,half){
 let k=0;
 const local=actions.map(a=>{const t=Math.max(half[k++],half[k++])*a.delay;return t+(a.kind==="query"?a.availability*Math.max(half[k++],half[k++]):0);});
 const V=view(policy),memo=new Map();
 function solve(key){
  if(memo.has(key))return memo.get(key);
  const v=V.get(key);
  let z={delta:0,cost:0};
  if(v.type!=="stop"){const children=v.children.map(solve);z={delta:Math.min(1,local[v.i]+Math.max(...children.map(v=>v.delta))),cost:immediate(c,actions[v.i])+Math.max(...children.map(v=>v.cost))};}
  memo.set(key,z);return z;
 }
 const v=solve(V.root);return v.delta*(Math.max(c.b,c.f,c.d,c.c)+v.cost);
}
export function controlWorst(c,actions,policy,box,cap=Infinity){
 let evaluated=0,lower=-Infinity,arg=null;
 // Limit total policy-state visits as well as the number of cells.
 const size=policy.states?Object.keys(policy.states).length:(function count(v){return 1+(v.children??[]).reduce((s,w)=>s+count(w),0);})(policy);
 const cellBudget=Math.min(c.pomdpBoxes,Math.max(1,Math.floor(2000000/Math.max(1,size))));
 const L=Math.max(c.b,c.f,c.d,c.c)+c.pomdpHorizon*(c.waitCost+Math.max(...actions.map(a=>a.cost))),eps=pad*Math.max(1,L);
 function cell(bounds){
  const center=bounds.map(([l,u])=>(l+u)/2),half=bounds.map(([l,u])=>(u-l)/2),value=evaluateControlled(c,actions,policy,center).loss;
  evaluated++;if(value>lower){lower=value;arg=center;}
  return {bounds,center,upper:Math.min(cap,L,value+coupling(c,actions,policy,half)+eps)};
 }
 const cells=[cell(box.map(a=>a.slice()))];
 while(evaluated+2<=cellBudget){
  cells.sort((a,b)=>b.upper-a.upper);const top=cells[0];
  if(top.upper-lower<=c.pomdpTolerance)break;
  const w=top.bounds.map(([l,u])=>u-l),i=w.indexOf(Math.max(...w));if(w[i]<=1e-14)break;
  cells.shift();const a=top.bounds.map(v=>v.slice()),b=top.bounds.map(v=>v.slice());a[i][1]=top.center[i];b[i][0]=top.center[i];cells.push(cell(a),cell(b));
 }
 const upper=Math.max(...cells.map(v=>v.upper));
 if(lower>upper+10*eps)throw Error("Несовместимые границы риска фиксированной политики");
 return {lower:Math.max(0,lower-eps),upper:Math.max(lower,upper),arg,evaluated,remainingBoxes:cells.length,cellBudget,policyNodes:size};
}
export function controlledPomdp(c,unit){
 validateControlled(c);
 const A=controlActions(c),box=controlParameterBox(A),nom=nominalVector(A),stress=box.map((a,i)=>a[i%2===0?1:0]),opp=box.map((a,i)=>a[i%2===0?0:1]),vectors=[...new Map([nom,stress,opp].map(v=>[JSON.stringify(v),v])).values()];
 const terminal=stop(c,[c.prior,c.prior]),immediatePlan={type:"stop",a:terminal.a},history=[],L=Math.max(c.b,c.f,c.d,c.c)+c.pomdpHorizon*(c.waitCost+Math.max(...A.map(a=>a.cost))),eps=pad*Math.max(1,L);
 let lower=0,upper=terminal.upper,best=immediatePlan,bestKind="immediate",grid=null,gridRisk=terminal.upper,gridPlan=immediatePlan,visited=0;
 const continuous=c.pomdpControlMode==="continuous";
 for(let j=0;j<c.pomdpGridRefine;j++){
  const K=Math.min(80,c.pomdpGrid*2**j);if(j&&history.at(-1)?.K===K)break;
  const row={stage:"grid",K};
  for(const v of vectors){
   try{const r=nominalLower(c,vectorLaw(A,v),K);lower=Math.max(lower,r.value-eps);visited+=r.visited;}
   catch(e){if(!(e instanceof Budget))throw e;row.lowerBudget=true;}
  }
  try{
   const g=gridUpper(c,A,K);visited+=g.visited;row.gridUpper=g.upper;row.states=g.visited;grid=g;
   if(g.upper<gridRisk){gridRisk=g.upper;gridPlan=g;}
   if(g.upper<upper){upper=g.upper;best=g;bestKind="grid";}
  }catch(e){if(!(e instanceof Budget))throw e;row.upperBudget=true;}
  history.push({...row,lower,upper,gap:Math.max(0,upper-lower)});
 }
 let worst=null,finite=null,rectangle=null,status="budget",candidatePlan=gridPlan,candidateUpper=gridRisk;
 if(c.pomdpHorizon<=4&&c.pomdpAgents.length<=3){
  try{rectangle=exactRectangle(c,A);visited+=rectangle.visited;if(rectangle.value<candidateUpper){candidatePlan=rectangle.plan;candidateUpper=rectangle.value;}
   if(rectangle.value<upper){upper=rectangle.value;best=rectangle.plan;bestKind="rectangle_exact";}
   if(!continuous)lower=Math.max(lower,rectangle.value-eps);
   history.push({stage:"rectangle_exact",states:rectangle.visited,lower,upper,gap:Math.max(0,upper-lower)});
  }catch(e){if(!(e instanceof Budget))throw e;history.push({stage:"rectangle_budget",lower,upper,gap:Math.max(0,upper-lower)});}
 }
 function check(plan,cap,kind){
  const w=controlWorst(c,A,plan,box,cap);
  if(w.upper<upper){upper=w.upper;best=plan;bestKind=kind;worst=w;}
  else if(plan===best)worst=w;
  return w;
 }
 if(continuous){
  const g=check(candidatePlan,candidateUpper,candidatePlan===gridPlan?"grid":"rectangle_exact");
  if(!vectors.some(v=>JSON.stringify(v)===JSON.stringify(g.arg)))vectors.push(g.arg);
  // Long-horizon fixed-law case retains valid relaxed lower and explicit
  // feasible upper; finite Pareto enumeration only in bounded small cases.
  for(let i=0;i<c.pomdpRefinements;i++){
   if(upper-lower<=c.pomdpTolerance)break;
   let w=null;
   if(c.pomdpHorizon<=4&&c.pomdpAgents.length<=3){
    try{finite=controlledFinite(c,A,vectors);lower=Math.max(lower,finite.value-eps);w=check(finite.plan,Infinity,"finite");}
    catch(e){if(!(e instanceof Budget))throw e;history.push({stage:"finite_budget",iteration:i+1,lower,upper,gap:Math.max(0,upper-lower)});break;}
   }else{
    const v=vectors.at(-1);
    try{const r=nominalLower(c,vectorLaw(A,v),Math.min(80,c.pomdpGrid*2**(c.pomdpGridRefine-1)));lower=Math.max(lower,r.value-eps);visited+=r.visited;}
    catch(e){if(!(e instanceof Budget))throw e;}
    w=worst??g;
   }
   history.push({stage:"fixed",iteration:i+1,scenarios:vectors.length,finiteLower:finite?.value??null,policyUpper:w.upper,boxes:w.evaluated,lower,upper,gap:Math.max(0,upper-lower)});
   if(vectors.some(v=>v.every((x,j)=>Math.abs(x-w.arg[j])<1e-13)))break;
   vectors.push(w.arg);
  }
 }
 if(lower>upper+10*eps)throw Error("Нарушена вложенность минимаксных границ");
 lower=Math.min(lower,upper);if(upper-lower<=c.pomdpTolerance)status="tolerance";
 const cases=[["Немедленное решение",immediatePlan,terminal.upper],["Интервальный DP на сетке",gridPlan,gridRisk],...(rectangle?[["Точная интервальная оболочка",rectangle.plan,rectangle.value]]:[]),["Выбранная минимаксная политика",best,upper]];
 const full=cases.map(([policy,plan,ub])=>({policy,plan,ub,nom:evaluateControlled(c,A,plan,nom),stress:evaluateControlled(c,A,plan,stress)}));
 const actionName=p=>{const v=view(p),z=v.get(v.root);return z.type==="stop"?stopName(z.a):A[z.i].name;};
 const summary=full.map(({policy,plan,ub,nom,stress})=>({policy,firstAction:actionName(plan),...Object.fromEntries(Object.entries(nom).filter(([k])=>k!=="agentCounts")),stressLoss:stress.loss,stressCoverage:stress.coverage,stressMiss:stress.miss,stressFalse:stress.false,stressUnsafe:stress.unsafe,upperRisk:ub,gap:ub-nom.loss,certified:false}));
 if(summary.some(v=>Math.max(v.loss,v.stressLoss)>v.upperRisk+10*eps))throw Error("Верхняя граница не содержит заданный закон");
 const agentStats=full.flatMap(v=>c.pomdpAgents.map((a,i)=>({policy:v.policy,agent:a.name,nominalQueries:v.nom.agentCounts[i],stressQueries:v.stress.agentCounts[i]})));
 return {unit,summary,trace:summary,agentStats,states:visited,lowerBound:lower,upperBound:upper,optimalityGap:upper-lower,controlled:{mode:c.pomdpControlMode,actions:A,box,nominalVector:nom,stressVector:stress,scenarioVectors:vectors,history,status,bestKind,worst,finite:finite?{value:finite.value,values:finite.values,nodes:finite.nodes,attempts:finite.attempts,maxFront:finite.maxFront}:null,gridSize:gridPlan.K??null,lastGridSize:grid?.K??null,rectangleExact:rectangle?{value:rectangle.value,visited:rectangle.visited}:null,tolerance:c.pomdpTolerance},plans:{immediate:immediatePlan,grid:gridPlan,...(rectangle?{rectangle:rectangle.plan}:{}),selected:best},warning:"Управляемые переходы: действие определяет закон X в течение всей своей задержки; измерение при доставке. Нижняя граница — релаксация безопасности при известном законе и интерполяция вогнутого оптимального риска; для короткого фиксированного режима также точный конечный Парето-минимакс. Верхняя — допустимая интервальная политика на внешней сетке либо риск явной политики на покрытии непрерывного параллелепипеда. Длинный горизонт не означает точную оптимальность; остаточный разрыв и исчерпание бюджета сохраняются. Законы и интервалы заданы извне; численные границы float64, не формальная интервальная арифметика или эксплуатационный сертификат. Сдерживание — модельный переход, не реальная команда."};
}

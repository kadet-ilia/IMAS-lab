// E2.47. Fixed latent trajectory-law mixture; deterministic serial policy.
// Oracle lower bound reveals model and Z but not X, relaxes local resources.
// AND/OR best-first search produces feasible trees and replayable scalar proofs.
import {loss,select} from "./extendedModel.js";
import {validateResourcePomdp,resourceActions,initialResources,resourceAllowed,advanceResources,resourceBlocks} from "./resourcePomdp.js";
import {technicalAllowed,SAFE_DEFAULTS} from "./safeDecision.js";
export const LONG_DEFAULTS={longShift:.08,longGrid:24,longNodes:1500,longExact:true};
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),clip=v=>Math.max(0,Math.min(1,v)),worst=a=>Math.max(...a),int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h,real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
const charge=(c,a)=>a.cost+c.waitCost*a.delay;
export function validateLongPomdp(raw){
 const c=validateResourcePomdp({...SAFE_DEFAULTS,...LONG_DEFAULTS,...raw});
 if(!real(c.longShift,0,1)||!int(c.longGrid,8,64)||!int(c.longNodes,100,20000)||typeof c.longExact!=="boolean"||!real(c.safeRiskCap,0,1000)||!int(c.safeMinDelivered,0,30)||typeof c.safeAction0!=="boolean"||typeof c.safeAction1!=="boolean"||!real(c.prior,1e-8,1-1e-8))throw Error("E2.47: допустимые параметры сетки, узлов, технического допуска и фиксированных законов");
 return c;
}
export function longModels(c){
 const A=resourceActions(c),d=c.longShift,models=[{name:"base",actions:A}];
 // Fixed alternative: with probability d at completion, X becomes 1,
 // retaining the predicted Z; delivered bits are flipped with probability d.
 // This is an action-completion kernel, not a per-tick transition radius.
 if(d>0)models.push({name:"shifted",actions:A.map(a=>({...a,T:a.T.map(row=>seq(4).map(j=>(1-d)*row[j]+(j%2?d*(row[j-1]+row[j]):0))),O:a.kind==="query"?a.O.map(row=>[(1-d)*row[0]+d*row[1],(1-d)*row[1]+d*row[0],row[2]]):a.O}))});
 const w=[...new Set([clip(c.pomdpRegimePrior-c.pomdpRegimeRadius),clip(c.pomdpRegimePrior+c.pomdpRegimeRadius)])];
 const scenarios=models.flatMap((m,k)=>w.map(v=>({model:k,w:v,name:m.name+" / w="+v,mass:[(1-v)*(1-c.prior),(1-v)*c.prior,v*(1-c.prior),v*c.prior]})));
 const nominal=scenarios.map((v,i)=>v.model!==0?0:w.length===1?1:i===0?(w[1]-c.pomdpRegimePrior)/(w[1]-w[0]):(c.pomdpRegimePrior-w[0])/(w[1]-w[0]));
 return {A,models,scenarios,nominal};
}
function interval(m){
 const p=m.filter(row=>sum(row)>0).map(row=>(row[1]+row[3])/sum(row));
 return p.length?[clip(Math.min(...p)),clip(Math.max(...p))]:[0,1];
}
function stop(c,m,delivered){
 const I=interval(m),a0=select({...c,c:Math.min(c.c,c.safetyRisk,c.safeRiskCap)},...I),a=m.some(row=>sum(row)>0)&&technicalAllowed(c,a0,delivered)?a0:2;
 return {a,I,v:m.map(row=>sum(row.map((p,j)=>p*loss(c,a,j%2))))};
}
function nextMass(M,m,i){
 const n=M.A[i].O[0].length;
 return seq(n).map(y=>m.map((row,k)=>{const a=M.models[M.scenarios[k].model].actions[i];return seq(4).map(j=>sum(row.map((p,h)=>p*a.T[h][j]))*a.O[j][y]);}));
}
function interp(row,p,G){const u=clip(p)*G,i=Math.min(G-1,Math.floor(u)),f=u-i;return (1-f)*row[i]+f*row[i+1];}
export function oracleGrid(c,A){
 const H=c.pomdpHorizon,G=c.longGrid,Q=Math.min(H,c.pomdpResourceQueries),V=[],F=[];
 // Perfect model and Z revealed at each epoch; X remains hidden. Ignore
 // quotas, local tokens, cooldown and calendar, retain global query cap.
 for(let t=0;t<=H;t++){
  F[t]=seq(4).map(i=>{let best=Math.min(...[0,1,2].map(a=>loss(c,a,i%2)));for(const a of A)if(a.delay<=t)best=Math.min(best,charge(c,a)+dot(a.T[i],F[t-a.delay]));return best;});
  V[t]=[];
  for(let q=0;q<=Q;q++){
   V[t][q]=seq(2).map(z=>seq(G+1).map(j=>{
    const p=j/G;let best=Math.min(...[0,1,2].map(a=>(1-p)*loss(c,a,0)+p*loss(c,a,1)));
    for(const a of A){const ask=+(a.kind==="query");if(a.delay>t||ask>q)continue;
     const pred=seq(4).map(k=>(1-p)*a.T[2*z][k]+p*a.T[2*z+1][k]);let v=charge(c,a);
     for(let zz=0;zz<2;zz++)for(let y=0;y<a.O[0].length;y++){
      const l=pred[2*zz]*a.O[2*zz][y],h=pred[2*zz+1]*a.O[2*zz+1][y],s=l+h;
      if(s>0)v+=s*interp(V[t-a.delay][q-ask][zz],h/s,G);
     }
     best=Math.min(best,v);
    }
    return best;
   }));
  }
 }
 return {V,F,Q,G};
}
function optimistic(c,M,O,m,r){
 const t=c.pomdpHorizon-r.time,minUnits=Math.min(...M.A.filter(a=>a.kind==="query").map(a=>a.units));
 return m.map((row,k)=>{
  const o=O[M.scenarios[k].model],q=Math.min(o.Q,t,r.queries,Math.floor(r.budget/minUnits));let v=0;
  for(let z=0;z<2;z++){const s=row[2*z]+row[2*z+1];if(s>0)v+=s*interp(o.V[t][q][z],row[2*z+1]/s,o.G);}
  return Math.max(v,dot(row,o.F[t]));
 });
}
function makeContext(c,M,O){
 const initial=initialResources(c,M.A),m=M.scenarios.map(v=>v.mass),root={m,r:initial,delivered:0};
 function state(m,r,delivered){return {m,r,delivered};}
 function allowed(s){return s.m.some(row=>sum(row)>0)?M.A.map((a,i)=>i).filter(i=>resourceAllowed(c,M.A[i],s.r)):[];}
 function children(s,i){const a=M.A[i],r=advanceResources(c,M.A,a,s.r);return nextMass(M,s.m,i).map((m,y)=>state(m,r,s.delivered+ +(a.kind==="query"&&y!==2)));}
 function costs(s,i){return s.m.map(row=>sum(row)*charge(c,M.A[i]));}
 return {root,allowed,children,costs,stop:s=>stop(c,s.m,s.delivered),lower:s=>optimistic(c,M,O,s.m,s.r)};
}
const stopPlan=(s,a)=>({a,time:s.r.time,delivered:s.delivered});
const actionPlan=(s,i,children)=>({i,time:s.r.time,delivered:s.delivered,children});
export function scalarSearch(c,C,w,budget=c.longNodes){
 let nodes=0,expanded=0;
 function node(s){nodes++;const st=C.stop(s),u=dot(w,st.v),allowed=C.allowed(s);return {s,st,u,l:allowed.length?Math.min(u,dot(w,C.lower(s))):u,v:st.v,allowed,actions:null,pick:null,lowerPick:null};}
 const root=node(C.root),history=[{nodes,lower:root.l,upper:root.u}];
 let incumbent=stopPlan(root.s,root.st.a),incumbentWorst=worst(root.v);
 function refresh(n){
  let l=dot(w,n.st.v),u=l,low=null,pick=null;
  for(const a of n.actions){const al=a.cost+sum(a.kids.map(k=>k.l)),au=a.cost+sum(a.kids.map(k=>k.u));if(al<l){l=al;low=a;}if(au<u-1e-13){u=au;pick=a;}}
  n.l=Math.min(u,Math.max(n.l,l));n.u=u;n.pick=pick;n.lowerPick=low;
  n.v=pick?C.costs(n.s,pick.i).map((v,k)=>v+sum(pick.kids.map(z=>z.v[k]))):n.st.v;
 }
 function descend(n){
  if(!n.actions)return n.allowed.length&&n.u-n.l>1e-13?{leaf:n,ancestors:[]}:null;
  if(!n.lowerPick)return null;
  const kids=n.lowerPick.kids.slice().sort((a,b)=>(b.u-b.l)-(a.u-a.l));
  for(const k of kids){if(k.u-k.l<=1e-13)continue;const z=descend(k);if(z)return {leaf:z.leaf,ancestors:[...z.ancestors,n]};}
  return null;
 }
 while(root.u-root.l>Math.min(c.pomdpTolerance/4,1e-4)){
  const z=descend(root);if(!z)break;const n=z.leaf,need=sum(n.allowed.map(i=>C.children(n.s,i).length));
  if(nodes+need>budget)break;
  n.actions=n.allowed.map(i=>({i,cost:dot(w,C.costs(n.s,i)),kids:C.children(n.s,i).map(node)}));expanded++;refresh(n);z.ancestors.forEach(refresh);
  if(worst(root.v)<incumbentWorst-1e-12){incumbentWorst=worst(root.v);incumbent=plan(root);}
  if(expanded%50===0)history.push({nodes,lower:root.l,upper:root.u});
 }
 function plan(n){return n.pick?actionPlan(n.s,n.pick.i,n.pick.kids.map(plan)):stopPlan(n.s,n.st.a);}
 // Proof includes all actions at each expanded node; null is the oracle leaf.
 function proof(n){return n.actions?n.actions.map(a=>({i:a.i,children:a.kids.map(proof)})):null;}
 history.push({nodes,lower:root.l,upper:root.u});
 return {weights:w,lower:root.l,upper:root.u,nodes,expanded,history,plan:plan(root),incumbent,incumbentWorst,proof:proof(root)};
}
function exactFront(c,C,budget){
 let nodes=0,combinations=0;const dom=(a,b)=>a.every((v,i)=>v<=b[i]);
 function add(F,z){if(++combinations>budget*20)throw Error("front_budget");if(F.some(x=>dom(x.v,z.v)))return;for(let i=F.length-1;i>=0;i--)if(dom(z.v,F[i].v))F.splice(i,1);if(F.length>=512)throw Error("front_budget");F.push(z);}
 function solve(s){
  if(++nodes>budget)throw Error("front_budget");const st=C.stop(s),F=[{v:st.v,plan:stopPlan(s,st.a)}];
  for(const i of C.allowed(s)){
   let G=[{v:C.costs(s,i),children:[]}];
   for(const k of C.children(s,i)){const H=[],K=solve(k);for(const a of G)for(const b of K)add(H,{v:a.v.map((v,j)=>v+b.v[j]),children:[...a.children,b.plan]});G=H;}
   for(const a of G)add(F,{v:a.v,plan:actionPlan(s,i,a.children)});
  }return F;
 }
 try{const F=solve(C.root);return {status:"exact",nodes,combinations,...F.reduce((a,b)=>worst(b.v)<worst(a.v)?b:a)};}catch(e){if(e.message!=="front_budget")throw e;return {status:"budget",nodes,combinations};}
}
const keys=["decisionLoss","acquisitionCost","waitingCost","coverage","miss","false","terminalThreat","delay","queries","controls","units","missing","unsafe","mass"];
export function evaluateLongPolicy(c,M,C,plan){
 const out=M.scenarios.map(()=>({...Object.fromEntries(keys.map(k=>[k,0])),agentCounts:c.pomdpAgents.map(()=>0)}));let paths=0,nodes=0,maxTime=0,maxQueries=0,maxUnits=0;const maxCounts=c.pomdpAgents.map(()=>0);
 function walk(p,s){nodes++;if(p.time!==s.r.time||p.delivered!==s.delivered)throw Error("Неверная хронология политики");
  if(p.a!==undefined){
   const st=C.stop(s);if(p.a!==2&&p.a!==st.a)throw Error("Нарушение поточечного допуска");
   paths++;maxTime=Math.max(maxTime,s.r.time);maxQueries=Math.max(maxQueries,c.pomdpResourceQueries-s.r.queries);maxUnits=Math.max(maxUnits,c.pomdpResourceBudget-s.r.budget);s.r.counts.forEach((v,i)=>maxCounts[i]=Math.max(maxCounts[i],v));
   s.m.forEach((row,k)=>{const v=out[k],mass=sum(row),x=row[1]+row[3];v.mass+=mass;v.terminalThreat+=x;v.decisionLoss+=sum(row.map((a,j)=>a*loss(c,p.a,j%2)));v.coverage+=mass*(p.a!==2);v.miss+=x*(p.a===0);v.false+=(mass-x)*(p.a===1);});return;
  }
  if(!C.allowed(s).includes(p.i))throw Error("Нарушение ресурса");
  const a=M.A[p.i],kids=C.children(s,p.i);if(p.children.length!==kids.length)throw Error("Неверное число исходов");
  s.m.forEach((row,k)=>{const v=out[k],m=sum(row);v.acquisitionCost+=m*a.cost;v.waitingCost+=m*c.waitCost*a.delay;v.delay+=m*a.delay;if(a.kind==="query"){v.queries+=m;v.units+=m*a.units;v.missing+=sum(kids[2].m[k]);v.agentCounts[a.index]+=m;}if(a.kind==="control")v.controls+=m;});
  kids.forEach((s,j)=>walk(p.children[j],s));
 }
 walk(plan,C.root);
 for(const v of out){if(Math.abs(v.mass-1)>1e-8)throw Error("Нарушена нормировка конечных исходов");v.loss=v.decisionLoss+v.acquisitionCost+v.waitingCost;v.fn=v.terminalThreat>0?v.miss/v.terminalThreat:null;v.fp=v.terminalThreat<1?v.false/(1-v.terminalThreat):null;}
 const nominal=Object.fromEntries([...keys,"loss"].map(k=>[k,dot(M.nominal,out.map(v=>v[k]))]));nominal.fn=nominal.terminalThreat>0?nominal.miss/nominal.terminalThreat:null;nominal.fp=nominal.terminalThreat<1?nominal.false/(1-nominal.terminalThreat):null;
 const stress=out.reduce((a,b)=>b.loss>a.loss?b:a);
 return {vertices:out,nominal,stress,worst:stress.loss,paths,nodes,maxTime,maxQueries,maxUnits,maxCounts};
}
export function longPomdp(raw,unit={kind:"pomdp"}){
 const c=validateLongPomdp(raw),M=longModels(c),O=M.models.map(m=>oracleGrid(c,m.actions)),C=makeContext(c,M,O),K=M.scenarios.length,st=C.stop(C.root),eps=2e-9*Math.max(1,c.b,c.f,c.d,c.c,c.pomdpHorizon*(c.waitCost+Math.max(...M.A.map(a=>a.cost))));
 const initial=stopPlan(C.root,st.a),options=[initial,...C.allowed(C.root).map(i=>actionPlan(C.root,i,C.children(C.root,i).map(s=>stopPlan(s,C.stop(s).a))))];
 const value=p=>evaluateLongPolicy(c,M,C,p),one=options.map(plan=>({plan,z:value(plan)})).reduce((a,b)=>b.z.worst<a.z.worst?b:a);
 const W=[M.nominal,seq(K).map(()=>1/K),...seq(K).map(i=>seq(K).map(j=>+(i===j)))].filter((w,i,a)=>a.findIndex(v=>JSON.stringify(v)===JSON.stringify(w))===i);
 const searches=W.map(w=>scalarSearch(c,C,w));
 const candidates=[{name:"immediate",plan:initial,z:value(initial)},{name:"one",...one},...searches.map((s,i)=>({name:"weight_"+i,plan:s.plan,z:value(s.plan)})),...searches.map((s,i)=>({name:"incumbent_"+i,plan:s.incumbent,z:value(s.incumbent)}))];
 const oracle=worst(C.lower(C.root)),perfect=worst(C.root.m.map((row,k)=>dot(row,O[M.scenarios[k].model].F[c.pomdpHorizon])));
 let lower=Math.max(0,oracle,...searches.map(s=>s.lower)),exact={status:"not_requested"};
 if(c.longExact&&c.pomdpHorizon<=3){exact=exactFront(c,C,c.pomdpControlNodes);if(exact.status==="exact"){lower=worst(exact.v);candidates.push({name:"exact",plan:exact.plan,z:value(exact.plan)});}}
 const best=candidates.reduce((a,b)=>b.z.worst<a.z.worst-1e-12?b:a),upper=best.z.worst;
 if(lower>upper+eps)throw Error("Нарушена нижняя граница минимакса");
 lower=Math.max(0,Math.min(upper,lower-eps));
 const selected=[["Немедленное решение",candidates[0]],["Один шаг",candidates[1]],["Поиск номинальной смеси",candidates[2]],["E2.47 — минимакс портфеля",best]];
 const summary=selected.map(([policy,v])=>({policy,firstAction:v.plan.a!==undefined?["Не реагировать","Реагировать","Эскалация"][v.plan.a]:M.A[v.plan.i].name,...v.z.nominal,stressLoss:v.z.stress.loss,stressCoverage:v.z.stress.coverage,stressMiss:v.z.stress.miss,stressFalse:v.z.stress.false,stressUnsafe:v.z.stress.unsafe,upperRisk:v.z.worst,maxUnits:v.z.maxUnits,maxQueries:v.z.maxQueries,maxTime:v.z.maxTime,certified:false}));
 const agentStats=selected.flatMap(([policy,v])=>c.pomdpAgents.map((a,i)=>({policy,agent:a.name,nominalQueries:dot(M.nominal,v.z.vertices.map(z=>z.agentCounts[i])),maxQueries:v.z.maxCounts[i]})));
 const history=[];let l=oracle,u=candidates[0].z.worst;
 history.push({stage:"oracle",lower:l,upper:u,gap:u-l});
 u=Math.min(u,candidates[1].z.worst);history.push({stage:"one",lower:l,upper:u,gap:u-l});
 searches.forEach((s,i)=>{l=Math.max(l,s.lower);u=Math.min(u,candidates[i+2].z.worst,candidates[2+searches.length+i].z.worst);history.push({stage:"weight_"+i,lower:l,upper:u,gap:Math.max(0,u-l),nodes:s.nodes,expanded:s.expanded});});
 if(exact.status==="exact")history.push({stage:"exact",lower,upper,gap:upper-lower,nodes:exact.nodes});
 return {unit,appliedModel:c,summary,trace:summary,agentStats,states:searches.reduce((s,v)=>s+v.nodes,0)+(exact.nodes??0),lowerBound:lower,upperBound:upper,optimalityGap:upper-lower,long:{models:M.models,scenarios:M.scenarios,nominal:M.nominal,initial:C.root.r,perfectLower:perfect,oracleLower:oracle,epsilon:eps,history,searches,exact,candidates,selected:best.name,status:exact.status==="exact"?"exact":upper-lower<=c.pomdpTolerance?"tolerance":"budget",initialEligibility:M.A.filter(a=>a.kind==="query").map(a=>({agent:a.name,eligible:resourceAllowed(c,a,C.root.r),reasons:resourceBlocks(c,a,C.root.r).join(", ")}))},plans:Object.fromEntries(selected.map(([k,v])=>[k,v.plan])),warning:"E2.47: конечная выпуклая оболочка фиксированных законов траекторий; модель и начальная смесь неизвестны, но не меняются по решению противника. Нижняя граница — раскрытие модели и Z, сеточная интерполяция вогнутого байесовского риска и скалярные AND/OR-релаксации. Верхняя — точный перенос масс допустимого дерева. Политики детерминированы; глобальная точность только при полном коротком переборе или заявленном разрыве. Модельные, не статистические гарантии; ресурс и безопасность проверяются на всех ветвях."};
}

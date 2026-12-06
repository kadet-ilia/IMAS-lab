// A4-P2: exact finite-horizon dynamic belief/resource model.
// Known model schedule is an oracle benchmark, NOT a robust POMDP certificate.
// Serial acquisition at completion; independent missingness conditional on source.
export const RESOURCE_DYN_SCHEMA="e2-a4-resource-dynamics-1";
const finite=Number.isFinite,integer=Number.isInteger,sum=a=>a.reduce((s,v)=>s+v,0),clip=x=>Math.max(0,Math.min(1,x));
export const RESOURCE_DYN_DEFAULTS={horizon:6,budget:4,prior:.35,changeAt:2,p01:.02,p10:.1,shiftP01:.35,shiftP10:.02,b:4,f:2,d:.1,c:1.2,waitCost:.03,agents:[{u0:.05,u1:.9,availability:.95,cost:.1,delay:1,units:1,quota:2,busy:[2]},{u0:.15,u1:.8,availability:.8,cost:.05,delay:2,units:2,quota:2,busy:[]}]};
export function validateResourceDynamics(raw){
 const c={...RESOURCE_DYN_DEFAULTS,...raw};
 if(!integer(c.horizon)||c.horizon<1||c.horizon>8||!integer(c.budget)||c.budget<0||c.budget>16||!integer(c.changeAt)||c.changeAt<0||c.changeAt>c.horizon||!["prior","p01","p10","shiftP01","shiftP10"].every(k=>finite(c[k])&&c[k]>=0&&c[k]<=1)||!["b","f","d","c","waitCost"].every(k=>finite(c[k])&&c[k]>=0&&c[k]<=1000)||!Array.isArray(c.agents)||c.agents.length<1||c.agents.length>2)throw Error("resource dynamics config");
 for(const a of c.agents)if(!["u0","u1","availability"].every(k=>finite(a[k])&&a[k]>=0&&a[k]<=1)||!finite(a.cost)||a.cost<0||a.cost>1000||!integer(a.delay)||a.delay<1||a.delay>8||!integer(a.units)||a.units<1||a.units>16||!integer(a.quota)||a.quota<0||a.quota>8||!Array.isArray(a.busy)||a.busy.some(t=>!integer(t)||t<0||t>=8))throw Error("resource agent config");
 return c;
}
function predict(c,p,t,dynamic,delay){
 for(let i=0;i<delay;i++){const changed=dynamic&&t+i>=c.changeAt,a=changed?c.shiftP01:c.p01,b=changed?c.shiftP10:c.p10;p=(1-p)*a+p*(1-b);}
 return clip(p);
}
const terminal=(c,p)=>[c.b*p,c.f+(c.d-c.f)*p,c.c];
function obs(a,p){
 const z0=[(1-p)*a.availability*(1-a.u0),(1-p)*a.availability*a.u0,(1-p)*(1-a.availability)],z1=[p*a.availability*(1-a.u1),p*a.availability*a.u1,p*(1-a.availability)];
 return z0.map((v,i)=>({prob:v+z1[i],p:v+z1[i]>0?z1[i]/(v+z1[i]):null}));
}
function allowed(c,t,b,q,j){const a=c.agents[j];return t+a.delay<=c.horizon&&a.units<=b&&q[j]>0&&!Array.from({length:a.delay},(_,i)=>t+i).some(u=>a.busy.includes(u));}
function stateNext(c,t,b,q,j){const a=c.agents[j];return [t+a.delay,b-a.units,q.map((v,k)=>v-+(j===k))];}
function solve(c,dynamic,allowQuery=true){
 let nodes=0;
 function step(p,t,b,q){
  if(++nodes>200000)throw Error("resource tree budget");
  const values=terminal(c,p),a=values.indexOf(Math.min(...values));
  let best={kind:"stop",a,p,t,b,q,value:values[a]};
  if(allowQuery)for(const [j,z] of c.agents.entries())if(allowed(c,t,b,q,j)){
   const predicted=predict(c,p,t,dynamic,z.delay),out=obs(z,predicted),next=stateNext(c,t,b,q,j),children=out.map(o=>o.prob>0?step(o.p,...next):null);
   const v=z.cost+c.waitCost*z.delay+sum(out.map((o,i)=>o.prob*(children[i]?.value??0)));
   if(v<best.value-1e-12)best={kind:"query",j,p,t,b,q,value:v,children};
  }
  return best;
 }
 return {tree:step(c.prior,0,c.budget,c.agents.map(a=>a.quota)),nodes};
}
function evaluate(c,tree){
 let leaves=0,maxUnits=0,maxTime=0;
 function walk(node,p,t,b,q,weight,units,queries,paid){
  if(node===null)throw Error("evaluation law outside planner support");
  if(node.t!==t||node.b!==b||JSON.stringify(node.q)!==JSON.stringify(q))throw Error("resource state mismatch");
  if(node.kind==="stop"){
   leaves++;maxUnits=Math.max(maxUnits,units);maxTime=Math.max(maxTime,t);const risk=terminal(c,p)[node.a];
   return {loss:weight*(paid+risk),coverage:weight*+(node.a!==2),violation:weight*+(node.a!==2&&risk>c.c+1e-10),queries:weight*queries,units:weight*units,time:weight*t,mass:weight};
  }
  const j=node.j,a=c.agents[j];if(!allowed(c,t,b,q,j))throw Error("resource violation");
  const next=stateNext(c,t,b,q,j),o=obs(a,predict(c,p,t,true,a.delay)),parts=o.flatMap((v,i)=>v.prob>0?[walk(node.children[i],v.p,...next,weight*v.prob,units+a.units,queries+1,paid+a.cost+c.waitCost*a.delay)]:[]);
  return Object.fromEntries(Object.keys(parts[0]).map(k=>[k,sum(parts.map(v=>v[k]))]));
 }
 const z=walk(tree,c.prior,0,c.budget,c.agents.map(a=>a.quota),1,0,0,0);
 if(Math.abs(z.mass-1)>1e-8||maxUnits>c.budget||maxTime>c.horizon)throw Error("resource replay invariant");
 return {...z,maxUnits,maxTime,leaves};
}
export function resourceDynamicsStudy(raw={}){
 const c=validateResourceDynamics(raw);
 // Common-support restriction avoids arbitrary continuation on impossible planner histories.
 if(c.prior<=0||c.prior>=1||c.agents.some(a=>a.u0<=0||a.u0>=1||a.u1<=0||a.u1>=1))throw Error("resource study requires common positive bit support and interior prior");
 const results=[["immediate",false,false],["frozen",false,true],["dynamic",true,true]].map(([policy,dynamic,query])=>{const p=solve(c,dynamic,query),e=evaluate(c,p.tree);return {policy,planningValue:p.tree.value,nodes:p.nodes,...e,tree:p.tree};});
 const dynamic=results[2];
 if(Math.abs(dynamic.loss-dynamic.planningValue)>1e-8||dynamic.loss>Math.min(results[0].loss,results[1].loss)+1e-8)throw Error("dynamic optimality control");
 return {schema:RESOURCE_DYN_SCHEMA,config:c,results,scope:"exact_finite_serial_known_dynamic_transition_model_vs_frozen_planning_law_not_robust_or_operational",operationalApproval:false};
}
export function resourceDynamicsGrid(raw={}){
 const c=validateResourceDynamics(raw),rows=[];
 for(const budget of [...new Set([0,Math.floor(c.budget/2),c.budget])])for(const changed of [false,true]){
  const shiftP01=changed?c.shiftP01:c.p01,shiftP10=changed?c.shiftP10:c.p10,z=resourceDynamicsStudy({...c,budget,shiftP01,shiftP10});
  rows.push(...z.results.map(({tree,...r})=>({budget,changed,shiftP01,shiftP10,...r})));
 }
 return {schema:RESOURCE_DYN_SCHEMA,config:c,rows,operationalApproval:false};
}

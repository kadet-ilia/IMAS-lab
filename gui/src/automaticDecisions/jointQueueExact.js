// E2.29: exact finite two-resource, multi-request joint Bellman benchmark.
// All arrivals at time zero, independent static binary states, one shared
// information channel and one operator, both can work concurrently.
// Unit-duration operations; resource allocation is chosen jointly per tick.
const valid=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b,integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
const risk=(c,p,a)=>a===0?c.b*p:a===1?c.f*(1-p)+c.d*p:c.b*p+c.failureCost;
const eps=1e-12;
export function exactJointAllocation(c,raw){
 const {jobs,H,u0,u1,queryCost,serviceCost,fp,fn,waitCost,budget,maxNodes=100000}=raw;
 if(!Array.isArray(jobs)||jobs.length<1||jobs.length>3||!integer(H,1,6)||!integer(budget,0,6)||!integer(maxNodes,1000,250000)||![u0,u1,fp,fn].every(x=>valid(x,0,1))||![queryCost,serviceCost,waitCost].every(x=>valid(x,0,1000))||jobs.some(j=>!valid(j.p,0,1)||!integer(j.deadline,1,H)))throw Error("Некорректная малая совместная задача");
 const N=jobs.length,states=new Map();let visited=0,transitions=0;
 const start=jobs.map(j=>({p:j.p,done:false,q:0}));
 function allowed(p){
  const t=c.f/(c.b+c.f-c.d),a=p<t?0:p>t?1:2;
  return a!==2&&risk(c,p,a)<=c.safetyRisk?a:2;
 }
 function solve(t,R,B){
  const key=JSON.stringify([t,B,R.map(j=>j.done?null:[j.p,j.q])]);if(states.has(key))return states.get(key);
  if(++visited>maxNodes)throw Error("Превышен бюджет точной совместной задачи");
  let terminal=0;const r=R.map((j,i)=>{
   if(!j.done&&t>=jobs[i].deadline){const a=allowed(j.p);terminal+=Math.min(risk(c,j.p,2),risk(c,j.p,a));return {...j,done:true};}return j;
  });
  const active=r.map((j,i)=>j.done?-1:i).filter(i=>i>=0);
  if(!active.length){const v={value:terminal,action:null};states.set(key,v);return v;}
  // All subsets of immediate admissible decisions, then one query and/or
  // one operator allocation to different remaining jobs. No hidden truth.
  let best=Infinity,act=null;
  for(let mask=0;mask<(1<<active.length);mask++){
   let cost=terminal,rr=r.map(j=>({...j})),ok=true,autos=[];
   for(let k=0;k<active.length;k++)if(mask&(1<<k)){const i=active[k],a=allowed(rr[i].p);if(a===2){ok=false;break;}cost+=risk(c,rr[i].p,a);rr[i].done=true;autos.push({i,a});}
   if(!ok)continue;
   const pending=active.filter(i=>!rr[i].done);
   if(!pending.length){if(cost<best-eps){best=cost;act={autos,query:-1,operator:-1};}continue;}
   for(const q of [-1,...pending.filter(i=>B>0&&rr[i].q===0)])for(const o of [-1,...pending]){
    if(q>=0&&q===o)continue;
    const r2=rr.map(j=>({...j}));let add=cost+waitCost*pending.length;
    if(o>=0){const p=r2[o].p;add+=serviceCost+(1-p)*c.f*fp+p*(c.b*fn+c.d*(1-fn));r2[o].done=true;}
    let v;
    if(q>=0){const p=r2[q].p,z=(1-p)*u0+p*u1;add+=queryCost;r2[q].q++;
     const next=(p,w)=>{if(w<=0)return 0;const a=r2.map(j=>({...j}));a[q].p=p;transitions++;return w*solve(t+1,a,B-1).value;};
     v=add+next(z?p*u1/z:0,z)+next(z<1?p*(1-u1)/(1-z):0,1-z);
    }else{transitions++;v=add+solve(t+1,r2,B).value;}
    if(v<best-eps){best=v;act={autos,query:q,operator:o};}
   }
  }
  const v={value:best,action:act};states.set(key,v);return v;
 }
 const result=solve(0,start,budget);
 return {value:result.value,firstAction:result.action,states:visited,transitions,scope:"Exact nominal finite joint allocation; all jobs initially present, one query slot and operator, unit durations, at most one measurement per job, no failures or reserve; independent static states."};
}

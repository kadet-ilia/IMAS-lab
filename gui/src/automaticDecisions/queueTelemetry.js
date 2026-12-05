// P1: bounded fixed-window telemetry, integrated over exact event intervals.
export const TELEMETRY_SCHEMA="queue-telemetry-2";
export function makeQueueTelemetry(start,end,names=[],bins=48){
 if(!(end>start)||!Number.isInteger(bins)||bins<1||bins>120)throw Error("Invalid telemetry window");
 const dt=(end-start)/bins,rows=Array.from({length:bins},(_,i)=>({i,from:start+i*dt,to:start+(i+1)*dt,queue:0,busy:0,active:0,available:0,down:0,pending:0,capacity:0,reserveActive:0,reserveAvailable:0,reservePending:0,reserveBusy:0,arrivals:0,escalations:0,completions:0,automatic:0,operators:names.map(name=>({name,active:0,available:0,busy:0,down:0}))}));
 const index=t=>Math.max(0,Math.min(bins-1,Math.floor((t-start)/dt)));
 function integrate(a,b,state,operators=[]){
  let x=Math.max(a,start),stop=Math.min(b,end);
  if(!(stop>x))return;
  for(let i=index(x);i<bins&&x<stop;i++){
   const r=rows[i],y=Math.min(stop,r.to),w=Math.max(0,y-x)/dt;
   for(const k of ["queue","busy","active","available","down","pending","capacity","reserveActive","reserveAvailable","reservePending","reserveBusy"])r[k]+=w*(state[k]??0);
   for(let j=0;j<names.length;j++)for(const k of ["active","available","busy","down"])r.operators[j][k]+=w*(operators[j]?.[k]??0);
   x=y;
  }
 }
 function event(t,k){if(t>=start&&t<end&&["arrivals","escalations","completions","automatic"].includes(k))rows[index(t)][k]++;}
 return {integrate,event,finish:()=>({schema:TELEMETRY_SCHEMA,start,end,dt,rows})};
}
// Common deterministic grid, no truncation of empirical denominator.
export function delayGrid(c){
 const mu=c.service>0?c.service:1,base=Math.max(1/mu,c.deadline??0,c.queueJointMode?(c.queueSla??0):0);
 return [...new Set([0,...Array.from({length:64},(_,i)=>base*Math.pow(2,(i-31)/8)),c.deadline,c.queueJointMode?c.queueSla:null].filter(v=>Number.isFinite(v)&&v>=0))].sort((a,b)=>a-b);
}
export function survival(values,grid){
 const a=values.filter(v=>Number.isFinite(v)&&v>=0).sort((a,b)=>a-b);let i=0;
 return grid.map(t=>{while(i<a.length&&a[i]<=t)i++;return {t,n:a.length,tail:a.length?(a.length-i)/a.length:null};});
}

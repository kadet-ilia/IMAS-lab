// P2.12: two finite FCFS stations, loss on downstream admission (no upstream blocking).
import {queueP2Arrivals} from "./queueP2.js";
const sum=a=>a.reduce((s,x)=>s+x,0),ratio=(a,b)=>b>0?a/b:null;
export function networkRng(seed){let x=seed>>>0;return ()=>{x=(x+0x6d2b79f5)>>>0;let z=x;z=Math.imul(z^(z>>>15),z|1);z^=z+Math.imul(z^(z>>>7),z|61);return (((z^(z>>>14))>>>0)+.5)/4294967296;};}
export function networkReference({lambda,mu1,mu2,K1,K2,route}){
 if(![lambda,mu1,mu2].every(x=>Number.isFinite(x)&&x>0)||![K1,K2].every(x=>Number.isInteger(x)&&x>=1&&x<=20)||!(route>=0&&route<=1))throw Error("Invalid tandem configuration");
 const states=Array.from({length:(K1+1)*(K2+1)},(_,k)=>[Math.floor(k/(K2+1)),k%(K2+1)]),id=(i,j)=>i*(K2+1)+j,rate=lambda+mu1+mu2;
 const edges=states.map(([i,j])=>{const a=[];if(i<K1)a.push([id(i+1,j),lambda]);if(i){if(j<K2){if(route)a.push([id(i-1,j+1),mu1*route]);if(route<1)a.push([id(i-1,j),mu1*(1-route)]);}else a.push([id(i-1,j),mu1]);}if(j)a.push([id(i,j-1),mu2]);return a;});
 let p=states.map((_,i)=>+(i===0)),error=Infinity,iterations=0;
 for(;iterations<200000;iterations++){const next=p.slice();for(let i=0;i<p.length;i++)for(const [j,q] of edges[i]){const v=p[i]*q/rate;next[i]-=v;next[j]+=v;}error=sum(next.map((v,i)=>Math.abs(v-p[i])));p=next;if(error<1e-14)break;}
 if(error>=1e-14)throw Error("Tandem reference did not converge");
 const expect=fn=>sum(states.map(([i,j],k)=>p[k]*fn(i,j))),reject1=expect((i,j)=>+(i===K1)),lost2=mu1*route*expect((i,j)=>+(i>0&&j===K2))/lambda,auto=mu1*(1-route)*expect(i=>+(i>0))/lambda,served=mu2*expect((i,j)=>+(j>0))/lambda;
 return {p,states,reject1,lost2,auto,served,loss:reject1+lost2,success:auto+served,L1:expect(i=>i),L2:expect((i,j)=>j),throughput:lambda*(auto+served),residual:Math.abs(1-reject1-lost2-auto-served),stationaryResidual:error*rate,iterations,scope:"numeric_stationary_CTMC_loss_at_handoff"};
}
export function tandemPath(c,jobs){
 const {K1,K2,start,end}=c;if(!(end>start)||![K1,K2].every(k=>Number.isInteger(k)&&k>=1)||jobs.some((v,i)=>!Number.isFinite(v.t)||v.t<0||v.t>=end||i&&v.t<jobs[i-1].t||!(v.s1>0&&v.s2>0)||typeof v.route!=="boolean"))throw Error("Invalid tandem path");
 const qs=[[],[]],active=[null,null],times=[Infinity,Infinity],events=[],accepted=[[],[]];let last=0,A1=0,A2=0,D1=0,D2=0,calendarSuccess=0,L1=0,L2=0;const measured=v=>v.t>=start&&v.t<end;
 const occupancy=i=>qs[i].length+ +(active[i]!==null);
 function integrate(t){const dt=Math.max(0,Math.min(t,end)-Math.max(last,start));L1+=dt*occupancy(0);L2+=dt*occupancy(1);last=t;}
 function begin(i,t){if(!active[i]&&qs[i].length){const j=qs[i].shift();active[i]=j;times[i]=t+(i?j.s2:j.s1);j["start"+(i+1)]=t;}}
 function final(j,outcome,t){j.finish=t;if(t>=start&&t<end&&(outcome==="auto"||outcome==="served"))calendarSuccess++;if(measured(j))events.push({id:j.id,t:j.t,finish:t,outcome,route:j.route});}
 function advance(t){for(;;){const i=times[1]<=times[0]?1:0,x=times[i];if(!Number.isFinite(x)||x>t)break;integrate(x);const j=active[i];active[i]=null;times[i]=Infinity;j["end"+(i+1)]=x;
 if(i===1){if(x>=start&&x<end)D2++;final(j,"served",x);}else{if(x>=start&&x<end)D1++;if(!j.route)final(j,"auto",x);else if(occupancy(1)>=K2)final(j,"lost2",x);else{j.arr2=x;accepted[1].push(j);if(x>=start&&x<end)A2++;qs[1].push(j);begin(1,x);}}begin(i,x);}
 if(Number.isFinite(t))integrate(t);}
 for(const raw of jobs){const j={...raw};advance(j.t);if(occupancy(0)>=K1)final(j,"reject1",j.t);else{accepted[0].push(j);if(measured(j))A1++;qs[0].push(j);begin(0,j.t);}}
 advance(end);advance(Infinity);
 const H=end-start,N=jobs.filter(measured).length,counts=Object.fromEntries(["reject1","lost2","auto","served"].map(k=>[k,events.filter(v=>v.outcome===k).length]));
 const overlap=(a,b)=>Math.max(0,Math.min(end,b)-Math.max(start,a)),area1=sum(accepted[0].map(j=>overlap(j.t,j.end1))),area2=sum(accepted[1].map(j=>overlap(j.arr2,j.end2)));
 const balances=accepted.map((a,i)=>{const arrive=j=>i?j.arr2:j.t,exit=j=>i?j.end2:j.end1;return (i?A2:A1)+a.filter(j=>arrive(j)<start&&exit(j)>=start).length-(i?D2:D1)-a.filter(j=>arrive(j)<end&&exit(j)>=end).length;});
 if(sum(Object.values(counts))!==N||new Set(events.map(v=>v.id)).size!==N||balances.some(x=>x!==0)||Math.abs(area1-L1)>1e-7*Math.max(1,L1)||Math.abs(area2-L2)>1e-7*Math.max(1,L2))throw Error("Tandem accounting failure");
 const success=counts.auto+counts.served;
 return {N,counts,...Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,ratio(v,N)])),loss:ratio(counts.reject1+counts.lost2,N),success:ratio(success,N),L1:L1/H,L2:L2/H,throughput:calendarSuccess/H,calendar:{A1,A2,D1,D2,success:calendarSuccess},cohortSuccessRate:success/H,meanSuccessTime:ratio(sum(events.filter(v=>v.outcome==="auto"||v.outcome==="served").map(v=>v.finish-v.t)),success),balances,areaResidual:[(L1-area1)/H,(L2-area2)/H],events};
}
export function networkFixture(u,seed){
 const c={lambda:u.load*6,mu1:8,mu2:4,K1:3,K2:3,route:u.route,start:20,end:100},r=networkRng(seed),s=networkRng((seed^0x9f87ab13)>>>0),jobs=queueP2Arrivals(c.lambda,c.end,"poisson",2,r).map((t,id)=>({id,t,s1:-Math.log(s())/c.mu1,s2:-Math.log(s())/c.mu2,route:s()<c.route}));
 return {c,jobs};
}

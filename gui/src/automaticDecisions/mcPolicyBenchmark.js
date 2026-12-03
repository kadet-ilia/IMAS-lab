// P2: a fixed observation-only technical filter (M12), not M13/M14 certification.
import {validateMC,groupBounds,makeCalibration,pointBounds,observation} from "./monteCarlo.js";
import {geometry,laws,joint,random,resolveScenario} from "./kernel.js";
import {lossAt} from "./mcAnalytics.js";
const sum=a=>a.reduce((s,v)=>s+v,0),METHODS=[6,7,12];
export function technicalPolicy(c,G,B,ix,method,gate){
 const [lo,hi]=pointBounds(c,B,ix),th=c.f/(c.b+c.f-c.d),w0=c.b*hi,w1=c.f+(c.d-c.f)*lo,cap=method===12?Math.min(c.c,gate.riskCap):c.c;
 const a=method===7?(Math.min(w0,w1)<=cap?(w1<w0?1:0):2):(hi<th&&w0<=cap?0:lo>th&&w1<=cap?1:2);
 if(method!==12||a===2)return a;
 const delivered=sum(ix.map((v,g)=>G.pairs[g][v][0]));
 return a===0?gate.allow0?0:2:gate.allow1&&delivered>=gate.minDelivered?1:2;
}
export function validateGate(c,gate){
 const g={minDelivered:1,riskCap:c.c,allow0:true,allow1:true,...gate};
 if(!Number.isInteger(g.minDelivered)||g.minDelivered<0||g.minDelivered>sum(c.groups)||!Number.isFinite(g.riskCap)||g.riskCap<0||g.riskCap>1000||typeof g.allow0!=="boolean"||typeof g.allow1!=="boolean")throw Error("Некорректный технический допуск");
 return g;
}
function matrixMetrics(c,H,n){const q=H.map(a=>a.map(v=>v/n));return {matrix:q,coverage:sum(q.map(a=>a[0]+a[1])),loss:sum(q.map((a,x)=>sum(a.map((p,j)=>p*lossAt(c,x,j))))),miss:q[1][0],false:q[0][1]};}
export function policyStudy(raw,options={}){
 const c=validateMC({...raw,exact:true}),gate=validateGate(c,options.gate),G=geometry(c),{q,test}=laws(c,c.scenario),counts=makeCalibration(c,q),B=groupBounds(c,G,counts),P=joint(c,G,test,c.scenario),F=test.map(row=>row.map(a=>{let s=0;return a.map(v=>s+=v);})),params=resolveScenario(c,c.scenario),r=random(c.mcSeed),hist=Object.fromEntries(METHODS.map(m=>[m,[[0,0,0],[0,0,0]]])),truth=Object.fromEntries(METHODS.map(m=>[m,[[0,0,0],[0,0,0]]]));
 for(let i=0;i<G.size;i++){let z=i;const ix=G.shape.map(()=>0);for(let g=ix.length-1;g>=0;g--){ix[g]=z%G.shape[g];z=Math.floor(z/G.shape[g]);}for(const m of METHODS){const a=technicalPolicy(c,G,B,ix,m,gate);for(let x=0;x<2;x++)truth[m][x][a]+=(x?c.prior:1-c.prior)*P[x][i];}}
 for(let i=0;i<c.samples;i++){const {x,ix}=observation(c,F,r,params);for(const m of METHODS)hist[m][x][technicalPolicy(c,G,B,ix,m,gate)]++;}
 const half=Math.sqrt(Math.log(2*METHODS.length*4/c.mcAlpha)/(2*c.samples)),L=Math.max(c.b,c.f,c.d,c.c);
 const rows=METHODS.map(m=>{const a=matrixMetrics(c,hist[m],c.samples),e=matrixMetrics(c,truth[m],1),intervals=Object.fromEntries(["coverage","loss","miss","false"].map(k=>{const s=k==="loss"?L:1;return [k,[Math.max(0,a[k]-s*half),Math.min(s,a[k]+s*half)]];}));return {method:m,...a,exact:e,intervals};});
 return {config:c,gate,counts,hist,rows,scope:"Fixed M12 technical predicate and cost cap; conditional MC intervals, no M13/M14 admission certificate"};
}
// Measured wall-clock comparison, isolated runs, fixed time budget with a
// bounded last chunk. Only descriptive estimates under time stopping.
export function timedPolicyStudy(raw,options={},clock=()=>performance.now()){
 const c=validateMC({...raw,exact:false}),gate=validateGate(c,options.gate),budget=options.budgetMs??200,chunk=options.chunk??128,maxN=options.maxN??200000;
 if(!Number.isFinite(budget)||budget<20||budget>5000||!Number.isInteger(chunk)||chunk<1||chunk>1024||!Number.isInteger(maxN)||maxN<chunk||maxN>2000000)throw Error("Некорректный временной бюджет");
 const G=geometry(c),{q,test}=laws(c,c.scenario),counts=makeCalibration(c,q),B=groupBounds(c,G,counts),F=test.map(row=>row.map(a=>{let s=0;return a.map(v=>s+=v);})),params=resolveScenario(c,c.scenario);
 const rows=METHODS.map(m=>{const r=random(c.mcSeed),H=[[0,0,0],[0,0,0]],start=clock();let n=0,ms=0;
 while(n+chunk<=maxN&&ms<budget){for(let j=0;j<chunk;j++){const {x,ix}=observation(c,F,r,params);H[x][technicalPolicy(c,G,B,ix,m,gate)]++;}n+=chunk;ms=clock()-start;}
 return {method:m,n,ms,budgetMs:budget,overshootMs:Math.max(0,ms-budget),reachedBudget:ms>=budget,requestsPerSec:ms>0?1000*n/ms:null,...matrixMetrics(c,H,n)};});
 return {config:c,gate,counts,rows,scope:"Wall time excluding shared preparation; same stream prefix, unequal realized N; no fixed-N confidence bounds under time stopping"};
}

export function timedEstimatorStudy(raw,options={},clock=()=>performance.now()){
 const c=validateMC({...raw,exact:false}),budget=options.budgetMs??200,chunk=128,maxN=options.maxN??200000,reps=options.reps??3,proposal=options.proposal??.5;
 if(!(budget>=20&&budget<=5000)||!Number.isInteger(maxN)||maxN<chunk||maxN>2000000||!Number.isInteger(reps)||reps<2||reps>10||!(proposal>0&&proposal<1))throw Error("Некорректный план временного сравнения");
 const G=geometry(c),{q,test}=laws(c,c.scenario),counts=makeCalibration(c,q),B=groupBounds(c,G,counts),F=test.map(row=>row.map(a=>{let s=0;return a.map(v=>s+=v);})),params=resolveScenario(c,c.scenario),rows=[];
 for(let rep=0;rep<reps;rep++)for(const kind of rep%2?["importance","direct"]:["direct","importance"]){
  const p=kind==="direct"?c.prior:proposal,weights=[(1-c.prior)/(1-p),c.prior/p],seed=((c.mcSeed+Math.imul(rep+1,0x9e3779b9))>>>0)||1,r=random(seed),H=[[0,0,0],[0,0,0]],start=clock(),proposalConfig={...c,prior:p};let n=0,ms=0;
  while(n+chunk<=maxN&&ms<budget){for(let j=0;j<chunk;j++){const {x,ix}=observation(proposalConfig,F,r,params);H[x][technicalPolicy(c,G,B,ix,6,null)]+=weights[x];}n+=chunk;ms=clock()-start;}
  rows.push({rep,kind,seed,n,ms,budgetMs:budget,overshootMs:Math.max(0,ms-budget),reachedBudget:ms>=budget,requestsPerSec:ms>0?1000*n/ms:null,...matrixMetrics(c,H,n)});
 }
 return {config:c,counts,proposal,reps,rows,scope:"Fixed M6; alternating order, same calibration, wall time excluding setup, descriptive estimates only; no significance claim"};
}

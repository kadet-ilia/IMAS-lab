// P2: prespecified scenario/replicate plan. No adaptive selection of successful runs.
import {createMC,validateMC,MC_VERSION,checkpointPlan,groupBounds,pointBounds,actionAt} from "./monteCarlo.js";
import {geometry,joint,laws,metrics,resolveScenario} from "./kernel.js";
import {pairedStats,pairMatches,lossAt} from "./mcAnalytics.js";
import {bernoulliBounds} from "./advancedMC.js";
export const ACCEPT_VERSION="E2-mc-acceptance-1";
const KEYS=["coverage","loss","miss","false"],finite=Number.isFinite,seq=n=>Array.from({length:n},(_,i)=>i);
const sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null;
export function acceptancePlan(raw,opts={}){
 const c=validateMC({...raw,scenario:1,scenarioParameters:{},exact:true}),reps=opts.reps??5;
 const scenarios=opts.scenarios??seq(8).map(i=>i+1);
 if(!Number.isInteger(reps)||reps<1||reps>1000||!Array.isArray(scenarios)||!scenarios.length||new Set(scenarios).size!==scenarios.length||scenarios.some(s=>!Number.isInteger(s)||s<1||s>8))throw Error("Некорректный план S1–S8");
 if(reps*scenarios.length*c.samples>20000000||reps*scenarios.length*c.m>4000000||reps*scenarios.length*c.groups.reduce((p,n)=>p*(n+1)*(n+2)/2,1)>30000000)throw Error("Превышен бюджет серии");
 // Distinct nonzero seeds by an injective affine map modulo 2^32, reject collision.
 const seeds=new Set();let index=0;
 const alphaAudit=opts.alphaAudit??.05;if(!(alphaAudit>0&&alphaAudit<1))throw Error("Некорректный уровень аудита");
 const root=(c.seed^Math.imul(c.mcSeed,0x85ebca6b))>>>0;
 const next=()=>{let v;do{v=(root+Math.imul(++index,0x9e3779b9))>>>0;}while(!v||seeds.has(v));seeds.add(v);return v;};
 const units=scenarios.flatMap(s=>seq(reps).map(rep=>({scenario:s,rep,seed:next(),mcSeed:next()})));
 return {version:ACCEPT_VERSION,kernel:MC_VERSION,config:c,reps,scenarios,units,alphaAudit,scope:"Per-run MC family; independent pseudorandom streams, no joint cross-scenario guarantee"};
}
export function allSuccessAuditRequirement(target=.95,alpha=.05,families=16){
 if(!(target>0&&target<1&&alpha>0&&alpha<1&&Number.isInteger(families)&&families>0))throw Error("Некорректный план покрытия");
 return Math.ceil(Math.log(2*families/alpha)/(-Math.log(target)));
}
export function sufficientN(c,epsilon){
 if(!finite(epsilon)||epsilon<=0||epsilon>1)throw Error("Точность должна быть в (0,1]");
 // Enumerate possible planned-look counts; use conservative 8 if no feasible N.
 const max=2000000;
 for(let j=1;j<=8;j++){const n=Math.max(1000,Math.ceil(Math.log(16*j/c.mcAlpha)/(2*epsilon**2)));if(n<=max&&checkpointPlan(n).length<=j)return {N:n,looks:checkpointPlan(n).length,epsilon,feasible:true};}
 return {N:Math.ceil(Math.log(128/c.mcAlpha)/(2*epsilon**2)),looks:8,epsilon,feasible:false};
}
export function runAcceptanceUnit(plan,unit,clock=()=>performance.now()){
 const c=validateMC({...plan.config,...unit,scenarioParameters:{},exact:true}),t0=clock(),run=createMC(c),t1=clock();run.advance(c.samples);const t2=clock(),r=run.result(),t3=clock();
 const audit=independentReference(c,r.counts);
 let maxGap=0;
 for(const m of [6,7])for(const k of KEYS)maxGap=Math.max(maxGap,Math.abs(audit[m][k]-r.exact[m][k]));
 const paired=r.paired.filter(v=>KEYS.includes(v.metric));
 const structural=pairMatches(r.pairHist,r.hist[6],r.hist[7])&&maxGap<1e-9&&paired.every(v=>Math.abs(v.estimate-(r.checkpoints.find(a=>a.n===r.n&&a.method===6&&a.metric===v.metric).estimate-r.checkpoints.find(a=>a.n===r.n&&a.method===7&&a.metric===v.metric).estimate))<1e-9);
 const covered=r.checkpoints.every(v=>v.lower-1e-12<=v.exact&&v.exact<=v.upper+1e-12);
 const pairedCovered=paired.every(v=>v.lower-1e-12<=v.exact&&v.exact<=v.upper+1e-12);
 return {unit,result:r,audit:{maxGap,structural,covered,pairedFinalCovered:pairedCovered},resources:{setupMs:t1-t0,simulationMs:t2-t1,resultMs:t3-t2,requests:c.samples,agentDeliveryDraws:c.samples*sum(c.groups),space:geometry(c).size,serializedBytes:new TextEncoder().encode(JSON.stringify(r)).length}};
}
// Independent accumulation over full observation law; uses pointwise decisions,
// not the kernel vector decision or metrics functions. Shared probability law
// is explicitly not an independent validation of the generator itself.
export function independentReference(c,counts){
 const G=geometry(c),B=groupBounds(c,G,counts),P=joint(c,G,laws(c,c.scenario).test,c.scenario);
 const out=Object.fromEntries([6,7].map(m=>[m,{coverage:0,loss:0,miss:0,false:0}]));
 for(let i=0;i<G.size;i++){let z=i;const ix=G.shape.map(()=>0);for(let g=ix.length-1;g>=0;g--){ix[g]=z%G.shape[g];z=Math.floor(z/G.shape[g]);}
 for(const m of [6,7]){const a=actionAt(c,B,ix,m);for(let x=0;x<2;x++){const p=(x?c.prior:1-c.prior)*P[x][i],v=out[m];v.coverage+=p*+(a!==2);v.loss+=p*lossAt(c,x,a);v.miss+=p*+(x===1&&a===0);v.false+=p*+(x===0&&a===1);}}}
 return out;
}
export function summarizeAcceptance(plan,records){
 const rows=[],coverage=[],precision=[],resources=[];
 if(records.length>plan.units.length||records.some((r,i)=>JSON.stringify(r.unit)!==JSON.stringify(plan.units[i])))throw Error("Записи не соответствуют префиксу плана");
 for(const scenario of plan.scenarios){
 const a=records.filter(r=>r.unit.scenario===scenario),n=a.length;
 if(!n)continue;
 const interval=(k)=>{const hits=a.filter(r=>r.audit[k]).length;return {hits,n,rate:hits/n,interval:n===plan.reps?bernoulliBounds(hits,n,plan.alphaAudit/(2*plan.scenarios.length)):null};};
 coverage.push({scenario,planned:plan.reps,complete:n===plan.reps,marginalFamily:interval("covered"),pairedFinal:interval("pairedFinalCovered"),structuralPass:a.filter(r=>r.audit.structural).length});
 for(const m of [6,7])for(const k of [...KEYS,"fn","fp"]){
 const source=k==="fn"?"miss":k==="fp"?"false":k,p=k==="fn"?plan.config.prior:k==="fp"?1-plan.config.prior:1;
 const q=a.map(r=>{const v=r.result.checkpoints.find(v=>v.n===r.result.n&&v.method===m&&v.metric===source);return k===source?v:{...v,estimate:v.estimate/p,exact:v.exact/p,lower:Math.max(0,Math.min(1,v.lower/p)),upper:Math.max(0,Math.min(1,v.upper/p))};}),err=q.map(v=>v.estimate-v.exact);
 rows.push({scenario,method:m,metric:k,reps:n,estimate:mean(q.map(v=>v.estimate)),exact:mean(q.map(v=>v.exact)),bias:mean(err),MAE:mean(err.map(Math.abs)),RMSE:Math.sqrt(mean(err.map(v=>v*v))),radius:mean(q.map(v=>Math.max(Math.abs(v.estimate-v.lower),Math.abs(v.upper-v.estimate))))});
 }
 for(const N of a[0].result.plannedLooks){const maxes=a.map(r=>Math.max(...r.result.checkpoints.filter(v=>v.n===N).map(v=>Math.max(v.estimate-v.lower,v.upper-v.estimate)/(v.metric==="loss"?Math.max(plan.config.b,plan.config.f,plan.config.d,plan.config.c):1))));
 precision.push({scenario,N,reps:n,meanRadius:mean(maxes),maxRadius:Math.max(...maxes),attained:plan.config.mcTolerance>0?maxes.filter(v=>v<=plan.config.mcTolerance).length:null});}
 resources.push({scenario,reps:n,space:a[0].resources.space,simulationMs:mean(a.map(r=>r.resources.simulationMs)),setupMs:mean(a.map(r=>r.resources.setupMs)),resultMs:mean(a.map(r=>r.resources.resultMs)),serializedBytes:mean(a.map(r=>r.resources.serializedBytes)),requests:a[0].resources.requests,agentDeliveryDraws:a[0].resources.agentDeliveryDraws});
 }
 return {rows,coverage,precision,resources,complete:records.length===plan.units.length,structuralPass:records.every(r=>r.audit.structural),scope:plan.scope};
}
export function acceptanceProtocol(plan,records,environment={}){
 return {schema:ACCEPT_VERSION,plan,environment,records,summary:summarizeAcceptance(plan,records),createdAt:new Date().toISOString(),limitations:["Synthetic model; coverage is empirical, not a proof","Paired coverage checked only at final N","Clock measurements are wall time, not CPU or peak RSS","Independent reference shares the probability-law implementation"]};
}

// Frozen P2b/c protocol: coupled IMAS-operator experiments and separate tandem control.
import {validateExt,lawsExt,calibration,tables,point,sampler,seedFor,BASE} from "./extendedModel.js";
import {random} from "./kernel.js";
import {processHeterogeneousQueue,operatorOutages,validateHeterogeneousQueue,QUEUE_POLICIES} from "./heterogeneousQueue.js";
import {validateQueueAcquisition} from "./queueAcquisition.js";
import {queueP2Arrivals} from "./queueP2.js";
import {eventQueueMetrics,runStats,queueLossCap} from "./queueResults.js";
import {networkReference,networkFixture,tandemPath,networkRng} from "./queueNetworkP2.js";
export const FULL_P2_SCHEMA="queue-p2bc-1";
export const FULL_P2_DEFAULTS={q2PilotReps:12,q2ConfirmReps:64};
export const FULL_P2_ROOT=202612051;
export const P2_LIMITS={coverage:.25,failureAll:.15,endFN:.25,endFP:.20,slaSuccess:.85,lossIncludingDrain:2.5};
export const P2_POLICIES=[
 {id:"fixed-fcfs",base:0,priority:false,on:2},
 {id:"fixed-priority",base:0,priority:true,on:2},
 {id:"feedback-priority",base:1,priority:true,on:2},
 {id:"skill-full",base:2,priority:true,on:2},
 {id:"reserve-1",base:3,priority:true,on:1},
 {id:"reserve-3",base:3,priority:true,on:3},
 {id:"info-fixed",base:3,priority:true,on:1,acquisition:"fixed"},
 {id:"info-feedback",base:3,priority:true,on:1,acquisition:"feedback"},
 {id:"info-deadline",base:3,priority:true,on:1,acquisition:"deadline"}
];
const F=Number.isFinite,sum=a=>a.reduce((s,v)=>s+v,0),ratio=(a,b)=>b>0?a/b:null,mean=a=>a.length?sum(a)/a.length:null;
export const P2_FIELDS=["coverage","failureAll","endFN","endFP","slaSuccess","lossIncludingDrain","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign","arrivalEndFN","arrivalEndFP","Wq","Lq","staffCost","staffDrainCost","queries","interruptions","reserveHours","reserveActivations","operatorRate","availableCapacity"];
export const NETWORK_FIELDS=["reject1","lost2","auto","served","loss","success","L1","L2","throughput"];
export const P2_HYPOTHESES=[
 {id:"priority",a:"fixed-priority",b:"fixed-fcfs",metric:"timelyCorrectThreat"},
 {id:"feedback",a:"feedback-priority",b:"fixed-priority",metric:"coverage"},
 {id:"deadline",a:"info-deadline",b:"info-feedback",metric:"slaSuccess"},
 {id:"reserve",a:"reserve-1",b:"reserve-3",metric:"slaSuccess"}
];
export function fullP2Plan(c){
 if(!Number.isInteger(c.q2PilotReps)||c.q2PilotReps<2||c.q2PilotReps>32||!Number.isInteger(c.q2ConfirmReps)||c.q2ConfirmReps<2||c.q2ConfirmReps>256)throw Error("P2: 2–32 пилотных, 2–256 подтверждающих повторов");
 const units=[];for(const phase of ["pilot","confirm"])for(const load of [.7,1.3])for(const outage of [false,true])for(const quality of ["strong","weak"])for(const sla of [.25,.6])for(let rep=0;rep<(phase==="pilot"?c.q2PilotReps:c.q2ConfirmReps);rep++)units.push({kind:"queueFullP2",phase,load,outage,quality,sla,rep});
 for(const load of [.7,1.3])for(const route of [.35,.85])for(let rep=0;rep<c.q2ConfirmReps;rep++)units.push({kind:"queueNetworkP2",phase:"confirm",load,route,rep});
 return units;
}
const blockSeed=u=>seedFor(u.root??FULL_P2_ROOT,(u.phase==="pilot"?0:10000)+u.rep*32);
export function coupledConfig(u){
 const strong=u.quality==="strong",op=(name,rate,fn,fp,hourly,reserve)=>({name,rate,fn,fp,cost:reserve ? .24 : .18,hourly,reserve,failureRate:u.outage ? .8 : 0,repairRate:5});
 return {...BASE,seed:blockSeed(u),groups:[2,2],u:strong?[[.06,.08],[.94,.92]]:[[.22,.25],[.78,.75]],rho:strong?[.05,.05]:[.25,.25],m:1200,reps:1,prior:.3,drop:strong ? .1:.4,alpha:.05,b:6,f:2,d:.6,c:.65,family:"l1",stress:"none",eta:0,queueExperiment:"acquisitionQueue",queueJointMode:true,queueHorizon:6,queueWarmup:1,queueReps:1,arrival:u.load*12,service:1,operators:2,peakMultiplier:1,peakStart:.25,peakEnd:.75,deadline:.2,queueSla:u.sla,queueCapacity:6,queuePriority:true,priorityThreshold:.55,feedbackGain:1.5,safetyRisk:1.1,queueWaitCost:.7,failureCost:2,queueOperatorLoss:1.25,reserveOn:1,reserveOff:0,reserveDelay:.08,operatorSpec:[op("A",8,.10,.08,.6,false),op("B",4,.03,.03,.9,false),op("R",8,.06,.05,.8,true)],queueAcqHorizon:2,queueAcqTick:.04,queueInfoBudget:2,queueInfoQueries:2,pomdpRepeat:false,p01:.02,p10:.03,transitionRadius:.01,waitCost:.025,pomdpAgents:[{name:"S",u0:strong ? .08:.25,u1:strong ? .92:.75,availability:strong ? .98:.75,radius:.02,delay:1,cost:.035,capacity:4,initialTokens:4,refill:8,units:1,slots:1,cooldown:.01}],requiredCoverage:P2_LIMITS.coverage,failureLimit:P2_LIMITS.failureAll,queueEndFNMax:P2_LIMITS.endFN,queueEndFPMax:P2_LIMITS.endFP,queueSLAMin:P2_LIMITS.slaSuccess,riskLimit:P2_LIMITS.lossIncludingDrain};
}
export function coupledFixture(u){
 const c=validateHeterogeneousQueue(validateExt(coupledConfig(u)));validateQueueAcquisition(c);
 const q=lawsExt(c).nominal,T=tables(c,calibration(c,q,seedFor(c.seed,1))),next=sampler(c,q,random(seedFor(c.seed,2))),times=queueP2Arrivals(c.arrival,c.queueHorizon,"mmpp",2,networkRng(seedFor(c.seed,3)),c.queueWarmup),r=networkRng(seedFor(c.seed,4));
 const stream=times.map((t,id)=>{const {x,ix}=next(),[lo,hi]=point(c,T,ix);return {id,t,x,lo,hi,work:-Math.log(r()),error:r()};});
 return {c,stream,outages:operatorOutages(c,0).paths,acquisitionSeed:seedFor(c.seed,5)};
}
export function coupledPolicy(f,p){
 const c={...f.c,queuePriority:p.priority,reserveOn:p.on,reserveOff:p.off??0,...(p.gain===undefined?{}:{feedbackGain:p.gain})},policy={...QUEUE_POLICIES[p.base],name:p.id,...(p.acquisition?{acquisition:p.acquisition}:{})};
 const r=processHeterogeneousQueue(c,f.stream,policy,f.outages,f.acquisitionSeed),m=eventQueueMetrics(c,r.summary,r.events,"acquisitionQueue");
 if(!m.valid||r.summary.unsafe!==0)throw Error("Coupled queue validation: "+p.id+" "+JSON.stringify(m));
 const es=r.events,threats=es.filter(e=>e.x===1),benign=es.filter(e=>e.x===0),correct=e=>["automatic","served"].includes(e.outcome)&&e.action===e.x&&e.finish<=e.slaDeadline+1e-10;
 const out={...Object.fromEntries(P2_FIELDS.map(k=>[k,m[k]??r.summary[k]??null])),timelyCorrectBenign:ratio(benign.filter(correct).length,benign.length),Wq:r.summary.Wq,reserveHours:r.operators.filter(o=>o.reserve).reduce((s,o)=>s+o.activeHours,0),reserveActivations:r.operators.filter(o=>o.reserve).reduce((s,o)=>s+o.activations,0),N:m.N,n1:threats.length,n0:benign.length,unsafe:m.unsafe,lossCap:queueLossCap(c,"acquisitionQueue")+c.queueSla*sum(c.operatorSpec.map(o=>o.hourly))};
 // Keep independent sufficient statistics and an auditable event record when explicitly requested.
 return {id:p.id,metrics:out,summary:r.summary,events:es,operators:r.operators,bookings:r.resourceLedger?.bookings??[]};
}
export function evaluateFullP2(c,u,{audit=false}={}){
 if(u.kind==="queueNetworkP2"){const {c,jobs}=networkFixture(u,seedFor(blockSeed(u),17)),observed=tandemPath(c,jobs),reference=networkReference(c);const {events,...compact}=observed;return {unit:u,config:c,observed:compact,reference,...(audit?{jobs,events}:{})};}
 const f=coupledFixture(u),policies=P2_POLICIES.map(p=>coupledPolicy(f,p));
 return {unit:u,N:f.stream.filter(v=>v.t>=f.c.queueWarmup).length,seed:f.c.seed,policies:policies.map(p=>audit?p:{id:p.id,metrics:p.metrics}),...(audit?{fixture:f}:{})};
}
const cell=u=>[u.load,u.outage?"outage":"normal",u.quality,u.sla].join("|"),net=u=>[u.load,u.route].join("|");
function groupStats(a,fields,alpha){return Object.fromEntries(fields.map(k=>[k,runStats(a.map(v=>v[k]),alpha)]));}
function admissible(a,stats,complete,h){
 const limits=Object.entries(P2_LIMITS),gates=limits.map(([metric,limit])=>{const min=["coverage","slaSuccess"].includes(metric),cap=metric==="lossIncludingDrain"?Math.max(...a.map(v=>v.lossCap),0):1,vals=a.map(v=>v[metric]);const allKnown=complete&&vals.length>0&&F(cap)&&cap>=0&&vals.every(x=>F(x)&&x>=-1e-9&&x<=cap+1e-8)&&(metric!=="lossIncludingDrain"||a.every(v=>F(v.lossCap)&&v.lossCap>=0&&v[metric]<=v.lossCap+1e-8));
 const known=allKnown&&F(h);
 const observed=stats[metric].mean,bound=known?(min?Math.max(0,observed-cap*h):Math.min(cap,observed+cap*h)):null;
 const empirical=allKnown&&F(observed)&&(min?observed>=limit:observed<=limit);
 return {metric,limit,direction:min?"min":"max",observed,bound,empirical,empiricalStatus:!allKnown?"unknown":empirical?"pass":"violation",pass:F(bound)&&(min?bound>=limit:bound<=limit)};});
 const unsafeViolation=a.some(v=>F(v.unsafe)&&v.unsafe>0),unsafeKnown=a.every(v=>F(v.unsafe)&&v.unsafe>=0);
 const empiricalStatus=!complete?"incomplete":unsafeViolation||gates.some(g=>g.empiricalStatus==="violation")?"empirical_violation":!unsafeKnown||gates.some(g=>g.empiricalStatus==="unknown")?"unresolved":"empirical_pass";
 return {gates,empiricalStatus,empirical:empiricalStatus==="empirical_pass",certified:empiricalStatus==="empirical_pass"&&gates.every(g=>g.pass)};
}
export function summarizeFullP2(c,records,plan=fullP2Plan(c)){
 const ids=new Set(plan.map(u=>JSON.stringify(u))),counts=new Map();for(const r of records){const k=JSON.stringify(r.unit);counts.set(k,(counts.get(k)??0)+1);}
 const valid=records.filter(r=>ids.has(JSON.stringify(r.unit))&&counts.get(JSON.stringify(r.unit))===1&&(r.unit.kind==="queueNetworkP2"||r.policies?.length===P2_POLICIES.length&&new Set(r.policies.map(p=>p.id)).size===P2_POLICIES.length&&P2_POLICIES.every(p=>r.policies.some(v=>v.id===p.id&&v.metrics&&typeof v.metrics==="object"))));
 const alpha=.05,gateAlpha=.025,effectAlpha=.025,K=16*P2_POLICIES.length*Object.keys(P2_LIMITS).length,h=Math.sqrt(Math.log(K/gateAlpha)/(2*c.q2ConfirmReps)),groups=[],robust=[],hypotheses=[],networks=[],factorEffects=[];
 for(const phase of ["pilot","confirm"])for(const k of new Set(plan.filter(u=>u.kind==="queueFullP2").map(cell)))for(const p of P2_POLICIES){const a=valid.filter(r=>r.unit.kind==="queueFullP2"&&r.unit.phase===phase&&cell(r.unit)===k).map(r=>r.policies.find(v=>v.id===p.id).metrics),n=phase==="pilot"?c.q2PilotReps:c.q2ConfirmReps,complete=a.length===n&&a.every(v=>v.N>0),stats=groupStats(a,P2_FIELDS,alpha),g=admissible(a,stats,complete,phase==="confirm"?h:Infinity);
 groups.push({phase,cell:k,policy:p.id,n:a.length,complete,stats,gates:g.gates,empiricalStatus:g.empiricalStatus,empirical:g.empirical,certified:phase==="confirm"&&g.certified});}
 for(const phase of ["pilot","confirm"])for(const p of P2_POLICIES){const a=groups.filter(g=>g.phase===phase&&g.policy===p.id),complete=a.length===16&&a.every(g=>g.complete),worst=Object.fromEntries(Object.keys(P2_LIMITS).map(k=>{const v=a.map(g=>g.stats[k].mean),min=["coverage","slaSuccess"].includes(k);return [k,v.every(F)?(min?Math.min(...v):Math.max(...v)):null];}));robust.push({phase,policy:p.id,complete,worst,empiricalCells:a.filter(g=>g.empirical).length,certifiedCells:a.filter(g=>g.certified).length,robustEmpiricalStatus:!complete?"incomplete":a.some(g=>g.empiricalStatus==="empirical_violation")?"empirical_violation":a.some(g=>g.empiricalStatus==="unresolved")?"unresolved":"empirical_pass",robustEmpirical:complete&&a.every(g=>g.empirical),robustCertified:phase==="confirm"&&complete&&a.every(g=>g.certified)});}
 const pilot=robust.filter(v=>v.phase==="pilot"&&v.complete&&F(v.worst.lossIncludingDrain)),reserve=pilot.filter(v=>["reserve-1","reserve-3"].includes(v.policy)).sort((a,b)=>+b.robustEmpirical-+a.robustEmpirical||a.worst.lossIncludingDrain-b.worst.lossIncludingDrain||a.policy.localeCompare(b.policy)),selected=reserve[0]?.policy??null;
 // One equally weighted cell-average contrast per independent confirmation block.
 const completeBlocks=Array.from({length:c.q2ConfirmReps},(_,rep)=>valid.filter(r=>r.unit.kind==="queueFullP2"&&r.unit.phase==="confirm"&&r.unit.rep===rep)).filter(a=>a.length===16&&a.every(r=>r.N>0));
 for(const v of P2_HYPOTHESES){const d=completeBlocks.map(a=>{const xs=a.map(r=>{const x=r.policies.find(p=>p.id===v.a).metrics[v.metric],y=r.policies.find(p=>p.id===v.b).metrics[v.metric];return F(x)&&F(y)&&x>=0&&x<=1&&y>=0&&y<=1?x-y:null});return xs.every(F)?mean(xs):null;}),stats=runStats(d,effectAlpha/P2_HYPOTHESES.length),complete=stats.n===c.q2ConfirmReps,lower=complete?Math.max(-1,stats.mean-Math.sqrt(2*Math.log(P2_HYPOTHESES.length/effectAlpha)/stats.n)):null;
 hypotheses.push({...v,...stats,complete,hoeffdingLower:lower,confirmed:complete&&lower>0,approximatePositive:complete&&stats.low>0,scope:"one_sided_Hoeffding_family; two_sided_Bonferroni_Student_diagnostic"});}
 // Descriptive factorial effects: contrast paired equal-weight level averages within each independent confirmation block.
 for(const p of P2_POLICIES)for(const [factor,low,high] of [["load",.7,1.3],["outage",false,true],["quality","strong","weak"],["sla",.25,.6]])for(const metric of ["lossIncludingDrain","failureAll","coverage","slaSuccess","endFN","endFP","timelyCorrectThreat","timelyCorrectBenign","staffCost","reserveHours","interruptions","availableCapacity","queries"]){const d=completeBlocks.map(a=>{const level=v=>a.filter(r=>r.unit[factor]===v).map(r=>r.policies.find(x=>x.id===p.id).metrics[metric]),l=level(low),h=level(high);return l.length===8&&h.length===8&&l.every(F)&&h.every(F)?mean(h)-mean(l):null;});factorEffects.push({policy:p.id,factor,lowLevel:low,highLevel:high,metric,...runStats(d,alpha),scope:"descriptive_paired_factorial_main_effect_not_simultaneous"});}
 for(const k of new Set(plan.filter(u=>u.kind==="queueNetworkP2").map(net))){const a=valid.filter(r=>r.unit.kind==="queueNetworkP2"&&net(r.unit)===k),stats=groupStats(a.map(r=>r.observed),NETWORK_FIELDS,alpha),reference=a[0]?.reference??null;networks.push({cell:k,n:a.length,complete:a.length===c.q2ConfirmReps,stats,reference,referenceChecks:NETWORK_FIELDS.map(metric=>({metric,inside:reference&&F(stats[metric].low)?stats[metric].low<=reference[metric]&&reference[metric]<=stats[metric].high:null}))});}
 return {schema:FULL_P2_SCHEMA,complete:records.length===plan.length&&valid.length===plan.length,completed:valid.length,expected:plan.length,groups,robust,hypotheses,factorEffects,networks,selectedReserve:selected,reserveConfirmation:robust.find(v=>v.phase==="confirm"&&v.policy===selected)??null,protocol:{root:FULL_P2_ROOT,limits:P2_LIMITS,gateAlpha,effectAlpha,family:K,h,pilotReps:c.q2PilotReps,confirmReps:c.q2ConfirmReps,frozen:c.q2PilotReps===12&&c.q2ConfirmReps===64},operationalApproval:false,scope:"finite_scenario_domain_only"};
}

// Frozen 128-case validation of the heterogeneous scheduling kernel.
// Inputs are synthetic primitive events, not draws from the model being checked.
import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {processHeterogeneousQueue,QUEUE_POLICIES} from "../../gui/src/automaticDecisions/heterogeneousQueue.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const output=process.argv[2]??"queue-replay.jsonl";
if(fs.existsSync(output))throw Error("Refusing to overwrite "+output);
for(let i=0;i<128;i++){
 const r=random(seedFor(20261222,i)),failure=!!(i&1),priority=!!(i&2),delay=i&4?.12:0,cap=i&8?3:0,deadline=i&16?.35:.08,rate=i&32?8:3,mixed=!!(i&64);
 const c={...EXTRA_DEFAULTS,queueExperiment:"heterogeneous",queueJointMode:false,queueHorizon:2,queueWarmup:.15,queueCapacity:cap,queuePriority:priority,priorityThreshold:.6,deadline,queueWaitCost:.7,failureCost:2,feedbackGain:.8,c:.7,safetyRisk:1.1,reserveOn:1,reserveOff:0,reserveDelay:delay,operatorSpec:[{name:"A",rate,fp:.08,fn:.12,cost:.2,hourly:.5,reserve:false},{name:"B",rate:rate*1.4,fp:.18,fn:.2,cost:.4,hourly:.9,reserve:true}]};
 const stream=Array.from({length:44},(_,j)=>{
  const t=(j+.2+.5*r())/24,kind=mixed?j%4:2,lo=kind===0?.01:kind===1?.92:kind===2?.1:.22,hi=kind===0?.06:kind===1?.97:kind===2?.9:.32;
  return {id:j,t,x:+(r()<.4),lo,hi,work:.1+1.6*r(),error:r()};
 });
 const outages=failure?{A:[{start:.2,end:.47},{start:1.12,end:1.29}],B:[{start:.51,end:.7}]}:{A:[],B:[]};
 const results=QUEUE_POLICIES.map(p=>processHeterogeneousQueue(c,stream,p,outages));
 fs.appendFileSync(output,JSON.stringify({i,c,stream,outages,policies:QUEUE_POLICIES,results})+"\n");
}
console.log("E2.35_QUEUE_FIXTURES 128 configurations; 512 policies");

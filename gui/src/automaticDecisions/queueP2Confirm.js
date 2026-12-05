// P2a independent confirmation of four contrasts fixed after exploratory P2a.
import {evaluateQueueP2} from "./queueP2.js";
import {runStats} from "./queueResults.js";
export const P2A_CONFIRM_CONFIG={operators:3,service:4,q2Capacity:8,q2Horizon:200,q2Warmup:40,q2Switch:2,q2Reps:64,alpha:.05,seed:202612061};
export const P2A_CONFIRM_TESTS=[
 {id:"mmpp_blocking",load:.9,a:["mmpp","exponential"],b:["poisson","exponential"],metric:"blocking",range:1},
 {id:"peak_blocking",load:.9,a:["peak","exponential"],b:["poisson","exponential"],metric:"blocking",range:1},
 {id:"deterministic_reduces_blocking",load:1.15,a:["poisson","exponential"],b:["poisson","deterministic"],metric:"blocking",range:1},
 {id:"deterministic_increases_Lq",load:1.15,a:["poisson","deterministic"],b:["poisson","exponential"],metric:"Lq",range:8}
];
const id=(load,a,b,rep)=>[load,a,b,rep].join("|");
export function p2aConfirm(){
 const c=P2A_CONFIRM_CONFIG,records=new Map();for(const h of P2A_CONFIRM_TESTS)for(let rep=0;rep<c.q2Reps;rep++)for(const [arrival,service] of [h.a,h.b]){const k=id(h.load,arrival,service,rep);if(!records.has(k))records.set(k,evaluateQueueP2(c,{kind:"queueP2",load:h.load,arrival,service,rep}));}
 const tests=P2A_CONFIRM_TESTS.map(h=>{const ds=Array.from({length:c.q2Reps},(_,rep)=>{const a=records.get(id(h.load,...h.a,rep)).observed[h.metric],b=records.get(id(h.load,...h.b,rep)).observed[h.metric];return Number.isFinite(a)&&Number.isFinite(b)?a-b:null;}),s=runStats(ds,c.alpha/P2A_CONFIRM_TESTS.length),lower=s.n===c.q2Reps?Math.max(-h.range,s.mean-h.range*Math.sqrt(2*Math.log(P2A_CONFIRM_TESTS.length/c.alpha)/s.n)):null;return {...h,...s,hoeffdingLower:lower,confirmed:lower!==null&&lower>0,approximatePositive:s.n===c.q2Reps&&s.low>0};});
 return {schema:"queue-p2a-confirm-1",config:c,records:[...records.values()],tests,scope:"separate_family_of_four_predefined_contrasts"};
}

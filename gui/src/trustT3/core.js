// T3.01 reference numerical kernel. No simulation truth labels or I/O.
// Evidence authentication, grouping and conditional-mean assumptions belong
// to the trusted caller. Confidence bounds are conditional, not certificates.
export const T3_VERSION = "t3-reference-0.1.2";
export const T3_DEFAULTS = Object.freeze({
  lambdas: Object.freeze([0.8, 0.95, 0.99]), a0: 1, b0: 1, changeScale: 0.15,
  q0: 0.92, margin: 0.15, systemRisk: 0.05, horizon: 100,
  agents: 21, contexts: 1, detectors: 1, maxDrift: 0,
});
const assert = (ok, message) => { if (!ok) throw new RangeError(message); };
const finite = x => typeof x === "number" && Number.isFinite(x);
const unit = x => finite(x) && x >= 0 && x <= 1;
const positive = x => finite(x) && x > 0;
const integer = x => Number.isSafeInteger(x) && x >= 0;
const clip = (x, lo=0, hi=1) => Math.min(hi, Math.max(lo, x));
const sum = a => a.reduce((s,x)=>s+x,0);

const validatedConfigs=new WeakSet();
const configKeys=new WeakMap();
export function configT3(raw={}) {
  if(validatedConfigs.has(raw))return raw;
  const c={...T3_DEFAULTS,...raw};
  assert(Array.isArray(c.lambdas) && c.lambdas.length===3 &&
    c.lambdas.every(x=>positive(x)&&x<1) && c.lambdas[0]<c.lambdas[1] &&
    c.lambdas[1]<c.lambdas[2],"three increasing memory factors required");
  assert(positive(c.a0)&&positive(c.b0)&&positive(c.changeScale),"invalid prior or change scale");
  assert(unit(c.q0)&&positive(c.margin)&&c.margin<c.q0,"invalid detector baseline");
  assert(positive(c.systemRisk)&&c.systemRisk<1&&unit(c.maxDrift),"invalid risk or drift");
  assert([c.horizon,c.agents,c.contexts,c.detectors].every(x=>integer(x)&&x>0),"invalid multiplicity");
  const frozen=Object.freeze({...c,lambdas:Object.freeze([...c.lambdas])});
  validatedConfigs.add(frozen);return frozen;
}

const configKey=c=>{let k=configKeys.get(c);if(k===undefined){k=JSON.stringify(Object.keys(T3_DEFAULTS).map(k=>c[k]));configKeys.set(c,k);}return k;};

export function createDirectT3(raw={}) {
  const c=configT3(raw);
  return {tick:0,lastEvidence:null,configKey:configKey(c),crossFastMid:0,channels:c.lambdas.map(lambda=>({lambda,p:0,f:0,m:0,v:0,ageMass:0,boundSq:0}))};
}
// At most one verified observation per ordered observer-target-context per tick.
// Call with null for missing or unverified evidence. Caller must deduplicate
// event IDs across time and cap evidence mass by provenance group.
export function stepDirectT3(state,evidence=null,raw={}) {
  const c=configT3(raw);
  assert(integer(state.tick)&&state.tick<c.horizon,"confidence horizon exhausted");
  assert(state.configKey===configKey(c),"fixed-run configuration mismatch");
  assert(state.channels.length===3&&state.channels.every((s,k)=>s.lambda===c.lambdas[k]),"memory config mismatch");
  assert(evidence===null||(evidence.verified===true&&unit(evidence.q)&&unit(evidence.weight)&&evidence.weight>0),"invalid/unverified evidence");
  const w=evidence?.weight??0,q=evidence?.q??0;
  const channels=state.channels.map(s=>{
    const l=s.lambda;
    return {lambda:l,p:l*s.p+w*q,f:l*s.f+w*(1-q),m:l*s.m+w,
      v:l*l*s.v+w*w,ageMass:l*(s.ageMass+s.m),boundSq:l*l*s.boundSq+1};
  });
  return {tick:state.tick+1,lastEvidence:w>0?state.tick+1:state.lastEvidence,
    configKey:state.configKey,crossFastMid:c.lambdas[0]*c.lambdas[1]*state.crossFastMid+w*w,channels};
}
// Family-wise finite-horizon allocation. Reserve half for intervals, half for detectors.
// Includes self-pairs conservatively, although callers should exclude self-recommendations.
export function intervalBudgetT3(raw={}) {
  const c=configT3(raw);
  return c.systemRisk/(2*c.agents*c.agents*c.contexts*c.horizon*3);
}
export function summarizeDirectT3(state,raw={}) {
  const c=configT3(raw),delta=intervalBudgetT3(c);
  assert(state.tick<=c.horizon,"confidence horizon exhausted");
  assert(state.configKey===configKey(c),"fixed-run configuration mismatch");
  assert(state.channels.length===3&&state.channels.every((s,k)=>s.lambda===c.lambdas[k]),"memory config mismatch");
  const channels=state.channels.map(s=>{
    const mu=(c.a0+s.p)/(c.a0+c.b0+s.p+s.f);
    const empirical=s.m>0?s.p/s.m:null;
    const neff=s.v>0?s.m*s.m/s.v:0;
    // Deterministic upper bound on the predictable squared coefficients.
    // Drift bound is d * weighted age, clipped to one (conservative).
    const radius=s.m>0?Math.sqrt(0.5*s.boundSq*Math.log(2/delta))/s.m:Infinity;
    const bias=s.m>0?Math.min(1,c.maxDrift*s.ageMass/s.m):1;
    return {mu,empirical,neff,mass:s.m,radius,bias,
      lower:empirical===null?0:clip(empirical-radius-bias),
      upper:empirical===null?1:clip(empirical+radius+bias)};
  });
  const [fast,mid,slow]=channels;
  const eta=fast.empirical===null||slow.empirical===null?0:
    clip(Math.max(0,slow.empirical-fast.empirical-1e-12)/c.changeScale);
  const mix=k=>(1-eta)*mid[k]+eta*fast[k];
  // ESS of the mixed normalized empirical weights, including their overlap.
  // This remains a descriptive concentration metric, not independent samples.
  const mF=state.channels[0].m,mM=state.channels[1].m;
  const sq=mF>0&&mM>0?
    eta*eta*state.channels[0].v/(mF*mF)+(1-eta)**2*state.channels[1].v/(mM*mM)+
    2*eta*(1-eta)*state.crossFastMid/(mF*mM):0;
  return {mu:mix("mu"),lower:mix("lower"),upper:mix("upper"),
    neff:sq>0?1/sq:0,mass:mix("mass"),
    age:state.lastEvidence===null?Infinity:state.tick-state.lastEvidence,
    eta,channels,conditionalBounds:true};
}
export function weightedMedianT3(values,weights) {
  assert(Array.isArray(values)&&Array.isArray(weights)&&values.length>0&&values.length===weights.length,"invalid median input");
  assert(values.every(finite)&&weights.every(positive),"nonfinite value or nonpositive weight");
  const pairs=values.map((v,i)=>[v,weights[i]]).sort((a,b)=>a[0]-b[0]);
  const total=sum(weights); assert(positive(total),"invalid total weight");
  let w=0; for(const [v,a] of pairs){w+=a;if(w>=total/2)return v;}
  return pairs.at(-1)[0];
}
function validEstimate(x) {
  return x&&unit(x.mu)&&unit(x.lower)&&unit(x.upper)&&x.lower<=x.upper;
}
// Input: one row per verified provenance group, formed outside this function.
// badBound is a design bound, NOT the observed number of malicious identities.
// No quorum -> explicit abstention; no unverifiable majority fallback.
export function robustReputationT3(groups,{badBound,weightRatio=2}={}) {
  assert(Array.isArray(groups)&&integer(badBound)&&finite(weightRatio)&&weightRatio>=1,"invalid reputation config");
  assert(groups.every(g=>validEstimate(g)&&positive(g.weight)&&typeof g.id==="string"&&g.id.length>0),"invalid group estimate");
  assert(new Set(groups.map(g=>g.id)).size===groups.length,"duplicate provenance group");
  const m=groups.length;
  if(m<=2*badBound)return {available:false,reason:"insufficient_group_quorum"};
  // Reduce to equal weights if requested ratio fails the strict sufficient condition.
  const ratio=badBound*weightRatio<m-badBound?weightRatio:1;
  const maxWeight=Math.max(...groups.map(g=>g.weight));
  const weights=groups.map(g=>clip(g.weight/maxWeight*ratio,1,ratio));
  const worstShare=badBound*ratio/(m-badBound+badBound*ratio);
  assert(worstShare<0.5,"weight majority not established");
  const med=k=>weightedMedianT3(groups.map(g=>g[k]),weights);
  return {available:true,mu:med("mu"),lower:med("lower"),upper:med("upper"),
    neff:sum(weights)**2/sum(weights.map(w=>w*w)),groups:m,ratio,worstShare,conditionalBounds:true};
}
export function fuseT3(direct,reputation,{kappa=1}={}) {
  assert(positive(kappa),"invalid reputation multiplier");
  const d=direct?.available!==false&&validEstimate(direct)&&positive(direct.neff)?direct:null;
  const r=reputation?.available===true&&validEstimate(reputation)&&positive(reputation.neff)?reputation:null;
  if(!d&&!r)return {available:false,lower:0,upper:1,reason:"no_valid_estimate"};
  const a=d&&r?d.neff/(d.neff+kappa*r.neff):d?1:0;
  const mix=k=>a*(d?.[k]??0)+(1-a)*(r?.[k]??0);
  return {available:true,mu:mix("mu"),lower:mix("lower"),upper:mix("upper"),
    alpha:a,conflict:d&&r?Math.max(0,d.lower-r.upper,r.lower-d.upper):0,
    conditionalBounds:true};
}
export function detectorThresholdT3(raw={}) {
  const c=configT3(raw);
  return Math.log(2*c.agents*c.contexts*c.detectors*c.horizon/c.systemRisk)/(8*c.margin);
}
export function createDetectorT3(raw={}){return {tick:0,s:0,latched:false,observations:0,configKey:configKey(configT3(raw))};}
// q must be the verified, robust group statistic. Null does not imply failure.
// The conditional-mean lower bound must hold on the actual observation process.
// Latch remains until explicit, independently authorized recovery.
export function stepDetectorT3(state,q,raw={}) {
  const c=configT3(raw);
  assert(integer(state.tick)&&state.tick<c.horizon&&finite(state.s)&&state.s>=0,"invalid detector state or exhausted horizon");
  assert(state.configKey===configKey(c),"fixed-run configuration mismatch");
  assert(q===null||unit(q),"invalid detector quality");
  const s=q===null?state.s:Math.max(0,state.s+c.q0-c.margin-q);
  const threshold=detectorThresholdT3(c);
  return {tick:state.tick+1,s,threshold,configKey:state.configKey,latched:state.latched||s>=threshold,
    observations:state.observations+(q===null?0:1)};
}
// This is an analytical bound, not a measured latency.
export function detectionDelayBoundT3(qAttack,initialS=0,raw={}) {
  const c=configT3(raw),h=detectorThresholdT3(c);
  assert(unit(qAttack)&&finite(initialS)&&initialS>=0,"invalid delay inputs");
  if(initialS>=h)return 0;
  const drift=c.q0-c.margin-qAttack;
  return drift>0?Math.ceil((h-initialS)/drift):null;
}

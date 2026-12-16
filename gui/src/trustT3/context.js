// Contextual detector: profile must be selected by a trusted, predictable
// external source before observing the current quality. Cross-target statistics
// are diagnostic only and never select a more permissive baseline.
import {configT3,detectorThresholdT3,createDetectorT3,stepDetectorT3} from "./core.js";
export const T3_CONTEXT_VERSION="t3-context-0.10.0";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
const validatedContext=new WeakSet();
function resolveContext(cfg){return validatedContext.has(cfg)?cfg:contextConfigT3(cfg.model,cfg.profiles);}
export function contextConfigT3(model={},profiles={nominal:.92,degraded:.25}){
 const c=configT3(model);
 ok(profiles&&Object.getPrototypeOf(profiles)===Object.prototype,"invalid profiles");
 const entries=Object.entries(profiles).sort(([a],[b])=>a<b?-1:a>b?1:0);
 ok(entries.length>0&&entries.length<=32&&entries.every(([k,v])=>id(k)&&unit(v)&&v>c.margin),"invalid baseline");
 const frozen=Object.freeze({model:c,profiles:Object.freeze(Object.fromEntries(entries)),key:JSON.stringify([createDetectorT3(c).configKey,entries])});validatedContext.add(frozen);return frozen;
}
export function createContextDetectorT3(cfg){
 const c=resolveContext(cfg);
 return {...createDetectorT3(c.model),profileKey:c.key,profile:null,baseline:null,missingContext:0};
}
export function stepContextDetectorT3(state,q,profile,cfg){
 const c=resolveContext(cfg);
 ok(state.profileKey===c.key,"fixed profile configuration mismatch");
 ok(q===null||unit(q),"invalid quality");
 ok(profile===null||(id(profile)&&Object.hasOwn(c.profiles,profile)),"unknown context profile");
 // Reuse the fixed detector's state validation and time accounting.
 const base=stepDetectorT3(state,null,c.model);
 const b=profile===null?null:c.profiles[profile];
 const observed=q!==null&&b!==null;
 const s=observed?Math.max(0,state.s+b-c.model.margin-q):state.s;
 return {...base,s,latched:state.latched||s>=detectorThresholdT3(c.model),
  observations:state.observations+Number(observed),profileKey:c.key,profile,baseline:b,
  missingContext:state.missingContext+Number(profile===null)};
}
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.ceil((s.length-1)/2)])/2};
export function diagnoseContextT3(values,{targetBadBound,lowThreshold=.5,residualThreshold=.25}={}){
 ok(Array.isArray(values)&&values.every(v=>v===null||unit(v))&&Number.isSafeInteger(targetBadBound)&&targetBadBound>=0&&unit(lowThreshold)&&unit(residualThreshold),"invalid context diagnostics");
 const observed=values.filter(v=>v!==null);
 if(observed.length<=2*targetBadBound)return {available:false,observed:observed.length,median:null,lowFraction:null,commonDegradation:false,residuals:values.map(()=>null),individualDeficit:values.map(()=>false)};
 const m=median(observed);
 const residuals=values.map(v=>v===null?null:m-v);
 return {available:true,observed:observed.length,median:m,lowFraction:observed.filter(v=>v<lowThreshold).length/observed.length,
  commonDegradation:m<lowThreshold,residuals,individualDeficit:residuals.map(v=>v!==null&&v>=residualThreshold)};
}

 // Finite-horizon mixture of changepoint e-processes. A predictable baseline b
 // must lower-bound E[Q | past, observed] under the null. Missing => factor 1.
 // Each component starts with mass 1/T; unused mass stays at one.
 const ratios=Object.freeze([.05,.25,.5,.75]);
 const logAdd=(a,b)=>{if(a===-Infinity)return b;if(b===-Infinity)return a;const m=Math.max(a,b);return m+Math.log1p(Math.exp(Math.min(a,b)-m));};
 export function createContextEDetectorT3(cfg){
   const c=resolveContext(cfg);
   return {...createContextDetectorT3(c),logActive:Object.freeze(ratios.map(()=>null)),logE:0,
     logThreshold:Math.log(2*c.model.agents*c.model.contexts*c.model.detectors/c.model.systemRisk),method:"eprocess"};
 }
 export function stepContextEDetectorT3(state,q,profile,cfg){
   const c=resolveContext(cfg);
   ok(state.method==="eprocess"&&state.profileKey===c.key&&Array.isArray(state.logActive)&&state.logActive.length===ratios.length&&state.logActive.every(x=>x===null||Number.isFinite(x)),"invalid e-process state");
   ok(q===null||unit(q),"invalid quality");
   ok(profile===null||(id(profile)&&Object.hasOwn(c.profiles,profile)),"unknown context profile");
   const base=stepDetectorT3(state,null,c.model),b=profile===null?null:Math.min(c.profiles[profile],1-1e-12);
   const observed=q!==null&&b!==null,logMass=-Math.log(c.model.horizon);
   const logActive=ratios.map((r,i)=>{
     const prior=logAdd(state.logActive[i]??-Infinity,logMass);
     // Affine likelihood ratio: q=1 => r; q=0 => (1-r*b)/(1-b).
     const factor=observed?q*r+(1-q)*(1-r*b)/(1-b):1;
     return prior+Math.log(factor);
   });
   const active=logActive.reduce(logAdd,-Infinity)-Math.log(ratios.length);
   const idle=base.tick===c.model.horizon?-Infinity:Math.log1p(-base.tick/c.model.horizon);
   const logE=logAdd(active,idle);
   const logThreshold=Math.log(2*c.model.agents*c.model.contexts*c.model.detectors/c.model.systemRisk);
   return {...base,s:0,threshold:null,latched:state.latched||logE>=logThreshold,observations:state.observations+Number(observed),
     profileKey:c.key,profile,baseline:b,missingContext:state.missingContext+Number(profile===null),logActive:Object.freeze(logActive),logE,logThreshold,method:"eprocess"};
 }

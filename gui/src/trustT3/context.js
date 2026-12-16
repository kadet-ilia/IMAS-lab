// Contextual detector: profile must be selected by a trusted, predictable
// external source before observing the current quality. Cross-target statistics
// are diagnostic only and never select a more permissive baseline.
import {configT3,detectorThresholdT3,createDetectorT3,stepDetectorT3} from "./core.js";
export const T3_CONTEXT_VERSION="t3-context-0.7.0";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
export function contextConfigT3(model={},profiles={nominal:.92,degraded:.25}){
 const c=configT3(model);
 ok(profiles&&Object.getPrototypeOf(profiles)===Object.prototype,"invalid profiles");
 const entries=Object.entries(profiles).sort(([a],[b])=>a<b?-1:a>b?1:0);
 ok(entries.length>0&&entries.length<=32&&entries.every(([k,v])=>id(k)&&unit(v)&&v>c.margin),"invalid baseline");
 return Object.freeze({model:c,profiles:Object.freeze(Object.fromEntries(entries)),key:JSON.stringify([createDetectorT3(c).configKey,entries])});
}
export function createContextDetectorT3(cfg){
 const c=contextConfigT3(cfg.model,cfg.profiles);
 return {...createDetectorT3(c.model),profileKey:c.key,profile:null,baseline:null,missingContext:0};
}
export function stepContextDetectorT3(state,q,profile,cfg){
 const c=contextConfigT3(cfg.model,cfg.profiles);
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

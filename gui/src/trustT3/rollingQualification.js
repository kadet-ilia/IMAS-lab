// One fixed-length suffix per time point. Simultaneous lower bounds via
// risk allocation over ALL possible endpoints; no data-dependent selection
// of window length, no risk renewal on topology changes or failed gates.
import {sequentialConfig,sequentialLower} from "./sequential.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export function rollingConfigT3(base,window){
 ok(Number.isSafeInteger(window)&&window>=base.minSamples&&window<=base.horizon&&base.maxDrift===0,"invalid rolling qualification window");
 return Object.freeze({window,config:sequentialConfig({...base,maxEpisodes:base.horizon}),scope:"fixed suffix running conditional mean; no instantaneous guarantee"});
}
export function createRollingT3(c){return {tick:0,values:[],certificate:null,lower:0,suspended:false,configKey:JSON.stringify(c)};}
export function stepRollingT3(state,q,c){
 ok(state.configKey===JSON.stringify(c)&&state.tick<c.config.horizon&&state.values.length===Math.min(state.tick,c.window),"invalid rolling state");
 ok(q===null||Number.isFinite(q)&&q>=0&&q<=1,"invalid rolling observation");
 const tick=state.tick+1,values=[...state.values,q??0].slice(-c.window);
 const lower=sequentialLower(values.length,values.reduce((a,b)=>a+b,0),c.config);
 const gate=q!==null&&q>=c.config.fastFloor,full=values.length===c.window;
 const certificate=full&&gate&&lower>=c.config.admitLower?{tick,n:values.length,lower}:null;
 // No retention at a weaker threshold; no stored certificate to transfer.
 return {tick,values,lower,certificate,suspended:full&&!gate,checkpoint:full,episode:null,configKey:state.configKey};
}
export function rollingReachabilityT3(c,values,remaining){
 ok(Array.isArray(values)&&values.length<=c.window&&values.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Number.isSafeInteger(remaining)&&remaining>=0&&remaining<=c.config.horizon,"invalid reachability input");
 let v=[...values];for(let t=0;t<=Math.min(remaining,c.window);t++){
  if(v.length===c.window&&sequentialLower(v.length,v.reduce((s,x)=>s+x,0),c.config)>=c.config.admitLower)return {possible:true,earliest:t};
  v=[...v,1].slice(-c.window);
 }
 return {possible:false,earliest:null};
}

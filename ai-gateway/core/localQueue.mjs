import {GatewayError} from "./gateway.mjs";
// One FIFO slot per local gateway process shared by all adapter instances.
// Persistence/recovery and multi-process coordination belong to the job layer (AI-17).
export function createLocalQueue({capacity=8}={}){
 let busy=false;const waiting=[];
 function next(){
  while(waiting.length){
   const item=waiting.shift();item.signal?.removeEventListener("abort",item.abort);
   if(item.signal?.aborted){item.reject(new GatewayError("CANCELLED"));continue;}
   busy=true;item.resolve(release);return;
  }
  busy=false;
 }
 function release(){next();}
 function acquire(signal){
  if(signal?.aborted)return Promise.reject(new GatewayError("CANCELLED"));
  if(!busy){busy=true;return Promise.resolve(release);}
  if(waiting.length>=capacity)return Promise.reject(new GatewayError("PROVIDER_BUSY"));
  return new Promise((resolve,reject)=>{
   const item={resolve,reject,signal,abort:()=>{const i=waiting.indexOf(item);if(i>=0)waiting.splice(i,1);reject(new GatewayError("CANCELLED"));}};
   waiting.push(item);signal?.addEventListener("abort",item.abort,{once:true});if(signal?.aborted)item.abort();
  });
 }
 return Object.freeze({async run(fn,signal){const unlock=await acquire(signal);try{if(signal?.aborted)throw new GatewayError("CANCELLED");return await fn();}finally{unlock();}}});
}
export const localOllamaQueue=createLocalQueue();

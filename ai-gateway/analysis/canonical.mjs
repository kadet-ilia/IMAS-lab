import {SOURCE_MAX_BYTES,SOURCE_MAX_NODES} from "./sourceLimits.mjs";
import {GatewayError} from "../core/gateway.mjs";
const fail=code=>{throw new GatewayError(code);};
export function canonicalJSON(input,{maxBytes=32*1024*1024,maxNodes=2000000}={}){
 let nodes=0;const ancestors=new Set();
 function visit(x,depth){
  if(++nodes>maxNodes||depth>64)fail("SOURCE_TOO_LARGE");
  if(x===null||typeof x==="boolean"||typeof x==="string")return x;
  if(typeof x==="number"&&Number.isFinite(x))return x;
  if(!x||typeof x!=="object"||ancestors.has(x))fail("INVALID_JSON_SOURCE");
  if(!Array.isArray(x)&&![Object.prototype,null].includes(Object.getPrototypeOf(x)))fail("INVALID_JSON_SOURCE");
  ancestors.add(x);
  const out=Array.isArray(x)?Array.from(x,v=>visit(v,depth+1)):Object.fromEntries(Object.keys(x).sort().map(k=>[k,visit(x[k],depth+1)]));
  ancestors.delete(x);return out;
 }
 const result=JSON.stringify(visit(input,0));
 if(new TextEncoder().encode(result).length>maxBytes)fail("SOURCE_TOO_LARGE");
 return result;
}
export async function sha256(value){
 const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
 return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
}
export const hashJSON=async value=>sha256(canonicalJSON(value));

// Only source handling receives the larger structural budget. Hash format and
// generic report/checkpoint limits are unchanged for existing data.
export const canonicalSourceJSON=input=>canonicalJSON(input,{maxBytes:SOURCE_MAX_BYTES,maxNodes:SOURCE_MAX_NODES});
export const hashSourceJSON=async input=>sha256(canonicalSourceJSON(input));

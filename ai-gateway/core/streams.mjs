import {GatewayError} from "./gateway.mjs";
const fail=code=>{throw new GatewayError(code);};
// Strict UTF-8, bounded wire size, CRLF handling and cleanup on failure/cancellation.
export async function* lines(response,maxBytes,signal){
 if(!response.body)fail("BAD_PROVIDER_RESPONSE");
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let pending="",bytes=0,ended=false;
 const abort=()=>{void reader.cancel().catch(()=>{});};
 signal?.addEventListener("abort",abort,{once:true});
 try{
  if(signal?.aborted)fail("CANCELLED");
  while(true){
   const {done,value}=await reader.read();
   if(signal?.aborted)fail("CANCELLED");
   if(done){ended=true;break;}
   bytes+=value.byteLength;if(bytes>maxBytes)fail("UPSTREAM_TOO_LARGE");
   pending+=decoder.decode(value,{stream:true});
   let n;while((n=pending.indexOf("\n"))>=0){const line=pending.slice(0,n).replace(/\r$/,"");pending=pending.slice(n+1);yield line;}
  }
  pending+=decoder.decode();if(pending)yield pending.replace(/\r$/,"");
 }catch(e){if(e instanceof GatewayError)throw e;fail("BAD_PROVIDER_RESPONSE");}
 finally{signal?.removeEventListener("abort",abort);if(!ended)await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function* sse(response,maxBytes,signal){
 let data=[];
 for await(const line of lines(response,maxBytes,signal)){
  if(!line){if(data.length){yield data.join("\n");data=[];}continue;}
  if(line.startsWith("data:"))data.push(line.slice(5).replace(/^ /,""));
 }
 if(data.length)fail("INCOMPLETE_STREAM");
}
export function parseEvent(raw){try{return JSON.parse(raw);}catch{fail("BAD_PROVIDER_RESPONSE");}}
export function usageOf(input,output,cost){
 const tokens=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 return {inputTokens:tokens(input),outputTokens:tokens(output),cost:typeof cost==="number"&&Number.isFinite(cost)&&cost>=0?cost:typeof cost==="string"&&/^0+(?:\.0+)?$/.test(cost)?0:null};
}
export function appendText(current,delta,maxBytes,onDelta){
 if(delta===undefined||delta===null)return current;
 if(typeof delta!=="string")fail("BAD_PROVIDER_RESPONSE");
 const next=current+delta;
 if(new TextEncoder().encode(next).length>maxBytes)fail("UPSTREAM_TOO_LARGE");
 if(delta&&onDelta)onDelta(delta);
 return next;
}

// Node-only local Ollama transport. No Undici 300s header/body deadlines.
// fixedTransport supplies the authoritative per-operation AbortSignal and
// retains its response status, redirect and bounded-body checks.
import {openWebUIOrigin} from "../../ai-gateway/security/openWebUIOrigin.mjs";
import {request} from "node:http";
import {Readable} from "node:stream";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
const fail=code=>{throw new GatewayError(code);};
const routes=new Map([["/api/tags","GET"],["/api/ps","GET"],["/api/show","POST"],["/api/chat","POST"],["/api/generate","POST"]]);
export async function localOllamaHttpFetch(url,init={}){
 if(typeof url!=="string"||!/^http:\/\/[0-9.]+:[1-9][0-9]{0,4}\/api\/(?:tags|ps|show|chat|generate)$/.test(url))fail("NETWORK_POLICY_DENIED");
 openWebUIOrigin(url.split("/api/")[0],{allowHttp:true});
 const u=new URL(url);
 if(routes.get(u.pathname)!==init.method||init.redirect!=="error"||!(init.signal instanceof AbortSignal)||
   init.method==="GET"&&init.body!==undefined||init.method==="POST"&&typeof init.body!=="string")fail("NETWORK_POLICY_DENIED");
 if(init.signal.aborted)fail("CANCELLED");
 const headers=new Headers(init.headers);
 // Never send credentials or arbitrary headers on this loopback transport.
 if([...headers.keys()].some(k=>!["accept","content-type"].includes(k)))fail("NETWORK_POLICY_DENIED");
 headers.set("accept-encoding","identity");
 if(init.body!==undefined)headers.set("content-length",String(Buffer.byteLength(init.body)));
 return new Promise((resolve,reject)=>{
  const req=request(u,{method:init.method,headers:Object.fromEntries(headers),agent:false,
   signal:init.signal,timeout:0,maxHeaderSize:16384},res=>{
    try{
     if(res.headers["content-encoding"]&&res.headers["content-encoding"]!=="identity")fail("BAD_PROVIDER_RESPONSE");
     if(!res.statusCode||res.statusCode<200||res.statusCode>599)fail("BAD_PROVIDER_RESPONSE");
     const h=new Headers();
     for(const [k,v] of Object.entries(res.headers))if(v!==undefined)for(const item of Array.isArray(v)?v:[v])h.append(k,item);
     const empty=[204,205,304].includes(res.statusCode);
     if(empty)res.resume();
     // Cancellation of the web stream destroys the underlying response.
     resolve(new Response(empty?null:Readable.toWeb(res),{status:res.statusCode,headers:h}));
    }catch(e){res.destroy();reject(e);}
   });
  req.on("error",e=>{
   const code=({ECONNRESET:"PROVIDER_CONNECTION_RESET",ECONNREFUSED:"PROVIDER_CONNECTION_REFUSED",ETIMEDOUT:"PROVIDER_SOCKET_TIMEOUT"})[e.code];
   reject(code?new GatewayError(code):e);
  });
  req.end(init.body);
 });
}

import {preferenceSession} from "./aiPreferences.mjs";
import {connectProvider,directCloud,onlyProvider} from "./aiConnection.mjs";
import {randomBytes} from "node:crypto";
// Explicitly opt-in, single-operator loopback API. Never imported by Cloudflare.
import {operatorAuthorized} from "../../ai-gateway/security/authorization.mjs";
import {GatewayError,LIMITS,GATEWAY_VERSION} from "../../ai-gateway/core/gateway.mjs";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
import {evidenceGroups,planNarrativeContext} from "../../ai-gateway/analysis/narrative.mjs";
import {generateScientificReport} from "../../ai-gateway/analysis/scientificReport.mjs";
import {generateNarrativeReport} from "../../ai-gateway/analysis/narrativeEngine.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {localGateway,localTimeoutConfig} from "./aiLocalRuntime.mjs";
import {discoverLocalCatalog} from "./aiLocalCatalog.mjs";
import {proxyPublicEnabled,proxyOperatorEnv} from "./aiProxyPolicy.mjs";
import {SOURCE_MAX_BYTES,SOURCE_MAX_NODES,SOURCE_REQUEST_MAX_BYTES} from "../../ai-gateway/analysis/sourceLimits.mjs";
export const OPERATOR_BODY_LIMIT=SOURCE_REQUEST_MAX_BYTES;
const RESPONSE_LIMIT=8*1024*1024;
const paths=new Set(["/api/ai/local/connection","/api/ai/local/status","/api/ai/local/catalog","/api/ai/local/prepare","/api/ai/local/analyze"]);
export const isOperatorAnalysisPath=path=>paths.has(path);
const fail=code=>{throw new GatewayError(code);};
const enabled=env=>env.AI_GATEWAY_ENABLED==="true"&&env.AI_GATEWAY_LOCAL_ANALYSIS_ENABLED==="true";
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const keys=(x,allowed,required=allowed)=>plain(x)&&Object.keys(x).every(k=>allowed.includes(k))&&required.every(k=>Object.hasOwn(x,k));
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==="string"&&/^[A-Za-z0-9._:/-]{1,200}$/.test(x);
const statusFor=code=>code==="CANCELLED"?499:code==="QUOTA_DENIED"?429:["DATA_POLICY_DENIED","PROXY_PUBLIC_ANALYSIS_DISABLED","PROXY_SOURCE_NOT_APPROVED","EXTERNAL_CONSENT_REQUIRED","PROVIDER_FORBIDDEN"].includes(code)?403:code==="PROVIDER_PAYMENT_REQUIRED"?402:code==="PROVIDER_AUTH_FAILED"?401:code==="PROVIDER_RATE_LIMIT"?429:code==="OPERATOR_BUSY"?409:code==="PAYLOAD_TOO_LARGE"||code==="SOURCE_TOO_LARGE"||code==="RESPONSE_TOO_LARGE"?413:code==="TIMEOUT"?504:code==="PROVIDER_TLS_PROTOCOL"?502:code==="OPENWEBUI_HTTP_DISABLED"?403:["PROVIDER_FAILED","DISCOVERY_UNAVAILABLE","QUOTA_UNAVAILABLE","BAD_PROVIDER_RESPONSE","EMPTY_PROVIDER_RESPONSE","THINKING_ONLY","OUTPUT_TRUNCATED","MODEL_CATALOG_EXPIRED","PROVIDER_BUSY"].includes(code)?503:400;
const safeError=e=>e instanceof GatewayError&&/^[A-Z_]{1,80}$/.test(e.code)?e.code:"ANALYSIS_FAILED";
// Analysis requests cannot supply credentials, endpoints, messages or a data class.
export function operatorProviderEnv(env,connectionId){
 if(!["ollama-local","openwebui-local"].includes(connectionId))fail("DATA_POLICY_DENIED");
 if(connectionId==="ollama-local"&&(env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED!=="true"||env.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED!=="true"||env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true"))fail("DATA_POLICY_DENIED");
 if(connectionId==="openwebui-local"&&(env.AI_GATEWAY_OPENWEBUI_ENABLED!=="true"||env.AI_GATEWAY_OPENWEBUI_ATTESTED!=="true"||!String(env.AI_GATEWAY_OPENWEBUI_ORIGIN??"").startsWith("https:")))fail("DATA_POLICY_DENIED");
 return {...env,AI_GATEWAY_OPENROUTER_ENABLED:"false",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false",
  AI_GATEWAY_OLLAMA_LOCAL_ENABLED:connectionId==="ollama-local"?"true":"false",
  AI_GATEWAY_OPENWEBUI_ENABLED:connectionId==="openwebui-local"?"true":"false"};
}
async function readBody(req,signal,limit=OPERATOR_BODY_LIMIT){
 const raw=req.headers["content-length"];
 if(raw!==undefined&&(!/^\d+$/.test(raw)||Number(raw)>limit))fail("PAYLOAD_TOO_LARGE");
 let n=0;const chunks=[];
 for await(const chunk of req){
  if(signal.aborted)fail("CANCELLED");
  n+=chunk.length;if(n>limit)fail("PAYLOAD_TOO_LARGE");chunks.push(chunk);
 }
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{fail("INVALID_JSON_SOURCE");}
}
function checkSource(source){
 if(!keys(source,["experiment","runId","sourceCommit","result","section"],["experiment","runId","result"])||!/^E[1-6]$/.test(source.experiment)||!id(source.runId)||source.sourceCommit!=null&&(typeof source.sourceCommit!=="string"||! /^[a-f0-9]{40}$/i.test(source.sourceCommit))||!plain(source.result))fail("INVALID_SOURCE_IDENTITY");
 return source;
}
function jsonSend(res,status,body){
 if(res.destroyed||res.writableEnded)return;
 let text=JSON.stringify(body);
 if(Buffer.byteLength(text)>RESPONSE_LIMIT){status=413;text='{"error":"RESPONSE_TOO_LARGE"}';}
 res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"});res.end(text);
}
export function createOperatorAnalysisHandler({env,dist,settingsRoot,openGateway=localGateway,discover=discoverLocalCatalog}){
 const baseline={...env},configure=preferenceSession(env,baseline,settingsRoot);
 let busy=false,catalogBusy=false,lastCatalog=-Infinity;
 const trust=env.AI_GATEWAY_TRUSTED_LOCAL_SESSION==="true";
 const localSession=trust?randomBytes(32).toString("hex"):null;
 return async function handle(req,res,path){
  const origin="http://127.0.0.1:"+req.socket.localPort;
  // Reject remote bind/proxy, DNS rebinding, foreign Origin and browser cross-site requests.
  if(req.socket.remoteAddress!=="127.0.0.1"||req.socket.localAddress!=="127.0.0.1"||req.headers.host!==origin.slice(7)||req.headers.origin!==undefined&&req.headers.origin!==origin||req.headers["sec-fetch-site"]!==undefined&&!["same-origin","none"].includes(req.headers["sec-fetch-site"]))return jsonSend(res,403,{error:"LOCAL_ORIGIN_REQUIRED"});
  if(path==="/api/ai/local/status"){
   if(req.method!=="GET")return jsonSend(res,405,{error:"METHOD_NOT_ALLOWED"});
   const sessionIssued=trust&&enabled(env)&&req.headers["sec-fetch-site"]==="same-origin"&&req.headers["x-imas-local-session"]==="1";
   if(sessionIssued)res.setHeader("Set-Cookie","imas_ai_session="+localSession+"; HttpOnly; SameSite=Strict; Path=/api/ai/local");
   return jsonSend(res,200,{trustedLocalSession:sessionIssued,runtime:"local",version:GATEWAY_VERSION,enabled:enabled(env),generationEnabled:enabled(env),policy:"LOCAL_ONLY",proxyPublicEnabled:proxyPublicEnabled(env),bodyLimit:OPERATOR_BODY_LIMIT,sourceMaxBytes:SOURCE_MAX_BYTES,sourceMaxNodes:SOURCE_MAX_NODES,maxContextBytes:LIMITS.requestBytes-4096,maxOutputTokens:LIMITS.outputTokens,localTimeoutMs:localTimeoutConfig(env),temperature:0});
  }
  if(req.method!=="POST")return jsonSend(res,405,{error:"METHOD_NOT_ALLOWED"});
  if(path==="/api/ai/local/catalog"){
   if(req.headers.origin!==origin||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"]??""))return jsonSend(res,403,{error:"LOCAL_JSON_ORIGIN_REQUIRED"});
   if(catalogBusy||Date.now()-lastCatalog<5000)return jsonSend(res,429,{error:"CATALOG_RATE_LIMIT"});
   // Do not accept source data, credentials, origins or arbitrary request fields.
   if(req.headers["content-length"]!==undefined&&Number(req.headers["content-length"])>64)return jsonSend(res,400,{error:"BAD_REQUEST"});
   catalogBusy=true;lastCatalog=Date.now();
   const controller=new AbortController(),cancel=()=>{if(!res.writableEnded)controller.abort();};
   res.once("close",cancel);
   try{
    const body=await readBody(req,controller.signal,64);
    if(!plain(body)||Object.keys(body).length)return jsonSend(res,400,{error:"BAD_REQUEST"});
    const result=await discover({env,signal:controller.signal});
    if(!controller.signal.aborted)jsonSend(res,200,result);
   }catch(e){jsonSend(res,503,{error:safeError(e)});}
   finally{catalogBusy=false;res.removeListener("close",cancel);}
   return;
  }
  if(!enabled(env))return jsonSend(res,503,{error:"LOCAL_ANALYSIS_DISABLED"});
  const authorization=new Headers();if(typeof req.headers.authorization==="string")authorization.set("authorization",req.headers.authorization);
  const cookie=String(req.headers.cookie??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith("imas_ai_session="));
  const sessionAuth=trust&&req.headers["sec-fetch-site"]==="same-origin"&&req.headers["x-imas-local-session"]==="1"&&cookie.length===1&&await operatorAuthorized({headers:new Headers({authorization:"Bearer "+cookie[0].slice("imas_ai_session=".length)})},localSession);
  if(!sessionAuth&&!await operatorAuthorized({headers:authorization},env.AI_GATEWAY_OPERATOR_TOKEN))return jsonSend(res,401,{error:"UNAUTHORIZED"});
  if(req.headers.origin!==origin||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"]??""))return jsonSend(res,403,{error:"LOCAL_JSON_ORIGIN_REQUIRED"});
  if(busy)return jsonSend(res,409,{error:"OPERATOR_BUSY"});
  busy=true;
  const controller=new AbortController();
  const cancel=()=>{if(!res.writableEnded)controller.abort();};
  res.once("close",cancel);req.once("aborted",cancel);
  let session;const started=Date.now();
  try{
   if(path==="/api/ai/local/connection"){
    const input=await readBody(req,controller.signal,98304);
    if(!plain(input))fail("BAD_REQUEST");
    if(input.action==="preview"){
     const values=configure(input);
     const data=await connectProvider({env:values,baseline,body:input.input,discover,openGateway,dist,signal:controller.signal});
     return jsonSend(res,200,{...data,proxyPublicEnabled:proxyPublicEnabled(values)});
    }
    if(Object.hasOwn(input,"action")){
     const result=configure(input);
     return jsonSend(res,200,{...result,proxyPublicEnabled:proxyPublicEnabled(env)});
    }
    if(keys(input,["reset"])&&input.reset===true){
     for(const k of Object.keys(env))if(!Object.hasOwn(baseline,k))delete env[k];
     Object.assign(env,baseline);
     return jsonSend(res,200,{reset:true});
    }
    return jsonSend(res,200,await connectProvider({env,baseline,body:input,discover,openGateway,dist,signal:controller.signal}));
   }
   const body=await readBody(req,controller.signal);
   const fields=path==="/api/ai/local/prepare"?["source"]:["source","packetSha256","groupIds","connectionId","modelId","maxBytes","maxOutputTokens"];
   const scientific=path==="/api/ai/local/analyze"&&body?.scientific===true;
   if(scientific)fields.push("scientific");
   const direct=path==="/api/ai/local/analyze"&&directCloud(body?.connectionId);
   const proxy=direct||path==="/api/ai/local/analyze"&&body?.connectionId==="ollama-proxy";
   const webHttp=path==="/api/ai/local/analyze"&&body?.connectionId==="openwebui-local"&&String(env.AI_GATEWAY_OPENWEBUI_ORIGIN??"").startsWith("http://");
   const publicRequest=proxy||webHttp;
   if(!keys(body,publicRequest?[...fields,"externalConsent"]:fields))fail("BAD_REQUEST");
   const source=checkSource(body.source);
   if(controller.signal.aborted)fail("CANCELLED");
   if(path==="/api/ai/local/analyze"&&(!hash(body.packetSha256)||!id(body.connectionId)||!id(body.modelId)||!Array.isArray(body.groupIds)||!body.groupIds.length||body.groupIds.length>10000||body.groupIds.some(g=>typeof g!=="string"||!/^G\d{5}$/.test(g))||!Number.isSafeInteger(body.maxBytes)||body.maxBytes<1024||body.maxBytes>LIMITS.requestBytes-4096||!Number.isSafeInteger(body.maxOutputTokens)||body.maxOutputTokens<1||body.maxOutputTokens>LIMITS.outputTokens))fail("BAD_REQUEST");
   const packet=await buildExperimentPacket(source);
   if(controller.signal.aborted)fail("CANCELLED");
   if(path==="/api/ai/local/prepare"){
    return jsonSend(res,200,{experiment:packet.experiment,mode:packet.mode,runId:packet.runId,sourceCommit:packet.sourceCommit,modelVersion:packet.modelVersion,sourceAudit:packet.sourceAudit,sourceSha256:packet.sourceSha256,packetSha256:packet.packetSha256,factCount:packet.facts.length,groups:evidenceGroups(packet),sourceInventory:packet.sourceInventory,limitations:packet.limitations,scientificAcceptance:false});
   }
   if(packet.packetSha256!==body.packetSha256)fail("PACKET_HASH_MISMATCH");
   if(scientific){
    const groups=evidenceGroups(packet);
    if(packet.section||body.groupIds.length!==groups.length||groups.some((g,i)=>body.groupIds[i]!==g.id))fail("BAD_CONTEXT_SELECTION");
   }
   const prepared=scientific?null:await planNarrativeContext(packet,{groupIds:body.groupIds,maxBytes:body.maxBytes});
   // Reconstruct source and context before any provider discovery or inference.
   // In the interactive operator UI, the deliberate Analyze action authorizes
   // this single cloud request. No separate per-source registration is needed.
   // Keep the explicit request flag at the API boundary, integrity verification
   // above, provider isolation and proxy administrative opt-in below.
   if(publicRequest&&body.externalConsent!==true)fail("EXTERNAL_CONSENT_REQUIRED");
   if(webHttp&&(env.AI_GATEWAY_OPENWEBUI_ENABLED!=="true"||env.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED!=="true"))fail("DATA_POLICY_DENIED");
   const localEnv=webHttp?onlyProvider({...env,__openWebUIPublicCatalog:true},body.connectionId):direct?onlyProvider(env,body.connectionId):proxy?proxyOperatorEnv(env):operatorProviderEnv(env,body.connectionId);
   if(controller.signal.aborted)fail("CANCELLED");
   session=await openGateway({env:localEnv,dist,subject:"operator",signal:controller.signal});
   const model=session.gateway.listModels().find(m=>m.connectionId===body.connectionId&&m.modelId===body.modelId);
   if(!model||(webHttp?(model.providerId!=="openwebui"||!["local","unknown"].includes(model.executionLocation)||model.verifiedLocal===true||model.transportSecurity!=="plaintext"||model.publicOnly!==true):proxy?(model.executionLocation!=="cloud"||model.verifiedLocal===true||(body.connectionId==="openrouter-default"?model.providerId!=="openrouter"||!model.freeVerified:model.providerId!==(direct&&body.connectionId!=="ollama-cloud"?body.connectionId:"ollama"))):(model.executionLocation!=="local"||model.verifiedLocal!==true||model.transportSecurity==="plaintext")))fail("DATA_POLICY_DENIED");
   const dataClass=publicRequest?"PUBLIC":"LOCAL_ONLY";
   // Byte limit is not a token counter. The provider may reject a small context window.
   const request={
    connectionId:body.connectionId,modelId:body.modelId,dataClass,externalConsent:publicRequest,freeOnly:body.connectionId==="openrouter-default",maxOutputTokens:body.maxOutputTokens
   };
   const options={subject:"operator",signal:controller.signal,sourceResult:source.result};
   const {generated,report,attempts,contextBytes}=scientific?
    await generateScientificReport(session.gateway,packet,request,{...options,maxBytes:body.maxBytes,contextWindow:model.contextWindow,maxCalls:publicRequest?2:32}):
    await generateNarrativeReport(session.gateway,packet,prepared,request,options);
   const record={schemaVersion:"imas-ai-archive-v1",id:crypto.randomUUID(),createdAt:new Date().toISOString(),experiment:packet.experiment,mode:packet.mode,runId:packet.runId,sourceCommit:packet.sourceCommit,modelVersion:packet.modelVersion,sourceAudit:packet.sourceAudit,gatewayVersion:GATEWAY_VERSION,providerId:generated.providerId,connectionId:generated.connectionId,modelId:generated.modelId,dataClass,...(webHttp?{externalConsent:true,executionLocation:model.executionLocation,transportSecurity:"plaintext",sourceApproval:"operator_launch"}:proxy?{externalConsent:true,executionLocation:"cloud",sourceApproval:"operator_launch"}:{}),groupIds:body.groupIds,contextBytes:contextBytes??prepared.contextBytes,maxContextBytes:body.maxBytes,maxOutputTokens:body.maxOutputTokens,temperature:0,elapsedMs:Math.max(0,Date.now()-started),usage:generated.usage??null,report};
   const completed={...record,generationAttempts:attempts};
   const recordSha256=await hashJSON(completed);
   if(!controller.signal.aborted)jsonSend(res,200,{...completed,recordSha256});
  }catch(e){const code=safeError(e);jsonSend(res,statusFor(code),{error:code});}
  finally{try{session?.close();}finally{busy=false;res.removeListener("close",cancel);req.removeListener("aborted",cancel);}}
 };
}

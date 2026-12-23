import {SOURCE_REQUEST_MAX_BYTES} from "../../ai-gateway/analysis/sourceLimits.mjs";
import {randomBytes,timingSafeEqual} from "node:crypto";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {operatorAuthorized} from "../../ai-gateway/security/authorization.mjs";
import {createAiJobs} from "./aiJobs.mjs";
import {discoverLocalCatalog} from "./aiLocalCatalog.mjs";
import {localGateway} from "./aiLocalRuntime.mjs";

const prefix="/api/ai/companion";
export const isCompanionPath=path=>path.startsWith(prefix+"/");
const equal=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.length===b.length&&
 timingSafeEqual(Buffer.from(a),Buffer.from(b));
const fail=code=>{throw new GatewayError(code);};
function publicOrigin(raw){
 if(!raw)return null;
 const url=new URL(raw);
 if(url.protocol!=="https:"||url.origin!==raw)fail("BAD_COMPANION_ORIGIN");
 return raw;
}
async function json(req,limit){
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"]??""))fail("BAD_REQUEST");
 const bytes=[];let total=0;
 if(Number(req.headers["content-length"])>limit)fail("PAYLOAD_TOO_LARGE");
 for await(const chunk of req){
  total+=chunk.length;
  if(total>limit)fail("PAYLOAD_TOO_LARGE");
  bytes.push(chunk);
 }
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(bytes)));}
 catch{fail("BAD_REQUEST");}
}
export function createAiCompanion({env,root,execute,discover=discoverLocalCatalog}){
 const configuredOrigin=publicOrigin(env.AI_GATEWAY_COMPANION_ORIGIN);
 let pairing,session,token,jobs,cloudCatalog=[];
 const routerKey=()=>token||(env.AI_GATEWAY_OPENROUTER_ENABLED==="true"?env.OPENROUTER_API_KEY:null);
 const service=()=>jobs??=createAiJobs({env,root,execute,discover,cloudToken:id=>id==="ollama-cloud"?env.OLLAMA_API_KEY:routerKey()});
 async function handle(req,res,path){
  const origin="http://127.0.0.1:"+req.socket.localPort;
  const browserOrigin=req.headers.origin;
  const isRemote=configuredOrigin!==null&&browserOrigin===configuredOrigin;
  const isSameSite=req.headers["sec-fetch-site"]==="same-origin"&&req.headers["x-imas-local-session"]==="1";
  const localhost=req.socket.remoteAddress==="127.0.0.1"&&req.socket.localAddress==="127.0.0.1"&&req.headers.host===origin.slice(7);
  const cors=isRemote?{"Access-Control-Allow-Origin":configuredOrigin,Vary:"Origin"}:{};
  const send=(status,body,headers={})=>{
   if(res.destroyed||res.writableEnded)return;
   res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...cors,...headers});
   res.end(body===null?"":JSON.stringify(body));
  };
  if(!localhost||(!isRemote&&browserOrigin!==undefined&&browserOrigin!==origin))return send(403,{error:"LOCAL_ORIGIN_REQUIRED"});
  if(req.method==="OPTIONS"&&isRemote)return send(204,null,{
   "Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type",
  });
  const route=path.slice(prefix.length);
  const method=req.method;
  if(!["GET","POST"].includes(method))return send(405,{error:"METHOD_NOT_ALLOWED"});
  try{
   const authorization=req.headers.authorization;
   if(route==="/pair"&&method==="POST"&&isRemote){
    const body=await json(req,1024);
    if(!pairing||Date.now()>pairing.expires||pairing.attempts--<=0||
       !/^[a-f0-9]{12}$/.test(body?.code??"")||!equal(body.code,pairing.code))fail("COMPANION_PAIRING_DENIED");
    pairing=null;
    session={token:randomBytes(32).toString("hex"),expires:Date.now()+30*60000};
    return send(200,{session:session.token,expires:session.expires});
   }
   if(isRemote){
    if(!session||Date.now()>session.expires||!/^Bearer [a-f0-9]{64}$/.test(authorization??"")||
       !equal(authorization.slice(7),session.token))fail("UNAUTHORIZED");
   }else{
    const headers=new Headers(authorization?{authorization}:{});
    const authorized=await operatorAuthorized({headers},env.AI_GATEWAY_OPERATOR_TOKEN);
    if((!isSameSite||env.AI_GATEWAY_TRUSTED_LOCAL_SESSION!=="true")&&!authorized)fail("UNAUTHORIZED");
    if(method==="POST"&&browserOrigin!==origin)fail("LOCAL_ORIGIN_REQUIRED");
   }
   if(method==="POST"&&route==="/pairing-code"&&!isRemote){
    if(!configuredOrigin)fail("COMPANION_ORIGIN_REQUIRED");
    await json(req,1024);
    pairing={code:randomBytes(6).toString("hex"),expires:Date.now()+120000,attempts:5};
    return send(200,{code:pairing.code,expires:pairing.expires,origin:configuredOrigin});
   }
   if(method==="POST"&&route==="/cloud-token"&&!isRemote){
    const body=await json(req,4096);
    if(typeof body?.token!=="string"||body.token.length>512||!/^[A-Za-z0-9._-]*$/.test(body.token))fail("BAD_REQUEST");
    token=body.token||null; cloudCatalog=[];
    return send(200,{configured:!!token});
   }
   if(method==="GET"&&route==="/models"){
    const local=await discover({env});
    let cloudUnavailable=false;
    cloudCatalog=[];
    if(routerKey()){
     const activeToken=routerKey();
     try{
      const gateway=await localGateway({env:{...env,AI_GATEWAY_OPENROUTER_ENABLED:"true",OPENROUTER_API_KEY:activeToken,
       AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"false",AI_GATEWAY_OPENWEBUI_ENABLED:"false"},subject:"isap-operator"});
      try{if(routerKey()===activeToken)cloudCatalog=gateway.catalog.filter(m=>m.connectionId==="openrouter-default"&&m.freeVerified&&m.eligible);}
      finally{gateway.close();}
     }catch{cloudUnavailable=routerKey()===activeToken;}
    }
    return send(200,{cloudUnavailable,models:[...local.models.filter(m=>m.localOnlyEligible||m.verifiedLocal&&m.eligible&&m.transportSecurity!=="plaintext"),...cloudCatalog]
     .map(({connectionId,modelId,executionLocation})=>({connectionId,modelId,executionLocation}))});
   }
   if(method==="GET"&&route==="/jobs")return send(200,{jobs:service().list()});
   if(method==="POST"&&route==="/jobs"){
    const input=await json(req,SOURCE_REQUEST_MAX_BYTES);
    if(isRemote&&["ollama-cloud","ollama-proxy","gemini","zai","gigachat"].includes(input?.connectionId))fail("LOCAL_ORIGIN_REQUIRED");
    const {job,created}=await service().create(input);
    return send(202,created?service().resume(job.id):job);
   }
   const match=/^\/jobs\/([a-f0-9]{64})(?:\/(report|pause|cancel|resume))?$/.exec(route);
   if(match){
    const [,id,action]=match;
    if(method==="GET"&&!action)return send(200,service().status(id));
    if(method==="GET"&&action==="report")return send(200,await service().reviewedReport(id));
    if(method==="POST"&&["resume","pause","cancel"].includes(action)){
     await json(req,1024);
     return send(200,action==="resume"?service().resume(id):service().stop(id,action==="cancel"));
    }
   }
   return send(404,{error:"NOT_FOUND"});
  }catch(error){
   const code=error instanceof GatewayError?error.code:"ISAP_FAILED";
   const statuses={UNAUTHORIZED:401,LOCAL_ORIGIN_REQUIRED:403,COMPANION_PAIRING_DENIED:403,JOB_NOT_FOUND:404,
    PAYLOAD_TOO_LARGE:413,SOURCE_TOO_LARGE:413,JOB_REPORT_PENDING:409,OPERATOR_BUSY:409,ISAP_FAILED:500};
   return send(statuses[code]??400,{error:code});
  }
 }
 return Object.assign(handle,{close:()=>jobs?.close()});
}

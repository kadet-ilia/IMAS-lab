import {setTimeout as delay} from "node:timers/promises";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {rootCertificates} from "node:tls";
import {request} from "node:https";
import {Readable} from "node:stream";
import {createGateway,GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {readJson,networkErrorCode} from "../../ai-gateway/security/networkPolicy.mjs";
const fail=code=>{throw new GatewayError(code);};
const endpoints={
 gemini:"https://generativelanguage.googleapis.com/v1beta/openai/",
 zai:"https://api.z.ai/api/paas/v4/",
 gigachat:"https://api.giga.chat/v1/"
};
export const cloudIds=Object.keys(endpoints);
export const scopes=["GIGACHAT_API_PERS","GIGACHAT_API_B2B","GIGACHAT_API_CORP"];
// Official public root https://gu-st.ru/content/lending/russian_trusted_root_ca_pem.crt
// Used exclusively for the two fixed GigaChat hosts. Never alter global TLS settings.
const gigaRoots=[...rootCertificates,readFileSync(new URL("./gigachat-root.pem",import.meta.url),"utf8")];
function gigaFetch(url,{method,signal,headers,body}){
 return new Promise((resolve,reject)=>{
  const req=request(url,{method,headers,signal,rejectUnauthorized:true,ca:gigaRoots},res=>{
   resolve(new Response(Readable.toWeb(res),{status:res.statusCode,headers:res.headers}));
  });
  req.on("error",reject);req.end(body);
 });
}
const tokens=new Map();
const temporary=new Set([408,500,502,503,504]);
async function responseError(r,id){
 // Never send upstream messages, URLs or credential fragments to the browser.
 let error;
 try{error=(await readJson(r,32768))?.error;}catch{/* status alone is sufficient */}
 if(id==="gemini"){
  const reasons=Array.isArray(error?.details)?error.details.map(x=>x?.reason):[];
  if(reasons.some(x=>["API_KEY_INVALID","API_KEY_EXPIRED"].includes(x)))return "GEMINI_KEY_INVALID";
  if(reasons.includes("SERVICE_DISABLED"))return "GEMINI_API_DISABLED";
  if(reasons.some(x=>typeof x==="string"&&x.startsWith("API_KEY_")&&x.endsWith("_BLOCKED")))return "GEMINI_KEY_RESTRICTED";
  if(/user location is not supported/i.test(error?.message??""))return "GEMINI_LOCATION_UNSUPPORTED";
  if(error?.status==="FAILED_PRECONDITION")return "GEMINI_PRECONDITION";
 }
 if(id==="zai"&&r.status===400&&["1221","1222"].includes(String(error?.code)))return "PROVIDER_NOT_AVAILABLE";
 if(temporary.has(r.status))return "PROVIDER_TEMPORARY_FAILURE";
 return ({400:"PROVIDER_INVALID_REQUEST",401:"PROVIDER_AUTH_FAILED",403:"PROVIDER_FORBIDDEN",402:"PROVIDER_PAYMENT_REQUIRED",
  429:"PROVIDER_RATE_LIMIT",404:"PROVIDER_NOT_AVAILABLE",405:"PROVIDER_NOT_AVAILABLE",422:"PROVIDER_INVALID_REQUEST"})[r.status]??"PROVIDER_FAILED";
}
export async function cloudGateway({env,id,subject,signal,fetchImpl,reserve,audit}){
 if(!cloudIds.includes(id)||env.AI_GATEWAY_ENABLED!=="true"||env["AI_GATEWAY_"+id.toUpperCase()+"_ENABLED"]!=="true")fail("BAD_PROVIDER_CONFIG");
 const key=env[id.toUpperCase()+"_API_KEY"];
 if(typeof key!=="string"||!/^([!-~]){8,2048}$/.test(key))fail("BAD_PROVIDER_SECRET");
 const allow=async modelId=>{if(!await reserve({connectionId:id,subject,modelId,maxOutputTokens:0}))fail("QUOTA_DENIED");};
 const send=fetchImpl??(id==="gigachat"?gigaFetch:fetch);
 async function api(url,headers,body,abort=signal){
  const limited=AbortSignal.timeout(url.endsWith("completions")?120000:20000);
  try{
   const options={headers,method:body?"POST":"GET",body,redirect:"error",cache:"no-store",signal:abort?AbortSignal.any([abort,limited]):limited};
   let r=await send(url,options);
   if(!body&&!r.redirected&&temporary.has(r.status)){
    await r.body?.cancel();
    await delay(500,undefined,{signal:options.signal});
    await allow("catalog");
    r=await send(url,options);
   }
   if(r.redirected||r.status>=300&&r.status<400)fail("NETWORK_POLICY_DENIED");
   if(!r.ok)fail(await responseError(r,id));
   return await readJson(r,body?512*1024:8*1024*1024);
  }catch(e){
   if(e instanceof GatewayError)throw e;
   fail(abort?.aborted?"CANCELLED":limited.aborted?"TIMEOUT":networkErrorCode(e));
  }
 }
 const scope=env.GIGACHAT_SCOPE??scopes[0];
 async function bearer(){
  if(id!=="gigachat")return key;
  if(!scopes.includes(scope))fail("BAD_PROVIDER_CONFIG");
  const cached=tokens.get(scope);
  if(cached?.key===key&&cached.expires>Date.now()+60000)return cached.value;
  await allow("oauth");
  const auth=await api("https://ngw.devices.sberbank.ru:9443/api/v2/oauth",{Authorization:"Basic "+key,RqUID:randomUUID(),"Content-Type":"application/x-www-form-urlencoded"},new URLSearchParams({scope}).toString());
  if(typeof auth?.access_token!=="string"||!auth.access_token||!Number.isFinite(auth.expires_at)||auth.expires_at<=Date.now())fail("BAD_PROVIDER_RESPONSE");
  tokens.set(scope,{key,value:auth.access_token,expires:auth.expires_at});
  return auth.access_token;
 }
 const base=endpoints[id],models=new Map();
 function add(modelId,contextWindow){
  if(typeof modelId==="string"&&/^[A-Za-z0-9._:/-]{1,200}$/.test(modelId))
   models.set(modelId,{connectionId:id,providerId:id,modelId,executionLocation:"cloud",eligible:true,availability:"listed",verifiedLocal:false,freeVerified:false,transportSecurity:"tls",contextWindow:contextWindow??null});
 }
 await allow("catalog");
 if(id==="gemini"){
  const pages=new Set();
  let next="";
  do{
   if(pages.has(next)||pages.size>=10||typeof next!=="string"||next.length>4096)fail("BAD_PROVIDER_CATALOG");
   if(next)await allow("catalog");
   pages.add(next);
   const url="https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000"+(next?"&pageToken="+encodeURIComponent(next):"");
   const data=await api(url,{"x-goog-api-key":key});
   if(!Array.isArray(data?.models))fail("BAD_PROVIDER_CATALOG");
   for(const m of data.models)if(m?.supportedGenerationMethods?.includes("generateContent"))add(m.name?.replace(/^models\//,""),m.inputTokenLimit);
   next=data.nextPageToken;
  }while(next);
 }else{
  try{
   const data=await api(base+"models",{Authorization:"Bearer "+await bearer()});
   if(!Array.isArray(data?.data))fail("BAD_PROVIDER_CATALOG");
   for(const m of data.data)if(m?.type!=="embeddings")add(m?.id,m?.context_length);
  }catch(e){
   if(id!=="zai"||e.code!=="PROVIDER_NOT_AVAILABLE"||!env.ZAI_MODEL)throw e;
   add(env.ZAI_MODEL);for(const m of models.values())m.availability="manual";
  }
 }
 if(!models.size)fail("BAD_PROVIDER_CATALOG");
 const catalog=[...models.values()];
 const adapter={async generate({modelId,messages,maxOutputTokens,temperature,signal}){
  const system=messages.filter(m=>m.role==="system").map(m=>m.content).join("\n");
  const payload={model:modelId,stream:false,max_tokens:maxOutputTokens,messages:[...(system?[{role:"system",content:system}]:[]),...messages.filter(m=>m.role!=="system")]};
  if(temperature!==undefined)payload.temperature=temperature;

  const data=await api(base+"chat/completions",{Authorization:"Bearer "+await bearer(),"Content-Type":"application/json"},JSON.stringify(payload),signal);
  const c=data?.choices?.[0];
  if(c?.finish_reason==="length")fail("OUTPUT_TRUNCATED");
  if(!c?.message?.content||c.message.tool_calls||c.message.function_call)fail("BAD_PROVIDER_RESPONSE");
  return {text:c.message.content,usage:{inputTokens:data.usage?.prompt_tokens,outputTokens:data.usage?.completion_tokens}};
 }};
 return {catalog,discoveryErrors:[],gateway:createGateway({runtime:"local",connections:[{providerId:id,connectionId:id,models:catalog,adapter}],reserve,audit})};
}

import {checkedSchema,parseStructured} from "./structured.mjs";
// Runtime-neutral foundation. No provider is connected by default.
export const GATEWAY_VERSION = "0.4.1-dev";
export const PROVIDERS = Object.freeze(["openrouter", "ollama", "openwebui", "gemini", "zai", "gigachat"]);
export const LIMITS = Object.freeze({requestBytes: 64 * 1024, responseBytes: 64 * 1024, outputTokens: 4096, timeoutMs: 120000});
export function checkedLocalTimeout(value=LIMITS.timeoutMs){
 if(!Number.isSafeInteger(value)||value<120000||value>600000)throw new GatewayError("BAD_LOCAL_TIMEOUT");
 return value;
}
const size = value => new TextEncoder().encode(value).byteLength;
export class GatewayError extends Error {
  constructor(code) { super(code); this.name = "GatewayError"; this.code = code; }
}
const fail = code => { throw new GatewayError(code); };
const plain = value => value !== null && typeof value === "object" && !Array.isArray(value);
const idOk = value => typeof value === "string" && /^[A-Za-z0-9._:/-]{1,200}$/.test(value);
export function createGateway({runtime, connections = [], reserve,audit,localTimeoutMs=LIMITS.timeoutMs} = {}) {
  if (!["worker", "local"].includes(runtime)) fail("BAD_RUNTIME");
  checkedLocalTimeout(localTimeoutMs);
  if(runtime!=="local"&&localTimeoutMs!==LIMITS.timeoutMs)fail("BAD_LOCAL_TIMEOUT");
  const supported=runtime==="local"?PROVIDERS:PROVIDERS.slice(0,3);
  const registry = new Map();
  for (const c of connections) {
    if (!plain(c) || !supported.includes(c.providerId) || !idOk(c.connectionId) ||
        registry.has(c.connectionId) || typeof c.adapter?.generate !== "function" ||
        !Array.isArray(c.models)) fail("BAD_CONNECTION");
    const models = new Map();
    for (const m of c.models) {
      if (!plain(m) || !idOk(m.modelId) || models.has(m.modelId) ||
          !["local", "cloud", "unknown"].includes(m.executionLocation)) fail("BAD_MODEL");
      models.set(m.modelId, Object.freeze({modelId:m.modelId, executionLocation:m.executionLocation,
        ...(typeof m.modelRevision==="string"&&/^[a-f0-9]{64}$/.test(m.modelRevision)?{modelRevision:m.modelRevision}:{}),
        verifiedLocal:m.verifiedLocal === true, freeVerified:m.freeVerified === true,
        ...(runtime==="local"&&c.providerId==="openwebui"&&c.connectionId==="openwebui-local"&&m.transportSecurity==="plaintext"&&m.publicOnly===true?{publicOnly:true}:{}),
        capabilities:Object.freeze(Array.isArray(m.capabilities)?m.capabilities.filter(x=>typeof x==="string"&&/^[a-z_]{1,40}$/.test(x)).slice(0,30):[]),
        contextWindow:Number.isSafeInteger(m.contextWindow)&&m.contextWindow>0?m.contextWindow:null,
        structuredOutput:typeof m.structuredOutput==="string"&&["supported_by_api","unsupported_or_unknown","unknown"].includes(m.structuredOutput)?m.structuredOutput:"unknown",
        transportSecurity:["plaintext","tls"].includes(m.transportSecurity)?m.transportSecurity:"unknown"}));
    }
    registry.set(c.connectionId, {providerId:c.providerId, adapter:c.adapter, models});
  }
  function listProviders() {
    return supported.map(providerId => ({providerId,
      configured:[...registry.values()].some(c=>c.providerId===providerId)}));
  }
  function listModels() {
    return [...registry].flatMap(([connectionId,c])=>[...c.models.values()].map(m=>({
      connectionId,providerId:c.providerId, ...m
    })));
  }
  async function generate(request, {subject, signal, onDelta,responseSchema,nativeGenerate=false,correction=false,thinking,temperature,contextTokens} = {}) {
    // Internal API only; no arbitrary messages or addresses exposed via HTTP.
    if (!plain(request) || !idOk(request.connectionId) || !idOk(request.modelId) ||
        !["PUBLIC","RESTRICTED","LOCAL_ONLY"].includes(request.dataClass) ||
        typeof subject !== "string" || !subject || subject.length>200) fail("BAD_REQUEST");
    if (Object.keys(request).some(k=>!["connectionId","modelId","dataClass","messages","maxOutputTokens","freeOnly","externalConsent"].includes(k))) fail("BAD_REQUEST");
    const c=registry.get(request.connectionId), m=c?.models.get(request.modelId);
    if (!m) fail("MODEL_NOT_REGISTERED");
    // Restricted data remain blocked until explicit policy implementation.
    if (request.dataClass==="RESTRICTED") fail("DATA_POLICY_DENIED");
    const trulyLocal=runtime==="local" && m.executionLocation==="local" && m.verifiedLocal && m.transportSecurity!=="plaintext";
    if (request.dataClass==="LOCAL_ONLY" && (!trulyLocal||m.transportSecurity==="plaintext")) fail("DATA_POLICY_DENIED");
    if (m.publicOnly && request.dataClass!=="PUBLIC") fail("DATA_POLICY_DENIED");
    if (m.executionLocation==="unknown" && !m.publicOnly) fail("DATA_POLICY_DENIED");
    if (!trulyLocal && request.externalConsent!==true) fail("EXTERNAL_CONSENT_REQUIRED");
    if (request.freeOnly!==undefined && typeof request.freeOnly!=="boolean") fail("BAD_REQUEST");
    if ((request.freeOnly===true || c.providerId==="openrouter") && !m.freeVerified) fail("PRICE_NOT_VERIFIED");
    let messages=request.messages;
    if (!Array.isArray(messages) || messages.length<1 || messages.length>16 ||
      messages.some(x=>!plain(x)||Object.keys(x).some(k=>!["role","content"].includes(k))||
        !["system","user"].includes(x.role)||typeof x.content!=="string"||!x.content.trim())) fail("BAD_MESSAGES");
    const schema=responseSchema===undefined?null:checkedSchema(responseSchema);
    if(schema&&c.providerId!=="ollama")fail("STRUCTURED_PROVIDER_UNSUPPORTED");
    if(temperature!==undefined&&(typeof temperature!=="number"||!Number.isFinite(temperature)||temperature<0||temperature>1))fail("BAD_TEMPERATURE");
    if(thinking!==undefined&&(typeof thinking!=="boolean"||thinking!==false||c.providerId!=="ollama"))fail("BAD_THINKING_POLICY");
    if(contextTokens!==undefined&&(request.connectionId!=="ollama-local"||c.providerId!=="ollama"||![8192,16384,32768].includes(contextTokens)||m.contextWindow&&contextTokens>m.contextWindow))fail("BAD_CONTEXT_BUDGET");
    if(nativeGenerate&&c.providerId!=="ollama")fail("BAD_NATIVE_GENERATION");
    if(schema){
      if(onDelta)fail("STRUCTURED_STREAM_UNSUPPORTED");
      messages=[...messages,{role:"system",content:(correction?"Previous output failed structural validation. ":"")+"Return only valid JSON matching this schema: "+JSON.stringify(schema)}];
      if(messages.length>16)fail("BAD_MESSAGES");
    }
    if (size(JSON.stringify(messages))>LIMITS.requestBytes) fail("REQUEST_TOO_LARGE");
    const maxOutputTokens=request.maxOutputTokens??2048;
    if (!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>LIMITS.outputTokens) fail("BAD_OUTPUT_LIMIT");
    if (signal?.aborted) fail("CANCELLED");
    // Must be supplied by an authorized runtime with an atomic budget reservation.
    if (typeof reserve!=="function") fail("QUOTA_UNAVAILABLE");
    let permit;
    try { permit=await reserve({subject,connectionId:request.connectionId,modelId:m.modelId,maxOutputTokens}); }
    catch { fail("QUOTA_UNAVAILABLE"); }
    if (permit!==true) fail("QUOTA_DENIED");
    if (signal?.aborted) fail("CANCELLED");
    const started=Date.now();
    let outcome="failed",usage=null;
    const controller=new AbortController();
    let timer, onAbort;
    const stop=new Promise((_,reject)=>{
      onAbort=()=>{controller.abort();reject(new GatewayError("CANCELLED"));};
      signal?.addEventListener("abort",onAbort,{once:true});
      if(signal?.aborted) onAbort();
      const localBudget=runtime==="local"&&m.executionLocation==="local"&&["ollama-local","openwebui-local"].includes(request.connectionId);
      timer=setTimeout(()=>{controller.abort();reject(new GatewayError("TIMEOUT"));},localBudget?localTimeoutMs:LIMITS.timeoutMs);
    });
    try {
      const result=await Promise.race([stop, Promise.resolve().then(()=>{
        if(controller.signal.aborted) fail("CANCELLED");
        return c.adapter.generate({modelId:m.modelId,messages:messages.map(({role,content})=>({role,content})),maxOutputTokens,signal:controller.signal,...(contextTokens?{contextTokens}:{}),...(schema?{responseSchema:schema}:{}),...(nativeGenerate?{nativeGenerate:true}:{}),...(thinking===false?{thinking:false}:{}),...(temperature!==undefined?{temperature}:{}),...(typeof onDelta==="function"?{onDelta:delta=>{if(!controller.signal.aborted)onDelta(delta);}}:{})});
      })]);
      if (!plain(result)||typeof result.text!=="string"||!result.text.trim()||size(result.text)>LIMITS.responseBytes) fail("BAD_PROVIDER_RESPONSE");
      const u=result.usage;
      if(u&&Number.isSafeInteger(u.outputTokens)&&u.outputTokens>maxOutputTokens)fail("OUTPUT_BUDGET_EXCEEDED");
      usage=u?{inputTokens:Number.isSafeInteger(u.inputTokens)&&u.inputTokens>=0?u.inputTokens:null,outputTokens:Number.isSafeInteger(u.outputTokens)&&u.outputTokens>=0?u.outputTokens:null,cost:typeof u.cost==="number"&&Number.isFinite(u.cost)&&u.cost>=0?u.cost:null}:null;
      let structured;
      if(schema){
        try{structured=parseStructured(result.text,schema);}
        catch(error){if(usage&&error instanceof GatewayError)error.usage=usage;throw error;}
      }
      outcome="completed";
      return {providerId:c.providerId,connectionId:request.connectionId,modelId:m.modelId,text:result.text,validationStatus:"unverified",...(u?{usage}:{}),...(schema?{structured}:{})};
    } catch (e) {
      outcome=e instanceof GatewayError?e.code:"PROVIDER_FAILED";
      if (e instanceof GatewayError) throw e;
      fail("PROVIDER_FAILED");
    } finally {clearTimeout(timer);signal?.removeEventListener("abort",onAbort);
      if(typeof audit==="function"){try{audit({providerId:c.providerId,connectionId:request.connectionId,modelId:m.modelId,outcome,elapsedMs:Math.max(0,Date.now()-started),reservedOutputTokens:maxOutputTokens,usage});}catch{/* telemetry cannot change the generation outcome */}}
    }
  }
  return Object.freeze({listProviders,listModels,generate});
}

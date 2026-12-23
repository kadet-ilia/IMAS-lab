import {buildExperimentPacket} from "./packet.mjs";
import {planNarrativeContext,validateNarrative} from "./narrative.mjs";
import {GatewayError} from "../core/gateway.mjs";

const retryable=new Set(["REPORT_JSON_INVALID","REPORT_SCHEMA_INVALID","STRUCTURED_RESPONSE_INVALID","EVIDENCE_REFERENCE_INVALID"]);
const object=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});

export async function generateNarrativeReport(gateway,packet,prepared,request,{subject,signal,sourceResult}={}){
 const {facts}=prepared.context;
 const ids=facts.map(f=>f.id);
 const responseSchema=request.connectionId==="ollama-local"?object({
  contextSha256:{type:"string",enum:[prepared.contextSha256]},
  highlights:{type:"array",minItems:1,maxItems:Math.min(24,ids.length),items:object({
   evidenceId:{type:"string",...(ids.length<=64?{enum:ids}:{})},
   interpretation:{type:"string",enum:[...new Set(facts.map(f=>f.allowedInterpretation))]},
  })},
 }):undefined;
 for(let attempt=0;attempt<2;attempt++){
  const messages=attempt===0?prepared.messages:[...prepared.messages,{role:"system",content:
   "Ответ отклонён. Верни один JSON-объект без комментариев. Выбери один или несколько фактов и скопируй точные ID и allowedInterpretation из контекста."}];
  try{
   const generated=await gateway.generate({...request,messages},{
    subject,signal,temperature:0,responseSchema,correction:attempt>0,
    ...(request.connectionId.startsWith("ollama-")?{thinking:false}:{}),
   });
   signal?.throwIfAborted();
   return {generated,report:await validateNarrative(packet,prepared,generated.text,{sourceResult}),attempts:attempt+1};
  }catch(error){
   if(signal?.aborted)throw new GatewayError("CANCELLED");
   if(!retryable.has(error.code))throw error;
   if(attempt===1)throw new GatewayError("REPORT_FORMAT_FAILED");
  }
 }
}
// Separate internal interface: no HTTP endpoint, no unverified prose publication.
export async function analyzeNarrative(gateway,{source,connectionId,modelId,dataClass,externalConsent=false,freeOnly=false,groupIds,maxBytes,maxOutputTokens=2048,subject,signal}){
 const packet=await buildExperimentPacket(source),prepared=await planNarrativeContext(packet,{groupIds,maxBytes});
 const {generated:draft,report}=await generateNarrativeReport(gateway,packet,prepared,{connectionId,modelId,dataClass,externalConsent,freeOnly,maxOutputTokens},{subject,signal,sourceResult:source.result});
 return {packet,report,providerId:draft.providerId,connectionId:draft.connectionId,modelId:draft.modelId,usage:draft.usage??null};
}

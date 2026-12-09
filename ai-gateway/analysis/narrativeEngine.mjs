import {buildExperimentPacket} from "./packet.mjs";
import {planNarrativeContext,validateNarrative} from "./narrative.mjs";
// Separate internal interface: no HTTP endpoint, no unverified prose publication.
export async function analyzeNarrative(gateway,{source,connectionId,modelId,dataClass,externalConsent=false,freeOnly=false,groupIds,maxBytes,maxOutputTokens=2048,subject,signal}){
 const packet=await buildExperimentPacket(source),prepared=await planNarrativeContext(packet,{groupIds,maxBytes});
 const draft=await gateway.generate({connectionId,modelId,dataClass,externalConsent,freeOnly,maxOutputTokens,messages:prepared.messages},{subject,signal,temperature:0});
 const report=await validateNarrative(packet,prepared,draft.text);
 return {packet,report,providerId:draft.providerId,connectionId:draft.connectionId,modelId:draft.modelId,usage:draft.usage??null};
}

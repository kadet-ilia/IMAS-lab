import {buildExperimentPacket} from "./packet.mjs";
import {buildAnalysisContext} from "./context.mjs";
import {validateScientificReport} from "../validation/scientific.mjs";
// Trusted internal invocation only; HTTP generation remains disabled.
export async function analyzeExperiment(gateway,{source,connectionId,modelId,dataClass,externalConsent=false,freeOnly=false,scenarios,maxBytes,maxOutputTokens=2048,subject,signal}){
 const packet=await buildExperimentPacket(source);
 const context=await buildAnalysisContext(packet,{scenarios,maxBytes});
 const draft=await gateway.generate({connectionId,modelId,dataClass,externalConsent,freeOnly,maxOutputTokens,messages:context.messages},{subject,signal,temperature:0});
 const report=await validateScientificReport(packet,context,draft.text);
 return {packet,report,providerId:draft.providerId,connectionId:draft.connectionId,modelId:draft.modelId,usage:draft.usage??null};
}

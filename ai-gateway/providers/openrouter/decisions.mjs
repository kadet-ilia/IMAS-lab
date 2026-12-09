import {GatewayError,LIMITS} from "../../core/gateway.mjs";
import {usageOf} from "../../core/streams.mjs";
export const DECIDER_ID="perplexity/pplx-decider-v1.3:free";
const fail=code=>{throw new GatewayError(code);};
const probability=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1;
// Text-only, one fixed-key binary question. No images, arbitrary URLs or tool actions.
// Network activation intentionally deferred: alpha API zero-price cap not verified.
export function buildDecisionRequest({state,question}){
 if(typeof state!=="string"||!state.trim()||typeof question!=="string"||!question.trim()||question.length>1024||
  new TextEncoder().encode(state).length>LIMITS.requestBytes)fail("BAD_DECISION_REQUEST");
 return {model:DECIDER_ID,state,questions:{assessment:{type:"noul",question}}};
}
export function normalizeDecisionResponse(r){
 if(r?.model!==DECIDER_ID&&r?.model!==DECIDER_ID.slice(0,-5))fail("BAD_PROVIDER_RESPONSE");
 if(r?.error||!r.answers||Object.keys(r.answers).length!==1)fail("BAD_PROVIDER_RESPONSE");
 const a=r.answers.assessment;
 if(a?.type==="refusal")fail("DECISION_REFUSED");
 if(a?.type!=="noul"||!probability(a.noul)||a.confidence!==undefined&&!probability(a.confidence))fail("BAD_PROVIDER_RESPONSE");
 const usage=usageOf(r.usage?.input_tokens,r.usage?.output_tokens,r.usage?.cost);
 if(usage.cost!==0)fail("PRICE_NOT_VERIFIED");
 return {modelId:DECIDER_ID,probability:a.noul,confidence:a.confidence??null,usage,validationStatus:"unverified"};
}
export function createDecisionsAdapter({request,verifiedZeroPriceContract=false}={}){
 return Object.freeze({async decide(input){
  if(verifiedZeroPriceContract!==true||typeof request!=="function")fail("DECISIONS_NOT_ACCEPTED");
  return normalizeDecisionResponse(await request(buildDecisionRequest(input)));
 }});
}

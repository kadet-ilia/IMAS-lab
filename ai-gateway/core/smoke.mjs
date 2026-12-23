import {GatewayError} from "./gateway.mjs";
export const SMOKE_PROMPT="What is 2 + 2? Return only one digit.";
export function validateSmokeModel(id){
 if(id==="MODEL_ID")throw new GatewayError("MODEL_ID_PLACEHOLDER");
 if(typeof id!=="string"||! /^[A-Za-z0-9._:/-]{1,200}$/.test(id))throw new GatewayError("INVALID_MODEL_ID");
}
export function smokeVerdict(text){
 // Separate transport, exact format and arithmetic; no searching digits in free prose.
 const formatCorrect=typeof text==="string"&&/^[0-9]$/.test(text.trim());
 return {transportCompleted:true,formatCorrect,arithmeticCorrect:formatCorrect?text.trim()==="4":null};
}

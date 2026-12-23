import {GatewayError} from "./gateway.mjs";
const fail=code=>{throw new GatewayError(code);};
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
// Deliberately limited JSON Schema subset: no references, regex, combinators or remote resolution.
export function checkedSchema(schema){
 let nodes=0;
 function walk(s,depth){
  if(!obj(s)||depth>8||++nodes>128)fail("BAD_RESPONSE_SCHEMA");
  const kind=s.type;
  if(!["object","array","string","number","integer","boolean"].includes(kind))fail("BAD_RESPONSE_SCHEMA");
  const allowed=kind==="object"?["type","properties","required","additionalProperties"]:kind==="array"?["type","items","minItems","maxItems"]:kind==="string"?["type","enum"]:["type"];
  if(Object.keys(s).some(k=>!allowed.includes(k)))fail("BAD_RESPONSE_SCHEMA");
  if(kind==="object"){
   if(!obj(s.properties)||s.additionalProperties!==false||!Array.isArray(s.required))fail("BAD_RESPONSE_SCHEMA");
   const keys=Object.keys(s.properties);
   if(keys.length>32||keys.some(k=>! /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)||["__proto__","constructor","prototype"].includes(k))||
    new Set(s.required).size!==keys.length||keys.some(k=>!s.required.includes(k))||s.required.length!==keys.length)fail("BAD_RESPONSE_SCHEMA");
   return {type:kind,properties:Object.fromEntries(keys.map(k=>[k,walk(s.properties[k],depth+1)])),required:keys,additionalProperties:false};
  }
  if(kind==="array"){
   const min=s.minItems??0,max=s.maxItems??2048;
   if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<0||max<min||max>2048||
      s.minItems===null||s.maxItems===null)fail("BAD_RESPONSE_SCHEMA");
   return {type:kind,items:walk(s.items,depth+1),...(s.minItems===undefined?{}:{minItems:min}),
    ...(s.maxItems===undefined?{}:{maxItems:max})};
  }
  if(kind==="string"&&Object.hasOwn(s,"enum")){
   if(!Array.isArray(s.enum)||!s.enum.length||s.enum.length>64||
      s.enum.some(value=>typeof value!=="string"||!value.length||value.length>128)||new Set(s.enum).size!==s.enum.length)fail("BAD_RESPONSE_SCHEMA");
   return {type:kind,enum:[...s.enum]};
  }
  return {type:kind};
 }
 const result=walk(schema,0);
 if(result.type!=="object"||JSON.stringify(result).length>12000)fail("BAD_RESPONSE_SCHEMA");
 return result;
}
export function parseStructured(text,schema){
 let result;
 try{result=JSON.parse(text);}catch{fail("STRUCTURED_RESPONSE_INVALID");}
 function matches(value,s){
  if(s.type==="object")return obj(value)&&Object.keys(value).length===s.required.length&&s.required.every(k=>Object.hasOwn(value,k)&&matches(value[k],s.properties[k]));
  if(s.type==="array")return Array.isArray(value)&&value.length>=(s.minItems??0)&&value.length<=(s.maxItems??2048)&&value.every(v=>matches(v,s.items));
  if(s.type==="integer")return Number.isSafeInteger(value);
  if(s.type==="number")return typeof value==="number"&&Number.isFinite(value);
  return typeof value===s.type&&(!s.enum||s.enum.includes(value));
 }
 if(!matches(result,schema))fail("STRUCTURED_RESPONSE_INVALID");
 return result;
}
// At most one explicit correction; each attempt uses the ordinary gateway quota and policy.
// No raw malformed response is returned to the model.
export async function generateStructured(gateway,request,{subject,signal,schema,correctOnce=false}={}){
 const valid=checkedSchema(schema);
 for(let i=0;i<=(correctOnce?1:0);i++){
  try{return await gateway.generate(request,{subject,signal,responseSchema:valid,correction:i===1});}
  catch(e){if(e.code!=="STRUCTURED_RESPONSE_INVALID"||i!==0||!correctOnce)throw e;}
 }
}

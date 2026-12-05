// Additive envelope for the six future panels; does not replace native schemas.
import {METHOD_CATALOG} from "./methodCatalog.js";
import {METRIC_CATALOG,METRIC_ALIASES} from "./metricCatalog.js";
export const RESULT_SCHEMA="imas-e2-result-v1";
export const RESEARCH_AREAS=Object.freeze(["A1","A2","A3","A4","A5","A6"]);
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const nonempty=x=>typeof x==="string"&&x.trim().length>0;
const finite=Number.isFinite;
function jsonCopy(value,path="root",ancestors=new Set()){
 if(value===null||typeof value==="string"||typeof value==="boolean"||finite(value))return value;
 if(!Array.isArray(value)&&!plain(value))throw Error("Non-JSON value: "+path);
 if(ancestors.has(value))throw Error("Cyclic value: "+path);
 ancestors.add(value);
 const out=Array.isArray(value)?Array.from(value,(v,i)=>jsonCopy(v,path+"."+i,ancestors)):Object.fromEntries(Object.entries(value).map(([k,v])=>[k,jsonCopy(v,path+"."+k,ancestors)]));
 ancestors.delete(value);return out;
}
export function metricEvidence(input){
 if(!plain(input))throw Error("Invalid metric evidence");
 const id=Object.hasOwn(METRIC_ALIASES,input.id)?METRIC_ALIASES[input.id]:input.id;
 const descriptor=Object.hasOwn(METRIC_CATALOG,id)?METRIC_CATALOG[id]:null;
 if(!descriptor&&!nonempty(id))throw Error("Missing metric id");
 const {kind,value=null,lower=null,upper=null,alpha=null,scope,assumptions=[]}=input;
 if(!["exact","estimate","confidence_interval","analytical_bound","empirical_extreme","undefined","not_applicable"].includes(kind)||!nonempty(scope)||!Array.isArray(assumptions)||assumptions.some(x=>!nonempty(x)))throw Error("Invalid evidence type or scope");
 if(!descriptor&&(!nonempty(input.unit)||!nonempty(input.denominator)))throw Error("Native metrics require explicit unit and denominator");
 const unavailable=kind==="undefined"||kind==="not_applicable";
 if(unavailable?(value!==null||lower!==null||upper!==null||alpha!==null):([value,lower,upper].some(v=>v!==null&&!finite(v))||[value,lower,upper].every(v=>v===null)))throw Error("Invalid metric values");
 if(lower!==null&&upper!==null&&lower>upper)throw Error("Reversed bounds");
 if(kind==="confidence_interval"){
  if(!(finite(alpha)&&alpha>0&&alpha<1&&lower!==null&&upper!==null))throw Error("CI requires limits and alpha");
 }else if(alpha!==null)throw Error("Alpha belongs to statistical interval evidence");
 if(kind==="analytical_bound"&&(lower===null&&upper===null||!assumptions.length))throw Error("Analytical bound requires assumptions and bound");
 if(["exact","estimate","empirical_extreme"].includes(kind)&&(value===null||lower!==null||upper!==null))throw Error("Point evidence requires a point value only");
 return jsonCopy({id,unit:descriptor?.unit??input.unit,denominator:descriptor?.denominator??input.denominator,kind,value,lower,upper,alpha,scope,assumptions});
}
export function createResearchResult(input){
 if(!plain(input))throw Error("Invalid result");
 const {area,experimentId,nativeSchema,modelVersion,configuration,methods,seeds,provenance,completeness,metrics=[],native}=input;
 if(!RESEARCH_AREAS.includes(area)||![experimentId,nativeSchema,modelVersion].every(nonempty)||!plain(configuration)||!plain(seeds)||!plain(provenance)||!nonempty(provenance.commit)||!plain(completeness)||!Array.isArray(methods)||new Set(methods).size!==methods.length||methods.some(id=>!METHOD_CATALOG.some(m=>m.id===id)))throw Error("Missing experiment identity or provenance");
 const {planned,completed}=completeness;
 if(!Number.isSafeInteger(planned)||!Number.isSafeInteger(completed)||planned<1||completed<0||completed>planned)throw Error("Invalid completeness");
 if(!Array.isArray(metrics)||!plain(native))throw Error("Invalid native result or metrics");
 return jsonCopy({schemaVersion:RESULT_SCHEMA,area,experimentId,nativeSchema,modelVersion,configuration,methods,seeds,provenance,completeness:{planned,completed,status:completed===planned?"complete":"partial"},metrics:metrics.map(metricEvidence),native,scientificAcceptance:false,operationalApproval:false});
}

import {GatewayError} from "../core/gateway.mjs";
import {canonicalSourceJSON} from "./canonical.mjs";
import {runStability,STABILITY_VERSION} from "../../gui/src/automaticDecisions/lyapunov.js";
import {P2_VERSION,delayCertificate,switchingStudy} from "../../gui/src/automaticDecisions/stabilityP2.js";

export function compactE2Stability(result){
 if(result?.version!==STABILITY_VERSION)return result;
 const {version,scope,mode,gain,steps,tolerance,target,initial,pulse,certificate,summary}=result;
 return {version,scope,mode,gain,steps,tolerance,target,initial,pulse,certificate,summary,
  ...(result.p2?{p2:{version:result.p2.version,config:result.p2.config,delay:result.p2.delay.certificate,
   switching:result.p2.switching.periodMultiplier}}:{})};
}

export function e2StabilityFacts(result,section){
 let recomputed;
 try{recomputed=runStability(result);}catch{throw new GatewayError("SOURCE_AUDIT_FAILED");}
 for(const key of ["summary","certificate"]){
  if(canonicalSourceJSON(result[key])!==canonicalSourceJSON(recomputed[key]))throw new GatewayError("SOURCE_AUDIT_FAILED");
 }
 const levels={
  stabilityTrajectory:["Траектория состояния",["summary","tolerance"]],
  stabilityCertificate:["Проверка условий и область применимости",["certificate"]],
 };
 if(section&&(!Object.hasOwn(levels,section.id)||Object.keys(section).length!==1))throw new GatewayError("BAD_ANALYSIS_SECTION");
 const facts=[];
 const add=(group,metric,value,unit,path)=>facts.push({metric,value,unit,scope:{group},sources:[path],
  denominator:"declared deterministic reference model",kind:value===null?"undefined":"exact",
  lower:null,upper:null,alpha:null,assumptions:[]});
 if(!section||levels[section.id][1].includes("certificate")){
  const certificate=recomputed.certificate;
  for(const key of ["rho","margin","Q","classification"]){
   add("certificate",key,certificate[key],key==="classification"?"enum":"native","/certificate/"+key);
  }
 }
 if(!section||levels[section.id][1].includes("summary")){
  for(const key of ["maxNorm","finalNorm","settlingSteps","maxIdentityResidual"]){
   add("trajectory",key,recomputed.summary[key],key==="settlingSteps"?"ticks":"native","/summary/"+key);
  }
  add("trajectory","tolerance",recomputed.tolerance,"native","/tolerance");
 }
 if(result.p2&&!section){
  const {p2}=result;
  const providedDelay=p2.delay.certificate??p2.delay;
  const delay=delayCertificate(p2.config.gain,p2.config.delay);
  const periodic=switchingStudy(p2.config);
  if(p2.version!==P2_VERSION||canonicalSourceJSON(delay)!==canonicalSourceJSON(providedDelay)||
     periodic.periodMultiplier!==(p2.switching.periodMultiplier??p2.switching))throw new GatewayError("SOURCE_AUDIT_FAILED");
  add("delay","delay_status",delay.status,"enum","/p2/delay");
  add("switching","period_multiplier",periodic.periodMultiplier,"native","/p2/switching");
 }
 return {facts,sectionTitle:section?levels[section.id][0]:null};
}

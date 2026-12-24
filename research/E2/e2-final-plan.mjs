// Frozen original E2.50 allocation. No test-result-driven selection.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {BASE,seedFor,spaceSize} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {PRIOR_DEFAULTS,priorShiftStudy} from "../../gui/src/automaticDecisions/priorShift.js";
import {HIER_DEFAULTS,hierarchicalStudy} from "../../gui/src/automaticDecisions/hierarchicalDependence.js";
import {MNAR_DEFAULTS,mnarTransportStudy} from "../../gui/src/automaticDecisions/mnarTransport.js";
import {SOURCE_DEFAULTS,robustSourceStudy} from "../../gui/src/automaticDecisions/robustSources.js";
import {EVENT_DEFAULTS,eventCertificateStudy} from "../../gui/src/automaticDecisions/eventCertificates.js";
import {JI_DEFAULTS} from "../../gui/src/automaticDecisions/jointInteraction.js";
import {ADMISSION_DEFAULTS} from "../../gui/src/automaticDecisions/sequentialAdmission.js";
import {campaignConfig as structureConfig} from "./e2-safe-structure-campaign.mjs";
import {config as voiConfig} from "./e2-robust-voi-campaign.mjs";
import {config as longConfig} from "./e2-long-pomdp-campaign.mjs";
import {config as queueConfig} from "./e2-robust-joint-campaign.mjs";
import {config as rareConfig} from "./e2-multi-rare-campaign.mjs";
import {run as runCommon} from "./e2-final-campaign.mjs";
const planBytes=fs.readFileSync(new URL("../../research/E2/results/E2_50_CONFIRMATION_PLAN.json",import.meta.url));
export const PLAN=JSON.parse(planBytes),ROOT=PLAN.root;
const sha=v=>createHash("sha256").update(v).digest("hex"),planHash=sha(planBytes),clip=v=>Math.max(0,Math.min(1,v));
const ensure=(v,m)=>{if(!v)throw Error(m);};
const specialist={prior:priorShiftStudy,dependence:hierarchicalStudy,mnar:mnarTransportStudy,contamination:robustSourceStudy,bounds:eventCertificateStudy};
const direction=block=>{const d=PLAN.directions.find(v=>v.block===block);ensure(d,"Unknown direction");return d;};
export function seedAt(block,i,j=null){
 const k=PLAN.directions.findIndex(v=>v.block===block),d=direction(block);
 ensure(Number.isInteger(i)&&i>=0&&i<d.configurations,"Invalid configuration");
 if(j===null)return seedFor(ROOT,1500000000+k*2048+i);
 ensure(Number.isInteger(j)&&j>=0&&j<d.units,"Invalid unit");
 return seedFor(ROOT,k*80000000+4096*(i*d.units+j));
}
export function baseConfig(block,i){
 const seed=seedAt(block,i),r=random(seed),groups=i%2?[2,3]:[2,2],strict=i%4<2;
 const b={...BASE,...SAFE_DEFAULTS,seed,reps:1,groups,u:[groups.map(()=>.015+.25*r()),groups.map(()=>.72+.265*r())],rho:groups.map(()=>.005+.55*r()),prior:.04+.90*r(),drop:.02+.45*r(),m:[500,2000,8000,20000][(i>>2)%4],b:4+3*r(),f:1.5+r(),d:.1,c:1.25,alpha:.05,safeRiskCap:1.25,safeValidationN:[500,2000,5000,10000][(i>>4)%4],safeLevels:4,safeFN:strict?.01:.10,safeFP:strict?.05:.20,safeCoverage:strict?.85:.30};
 const a=8192+i,s=i%4;
 if(block==="safe")return {...b,safeAction0:i%16!==14,safeAction1:i%16!==15};
 if(block==="prior"){
  const drift=s===1||s===2?.02+.18*r():0,lag=s===3?.05+.25*r():0;
  return {...b,...PRIOR_DEFAULTS,prior:b.prior,priorTarget:10**(-3+2.7*r()),priorSourceN:2000,priorTargetN:10000,priorAuditN:i%8===0?0:2000,priorDrift:drift,priorDriftBound:s===1?drift:0,priorAuditLag:lag,priorLagBound:s===3?lag:0};
 }
 if(block==="dependence"){
  const residual=s===0?0:.005+.045*r(),shift=s>=2?.02+.10*r():0;
  return {...b,...HIER_DEFAULTS,hierWeight0:.05+.4*r(),hierWeight1:.55+.4*r(),hierSeparation:.1+.45*r(),hierResidual:residual,hierResidualBound:s===3?0:residual,hierShift:shift,hierShiftBound:s===3?0:shift};
 }
 if(block==="mnar"){
  const bias=.1+.4*r(),drop=.25+.3*r(),sp=clip(1-drop-bias/2),sn=clip(1-drop+bias/2),p=clip(sp-(s===1?.01+.06*r():0)),n=clip(sn+(s===1?.01+.04*r():0)),rad=s===2?.3:.04+.08*r(),delta=s===3?0:1-(1-Math.max(Math.abs(p-sp),Math.abs(n-sn)))**Math.max(...groups);
  return {...b,...MNAR_DEFAULTS,drop,mnarSourceBias:bias,mnarTargetPositive:p,mnarTargetNegative:n,mnarPositiveLow:clip(p-rad),mnarPositiveHigh:clip(p+rad),mnarNegativeLow:clip(n-rad),mnarNegativeHigh:clip(n+rad),mnarTransfer:delta,mnarAuditN:s===2?0:500+Math.floor(1500*r()),mnarDependence:s===3?.15+.55*r():0};
 }
 if(block==="contamination"||block==="bounds"){
  const v={...b,...SOURCE_DEFAULTS,sourceCount:s<2?3:5,sourceBadBudget:s===0?0:s===2?2:1,sourceBadActual:s===0?0:s===1?1:s===2?2:3,sourceLabelBound:.005+.035*r(),sourceHuberBound:.005+.025*r(),sourceSeverity:.5+.5*r()};
  return block==="bounds"?{...v,...EVENT_DEFAULTS,eventFNWeight:[.1,.25,.35,.6][(i>>2)%4]}:v;
 }
 if(block==="interaction"){
  const v={...b,...JI_DEFAULTS,jiDepth:5};
  if(i%2)v.jiCorners=Array.from({length:4},()=>Array.from({length:2},()=>Array.from({length:spaceSize(v)},()=>1+Math.floor(r()*100))));
  return v;
 }
 if(block==="admission")return {...b,...ADMISSION_DEFAULTS,steps:1200+(i%4)*400,delay:[0,5,20,50][i%4],updateEvery:100,changeAt:.25,admissionTrain:150,admissionValidation:300,admissionPartialN:100,admissionPartialTTL:500,admissionResponse:"staged",admissionFullFamily:"strict_grid",admissionDependence:"observed",admissionStress:["driftAll","cross","mnar"][i%3],admissionSecond:i%4===0,admissionAttempts:2,alarmAlpha:.05,safeCoverage:b.safeCoverage};
 if(block==="structure")return {...structureConfig(a),seed,reps:1,groups:[1,1],u:b.u,rho:b.rho,structMax:2,structSearch:"exact",steps:1200+(i%4)*200,structBlock:100,structEvidenceMax:160,structCheck:40,structPaybackHorizon:250,structEconomyStableHorizon:250,structPeriod:100,delay:[0,5,20,40][i%4],structSafeMaxCandidates:4};
 if(block==="voi")return {...voiConfig(a),seed,reps:1,steps:100,m:b.m};
 if(block==="long"){const c=longConfig(8192+4*i+i%2);return {...c,seed,reps:1,pomdpHorizon:[3,8,16,30][i%4],pomdpAgents:c.pomdpAgents.slice(0,1+(i%2)),longGrid:8,longExact:false,pomdpResourceQueries:1+(i%3)};}
 if(block==="queue")return {...queueConfig(a),seed,reps:1,jqExact:true,jqMaxNodes:10000};
 if(block==="rare")return {...rareConfig(a),seed,reps:1,groups,u:b.u,rho:b.rho,m:b.m,mcN:1000,mrPilot:200,mrGrid:2,mrAudit:false};
 throw Error("Unknown direction");
}
export function unitConfig(block,i,j,base=baseConfig(block,i)){
 const c={...base,seed:seedAt(block,i,j)};
 if(block==="interaction")return {...c,prior:base.prior*.7+.3*(j+1)/11};
 if(block==="long")return {...c,longNodes:100+250*(j%5),longShift:j<5?0:Math.max(.02,base.longShift)};
 if(block==="queue")return {...c,jqStaffCost:.025+.05*(j%15),riskLimit:j<15?1:1.8};
 return c;
}
export function execute(out,block,first,last,units=direction(block).units){
 const d=direction(block);
 ensure(Number.isInteger(first)&&Number.isInteger(last)&&first>=0&&first<last&&last<=d.configurations&&Number.isInteger(units)&&units>=1&&units<=d.units,"Invalid shard");
 fs.mkdirSync(out,{recursive:true});
 const file=path.join(out,"units.jsonl"),fd=fs.openSync(file,"wx"),seeds=new Set(),baseHashes=new Set();
 const digest=createHash("sha256");
 try{
  for(let i=first;i<last;i++){
   const base=baseConfig(block,i),baseJSON=JSON.stringify(base),baseHash=sha(baseJSON);
   ensure(!baseHashes.has(baseHash),"Duplicate base");baseHashes.add(baseHash);
   for(let j=0;j<units;j++){
    const config=unitConfig(block,i,j,base),result=specialist[block]?specialist[block](config,0):runCommon(block,config,i,j);
    ensure(!seeds.has(config.seed)&&Array.isArray(result.summary)&&result.summary.length,"Missing metrics or duplicate seed");seeds.add(config.seed);
    const line=JSON.stringify({block,i,j,baseJSON,baseHash,config,result})+"\n";fs.writeSync(fd,line);digest.update(line);
   }
   if((i-first)%8===0)console.log("E2.50 ORIGINAL "+block+" "+i);
  }
  fs.fsyncSync(fd);
 }finally{fs.closeSync(fd);}
 const m={schema:"imas-e250-original-shard-v1",root:ROOT,planHash,block,first,last,units,unitType:d.unitType,baseConfigurations:last-first,calculationUnits:(last-first)*units,sha256:digest.digest("hex")};
 fs.writeFileSync(path.join(out,"manifest.json"),JSON.stringify(m,null,2),{flag:"wx"});console.log(JSON.stringify(m));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [out,block,first,last,units]=process.argv.slice(2);
 execute(out,block,Number(first),Number(last),units===undefined?direction(block).units:Number(units));
}

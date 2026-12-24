// Readiness only. No automated authentication of signatures or field claims.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import {parseDataImport,EXTERNAL_SCHEMA} from "../../gui/src/automaticDecisions/externalValidation.js";
import {runExternal} from "../../research/E2/e2-external.mjs";
const hash=b=>createHash("sha256").update(b).digest("hex");
const req=["dataset","protocol","collectionRecord","labelAudit","operatorOutcomes","lossJustification","assumptionAudit","independentReview"];
export function readiness(root,manifest){
 const issues=[],details={};
 const reject=(s)=>issues.push(s);
 const read=(k)=>{
  try{
   const a=manifest?.evidence?.[k];
   if(!a||typeof a.path!=="string"||!a.path||!(/^[a-f0-9]{64}$/).test(a.sha256))throw Error("path and SHA-256 required");
   const p=fs.realpathSync(path.resolve(root,a.path)),base=fs.realpathSync(root);
   if(!p.startsWith(base+path.sep)||!fs.statSync(p).isFile()||fs.statSync(p).size>200*1024*1024)throw Error("invalid file");
   const b=fs.readFileSync(p);if(hash(b)!==a.sha256)throw Error("SHA-256 mismatch");
   details[k]={sha256:a.sha256,bytes:b.length};return b;
  }catch(e){reject(k+": "+e.message);return null;}
 };
 if(manifest?.schema!=="imas-e2-field-evidence-v1")reject("manifest: required schema imas-e2-field-evidence-v1");
 if(manifest?.nativeAgentObservations!==true||manifest?.actualLabelAvailabilityKnown!==true||manifest?.independentCollection!==true)reject("native measurements, actual label times and independent collection declarations required");
 const data=Object.fromEntries(req.map(k=>[k,read(k)]));
 let result=null;
 if(data.dataset&&data.protocol){
  try{
   const f=parseDataImport(data.dataset.toString("utf8"));
   if(f.schema!==EXTERNAL_SCHEMA||f.provenance.kind!=="operational"||!f.provenance.independentSource)throw Error("only declared independent operational observations; public derived benchmark and synthetic examples excluded");
   const train=f.rows.filter(r=>r.split==="train"),test=f.rows.slice(train.length);
   const classCounts=[0,1].map(x=>test.filter(r=>r.x===x).length);
   details.dataset={...details.dataset,trainN:train.length,testN:test.length,classCounts,unknownLabels:test.filter(r=>r.x===null).length,independentTestIncidents:new Set(test.map(r=>r.incident)).size};
   if(classCounts.some(n=>n<2)||details.dataset.independentTestIncidents<2)throw Error("at least two labelled observations per class and two disjoint test incidents required for readiness; not a power criterion");
   result=runExternal(JSON.parse(data.protocol.toString("utf8")),data.dataset.toString("utf8"));
   if(result.scientificAcceptance!==false||result.externalAuthentication!==false)throw Error("invalid field status");
  }catch(e){reject("external-validation: "+e.message);}
 }
 for(const k of req.slice(2))if(data[k]&&data[k].length<32)reject(k+": insufficient document content");
 return {schema:"imas-e2-field-readiness-v1",status:issues.length?"blocked":"documents_present_pending_human_review",issues,details,scientificAcceptance:false,externalAuthentication:false,operationalApproval:false,primary:result?.primary?.summary??null,limitations:"Integrity and format checks do not authenticate collection, actual timestamps, labels, cost justification, operator outcomes or expert independence."};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const [manifestPath,output,strict]=process.argv.slice(2);
 if(!manifestPath||!output)throw Error("Usage: e2-field-readiness.mjs manifest.json report.json [--strict]");
 let m=null;try{m=JSON.parse(fs.readFileSync(manifestPath,"utf8"));}catch{}
 const r=readiness(path.dirname(path.resolve(manifestPath)),m);
 fs.writeFileSync(output,JSON.stringify(r,null,2)+"\n",{flag:"wx"});
 console.log(JSON.stringify({status:r.status,issues:r.issues,scientificAcceptance:false}));
 if(strict==="--strict"&&r.issues.length)process.exitCode=2;
}

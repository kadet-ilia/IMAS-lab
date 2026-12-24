// Frozen external validation: two distinct operations, no test tuning.
import fs from "node:fs";

import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import {parseDataImport,evaluateExternal,EXTERNAL_SCHEMA} from "../../gui/src/automaticDecisions/externalValidation.js";
import {FAMILIES} from "../../gui/src/automaticDecisions/extendedModel.js";
import path from "node:path";
import {EXTRA_DEFAULTS,STUDY_VERSION} from "../../gui/src/automaticDecisions/extendedStudies.js";
const hash=s=>createHash("sha256").update(s).digest("hex"),json=JSON.stringify,read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const kernel=fileURLToPath(new URL("../../gui/src/automaticDecisions/",import.meta.url));
export function sourceDigest(){const h=createHash("sha256");for(const n of fs.readdirSync(kernel).filter(n=>/\.(js|mjs)$/.test(n)).sort())h.update(n+"\0").update(fs.readFileSync(path.join(kernel,n))).update("\0");return h.update(fs.readFileSync(fileURLToPath(import.meta.url))).digest("hex");}
function exclusive(p,v){fs.writeFileSync(p,json(v)+"\n",{flag:"wx",encoding:"utf8"});}
const keys=["alpha","b","f","d","c","family"];
export function freezeExternal(raw){
 if(!raw||typeof raw.protocolId!=="string"||!raw.protocolId.trim()||typeof raw.datasetId!=="string"||!raw.datasetId.trim()||typeof raw.purpose!=="string"||!raw.purpose.trim())throw Error("protocolId, datasetId and purpose required");
 if(!Array.isArray(raw.configs)||raw.configs.length<1||raw.configs.length>200)throw Error("1–200 predeclared configurations");
 const configs=raw.configs.map(v=>{
  if(!v||Object.keys(v).some(k=>!keys.includes(k)))throw Error("Only declared decision parameters can vary");
  const c=Object.fromEntries(keys.map(k=>[k,v[k]??EXTRA_DEFAULTS[k]]));
  if(![c.alpha,c.b,c.f,c.d,c.c].every(Number.isFinite)||!(c.alpha>=1e-8&&c.alpha<=1-1e-8&&c.b>=1e-8&&c.b<=1000&&c.f>=1e-8&&c.f<=1000&&c.d>=0&&c.d<Math.min(c.b,c.f)&&c.c>=0&&c.c<=1000)||!FAMILIES.includes(c.family))throw Error("Invalid decision parameters");
  return c;
 });
 if(new Set(configs.map(json)).size!==configs.length)throw Error("Duplicate configuration");
 const manifest={schema:"imas-e2-external-protocol-v1",version:STUDY_VERSION,source:sourceDigest(),protocolId:raw.protocolId,datasetId:raw.datasetId,purpose:raw.purpose,configs,primaryIndex:0,metric:"paired finite-cohort loss bounds vs full escalation",created:new Date().toISOString()};
 return {manifest,sha256:hash(json(manifest))};
}
export function runExternal(protocol,raw){
 const m=protocol?.manifest;
 if(!m||m.schema!=="imas-e2-external-protocol-v1"||m.version!==STUDY_VERSION||m.source!==sourceDigest()||hash(json(m))!==protocol.sha256)throw Error("Protocol/kernel mismatch");
 const f=parseDataImport(raw);
 if(f.schema!==EXTERNAL_SCHEMA)throw Error("Expected external-v1");
 if(f.rows.length*m.configs.length*f.agentIds.flat().length>4e7)throw Error("External evaluation budget: 40 million row-agent-configuration products");
 const dataHash=hash(json(f)),rows=[];let primary=null;
 for(const [i,config] of m.configs.entries()){
  const r=evaluateExternal(f,{...EXTRA_DEFAULTS,...config,discoverGroups:false,iidTest:false,calibrationMode:"complete"});if(i===0)primary=r;
  const {incidents,agentResults,classDelivery,reliability,...rest}=r.externalDiagnostics;
  rows.push({i,config,split:r.split,summary:r.summary,contrasts:r.contrasts,diagnostics:{...rest,forecasts:rest.forecasts.map(({reliability,...v})=>v)}});
 }
 return {schema:"imas-e2-external-report-v1",protocol,rawSha256:hash(raw),dataHash,kind:f.provenance.kind,source:f.source,declaredIndependentSource:f.provenance.independentSource,scientificAcceptance:false,externalAuthentication:false,primaryIndex:0,rows,primary,warning:"Фиксация протокола и хешей не удостоверяет независимость источника, время регистрации, достоверность меток или отсутствие предыдущего доступа к тесту. Все дополнительные конфигурации — описательная чувствительность, не отбор по тесту."};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{
  const [cmd,a,b,c]=process.argv.slice(2);
  if(cmd==="freeze"&&a&&b&&!c)exclusive(b,freezeExternal(read(a)));
  else if(cmd==="run"&&a&&b&&c){const result=runExternal(read(a),fs.readFileSync(b,"utf8"));exclusive(c,result);console.log(json({kind:result.kind,configurations:result.rows.length,trainN:result.primary.split.trainN,testN:result.primary.split.testN,incidents:result.primary.externalDiagnostics.testIncidents,dataHash:result.dataHash}));}
  else throw Error("Usage: e2-external.mjs freeze plan.json protocol.json | run protocol.json dataset.jsonl report.json");
 }catch(e){console.error(e.message);process.exitCode=1;}
}

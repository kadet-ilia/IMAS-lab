// Offline check of a local native JSON export. No provider, token or network access.
import {readFile,stat} from "node:fs/promises";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
const args=process.argv.slice(2);
if(args.length!==4||!/^E[1-6]$/.test(args[0])){
 console.error("Usage: node gui/server/aiEvidenceCheck.mjs EXPERIMENT JSON_FILE RUN_ID SOURCE_COMMIT");
 process.exitCode=2;
}else{
 try{
  const [experiment,path,runId,sourceCommit]=args;
  const info=await stat(path);if(!info.isFile()||info.size>32*1024*1024)throw Error("INVALID_SOURCE_FILE");
  const result=JSON.parse((await readFile(path,"utf8")).replace(/^\uFEFF/,""));
  const packet=await buildExperimentPacket({experiment,runId,sourceCommit,result});
  console.log(JSON.stringify({experiment,runId,mode:packet.mode,modelVersion:packet.modelVersion,sourceAudit:packet.sourceAudit,
   sourceSha256:packet.sourceSha256,packetSha256:packet.packetSha256,factCount:packet.facts.length,
   scenarios:[...new Set(packet.facts.map(f=>f.scope.scenario).filter(s=>s!==null))],
   scientificAcceptance:false},null,2));
 }catch(e){console.error("Evidence check failed:",typeof e.code==="string"&&/^[A-Z_]+$/.test(e.code)?e.code:"INVALID_SOURCE_FILE_OR_RESULT");process.exitCode=1;}
}

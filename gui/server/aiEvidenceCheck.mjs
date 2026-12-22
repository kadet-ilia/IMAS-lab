// Offline check of a local native JSON export. No provider, token or network access.
import {SOURCE_MAX_BYTES} from "../../ai-gateway/analysis/sourceLimits.mjs";
import {readFile,stat} from "node:fs/promises";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
import {evidenceGroups} from "../../ai-gateway/analysis/narrative.mjs";
const args=process.argv.slice(2);
const showGroups=args.at(-1)==="--groups";
if(showGroups)args.pop();
if(![3,4].includes(args.length)||!/^E[1-7]$/.test(args[0])||args.length===4&&!/^[a-f0-9]{40}$/i.test(args[3])){
 console.error("Usage: node gui/server/aiEvidenceCheck.mjs EXPERIMENT JSON_FILE RUN_ID [SOURCE_COMMIT] [--groups]");
 process.exitCode=2;
}else{
 try{
  const [experiment,path,runId,sourceCommit]=args;
  const info=await stat(path);if(!info.isFile()||info.size>SOURCE_MAX_BYTES)throw Error("INVALID_SOURCE_FILE");
  const result=JSON.parse((await readFile(path,"utf8")).replace(/^\uFEFF/,""));
  const packet=await buildExperimentPacket({experiment,runId,sourceCommit,result});
  console.log(JSON.stringify({experiment,runId,mode:packet.mode,modelVersion:packet.modelVersion,sourceAudit:packet.sourceAudit,
   sourceSha256:packet.sourceSha256,packetSha256:packet.packetSha256,factCount:packet.facts.length,
   scenarios:[...new Set(packet.facts.map(f=>f.scope.scenario).filter(s=>s!==null))],
   sourceInventory:packet.sourceInventory,groupCount:evidenceGroups(packet).length,...(showGroups?{groups:evidenceGroups(packet)}:{}),
   scientificAcceptance:false},null,2));
 }catch(e){console.error("Evidence check failed:",typeof e.code==="string"&&/^[A-Z_]+$/.test(e.code)?e.code:"INVALID_SOURCE_FILE_OR_RESULT");process.exitCode=1;}
}

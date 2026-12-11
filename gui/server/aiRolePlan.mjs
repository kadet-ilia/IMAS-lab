import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {buildRolePlan} from "../../ai-gateway/analysis/rolePlan.mjs";
import {readBenchmarkPair} from "./aiBenchmarkFiles.mjs";
import {ROLES} from "../../ai-gateway/analysis/localBenchmark.mjs";
try{
 const [path,...args]=process.argv.slice(2);
 if(!path||args.length!==ROLES.length)throw new GatewayError("BAD_ROLE_ASSIGNMENTS");
 const assignments=Object.create(null);
 for(const arg of args){
  const i=arg.indexOf("="),role=arg.slice(0,i),modelId=arg.slice(i+1);
  if(i<1||!ROLES.includes(role)||Object.hasOwn(assignments,role)||!modelId)throw new GatewayError("BAD_ROLE_ASSIGNMENTS");
  assignments[role]=modelId;
 }
 const pair=await readBenchmarkPair(path);
 const plan=await buildRolePlan({...pair,assignments});
 console.log(JSON.stringify(plan,null,2));
}catch(error){
 console.error("Role plan:",error instanceof GatewayError?error.code:error.code==="ENOENT"?"BENCHMARK_FILE_NOT_FOUND":"BAD_BENCHMARK_FILE");
 process.exitCode=1;
}

import {buildRoleRegistry} from "../../ai-gateway/analysis/roleRegistry.mjs";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {readBenchmarkPair} from "./aiBenchmarkFiles.mjs";

async function* readSeries(paths) {
 for (const path of paths) yield await readBenchmarkPair(path);
}

try {
 const registry = await buildRoleRegistry(readSeries(process.argv.slice(2)));
 console.log(JSON.stringify(registry, null, 2));
} catch (error) {
 const code = error instanceof GatewayError
  ? error.code
  : error.code === "ENOENT" ? "BENCHMARK_FILE_NOT_FOUND" : "BAD_BENCHMARK_FILE";
 console.error("Role registry:", code);
 process.exitCode = 1;
}

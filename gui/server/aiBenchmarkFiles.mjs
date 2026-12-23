import {lstat, readFile} from "node:fs/promises";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {sha256} from "../../ai-gateway/analysis/canonical.mjs";

async function readBounded(path) {
 const info = await lstat(path);
 if (!info.isFile() || info.size > 4 * 1024 * 1024) {
  throw new GatewayError("BAD_BENCHMARK_FILE");
 }
 return new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(await readFile(path));
}
const stripBom = text => text.replace(/^\uFEFF/, "");

export async function readBenchmarkPair(path) {
 if (!path.endsWith(".json")) throw new GatewayError("BAD_BENCHMARK_ARGUMENTS");
 const report = JSON.parse(stripBom(await readBounded(path)));
 const journal = stripBom(await readBounded(path.slice(0, -5) + ".jsonl"))
  .trim().split(/\r?\n/).map(line => JSON.parse(line));
 return {report, journal};
}

export async function readBenchmarkCheckpoint(path) {
 const raw = await readBounded(path);
 // A complete writer record always ends in LF. Ignore only the unsynced-looking trailing fragment.
 const end = raw.lastIndexOf("\n") + 1;
 const records = stripBom(raw.slice(0, end)).slice(0, -1).split(/\r?\n/);
 return {
  journal: records.map(line => JSON.parse(line)),
  sourceJournalSha256: await sha256(raw),
  discardedTail: end !== raw.length,
 };
}

import { readFileSync, writeFileSync } from "node:fs";
import { planPaper, seriesPlan, verifyPaper, summarizePaper } from "../../gui/src/trustT3/paper.js";
import { runContextEProcessStudy } from "../../gui/src/trustT3/t3-context-eprocess.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error("node research/E7/t3-paper-report.mjs runs.jsonl report.json");
const rows = readFileSync(input, "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const key = ({ key, scenario, arm, run }) => JSON.stringify([key, scenario, arm, run]);
const remaining = new Set(planPaper().map(key));
for (const r of rows) {
  if (!remaining.delete(key(r))) throw Error("Unexpected or duplicate row " + key(r));
  if (r.key !== "main") continue;
  const t = r.trajectory;
  if (t.length !== 160) throw Error("Incomplete trajectory");
  const avg = (start, col) => t.slice(start).reduce((a, v) => a + v[col], 0) / (160 - start);
  const checked = {
    coverage: avg(0, 0),
    correct: avg(0, 1),
    incorrect: avg(0, 0) - avg(0, 1),
    recovery: avg(120, 0),
    detected: (t.at(-1)[2] - t[49][2]) / 4,
    falseQ: Number(t.at(-1)[3] > 0),
  };
  const delays = [];
  for (let i = 50; i < 160; i++) for (let j = t[i - 1][2]; j < t[i][2]; j++) delays.push(i - 50);
  checked.delay = delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : null;
  checked.first = t.findIndex((v, i) => i >= 120 && v[0]) + 1 || null;
  for (const [field, value] of Object.entries(checked)) {
    if (value === null ? r[field] !== null : !Number.isFinite(r[field]) || Math.abs(r[field] - value) > 1e-10)
      throw Error("Trace mismatch " + field + " " + key(r));
  }
}
if (remaining.size) throw Error("Missing " + remaining.size + " simulations");
const result = {
  count: rows.length,
  paper: true,
  checks: verifyPaper(),
  plan: seriesPlan,
  ...summarizePaper(rows),
  context: runContextEProcessStudy({ runs: 10000, seed: 20261226 }),
};
writeFileSync(output, JSON.stringify(result) + "\n");
console.log("Verified", rows.length, "simulations and 960 main traces");

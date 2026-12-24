import test from "node:test";
import assert from "node:assert/strict";
import { runExperiment, recoveryLimit } from "../../gui/src/trustT3/experiments.js";
import { T3_WORKBENCH_DEFAULTS } from "../../gui/src/trustT3/workbench.js";
import {
  planPaper,
  runPaperTask,
  summarizePaper,
  verifyPaper,
  signP,
  pairedStats,
} from "../../gui/src/trustT3/paper.js";
const p = { ...T3_WORKBENCH_DEFAULTS, n: 7, actualFaults: 1, badBound: 1, horizon: 100 };
const design = { runs: 2, beta: 0.1, epsilon: 0.01, factor: "messageLoss", seed: p.seed };
test("T3 E1 modes run independent indexed trajectories and use M5 decisions in feedback", () => {
  const trace = runExperiment({ p, mode: "trace", design });
  assert.equal(trace.trajectory[0].agents.length, 7);
  const mc = runExperiment({ p, mode: "mc", design });
  assert.equal(mc.groups.length, 3);
  const full = mc.groups[1];
  assert.equal(full.rows[0].coverage, trace.rows[1].decision_coverage);
  assert.equal(full.rows[1].run, 1);
  const study = runExperiment({ p, mode: "stability", design });
  const row = study.groups[0].rows[0];
  assert.equal(row.feedback[1].decision_coverage, full.rows[0].coverage);
  assert.equal(row.feedbackPath.length, 101);
  for (const [i, t] of trace.trajectory.entries())
    if (t.m5_full == null) assert.equal(row.feedbackPath[i + 1].e, row.feedbackPath[i].e);
  const sweep = runExperiment({ p, mode: "sensitivity", design: { ...design, runs: 1 } });
  assert.equal(sweep.groups.length, 6);
  assert.equal(sweep.groups[0].rows[0].loss, full.rows[0].loss);
  assert.equal(sweep.groups[0].summary.loss.normal95, null);
});
test("paper plan, direct recurrence and structural limits", () => {
  const tasks = planPaper();
  assert.equal(tasks.length, 4000);
  assert.equal(new Set(tasks.map((x) => JSON.stringify(x))).size, 4000);
  const v = verifyPaper();
  assert.equal(v.combinations, 391);
  assert.equal(v.failures, 0);
  assert.equal(v.idealSamples, 18);
  assert.ok(v.maxLogError < 1e-10 && v.maxLowerError < 1e-10);
  assert.equal(recoveryLimit({ horizon: 160 }, 40, 3).ceiling, 0.475);
  assert.equal(signP([0, 1, 1, 1, 1]), 0.125);
  assert.equal(signP([0, 0]), 1);
  assert.equal(pairedStats([1]).ci, null);
  assert.throws(() => summarizePaper([runPaperTask(tasks[0])]), /Неполная/);
});
test("matched article observations and recovery timings", () => {
  const x = planPaper("checks", 1).slice(0, 2).map(runPaperTask);
  assert.deepEqual(
    x.map((r) => r.first),
    [143, 141],
  );
  assert.equal(summarizePaper(x).pairs[0].recovery.mean.toFixed(2), "0.05");
  assert.ok(x.every((r) => !r.violation));
});
import { readFileSync } from "node:fs";
import { T3_ARTICLE_PRESET, runT3Workbench } from "../../gui/src/trustT3/workbench.js";

test("interactive article preset reproduces the adaptive arm under 10% loss", () => {
  const a = runT3Workbench(T3_ARTICLE_PRESET);
  const b = runPaperTask({ key: "main", scenario: "loss10", arm: "variable-guard", run: 0 });
  assert.deepEqual(
    a.trajectory.map((x) => +Number.isFinite(x.m5_full)),
    b.trajectory.map((x) => x[0]),
  );
  assert.equal(a.rows[1].mean_detection_delay_steps, b.delay);
});
test("archived paper runs reproduce tables 3–5 and the negative gate result", () => {
  const a = JSON.parse(readFileSync(new URL("../../research/E7/results/paperResults.json", import.meta.url)));
  assert.equal(a.count, 4000);
  assert.equal(
    a.groups.reduce((s, x) => s + x.n, 0),
    4000,
  );
  const values = (key, field) => a.groups.filter((x) => x.key === key).map((x) => x[field]);
  const compare = (actual, expected) => {
    assert.equal(actual.length, expected.length);
    actual.forEach((v, i) => assert.ok(Math.abs(100 * v - expected[i]) <= 0.005001));
  };
  compare(values("main", "coverage"), [26.88, 25.63, 23.06, 19.82, 13.19, 10.18, 3.82, 3.36]);
  compare(values("main", "correct"), [25.55, 24.41, 21.27, 18.39, 12.13, 9.06, 3.65, 3.1]);
  compare(values("main", "incorrect"), [1.33, 1.21, 1.8, 1.43, 1.06, 1.12, 0.18, 0.26]);
  compare(values("main", "recovery"), [50, 45, 37.13, 24.21, 0, 0, 0.56, 0]);
  compare(values("main", "detected"), [100, 100, 100, 100, 100, 100, 100, 98.54]);
  compare(
    values("main", "delay").map((x) => x / 100),
    [42.02, 39.8, 60.29, 53.15, 76.33, 74.72, 85.63, 88.06],
  );
  compare(values("checks", "recovery"), [45, 50, 23.25, 16.38, 0, 0, 0.06, 0]);
  compare(values("long", "recovery"), [83.33, 81.67, 79.33, 74.86, 7.63, 3.67, 25.51, 13.43]);
  compare(
    values("connected", "correct"),
    [
      96.91, 96.98, 96.98, 94.5, 94.48, 94.52, 88.2, 91.41, 94.36, 85.39, 89.05, 87.82, 85.34, 92.32, 94.36,
      83.98, 89.5, 89.57,
    ],
  );
  compare(
    values("connected", "incorrect").filter((_, i) => i % 3 === 2),
    [3.02, 5.48, 5.64, 10.95, 5.64, 10.05],
  );
  compare(
    values("connected", "abstain").filter((_, i) => i % 3 === 2),
    [0, 0, 0, 1.23, 0, 0.39],
  );
  assert.equal(
    values("checks", "applies").reduce((a, b) => a + b),
    622,
  );
  assert.equal(
    values("losses", "applies").reduce((a, b) => a + b),
    960,
  );
  assert.ok(a.groups.every((x) => !x.violations));
  assert.ok(a.gates.length === 4 && a.gates.every((x) => !x.empirical && !x.passed));
  assert.equal(a.pairs.find((x) => x.key === "losses" && x.scenario === 15).holm, 0.125);
  assert.equal(
    a.context.summary.find((x) => x.scenario === "correct" && x.method === "eprocess").alarmRate,
    0.0006,
  );
});

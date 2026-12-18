import { contextConfigT3, createContextEDetectorT3, stepContextEDetectorT3 } from "./context.js";
import { simulateRun, simulateT3Run } from "../trustEngine.js";
import { runFinalStudyT3, T3_FINAL_CASES } from "./t3-final-study.mjs";
import { evaluateDecisions } from "./decisionMetrics.js";
import { sequentialLower, sequentialConfig } from "./sequential.js";
import { sparseMeanT3 } from "./sparseMean.js";

export const seriesPlan = {
  main: { label: "Основная серия", seed: 202612181, runs: 120, arms: ["global", "variable-guard"] },
  rules: {
    label: "Разделение правил",
    seed: 202612181,
    runs: 30,
    arms: ["global-guard", "variable-sequential"],
  },
  long: { label: "Горизонт 240", seed: 202612184, runs: 60, arms: ["global", "variable-guard"] },
  checks: { label: "Проверка g", seed: 202612185, runs: 80, arms: [3, 1] },
  losses: {
    label: "Чувствительность к потерям",
    seed: 202612186,
    runs: 40,
    arms: [1, 2, 3],
    cases: [0, 2, 5, 8, 10, 12, 15, 20],
  },
  connected: {
    label: "Связная сеть",
    seed: 202612183,
    runs: 40,
    arms: ["T1", "T2", "T3"],
    cases: ["nominal", "collusion", "on_off"].flatMap((s) => [s + ":0", s + ":15"]),
  },
};
export function planPaper(which = "all", pilot = 0) {
  const tasks = [];
  for (const [key, d] of Object.entries(seriesPlan))
    if (which === "all" || key === which) {
      for (const scenario of d.cases ?? T3_FINAL_CASES)
        for (let run = 0; run < (pilot || d.runs); run++)
          for (const arm of d.arms) tasks.push({ key, scenario, run, arm });
    }
  return tasks;
}
function connected(scenario, run, arm, seed) {
  const [s, loss] = scenario.split(":"),
    attack = s === "nominal" ? "collusion" : s;
  const config = {
    seed,
    n_agents: 21,
    n_byzantine: s === "nominal" ? 0 : 4,
    n_steps: 160,
    n_runs: 1,
    trim_each_side: 4,
    attack_start_step: 51,
    correctness_tolerance: 0.1,
    paired_exogenous_events: true,
    network_enabled: true,
    network_topology: "complete",
    bandwidth_messages_per_step: 30000,
    message_loss_probability: Number(loss) / 100,
    max_message_staleness_steps: 0,
    byzantine_quality: 0.05,
  };
  const r =
    arm === "T3"
      ? simulateT3Run(config, attack, run, 0, {
          badBound: 4,
          policy: {
            qualificationMode: "sequential",
            qualificationRevocationPatience: 3,
            qualificationRestartAfterGood: true,
            qualificationRestartUnqualified: true,
            detectorMode: "contextual",
            contextDetectorMethod: "eprocess",
            contextStatistic: "sparseMean",
            contextExpectedGroups: 20,
            contextProfiles: { nominal: 0.9 },

            contextAdaptiveRoster: { size: 20, sizes: [9, 13, 20], memory: 0.8 },
            qualificationRestartDeliveryFloor: 0.7,
            qualificationRestartGoodTicks: 3,
          },
          contextSchedule: [{ start: 1, honestQuality: 0.92, byzantineQuality: 0.05, profile: "nominal" }],
        })
      : simulateRun({ ...config, trust_model: arm }, attack, run);
  const evalMethod = (method) => evaluateDecisions(r.trajectory, method, { warmup: 50 });
  const m = evalMethod(arm === "T3" ? "m5_full" : "proposed_robust");
  return {
    ...m.operational,
    ...(s === "nominal" ? { attackTicks: 0, attackCoverage: null, attackCorrect: null } : {}),
    fullCorrect: m.full.correct,
    m4Correct: evalMethod("proposed_robust").operational.correct,
  };
}
export function runPaperTask(task) {
  const { key, scenario, arm, run } = task,
    seed = seriesPlan[key].seed;
  if (key === "connected") return { ...task, ...connected(scenario, run, arm, seed) };
  const horizon = key === "long" ? 240 : 160,
    g = typeof arm === "number" ? arm : 3;
  const [r] = runFinalStudyT3({
    runs: 1,
    seed,
    horizon,
    runOffset: run,
    arms: [typeof arm === "number" ? "variable-guard" : arm],
    cases: [key === "losses" ? "loss0" : scenario],
    lossOverride: key === "losses" ? scenario / 100 : null,
    restartTicks: g,
  }).rows;
  const m = r.metrics,
    after = r.trace.slice(120),
    recovery = r.phases[2].coverage;
  const eligible = typeof arm === "number" && r.blocked >= 13;
  const limit = eligible ? (horizon - 120 - g - idealSamples) / (horizon - 120) : null;
  return {
    ...task,
    coverage: m.decision_coverage,
    correct: m.probability_correct,
    incorrect: m.decision_coverage - m.probability_correct,
    recovery,
    detected: m.detection_rate,
    delay: m.mean_detection_delay_steps,
    falseQ: Number(m.false_honest_count > 0),
    first: after.find((t) => t.accepted)?.tick ?? null,
    blocked: r.blocked,
    limit,
    violation: eligible && recovery > limit + 1e-12,
    trajectory: key === "main" ? r.trace.map((t) => [+t.accepted, +t.correct, t.badQ, t.honestQ]) : undefined,
  };
}
const model = sequentialConfig({ horizon: 160 });
const idealSamples = Array.from({ length: 160 }, (_, i) => i + 1).find(
  (n) => n >= model.minSamples && sequentialLower(n, n, model) >= model.admitLower,
);

export function verifyPaper() {
  let combinations = 0,
    failures = 0,
    maxLogError = 0,
    maxLowerError = 0;
  const ratios = [0.05, 0.25, 0.5, 0.75];
  for (const m of [9, 13, 20])
    for (let d = 0; d <= m; d++)
      for (let s = 0; s <= d; s++) {
        const r = sparseMeanT3(
          Array.from({ length: d }, (_, i) => Number(i < s)),
          { groups: m, badBound: 4 },
        );
        const beta = (0.9 * (m - 4)) / m;
        const gain = ratios.every((v) => 1 + ((1 - v) * (beta - r.detectorUpper)) / (1 - beta) > 1 + 1e-12);
        if (
          gain !== d - s > m * 0.1 + 3.6 ||
          (r.quorum && r.admissionLowerMedian >= 0.5 && d < Math.max(9, Math.ceil(m / 2)))
        )
          failures++;
        combinations++;
      }
  // Independent direct products and ordinary-scale inversion, not the log recurrence.
  for (let trial = 0; trial < 12; trial++) {
    const m = [9, 13, 20][trial % 3],
      b = (0.9 * (m - 4)) / m,
      c = contextConfigT3({ horizon: 160, agents: 21, systemRisk: 0.025 }, { nominal: b });
    let state = createContextEDetectorT3(c),
      sum = 0;
    const observations = [];
    for (let n = 1; n <= 160; n++) {
      const x = ((n * 17 + trial * 7) % 23) / 22;
      observations.push(x);
      sum += 1 - x * 0.3;
      state = stepContextEDetectorT3(state, x, "nominal", c);
      let direct = 0;
      for (const r of ratios) {
        let product = 1;
        for (let i = n - 1; i >= 0; i--) {
          product *= 1 + ((1 - r) * (b - observations[i])) / (1 - b);
          direct += product;
        }
      }
      maxLogError = Math.max(maxLogError, Math.abs(Math.log((160 - n + direct / 4) / 160) - state.logE));
      let lo = 0,
        hi = 1;
      for (let j = 0; j < 60; j++) {
        const u = (lo + hi) / 2;
        const z =
          model.lambdas.reduce((a, l) => a + Math.exp(l * sum) / (1 + u * Math.expm1(l)) ** n, 0) /
          model.lambdas.length;
        if (z >= 1 / model.delta) lo = u;
        else hi = u;
      }
      maxLowerError = Math.max(maxLowerError, Math.abs(lo - sequentialLower(n, sum, model)));
    }
  }
  return {
    combinations,
    failures,
    states: 1920,
    maxLogError,
    maxLowerError,
    idealSamples,
    l17: sequentialLower(17, 17, model),
    l18: sequentialLower(18, 18, model),
    threshold: 1 / model.delta,
    risk: model.risk + 21 / 1680,
  };
}
function mean(values) {
  const v = values.filter(Number.isFinite);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}
export function pairedStats(values) {
  const x = values.filter(Number.isFinite),
    n = x.length,
    m = mean(x);
  // Two-sided 95% Student critical values for the fixed article designs.
  const t = {
    2: 12.7062,
    3: 4.30265,
    30: 2.04523,
    40: 2.02269,
    60: 2.001,
    80: 1.99045,
    119: 1.98027,
    120: 1.9801,
  }[n];
  const half = t ? t * Math.sqrt(x.reduce((s, y) => s + (y - m) ** 2, 0) / (n * (n - 1))) : null;
  return { n, mean: m, ci: half === null ? null : [m - half, m + half] };
}
export function signP(v) {
  const above = v.filter((x) => x > 0).length,
    below = v.filter((x) => x < 0).length,
    n = above + below;
  let mass = 2 ** -n,
    p = mass;
  for (let i = 1; i <= Math.min(above, below); i++) {
    mass *= (n - i + 1) / i;
    p += mass;
  }
  return Math.min(1, 2 * p);
}
export function summarizePaper(rows) {
  const groups = [],
    pairs = [],
    time = [],
    gates = [];
  for (const [key, d] of Object.entries(seriesPlan))
    for (const scenario of d.cases ?? T3_FINAL_CASES) {
      const block = rows.filter((r) => r.key === key && r.scenario === scenario);
      if (!block.length) continue;
      const arms = d.arms.map((arm) => block.filter((r) => r.arm === arm).sort((a, b) => a.run - b.run));
      if (arms.some((a) => !a.length || a.length !== arms[0].length || a.some((r, i) => r.run !== i)))
        throw Error("Неполная парная серия");
      for (const a of arms) {
        const stats = Object.fromEntries(
          [
            "coverage",
            "correct",
            "incorrect",
            "abstain",
            "recovery",
            "detected",
            "delay",
            "falseQ",
            "first",
            "fullCorrect",
            "m4Correct",
          ].map((k) => [k, mean(a.map((r) => r[k]))]),
        );
        const arm = a[0].arm;
        groups.push({
          key,
          scenario,
          arm,
          n: a.length,
          ...stats,
          delayN: a.filter((r) => Number.isFinite(r.delay)).length,
          applies: a.filter((r) => r.limit != null).length,
          violations: a.filter((r) => r.violation).length,
          ci: pairedStats(a.map((r) => r.recovery)).ci,
        });
        if (key === "main" && scenario === "loss10")
          for (let i = 0; i < 160; i++)
            time.push({
              arm,
              tick: i + 1,
              coverage: mean(a.map((r) => r.trajectory[i][0])),
              detected: mean(a.map((r) => r.trajectory[i][2] / 4)),
            });
      }
      const [lhs, rhs] = key === "losses" ? [arms[0], arms[2]] : [arms.at(-1), arms[0]];
      const diff = (k) =>
        lhs.flatMap((r, i) =>
          Number.isFinite(r[k]) && Number.isFinite(rhs[i][k]) ? [r[k] - rhs[i][k]] : [],
        );
      const pair = {
        key,
        scenario,
        contrast: [lhs[0].arm, rhs[0].arm],
        recovery: pairedStats(diff("recovery")),
        delay: pairedStats(diff("delay")),
        correct: pairedStats(diff("correct")),
        wrong: pairedStats(diff("incorrect")),
      };
      if (key === "losses") pair.p = signP(diff("recovery"));
      pairs.push(pair);
      if (key === "main") {
        const n = lhs.length,
          delta = 0.05 / 16,
          rad = Math.sqrt(Math.log(1 / delta) / (2 * n));
        const recovery = mean(lhs.map((r) => r.recovery)),
          detected = mean(lhs.map((r) => r.detected)),
          falseQ = mean(lhs.map((r) => r.falseQ)),
          wrong = pair.wrong.mean;
        const lowerR = Math.max(0, recovery - rad),
          lowerD = Math.max(0, detected - rad),
          upperQ = falseQ === 0 ? 1 - delta ** (1 / n) : Math.min(1, falseQ + rad),
          upperWrong = Math.min(1, wrong + 2 * rad);
        gates.push({
          scenario,
          lowerR,
          lowerD,
          upperQ,
          upperWrong,
          empirical: recovery >= 0.5 && detected >= 0.95 && falseQ <= 0.05 && wrong <= 0.01,
          passed: n >= 60 && lowerR >= 0.5 && lowerD >= 0.95 && upperQ <= 0.05 && upperWrong <= 0.01,
        });
      }
    }
  let previous = 0;
  const ordered = pairs.filter((r) => r.key === "losses").sort((a, b) => a.p - b.p);
  ordered.forEach((v, i) => {
    v.holm = previous = Math.max(previous, Math.min(1, v.p * (ordered.length - i)));
  });
  return { groups, pairs, time, gates };
}
export function runPaper(which, pilot, progress) {
  const tasks = planPaper(which, pilot);
  if (!tasks.length) throw Error("Нет серии");
  const rows = tasks.map((t, i) => {
    const r = runPaperTask(t);
    progress(i + 1, tasks.length);
    return r;
  });
  return { paper: true, plan: seriesPlan, pilot, checks: verifyPaper(), ...summarizePaper(rows), rows };
}

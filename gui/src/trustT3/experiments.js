import { feedbackTrajectory } from "../lyapunovStudy.js";
import { runPaper } from "./paper.js";
import { runT3Workbench } from "./workbench.js";
import { evaluateDecisions, expectedLoss } from "./decisionMetrics.js";
import { qualificationAttainabilityT3 } from "./attainability.js";
import { runOperatorComparison } from "./t3-operator-comparison.mjs";
import { runFinalStudyT3, T3_FINAL_CASES } from "./t3-final-study.mjs";
import { runFinalConfirmationT3 } from "./t3-final-confirmation.mjs";
import { runCalibration } from "./t3-calibration.mjs";
import { runContextEProcessStudy } from "./t3-context-eprocess.mjs";

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
function interval(values) {
  const a = values.filter(Number.isFinite),
    n = a.length,
    mean = avg(a);
  const half = n > 1 ? 1.96 * Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / (n * (n - 1))) : null;
  return { n, mean, normal95: half === null ? null : [mean - half, mean + half] };
}
export function recoveryLimit(model, ticks, checks) {
  const ideal = qualificationAttainabilityT3({
    model,
    sampleMean: 1,
    remaining: Math.min(ticks, model.horizon),
  }).requiredAdditionalIdeal;
  return { ideal, checks, ticks, ceiling: ideal === null ? 0 : Math.max(0, ticks - checks - ideal) / ticks };
}
function measure(r, method, beta) {
  const phases = evaluateDecisions(r.trajectory, method, { warmup: 40 });
  const row = r.rows.find((x) => x.method === method);
  const m = phases.full;
  return {
    ...m,
    phases,
    loss: expectedLoss(m, beta),
    operationalLoss: expectedLoss(phases.operational, beta),
    detected: row.detection_rate,
    delay: row.mean_detection_delay_steps,
    falseQ: Number(row.false_honest_count > 0),
  };
}
function summarize(rows) {
  const metrics = [
    "coverage",
    "correct",
    "incorrect",
    "abstain",
    "rmse",
    "loss",
    "operationalLoss",
    "detected",
    "delay",
    "falseQ",
    "switchRate",
    "distance",
    "common",
    "recovery",
    "delta",
  ];
  return Object.fromEntries(metrics.map((k) => [k, interval(rows.map((r) => r[k]))]));
}
function single(p) {
  const result = runT3Workbench(p, 0, true);
  for (const frame of result.trajectory) {
    frame.agents = frame.post.map((x) => ({
      id: x.target,
      status: x.status,
      reason: x.reason,
      score: x.score,
      groups: x.groups,
      lower: x.admissionLower,
      episode: x.qualificationEpisode,
      plus: x.detectorInput,
      fast: x.fast,
      roster: x.availability?.groups ?? x.adaptiveRoster?.size ?? p.n - 1,
      minus: x.admissionInput,
      stat: x.detector.logE ?? x.detector.s,
      threshold: x.detector.logThreshold ?? x.detector.threshold,
      waiting: x.qualificationWaitingRestart,
      suspended: x.qualificationSuspended,
    }));
    delete frame.post;
  }
  return result;
}
function series(p, mode, design, onProgress) {
  const { runs, beta, factor, epsilon } = design;
  const levels =
    mode !== "sensitivity"
      ? [null]
      : {
          messageLoss: [0, 0.05, 0.1, 0.15, 0.2, 0.3],
          actualFaults: [
            ...new Set([
              0,
              Math.floor(p.badBound / 2),
              p.badBound,
              Math.min(p.badBound + 1, Math.floor((p.n - 1) / 2)),
            ]),
          ],
          restartGoodTicks: [1, 2, 3, 5],
          observerNoise: [0, 0.01, 0.02, 0.05, 0.1],
          adaptiveMemory: [0, 0.25, 0.5, 0.75, 0.9],
        }[factor];
  if (
    !levels ||
    (mode === "sensitivity" &&
      factor === "adaptiveMemory" &&
      !["variable", "adaptive"].includes(p.rosterMode))
  )
    throw Error("Выберите адаптивный или переменный состав наблюдателей.");
  if (
    mode === "sensitivity" &&
    factor === "restartGoodTicks" &&
    p.rosterMode === "variable" &&
    !p.articleNetwork
  )
    throw Error("В переменном составе число проверок задаёт протокол восстановления.");
  if (mode === "stability" && !(Number.isFinite(epsilon) && epsilon > 0 && epsilon <= 1))
    throw Error("Задайте возмущение σ от 0 до 1, исключая ноль.");
  const groups = [],
    total = levels.length * runs;
  let done = 0;
  for (const level of levels) {
    const config = level === null ? p : { ...p, [factor]: level };
    const rows = [];
    for (let i = 0; i < runs; i++) {
      const r = runT3Workbench(config, i);
      for (const method of mode === "mc" ? ["proposed_robust", "m5_full", "m5_partial"] : ["m5_full"]) {
        const row = { run: i, method, ...measure(r, method, beta) };
        if (mode === "stability") {
          const feedback = feedbackTrajectory(
            r.trajectory,
            r.config,
            design,
            ["proposed_robust", "m5_full", "m5_partial"],
            true,
          );
          row.feedback = Object.values(feedback).map((v) => v.metrics);
          if (!i) row.feedbackPath = feedback.m5_full.points;
          const alt = runT3Workbench({ ...config, observerNoise: 0.02 + epsilon }, i);
          const diff = [],
            path = [];
          let switches = 0;
          for (const [t, x] of r.trajectory.entries()) {
            const a = x.m5_full,
              b = alt.trajectory[t].m5_full;
            const shared = Number.isFinite(a) && Number.isFinite(b);
            if (Number.isFinite(a) !== Number.isFinite(b)) switches++;
            if (shared) diff.push((a - b) ** 2);
            path.push({ tick: t + 1, base: a, perturbed: b });
          }
          row.perturbed = measure(alt, method, beta);
          row.delta = row.perturbed.loss - row.loss;
          row.distance = diff.length ? Math.sqrt(avg(diff)) : null;
          row.common = diff.length / p.horizon;
          row.switchRate = switches / p.horizon;
          if (!i) row.path = path;
        }
        rows.push(row);
      }
      onProgress(++done, total);
    }
    for (const method of new Set(rows.map((r) => r.method))) {
      const sample = rows.filter((r) => r.method === method);
      if (mode === "sensitivity")
        sample.forEach((r, i) => (r.delta = r.loss - (groups[0]?.rows[i].loss ?? r.loss)));
      groups.push({ method, level, summary: summarize(sample), rows: sample });
    }
  }
  return { groups };
}
function recovery({ runs, seed, scale }, progress) {
  const groups = [],
    cases = T3_FINAL_CASES,
    total = runs * cases.length * 2;
  let done = 0;
  for (const scenario of cases) {
    let base;
    for (const checks of [3, 1]) {
      const rows = [];
      for (let i = 0; i < runs; i++) {
        const [r] = runFinalStudyT3({
          seed,
          n: scale,
          runs: 1,
          runOffset: i,
          restartTicks: checks,
          arms: ["variable-guard"],
          cases: [scenario],
          advisory: true,
        }).rows;
        const recovery = r.phases[2].coverage;
        rows.push({
          run: i,
          recovery,
          delta: base ? recovery - base[i].recovery : 0,
          coverage: r.phases[2].coverage,
          correct: r.phases[2].correct,
          incorrect: recovery - r.phases[2].correct,
          phases: r.phases,
          limit: recoveryLimit(r.passport.qualification, 40, checks),
        });
        progress(++done, total);
      }
      base ??= rows;
      groups.push({ scenario, checks, rows, summary: summarize(rows), limit: rows[0].limit });
    }
  }
  return { groups };
}
export function runExperiment({ mode, p, design }, progress = () => {}) {
  if (mode === "trace" || (mode === "t3" && design.protocol === "agent")) return single(p);
  const { runs, beta, seed, scale, scalarRuns, protocol } = design;
  if (
    !Number.isSafeInteger(runs) ||
    runs < 1 ||
    runs > 1000 ||
    !Number.isFinite(beta) ||
    beta < 0 ||
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed > 2147483647
  )
    throw Error("Проверьте число прогонов (1–1000), сид и стоимость отказа.");
  const options = { runs, seed, onProgress: progress };
  let data;
  if (["mc", "sensitivity", "stability"].includes(mode)) data = series(p, mode, design, progress);
  else if (mode !== "t3") throw Error("Неизвестный режим E1");
  else if (protocol === "paper") {
    data = runPaper(design.series, design.pilot ? 1 : 0, progress);
  } else if (protocol === "comparison") data = runOperatorComparison({ ...options, beta });
  else if (protocol === "recovery") data = recovery(design, progress);
  else if (protocol === "confirmation") {
    const { audit, ...study } = runFinalConfirmationT3({ ...options, n: scale });
    data = { ...study, audit, rows: study.rows.map(({ trace, ...r }) => r) };
  } else if (protocol === "calibration") {
    if (!Number.isSafeInteger(scalarRuns) || scalarRuns < 100 || scalarRuns > 1000000)
      throw Error("Укажите 100–1 000 000 скалярных испытаний.");
    data = {
      scalar: runCalibration({ runs: scalarRuns, seed }),
      context: runContextEProcessStudy({ runs: scalarRuns, seed: seed }),
    };
  } else throw Error("Выберите протокол.");
  return {
    version: "T3-E1-1",
    mode,
    design,
    parameters: mode === "t3" ? undefined : p,
    operationalAuthorization: false,
    ...data,
  };
}

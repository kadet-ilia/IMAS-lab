import { expectedLoss } from "./trustT3/decisionMetrics.js";
import React, { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  Legend,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ExperimentPanel as Panel, ExperimentKpi as Kpi } from "./ExperimentLayout.jsx";

const number = (x) => x.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (x) => (x > 0 ? "+" : "") + number(x);
const accent = "var(--wb-accent)",
  secondary = "var(--wb-secondary)",
  warning = "var(--wb-warning)";
const outcomes = [
  ["correct", "Верно", accent],
  ["incorrect", "Ошибка", "var(--wb-critical)"],
  ["abstain", "Отказ", warning],
];
const variants = [
  ["global", "Полный состав", secondary],
  ["variable-guard", "Адаптивный", accent],
];
export const grid = {
  minWidth: 0,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,410px),1fr))",
  gap: 12,
};
export function Bars({ data, series, stacked = false, fractionScale = false, unit = " п. п.", width = 100 }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(240, 78 + data.length * 42)}>
      <BarChart data={data} layout="vertical" margin={{ right: 12, top: 8, bottom: 4, left: 0 }}>
        <CartesianGrid horizontal={false} strokeDasharray="3 4" stroke="var(--wb-plot-grid)" />
        <YAxis
          dataKey="name"
          type="category"
          width={width}
          interval={0}
          tick={{ fontSize: 11, fill: "var(--wb-plot-label)" }}
        />
        <XAxis
          type="number"
          domain={stacked && !fractionScale ? [0, 100] : ["auto", "auto"]}
          tickFormatter={(v) => Number(v.toFixed(3))}
          tick={{ fontSize: 11, fill: "var(--wb-plot-label)" }}
        />
        <ReferenceLine x={0} stroke={secondary} />
        <Tooltip
          formatter={(v) => (fractionScale ? v.toFixed(5) : number(v)) + unit}
          cursor={{ fill: "var(--wb-accent)", opacity: 0.08 }}
        />
        <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 12 }} />
        {series.map(([key, name, color]) => (
          <Bar
            key={key}
            name={name}
            dataKey={key}
            fill={color}
            maxBarSize={24}
            stackId={stacked ? "total" : undefined}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
function liveGroups(rows, phase) {
  const buckets = new Map();
  for (const { scenario, arm, phases } of rows) {
    const key = scenario + "/" + arm;
    if (!buckets.has(key)) buckets.set(key, { scenario, arm, n: 0, correct: 0, incorrect: 0, abstain: 0 });
    const group = buckets.get(key);
    group.n++;
    for (const [field] of outcomes) group[field] += phases[phase][field];
  }
  return Array.from(buckets.values(), (g) => ({
    ...g,
    correct: g.correct / g.n,
    incorrect: g.incorrect / g.n,
    abstain: g.abstain / g.n,
  }));
}

export function Comparison({ result, condition, source }) {
  const live = Boolean(result.contrasts);
  const [full, setFull] = useState(false);
  const [scenario, setScenario] = useState(live ? "collusion" : "collusion:0");
  const groups = live
    ? liveGroups(result.rows, full ? "full" : "operational")
    : result.groups.filter((g) => g.key === "connected");
  if (!groups.length) return null;
  const scenarios = [...new Set(groups.map((g) => g.scenario))];
  const selected = groups.filter((g) => g.scenario === scenario);
  const baseline = live ? ["T1-M4-k2", "T2-M4-k4", "T3-M4-k4"] : ["T1", "T2", "T3"];
  const value = (g) => 100 * (!live && full ? g.fullCorrect : g.correct);
  const differences = scenarios.map((s) => {
    const arm = (id) => groups.find((g) => g.scenario === s && g.arm === id);
    const target = value(arm(live ? "T3-M5-k4" : "T3"));
    return {
      name: condition(s).replace("Без нарушителей", "Норма").replace("Периодический", "Период."),
      target,
      t1: target - value(arm(baseline[0])),
      t2: target - value(arm(baseline[1])),
      m4: target - (live ? value(arm(baseline[2])) : 100 * arm("T3").m4Correct),
    };
  });
  const delta = differences[scenarios.indexOf(scenario)];
  const series = [
    ["t1", "T3 − T1", accent],
    ["t2", live ? "T3 − T2 (k4)" : "T3 − T2", warning],
  ];
  if (live || !full) series.push(["m4", "T3 · M5 − M4", secondary]);
  const data = selected.map((g) => ({
    name: (live ? g.arm : g.arm + (g.arm === "T3" ? " · M5" : " · M4")) + " " + number(value(g)) + "\u00a0%",
    correct: value(g),
    incorrect: g.incorrect * 100,
    abstain: g.abstain * 100,
    other: 100 - value(g),
  }));
  const end = live ? 140 : 160;
  return (
    <div className="t3-comparison" style={{ display: "grid", gap: 12, marginBottom: 12, minWidth: 0 }}>
      <Panel
        title="Как меняется правильность решений"
        subtitle={
          source + " · прогонов на вариант — " + groups[0].n + ". Доли от всех тактов, включая отказы."
        }
      >
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <label>
            Сценарий{!live && " и потери"}{" "}
            <select
              aria-label="Сценарий сравнения"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              {scenarios.map((s) => (
                <option key={s} value={s}>
                  {condition(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Такты{" "}
            <select
              aria-label="Интервал сравнения"
              value={full ? "full" : "operational"}
              onChange={(e) => setFull(e.target.value === "full")}
            >
              <option value="operational">
                {live ? 41 : 51}–{end} · рабочая фаза
              </option>
              <option value="full">1–{end} · с квалификацией</option>
            </select>
          </label>
        </div>
        <div className="kpi-grid">
          <Kpi label="Верно · T3" value={number(delta.target) + " %"} note="Оператор M5" />
          <Kpi label="Δ к T1" value={signed(delta.t1)} note="Процентные пункты" />
          <Kpi label="Δ к T2" value={signed(delta.t2)} note={live ? "M4, k = 4 · п. п." : "M4 · п. п."} />
          <Kpi
            label="Выигрыш у T2"
            value={differences.filter((x) => x.t2 > 1e-10).length + " / " + differences.length}
            note="Сценарии по средним"
          />
        </div>
        <p className="r27-note" aria-live="polite">
          <strong>
            T3 · M5 в сценарии «{condition(scenario)}» — {number(delta.target)} %
          </strong>{" "}
          верных решений.{" "}
          {Math.abs(delta.t2) < 1e-10
            ? "Правильность совпала с T2."
            : delta.t2 > 0
              ? "Средняя правильность выше, чем у T2."
              : "Средняя правильность ниже, чем у T2."}{" "}
          {full
            ? "Включены отказы при начальной квалификации."
            : "Начальная квалификация исключена из окна сравнения."}{" "}
          {live || !full ? "При том же допуске замена M4 на M5 даёт " + signed(delta.m4) + " п. п." : ""}
        </p>
      </Panel>
      <div style={grid}>
        <Panel
          chartFrame
          title="Результаты решений, %"
          subtitle={
            condition(scenario) +
            " · " +
            (live ? "k задаёт число усечений с каждой стороны." : "T1 и T2 используют M4, T3 использует M5.")
          }
        >
          <Bars
            data={data}
            series={!live && full ? [outcomes[0], ["other", "Ошибки и отказы", warning]] : outcomes}
            stacked
            unit=" %"
            width={live ? 136 : 125}
          />
        </Panel>
        <Panel
          chartFrame
          title="Разница в правильности, п. п."
          subtitle="Правее нуля T3 с M5 выигрывает, левее уступает. Показаны средние разности без проверки значимости."
        >
          <Bars data={differences} series={series} width={live ? 85 : 117} />
        </Panel>
      </div>
      {live && (
        <Panel
          chartFrame
          title="Потери с учётом цены отказа"
          subtitle={
            condition(scenario) +
            " · J = Pош + β × Pотк. Чем меньше, тем лучше. Показаны вклады ошибок и отказов при β = " +
            result.beta +
            "."
          }
        >
          <Bars
            stacked
            unit=""
            data={selected.map((g) => ({
              name: g.arm,
              error: g.incorrect,
              refusal: result.beta * g.abstain,
            }))}
            series={[
              ["error", "Ошибки", "var(--wb-critical)"],
              ["refusal", "Цена отказов", warning],
            ]}
            fractionScale
          />
          <p className="r27-note">
            Разность J между T3 с M5 и T2 с M4 при k = 4 составляет{" "}
            {(
              expectedLoss(
                selected.find((g) => g.arm === "T3-M5-k4"),
                result.beta,
              ) -
              expectedLoss(
                selected.find((g) => g.arm === "T2-M4-k4"),
                result.beta,
              )
            ).toFixed(5)}
            . Отрицательная разность означает меньшие потери T3. Парные интервалы приведены в таблице.
          </p>
        </Panel>
      )}
    </div>
  );
}

export function RosterCharts({ groups, condition, source }) {
  const main = groups.filter((g) => g.key === "main");
  if (!main.length) return null;
  const byLoss = (field) =>
    [...new Set(main.map((x) => x.scenario))].map((s) => ({
      name: s === "correlated" ? "Зависимые" : condition(s),
      ...Object.fromEntries(
        main
          .filter((g) => g.scenario === s)
          .map((x) => [x.arm, x[field] == null ? null : x[field] * (field === "delay" ? 1 : 100)]),
      ),
    }));
  return (
    <div style={grid}>
      <Panel
        chartFrame
        title="Задержка обнаружения, такты"
        subtitle={source + " · по обнаруженным нарушениям. Чем меньше, тем лучше."}
      >
        <Bars data={byLoss("delay")} series={variants} unit=" такт." width={78} />
      </Panel>
      <Panel
        chartFrame
        title="Восстановление после такта 120, %"
        subtitle="Чем выше, тем лучше. Зависимые потери моделируются при 10 % потерь сообщений."
      >
        <Bars data={byLoss("recovery")} series={variants} unit=" %" width={78} />
      </Panel>
    </div>
  );
}

export function DetectorCharts({ summary, label, source }) {
  const series = [
    ["cusum", "CUSUM", secondary],
    ["eprocess", "e-процесс", accent],
  ];
  const makeData = (attack) =>
    [...new Set(summary.map((x) => x.scenario))]
      .filter((s) => s.startsWith("attack_") === attack)
      .map((s) => {
        const entries = summary.filter((x) => x.scenario === s);
        return {
          name: label(s.replace(/^attack_/, "")).replace("Корректный эталон", "Без искажений"),
          ...Object.fromEntries(entries.map((x) => [x.method, attack ? x.meanDelay : 100 * x.alarmRate])),
        };
      });
  return (
    <div style={grid}>
      <Panel
        chartFrame
        title="Ложные тревоги, %"
        subtitle={source + " · без атаки. Завышение эталона может увеличить частоту ложных тревог."}
      >
        <Bars data={makeData(false)} series={series} unit=" %" width={116} />
      </Panel>
      <Panel
        chartFrame
        title="Задержка детектора, такты"
        subtitle="При атаке, только для обнаруженных нарушений. Задержка включает первый такт искажения."
      >
        <Bars data={makeData(true)} series={series} unit=" такт." width={116} />
      </Panel>
    </div>
  );
}

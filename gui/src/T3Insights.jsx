import React from "react";
import { ExperimentPanel as Panel, ExperimentKpi as Kpi } from "./ExperimentLayout.jsx";
import { Bars, grid, DetectorCharts } from "./T3Comparison.jsx";
import { T3_FINAL_GATE } from "./trustT3/t3-final-confirmation.mjs";

const a = "var(--wb-accent)",
  b = "var(--wb-secondary)",
  w = "var(--wb-warning)",
  c = "var(--wb-critical)";
const p = (x) => (Number.isFinite(x) ? (100 * x).toFixed(2).replace(".", ",") + " %" : "—");
const pp = (x) => (x > 0 ? "+" : "") + (100 * x).toFixed(2).replace(".", ",") + " п. п.";
const short = (s, label) => (s === "correlated" ? "Зависимые" : label(s));
function Metrics({ items, children }) {
  return (
    <>
      <div className="kpi-grid">
        {items.map(([label, value, note]) => (
          <Kpi key={label} label={label} value={value} note={note} />
        ))}
      </div>
      <p className="r27-note">
        <strong>Интерпретация. </strong>
        {children}
      </p>
    </>
  );
}

export function Recovery({ groups, label, source, saved = false }) {
  const rows = groups
    .filter((x) => x.checks === 1)
    .map((one) => {
      const three = groups.find((g) => g.checks === 3 && g.scenario === one.scenario);
      const r1 = one.summary.recovery.mean,
        r3 = three.summary.recovery.mean;
      return {
        name: short(one.scenario, label),
        one: 100 * r1,
        three: 100 * r3,
        delta: r1 - r3,
        error1: 100 * one.summary.incorrect.mean,
        error3: 100 * three.summary.incorrect.mean,
        ci: one.summary.delta.normal95,
      };
    });
  const peak = rows.reduce((x, y) => (Math.abs(x.delta) >= Math.abs(y.delta) ? x : y));
  const positive = rows.filter((x) => x.delta > 1e-10).length;
  return (
    <>
      <Metrics
        items={[
          ["Пар в режиме", groups[0].n ?? groups[0].rows.length, source],
          ["Рост выдачи", positive + " / " + rows.length, "Режимы при g = 1"],
          ["Наибольший сдвиг", pp(peak.delta), peak.name],
          ["Предел при g = 3", p(groups.find((x) => x.checks === 3).limit.ceiling), "Полный набор кворума"],
        ]}
      >
        При потерях «{peak.name}» переход от трёх проверок к одной изменил выдачу на {pp(peak.delta)}, долю
        ошибок {saved ? "за весь горизонт" : "после соединения"} на {pp((peak.error1 - peak.error3) / 100)}.{" "}
        {!peak.ci
          ? "Для интервала нужен повторный прогон."
          : peak.ci[0] <= 0 && peak.ci[1] >= 0
            ? "Приближённый парный интервал изменения выдачи включает ноль."
            : "Приближённый парный интервал изменения выдачи не включает ноль. Поправка за выбор режима не применялась."}
      </Metrics>
      <div style={grid}>
        <Panel
          chartFrame
          title="Выдача после соединения, %"
          subtitle="Доля тактов с решением в окне 121–160."
        >
          <Bars
            data={rows}
            series={[
              ["three", "g = 3", b],
              ["one", "g = 1", a],
            ]}
            unit=" %"
          />
        </Panel>
        <Panel
          chartFrame
          title="Ошибочные решения, %"
          subtitle={
            saved
              ? "За весь горизонт статьи, такты 1–160."
              : "Доля ошибочных решений от всех 40 тактов после соединения."
          }
        >
          <Bars
            data={rows}
            series={[
              ["error3", "g = 3", b],
              ["error1", "g = 1", w],
            ]}
            unit=" %"
          />
        </Panel>
      </div>
    </>
  );
}

export function Acceptance({ audit, label, source }) {
  const { summary, decisions, gate = T3_FINAL_GATE } = audit;
  const margins = decisions.map((x) => ({
    name: short(x.scenario, label),
    r: 100 * (x.recoveryLower - gate.minRecovery),
    d: 100 * (x.detectionLower - gate.minDetection),
    q: 100 * (gate.maxFalseQuarantine - x.falseUpper),
    e: 100 * (gate.maxWrongIncrease - x.wrongDifferenceUpper),
  }));
  const passed = decisions.filter((x) => x.certified).length;
  const empirical = decisions.filter((x) => x.empirical).length;
  const criteria = [
    ["r", "Восстановление", a],
    ["d", "Выявление", b],
    ["q", "Карантин", w],
    ["e", "Ошибки", c],
  ];
  const failed = criteria.filter(([k]) => margins.some((m) => m[k] < 0)).map(([, name]) => name);
  const recovery = decisions.map((x) => ({
    name: short(x.scenario, label),
    ...Object.fromEntries(
      summary.filter((y) => y.scenario === x.scenario).map((y) => [y.arm, 100 * y.recovery]),
    ),
  }));
  return (
    <>
      <Metrics
        items={[
          ["Пар в режиме", decisions[0].runs, source],
          ["По средним", empirical + " / " + decisions.length, "Выполнены все условия"],
          ["По границам", passed + " / " + decisions.length, "С учётом объёма выборки"],
          ["Минимум пар", gate.minRuns, "Для каждого режима"],
        ]}
      >
        {decisions[0].runs < gate.minRuns ? "Объём выборки недостаточен для приёмки. " : ""}
        {failed.length
          ? "Хотя бы в одном режиме не пройдены критерии «" + failed.join("», «") + "»."
          : "Все границы укладываются в пороги."}{" "}
        Нужны одновременное выполнение четырёх условий во всех режимах и достаточное число повторов. Результат
        относится к модели.
      </Metrics>
      <div style={grid}>
        <Panel
          chartFrame
          title="Восстановление выдачи, %"
          subtitle="Доля тактов с решением после восстановления связи."
        >
          <Bars
            data={recovery}
            series={[
              ["global", "Полный состав", b],
              ["variable-guard", "Адаптивный", a],
            ]}
            unit=" %"
          />
        </Panel>
        <Panel
          chartFrame
          title="Запас до порога, п. п."
          subtitle="Отрицательное значение означает, что граница не проходит критерий. Для верхних границ знак разности обращён."
        >
          <Bars data={margins} series={criteria} />
        </Panel>
      </div>
    </>
  );
}

export function Calibration({ context, scalar, label, source }) {
  const get = (scenario, method) =>
    context.summary.find((x) => x.scenario === scenario && x.method === method);
  const e = get("optimistic_20", "eprocess"),
    u = get("optimistic_20", "cusum");
  const delay = get("attack_correct", "eprocess").meanDelay,
    base = get("attack_correct", "cusum").meanDelay;
  return (
    <>
      <Metrics
        items={[
          ["Сценарии", context.summary.length / 2, source],
          ["Тревога · CUSUM", p(u.alarmRate), "Завышение на 20 %"],
          ["Тревога · e-процесс", p(e.alarmRate), "Завышение на 20 %"],
          [
            "Δ задержки",
            Number.isFinite(delay) && Number.isFinite(base) ? (delay - base).toFixed(2) : "—",
            "e-процесс − CUSUM, такты",
          ],
        ]}
      >
        При завышении эталона на 20 % разность частот ложных тревог составляет {pp(e.alarmRate - u.alarmRate)}
        . Задержка при корректном эталоне учитывает только выявленные атаки. Сравнивайте её с полнотой
        обнаружения. Отсутствие нарушений в выборке не доказывает нулевой риск.
      </Metrics>
      <DetectorCharts summary={context.summary} label={label} source={source} />
      {scalar && (
        <Panel
          chartFrame
          title="Нарушения последовательной границы, %"
          subtitle="Для каждого закона показаны наблюдаемая частота и её односторонняя верхняя 95 % граница."
        >
          <Bars
            width={134}
            data={scalar.summary.map((x) => ({
              name: label(x.law),
              rate: (100 * x.violations) / x.runs,
              upper: 100 * x.violationUpper95,
            }))}
            series={[
              ["rate", "Частота", a],
              ["upper", "Граница", w],
            ]}
            unit=" %"
          />
        </Panel>
      )}
    </>
  );
}

export function AgentStates({ data, states }) {
  const rows = Object.entries(states).map(([status, name]) => ({
    name,
    count: data.filter((t) => t.status === status).length,
  }));
  const admitted = rows[0].count;
  const firstQ = data.find((t) => t.status === "QUARANTINED");
  return (
    <Panel
      chartFrame
      title="Время в каждом состоянии"
      subtitle="Число тактов после обновления свидетельств для выбранного агента."
    >
      <Bars data={rows} series={[["count", "Такты", a]]} unit=" такт." width={122} />
      <p className="r27-note">
        Агент находился в допуске {p(admitted / data.length)} времени.{" "}
        {firstQ
          ? "Первый карантин после такта " + firstQ.tick + "."
          : "Карантин за этот прогон не зафиксирован."}{" "}
        Изменение допуска влияет на решение следующего такта. Для выдачи M5 также нужен кворум.
      </p>
    </Panel>
  );
}

export function Quorum({ parameters: { n, badBound: f, actualFaults } }) {
  const [missing, setMissing] = React.useState(0);
  if (!Number.isSafeInteger(n) || n < 3 || n > 160 || !Number.isSafeInteger(f) || f < 0 || 2 * f >= n)
    return (
      <p className="r27-note">
        Для схемы кворума задайте 3–160 агентов и целую границу F от нуля до N/2, исключая N/2.
      </p>
    );
  const count = n - Math.min(missing, n),
    needed = 2 * f + 1,
    remaining = Math.max(0, count - 2 * f);
  return (
    <Panel
      title="Кворум M5 до запуска"
      subtitle="Расчётное условие для одного такта. Ползунок меняет только иллюстрацию."
    >
      <label>
        Допущено предложений · {count} из {n}
        <input
          aria-label="Допущено предложений"
          style={{ width: "100%", accentColor: a }}
          type="range"
          min={0}
          max={n}
          value={count}
          onChange={(event) => setMissing(n - Number(event.target.value))}
        />
      </label>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(" + Math.min(n, 24) + ",1fr)",
          gap: 4,
          margin: "14px 0",
        }}
        role="img"
        aria-label={"После усечения остаётся предложений: " + remaining}
      >
        {Array.from({ length: n }, (_, i) => (
          <span
            key={i}
            style={{
              height: 20,
              borderRadius: 3,
              background: i >= count ? b : i < f || i >= count - f ? w : a,
              opacity: i >= count ? 0.18 : 1,
            }}
          />
        ))}
      </div>
      <div className="kpi-grid">
        <Kpi label="Минимум для M5" value={needed} note="2F + 1" />
        <Kpi label="Допущено" value={count} note="До усечения" />
        <Kpi label="Остаётся" value={remaining} note="После усечения" />
        <Kpi label="Запас кворума" value={count - needed} note="В предложениях" />
      </div>
      <p className="r27-note">
        {remaining
          ? "Численный кворум достигнут. С каждого края отсортированного ряда исключается по " +
            f +
            " предложений."
          : "Для полного усечения не хватает предложений. M5 фиксирует отказ."}{" "}
        Бледные ячейки показывают отсутствующие предложения, оранжевые — края ряда.{" "}
        {actualFaults > f
          ? "Число нарушителей превышает проектную границу F. Условные гарантии неприменимы."
          : "Само наличие кворума не гарантирует правильность."}
      </p>
    </Panel>
  );
}

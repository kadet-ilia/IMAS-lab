import { Quorum, AgentStates, Acceptance, Recovery, Calibration } from "./T3Insights.jsx";
import { Comparison, Bars, RosterCharts } from "./T3Comparison.jsx";
import React, { useState } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";
import { ExperimentPanel as Panel, ExperimentKpi as Kpi } from "./ExperimentLayout.jsx";

export const modeLabels = {
  trace: "Динамика доверия и выявление нарушителей",
  mc: "Монте-Карло",
  sensitivity: "Чувствительность",
  stability: "Устойчивость и точность",
  data: "Данные",
  t3: "Механизм доверия",
};
export const mechanismTabs = {
  comparison: "Сравнение методов",
  agent: "Допуск агента",
  recovery: "Повторный допуск",
  confirmation: "Приёмка состава",
  calibration: "Детекторы и границы",
  paper: "Серии статьи",
  data: "Данные",
};
export const protocols = {
  paper: "Статья · шесть серий",
  agent: "Два контура и допуск агента",
  comparison: "Сравнение T1, T2 и T3",
  recovery: "Повторный допуск · 3 и 1 такт",
  confirmation: "Приёмка адаптивного состава",
  calibration: "Проверка статистических границ",
};
export const defaults = {
  protocol: "agent",
  runs: 3,
  beta: 0.1,
  epsilon: 0.01,
  gain: 0.5,
  initialError: 1,
  tolerance: 0.1,
  factor: "messageLoss",
  scale: 21,
  seed: 20270118,
  scalarRuns: 10000,
  series: "all",
  pilot: true,
};
const factors = {
  messageLoss: "Вероятность потери сообщения",
  actualFaults: "Число нарушителей",
  restartGoodTicks: "Подтверждения восстановления",
  observerNoise: "Шум свидетельств σ",
  adaptiveMemory: "Память доставки",
};
const labels = {
  correct: "Корректный эталон",
  missing_20: "Пропуски 20 %",
  optimistic_20: "Завышение 20 %",
  pessimistic_20: "Занижение 20 %",
  attack_correct: "Атака · верный эталон",
  attack_missing_20: "Атака · пропуски",
  attack_pessimistic_20: "Атака · занижение",
  cusum: "CUSUM",
  eprocess: "e-процесс",
  bernoulli_below: "Бернулли ниже порога",
  bernoulli_boundary: "Бернулли на границе",
  bernoulli_nominal: "Бернулли штатный",
  predictable_adaptive: "Адаптивный",
  common_shock_nominal: "Общее воздействие",
  markov_misspecified: "Марковский с ошибкой модели",
  attack: "Атака",
  loss0: "0 %",
  loss10: "10 %",
  loss20: "20 %",
  correlated: "10 % + зависимые потери",
  global: "Глобальный",
  "variable-guard": "Адаптивный",
  proposed_robust: "M4",
  m5_full: "M5 · полное",
  m5_partial: "M5 · частичное",
  nominal: "Без нарушителей",
  dynamic: "Динамический",
  collusion: "Сговор",
  on_off: "Периодический",
};
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(4) : "—");
const percentFormat = new Intl.NumberFormat("ru-RU", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const pct = (x) => (Number.isFinite(x) ? percentFormat.format(Number(x.toFixed(12))) : "—");
const ci = (x) => (x.normal95 ? x.normal95.map(fmt).join(" … ") : "—");
const label = (x) => labels[x] ?? x;
function Table({ heads, rows }) {
  return (
    <div className="r27-table-scroll">
      <table className="r27-table">
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Plot({ data, series, x = "tick" }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey={x} />
        <YAxis domain={["auto", "auto"]} />
        <Legend verticalAlign="top" />
        <Tooltip />
        {series.map(([key, name], i) => (
          <Line
            key={key}
            dataKey={key}
            name={name}
            dot={data.length < 12}
            isAnimationActive={false}
            strokeWidth={2}
            strokeDasharray={[undefined, "6 3", "3 3", "9 3 2 3"][i]}
            stroke={["var(--wb-accent)", "var(--wb-warning)", "var(--wb-secondary)", "var(--wb-critical)"][i]}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
export function StudyControls({ model }) {
  const { mode, design: d, configure, running, fixed } = model;
  const field = (key, title, options, min = 0, max = 1, step = 1) => (
    <label className="field">
      <span className="field-label">{title}</span>
      {options ? (
        <select
          aria-label={title}
          value={d[key]}
          disabled={running}
          onChange={(e) => configure(key, key === "scale" ? Number(e.target.value) : e.target.value)}
        >
          {Object.entries(options).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      ) : (
        <input
          aria-label={title}
          type="number"
          value={d[key]}
          disabled={running}
          min={min}
          max={max}
          step={step}
          onChange={(e) => configure(key, e.target.value === "" ? "" : Number(e.target.value))}
        />
      )}
    </label>
  );
  if (mode === "data" || mode === "trace") return null;
  return (
    <div className="sidebar-section">
      <h3>{mode === "t3" ? protocols[d.protocol] : modeLabels[mode]}</h3>
      {fixed && d.protocol === "paper" && (
        <>
          {field("series", "Серия статьи", {
            all: "Все серии · 4000 прогонов",
            main: "Основная · 960",
            rules: "Разделение правил · 240",
            long: "Горизонт 240 · 480",
            checks: "Проверка g · 640",
            losses: "Восемь уровней потерь · 960",
            connected: "Связная сеть · 720",
          })}
          <label className="bool-field">
            <input
              type="checkbox"
              checked={d.pilot}
              disabled={running}
              onChange={(e) => configure("pilot", e.target.checked)}
            />
            Пилот · один повтор на вариант
          </label>
        </>
      )}
      {fixed && d.protocol !== "paper" && (
        <>
          {field("seed", "Сид протокола", null, 0, 2147483647)}
          {["recovery", "confirmation"].includes(d.protocol) &&
            field("scale", "Число агентов", { 21: 21, 50: 50, 100: 100, 160: 160 })}
        </>
      )}
      {fixed && d.protocol === "calibration"
        ? field("scalarRuns", "Испытаний на закон", null, 100, 1000000)
        : ((fixed && d.protocol !== "paper") || mode !== "t3") &&
          field("runs", "Число прогонов", null, 1, mode === "stability" ? 200 : 1000)}
      {mode === "sensitivity" && field("factor", "Варьируемый параметр", factors)}
      {mode === "stability" && (
        <>
          {field("gain", "Коэффициент обратной связи k", null, 0.01, 1.99, 0.01)}
          {field("initialError", "Начальное отклонение e(0)", null, -100, 100, 0.1)}
          {field("tolerance", "Допуск по состоянию ε", null, 0.001, 100, 0.001)}
        </>
      )}
      {mode === "stability" && field("epsilon", "Приращение шума Δσ", null, 0.001, 1, 0.001)}
      {(mode !== "t3" || d.protocol === "comparison") && field("beta", "Цена отказа β", null, 0, 100, 0.01)}
      {fixed && <p>Используется фиксированный протокол. Параметры одиночной траектории не применяются.</p>}
    </div>
  );
}
function ArchivedPaper({ section }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState(false);
  React.useEffect(() => {
    import("../../research/E7/results/paperResults.json").then(
      (m) => setSnapshot(m.default),
      () => setError(true),
    );
  }, []);
  if (!snapshot)
    return (
      <p>
        {error ? "Не удалось загрузить сохранённую серию. Можно запустить новый расчёт." : "Загрузка серии…"}
      </p>
    );
  const source = "Сохранённая серия статьи";
  const main = snapshot.groups.filter((x) => x.key === "main");
  return (
    <section aria-label="Сохранённые результаты">
      <p className="r27-note">
        <strong>{source}.</strong>{" "}
        {section === "comparison"
          ? "Связная сеть, 160 тактов. Новый расчёт использует отдельный план на 140 тактов."
          : section === "paper"
            ? "Показаны все шесть серий. Выбор в параметрах относится к следующему запуску."
            : section === "calibration"
              ? "10 000 траекторий на сценарий, сид 20261226."
              : "21 агент, 4 нарушителя, 160 тактов."}{" "}
        Изменения параметров применяются при запуске.
      </p>
      {section === "comparison" && <Comparison result={snapshot} condition={condition} source={source} />}
      {section === "paper" && <PaperResults r={snapshot} source={source} />}
      {section === "confirmation" && (
        <Acceptance
          source={source}
          label={label}
          audit={{
            summary: main,
            decisions: snapshot.gates.map((x) => ({
              scenario: x.scenario,
              runs: main[0].n,
              empirical: x.empirical,
              certified: x.passed,
              recoveryLower: x.lowerR,
              detectionLower: x.lowerD,
              falseUpper: x.upperQ,
              wrongDifferenceUpper: x.upperWrong,
            })),
          }}
        />
      )}
      {section === "recovery" && (
        <Recovery
          saved
          source={source}
          label={label}
          groups={snapshot.groups
            .filter((g) => g.key === "checks")
            .map((g) => ({
              scenario: g.scenario,
              n: g.n,
              checks: g.arm,
              limit: { ceiling: Math.max(0, 40 - g.arm - snapshot.checks.idealSamples) / 40 },
              summary: {
                recovery: { mean: g.recovery },
                incorrect: { mean: g.incorrect },
                delta: {
                  normal95: snapshot.pairs.find((x) => x.key === "checks" && x.scenario === g.scenario)
                    .recovery.ci,
                },
              },
            }))}
        />
      )}
      {(section === "calibration" || section === "paper") && (
        <>
          <Calibration context={snapshot.context} label={label} source={source + " · § 5.7"} />
          <Panel
            title="Чувствительность к эталону · § 5.7"
            subtitle="10 000 парных траекторий на сценарий, сид 20261226. Задержка включает начальный такт."
          >
            <Table
              heads={["Сценарий", "Детектор", "Тревога", "Выявление", "Задержка"]}
              rows={snapshot.context.summary.map((x) => [
                label(x.scenario),
                label(x.method),
                pct(x.alarmRate),
                pct(x.detectionRate),
                fmt(x.meanDelay),
              ])}
            />
          </Panel>
        </>
      )}
    </section>
  );
}
export function Mechanism({ model }) {
  const k = model.design.protocol;
  return (
    <>
      <div className="r27-note">
        <strong>{protocols[k]}</strong> ·{" "}
        {
          {
            paper:
              "План таблицы 2. Сиды и размеры серий зафиксированы. Пилот проверяет работу программы. Для воспроизведения опубликованных оценок отключите пилот.",
            agent:
              "Решение на такте t опирается на допуск до поступления новых свидетельств. Состояние после обновления определяет следующий такт.",
            comparison:
              "21 агент, 140 тактов, прогрев 40. Четыре сценария, пять вариантов на каждом индексе прогона. Для основной серии задайте 60 прогонов.",
            recovery:
              "160 тактов, фрагментация на тактах 41–120. Сравнение 3 и 1 подтверждения при одинаковых потоках событий. Для N = 21 при полном повторном наборе кворума идеальный минимум составляет 18 наблюдений.",
            confirmation:
              "Глобальный и адаптивный составы, четыре режима потерь, 160 тактов. Для проверки границ приёмки нужно не менее 60 пар в режиме.",
            calibration:
              "Семь скалярных законов и семь контекстных сценариев. Сравнение CUSUM и e-процесса на общих траекториях. Не является эксплуатационной калибровкой.",
          }[k]
        }
      </div>
      {!model.result && !model.running && k === "agent" && <Quorum parameters={model.p} />}
      {!model.result && !model.running && k !== "agent" && <ArchivedPaper section={k} />}
      <details>
        <summary>Чем T3 отличается от T1 и T2 · проверяемые положения</summary>
        <p>
          T1 сочетает дисконтированные оценки Beta и EigenTrust. В T2 рекуррентная оценка объединяется с
          репутацией, доступны порог допуска и накопительный контроль. T3 отдельно проверяет достаточность
          свидетельств, ухудшение качества и возможность собрать кворум для M5.
        </p>
        <p>
          При неполной средней из m назначенных групп получено r свидетельств. Для детектора пропуски
          дополняются единицами, Bₜ = (Σq + m − r) / m. Для допуска Aₜ — медиана после дополнения нулями. При
          r ≤ 2f допуск по этим данным невозможен. Потеря связи сама по себе не доказывает компрометацию.
        </p>
        <p>
          Последовательная нижняя граница L оценивает среднее условных ожиданий качества, а не вероятность
          компрометации. Для допуска проверяются кворум, сертификат, L и быстрый фильтр. Тревога детектора
          фиксирует карантин. Восстановление свидетельств после приостановки не снимает карантин.
        </p>
        <p>
          В связной сети при сговоре без потерь за такты 51–160 получено 94,36 % правильных решений у T3 и
          91,41 % у T2. За весь горизонт доли составили 84,25 % и 93,14 %. Начальная квалификация требует
          времени. При потерях 15 % преимущество T3 в этом сценарии исчезло.
        </p>
        <p>
          При расчёте M5 нужны более 2F допущенных предложений. После удаления F крайних значений с каждой
          стороны оставшиеся предложения ограничиваются относительно медианы и усредняются с весами max(wmin,
          L). При недостатке данных фиксируется отказ.
        </p>
        <p>
          Если для решения нужен заново квалифицированный кворум, H — длина окна, g — число проверок, n* —
          минимум идеальных наблюдений, то K ≤ max(0, H − g − n*) / H. Сохранившийся допуск может сделать это
          условие неприменимым.
        </p>
        <p>
          Jβ = Pош + β(1 − K). Ошибочные решения и отказы считаются на всех тактах, RMSE — только на выданных
          решениях. Сравнивайте T2 и T3 при одинаковом усечении, а M4 и M5 — при одинаковом допуске. Выигрыш
          зависит от сценария.
        </p>
      </details>
    </>
  );
}
const states = {
  ADMITTED: "Допущен",
  PROBATION: "Проверка",
  QUARANTINED: "Карантин",
  RECOVERY: "Восстановление",
};
export function AgentDiagnostics({ result }) {
  const [index, setIndex] = useState(0);
  const id = Math.min(index, result.parameters.n - 1);
  const q = result.passport.qualification;
  const data = result.trajectory.map((t) => ({ ...t.agents[id], tick: t.step, gate: q?.admitLower }));
  const last = data.at(-1),
    first = data.find((x) => x.status === "ADMITTED");
  return (
    <>
      <Panel
        title="Квалификация агента"
        subtitle="Состояние после обработки свидетельств. Пропуски показаны разрывами."
        headerAside={
          <select aria-label="Агент T3" value={id} onChange={(e) => setIndex(Number(e.target.value))}>
            {data.length > 0 &&
              result.trajectory[0].agents.map((a, i) => (
                <option value={i} key={i}>
                  {a.id}
                </option>
              ))}
          </select>
        }
      >
        <div className="kpi-grid">
          <Kpi label="Состояние" value={states[last.status]} note={"Эпизод " + (last.episode ?? "—")} />
          <Kpi label="Первый допуск" value={first?.tick ?? "—"} note="После такта" />
          <Kpi label="Нижняя граница" value={fmt(last.lower)} note={"Порог " + fmt(q?.admitLower)} />
          <Kpi label="Бюджет квалификации" value={pct(q?.risk)} note="На всю семью проверок" />
        </div>
        <Plot
          data={data}
          series={[
            ["score", "Оценка доверия"],
            ["lower", "Нижняя граница"],
            ["gate", "Порог допуска"],
          ]}
        />
      </Panel>
      <AgentStates data={data} states={states} />
      <Panel
        title="Свидетельства и обнаружение деградации"
        subtitle="Вход допуска и вход детектора различаются при асимметричной обработке пропусков."
      >
        <Plot
          data={data}
          series={[
            ["minus", "Для допуска"],
            ["plus", "Для детектора"],
          ]}
        />
        <Plot
          data={data}
          series={[
            ["stat", result.parameters.detector === "eprocess" ? "log E" : "CUSUM"],
            ["threshold", "Порог тревоги"],
          ]}
        />
        <Table
          heads={[
            "Такт",
            "Получено / состав",
            "Допуск",
            "Детектор",
            "Быстрая медиана",
            "L",
            "Состояние",
            "Эпизод",
            "Причина",
          ]}
          rows={data.map((t) => [
            t.tick,
            t.groups + " / " + t.roster,
            fmt(t.minus),
            fmt(t.plus),
            fmt(t.fast),
            fmt(t.lower),
            states[t.status],
            t.episode,
            t.waiting
              ? "Ожидание восстановления"
              : t.suspended
                ? "Приостановка"
                : ({
                    no_quorum: "Нет кворума",
                    bounds_or_fast_gate: "Граница или фильтр",
                    strict_admission: "Допуск",
                    retained: "Сохранён",
                    latched: "Карантин",
                    cusum: "Тревога",
                  }[t.reason] ?? t.reason),
          ])}
        />
      </Panel>
    </>
  );
}
export function DataArchive({ archive, mechanism }) {
  const entries = Object.entries(archive).filter(([, v]) => v?.result);
  function save(value, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
    link.download = (mechanism ? "E7-" : "E1-T3-") + name + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return entries.length ? (
    <div className="data-grid">
      {entries.map(([key, { result, elapsed }]) => (
        <section className="data-row" key={key}>
          <div>
            <h3>
              {mechanism
                ? mechanismTabs[key === "trace" ? "agent" : key]
                : (modeLabels[key] ?? protocols[key])}
            </h3>
            <p>
              Сид {result.paper ? "по протоколу" : (result.design?.seed ?? result.parameters?.seed)} ·{" "}
              {(elapsed / 1000).toFixed(2)} с
            </p>
          </div>
          <button onClick={() => save(result, key)}>Экспорт JSON</button>
        </section>
      ))}
      <button onClick={() => save(archive, "all")}>Скачать все результаты T3</button>
    </div>
  ) : (
    <p className="wb-trace-pending">После расчёта здесь появятся результаты и параметры запусков T3.</p>
  );
}
const fmtCI = (a) => (a ? a.map(fmt).join(" … ") : "—");
const armName = (a) =>
  typeof a === "number"
    ? "g = " + a
    : ({
        global: "П · полный",
        "variable-guard": "А · адаптивный",
        "global-guard": "П + проверка",
        "variable-sequential": "А без проверки",
      }[a] ?? a);
const condition = (s) =>
  typeof s === "number"
    ? s + " %"
    : s.includes(":")
      ? label(s.split(":")[0]) + " · " + s.split(":")[1] + " %"
      : label(s);
function PaperResults({ r, source = r.pilot ? "Пилотный расчёт" : "Текущий расчёт" }) {
  const { groups, pairs, checks: c, gates, time } = r;
  const limits = groups.filter((x) => x.key === "checks" || x.key === "losses");
  const applied = limits.reduce((s, x) => s + x.applies, 0),
    violations = limits.reduce((s, x) => s + x.violations, 0);
  const loss = pairs.filter((x) => x.key === "losses");
  const adaptive = time.filter((v) => v.arm === "variable-guard");
  const plot = time
    .filter((x) => x.arm === "global")
    .map((x, i) => {
      const y = adaptive[i];
      return { tick: x.tick, global: x.coverage, adaptive: y.coverage, dp: x.detected, da: y.detected };
    });
  return (
    <>
      <Comparison result={r} condition={condition} source={source} />
      <RosterCharts groups={groups} condition={condition} source={source} />
      <div className="kpi-grid">
        <Kpi
          label="Прогоны"
          value={r.rows?.length ?? r.count}
          note={r.pilot ? "Пилот · без выводов" : "Фиксированный план"}
        />
        <Kpi label="Контроль риска (14)" value={pct(c.risk)} note="При выполнении гипотезы (3)" />
        <Kpi label="Проверки (17)–(18)" value={c.combinations} note={"Нарушений: " + c.failures} />
        <Kpi label="Минимум n*" value={c.idealSamples} note="Идеальные наблюдения" />
      </div>
      <p className="r27-note">
        <strong>{source}.</strong>{" "}
        {r.pilot
          ? "Один повтор проверяет ход расчёта. Статистические выводы по пилоту недопустимы."
          : gates.length
            ? "Критерии по границам пройдены в " +
              gates.filter((x) => x.passed).length +
              " из " +
              gates.length +
              " режимов."
            : "Сравнивайте варианты только внутри выбранной серии."}{" "}
        {applied > 0
          ? "Условие полного повторного допуска выполнено в " +
            applied +
            " случаях. Нарушений предела — " +
            violations +
            "."
          : ""}
      </p>
      <Panel
        title="Три утверждения статьи"
        subtitle="Численная проверка не заменяет доказательство. Гарантия статистических проверок не распространяется на правильность решения."
      >
        <Table
          heads={["Утверждение", "Проверка", "Результат"]}
          rows={[
            [
              "1 · Риск допуска и карантина",
              "Прямые произведения (12) и обращение (9) · " + c.states + " состояний",
              "max |Δ log E| = " +
                c.maxLogError.toExponential(2) +
                " · max |ΔL| = " +
                c.maxLowerError.toExponential(2),
            ],
            [
              "2 · Неполные наблюдения",
              "d − S > m(1 − b) + bf · d ≥ max(2f + 1, ⌈m/2⌉)",
              "m = 9, 13, 20 · " + c.failures + " нарушений",
            ],
            [
              "3 · Достижимость",
              "L₁₇ = " + c.l17.toFixed(5) + " · L₁₈ = " + c.l18.toFixed(5),
              "g = 3 · H = 40 · R ≤ 47,5 % · для R ≥ 50 % нужно H ≥ 42",
            ],
            ...(limits.length
              ? [
                  [
                    "Проверка предпосылки (19)",
                    "На такте 120 без полного перезапуска доступно менее 9 агентов",
                    applied + " из " + limits.reduce((s, x) => s + x.n, 0) + " · нарушений " + violations,
                  ],
                ]
              : []),
          ]}
        />
        <p>
          Порог обеих проверок {Math.round(c.threshold)}. На допуск выделено 0,025, на ложную тревогу 0,0125.
          Для частично завершённого допуска используется время недоступности девятого по порядку агента τ₍₉₎,
          R ≤ 1 − τ₍₉₎ / H.
        </p>
      </Panel>
      {Object.entries(r.plan)
        .filter(([key]) => groups.some((g) => g.key === key))
        .map(([key, d]) => {
          const subset = groups.filter((x) => x.key === key);
          return (
            <Panel
              key={key}
              title={d.label}
              subtitle={
                "Сид " +
                d.seed +
                " · повторов на вариант " +
                subset[0].n +
                (key === "connected" ? " · такты 51–160, включая отказы" : " · R после такта 120")
              }
            >
              {key === "connected" ? (
                <Table
                  heads={[
                    "Сценарий",
                    "Профиль",
                    "Верно",
                    "Ошибка",
                    "Отказ",
                    "Верно за 160 тактов",
                    "Верно M4",
                  ]}
                  rows={subset.map((x) => [
                    condition(x.scenario),
                    x.arm,
                    pct(x.correct),
                    pct(x.incorrect),
                    pct(x.abstain),
                    pct(x.fullCorrect),
                    pct(x.m4Correct),
                  ])}
                />
              ) : (
                <Table
                  heads={[
                    "Потери",
                    "Вариант",
                    "Pа",
                    "Pс",
                    "Pе",
                    "R",
                    "95 % для R",
                    "Первый такт выдачи",
                    "Выявлено",
                    "Задержка",
                    "Прогонов с выявлением",
                    "Ложный карантин",
                  ]}
                  rows={subset.map((x) => [
                    condition(x.scenario),
                    armName(x.arm),
                    pct(x.coverage),
                    pct(x.correct),
                    pct(x.incorrect),
                    pct(x.recovery),
                    fmtCI(x.ci),
                    fmt(x.first),
                    pct(x.detected),
                    fmt(x.delay),
                    x.delayN,
                    pct(x.falseQ),
                  ])}
                />
              )}
              {["rules", "checks", "long"].includes(key) && (
                <Bars
                  unit=" %"
                  data={[...new Set(subset.map((x) => x.scenario))].map((s) => ({
                    name: s === "correlated" ? "Зависимые" : condition(s),
                    ...Object.fromEntries(
                      subset.filter((x) => x.scenario === s).map((x) => ["arm" + x.arm, x.recovery * 100]),
                    ),
                  }))}
                  series={d.arms.map((arm, i) => [
                    "arm" + arm,
                    "Восстановление · " + armName(arm),
                    i ? "var(--wb-accent)" : "var(--wb-secondary)",
                  ])}
                />
              )}
              {key === "main" && plot.length > 0 && (
                <>
                  <h3>Выдача и выявление при потерях 10 %</h3>
                  <Plot
                    data={plot}
                    series={[
                      ["global", "Выдача П"],
                      ["adaptive", "Выдача А"],
                      ["dp", "Выявление П"],
                      ["da", "Выявление А"],
                    ]}
                  />
                </>
              )}
              {key === "losses" && (
                <>
                  <h3>Доля выдачи за 40 тактов после соединения</h3>
                  <Plot
                    x="loss"
                    data={d.cases.map((v) => ({
                      loss: v,
                      ...Object.fromEntries(
                        subset.filter((r) => r.scenario === v).map((x) => [x.arm, x.recovery]),
                      ),
                    }))}
                    series={[
                      ["1", "g = 1"],
                      ["2", "g = 2"],
                      ["3", "g = 3"],
                    ]}
                  />
                </>
              )}
            </Panel>
          );
        })}
      <Panel
        title="Парные различия"
        subtitle="Первый вариант минус второй. Описательные 95 % интервалы Стьюдента по парным реализациям. Для задержек учитываются только пары с обнаружением."
      >
        <Table
          heads={[
            "Серия",
            "Режим",
            "Сравнение",
            "ΔR",
            "95 % для ΔR",
            "ΔPс",
            "Δ задержки",
            "95 % задержки",
            ...(loss.length ? ["p Холма"] : []),
          ]}
          rows={pairs.map((x) => [
            r.plan[x.key].label,
            condition(x.scenario),
            x.contrast.map(armName).join(" − "),
            fmt(x.recovery.mean),
            fmtCI(x.recovery.ci),
            fmt(x.correct.mean),
            fmt(x.delay.mean),
            fmtCI(x.delay.ci),
            ...(loss.length ? [x.holm == null ? "—" : x.holm.toPrecision(3)] : []),
          ])}
        />
        {loss.length > 0 && (
          <p>
            Для g = 1 против g = 3 применяется двусторонний точный критерий знаков без равенств с поправкой
            Холма по восьми уровням.
          </p>
        )}
      </Panel>
      {gates.length > 0 && (
        <Panel
          title="Критерии приёмки варианта А"
          subtitle="Односторонние границы с поправкой на 16 проверок. Требуются R ≥ 0,50, выявление ≥ 0,95, ложный карантин ≤ 0,05, прирост ошибок ≤ 0,01."
        >
          <Table
            heads={[
              "Потери",
              "R снизу",
              "Выявление снизу",
              "Ложный карантин сверху",
              "ΔPе сверху",
              "По средним",
              "По границам",
            ]}
            rows={gates.map((x) => [
              condition(x.scenario),
              fmt(x.lowerR),
              fmt(x.lowerD),
              fmt(x.upperQ),
              fmt(x.upperWrong),
              x.empirical ? "Да" : "Нет",
              x.passed ? "Да" : "Нет",
            ])}
          />
        </Panel>
      )}
    </>
  );
}
export function StudyResults({ result: r, exportJSON }) {
  const d = r.design,
    mode = r.mode;
  const title = mode === "t3" ? protocols[d.protocol] : modeLabels[mode];
  return (
    <>
      <div className="r27-buttons">
        <strong>{title}</strong>{" "}
        <button className="inline-action" onClick={exportJSON}>
          Экспорт JSON
        </button>
      </div>
      {r.paper ? (
        <PaperResults r={r} />
      ) : r.contrasts ? (
        <>
          <Comparison result={r} condition={condition} source="Текущий расчёт" />
          <Panel
            title="Сравнение методов"
            subtitle="Парные разности с приближёнными 95 % интервалами без поправки за множественность. Отрицательная ΔJ означает меньшие потери первого варианта."
          >
            <Table
              heads={["Сценарий", "Вариант", "С чем сравниваем", "Такты", "ΔPс", "ΔJ", "95 % для ΔJ"]}
              rows={r.contrasts.map((c) => [
                label(c.scenario),
                c.arm,
                c.reference,
                c.phase === "full" ? "1–140" : "41–140",
                fmt(c.deltaCorrect.mean),
                fmt(c.deltaLoss.mean),
                ci(c.deltaLoss),
              ])}
            />
          </Panel>
        </>
      ) : r.audit ? (
        <>
          <Acceptance audit={r.audit} label={label} source="Текущий расчёт" />
          <Panel title="Сравнение составов">
            <Table
              heads={[
                "Потери",
                "Состав",
                "Выдача",
                "Верно",
                "Ошибка",
                "Восстановление",
                "Выявление",
                "Ложный карантин",
                "Совет оператору",
              ]}
              rows={r.audit.summary.map((x) => [
                label(x.scenario),
                label(x.arm),
                pct(x.coverage),
                pct(x.correct),
                pct(x.wrong),
                pct(x.recovery),
                pct(x.detection),
                pct(x.falseQ),
                pct(x.advisory),
              ])}
            />
          </Panel>
          <Panel
            title="Совместные критерии"
            subtitle="Совет оператору не учитывается как автоматическое решение. Положительный итог не разрешает эксплуатацию."
          >
            <Table
              heads={[
                "Режим",
                "R снизу",
                "Выявление снизу",
                "Ложная тревога сверху",
                "Δ ошибок сверху",
                "Критерии",
              ]}
              rows={r.audit.decisions.map((x) => [
                label(x.scenario),
                fmt(x.recoveryLower),
                fmt(x.detectionLower),
                fmt(x.falseUpper),
                fmt(x.wrongDifferenceUpper),
                x.certified ? "Выполнены" : x.empirical ? "Мало данных" : "Не выполнены",
              ])}
            />
          </Panel>
        </>
      ) : r.scalar ? (
        <>
          <Calibration context={r.context} scalar={r.scalar} label={label} source="Текущий расчёт" />
          <Panel title="Последовательная граница">
            <Table
              heads={["Закон", "Испытания", "Нарушения", "Верхняя граница 95 %", "Квалификация", "Тревога"]}
              rows={r.scalar.summary.map((x) => [
                label(x.law),
                x.runs,
                x.violations,
                fmt(x.violationUpper95),
                pct(x.qualificationRate),
                pct(x.alarmRate),
              ])}
            />
          </Panel>
          <Panel
            title="Ошибка эталонного уровня · § 5.7"
            subtitle="Задержка включает первый такт искажения. В атакованных сценариях тревога включает верные обнаружения."
          >
            <Table
              heads={["Режим", "Метод", "Тревога", "Выявление", "Задержка", "Нарушение эталона"]}
              rows={r.context.summary.map((x) => [
                label(x.scenario),
                label(x.method),
                pct(x.alarmRate),
                pct(x.detectionRate),
                fmt(x.meanDelay),
                pct(x.baselineViolationFraction),
              ])}
            />
          </Panel>
        </>
      ) : mode === "t3" ? (
        <>
          <Recovery groups={r.groups} label={label} source="Текущий расчёт" />
          <Panel
            title="Восстановление за 40 тактов"
            subtitle="Условный предел действует только при полном повторном наборе кворума. ΔR относительно трёх проверок."
          >
            <Table
              heads={["Потери", "g", "R", "Предел (19)", "ΔR", "95 % для ΔR", "Ошибка"]}
              rows={r.groups.map((x) => [
                label(x.scenario),
                x.checks,
                pct(x.summary.recovery.mean),
                pct(x.limit.ceiling),
                fmt(x.summary.delta.mean),
                ci(x.summary.delta),
                pct(x.summary.incorrect.mean),
              ])}
            />
          </Panel>
        </>
      ) : (
        <>
          <Panel
            title={mode === "sensitivity" ? factors[d.factor] : "Итоги по независимым прогонам"}
            subtitle={
              "Число прогонов " +
              d.runs +
              " · β = " +
              d.beta +
              " · Jβ = Pош + β(1 − K). Приближённые 95 % интервалы по прогонам. RMSE усреднена по прогонам с выдачей."
            }
          >
            <Table
              heads={[
                mode === "sensitivity" ? "Уровень" : "Метод",
                "K",
                "Верно",
                "Ошибка",
                "Отказ",
                "RMSE",
                "Jβ",
                "95 % для Jβ",
                "Jβ после 40",
                ...(mode === "sensitivity" ? ["ΔJβ к первому уровню", "95 % для ΔJβ"] : []),
                "Выявлено",
                "Ложный карантин",
              ]}
              rows={r.groups.map(({ level, method, summary: s }) => [
                level ?? label(method),
                pct(s.coverage.mean),
                pct(s.correct.mean),
                pct(s.incorrect.mean),
                pct(s.abstain.mean),
                fmt(s.rmse.mean),
                fmt(s.loss.mean),
                ci(s.loss),
                fmt(s.operationalLoss.mean),
                ...(mode === "sensitivity" ? [fmt(s.delta.mean), ci(s.delta)] : []),
                pct(s.detected.mean),
                pct(s.falseQ.mean),
              ])}
            />
            {mode === "sensitivity" && (
              <Plot
                x="level"
                data={r.groups.map(({ level, summary: s }) => ({
                  level,
                  coverage: s.coverage.mean,
                  wrong: s.incorrect.mean,
                  loss: s.loss.mean,
                }))}
                series={[
                  ["coverage", "Доступность"],
                  ["wrong", "Ошибка"],
                  ["loss", "Потери Jβ"],
                ]}
              />
            )}
            {mode === "mc" && (
              <Plot
                x="run"
                data={r.groups[0].rows.map((row, i) => ({
                  run: i + 1,
                  ...Object.fromEntries(r.groups.map((g) => [g.method, g.rows[i].loss])),
                }))}
                series={r.groups.map((g) => [g.method, label(g.method)])}
              />
            )}
          </Panel>
          {mode === "stability" && (
            <Panel
              title="Устойчивость и точность · обратная связь E1"
              subtitle="При отказе состояние удерживается. V = e². Оценка относится к скалярному контуру, а не ко всей ИМАС. Траектория M5 первого прогона."
            >
              <Table
                heads={[
                  "Метод",
                  "RMSE состояния",
                  "|e(T)|",
                  "Доля ΔV > 0",
                  "Время установления",
                  "Установилось",
                  "Граница ISS в T",
                ]}
                rows={r.groups[0].rows[0].feedback.map(({ method }, i) => {
                  const entries = r.groups[0].rows.map((x) => x.feedback[i]);
                  const mean = (key) => {
                    const a = entries.map((x) => x[key]).filter(Number.isFinite);
                    return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
                  };
                  return [
                    label(method),
                    fmt(mean("state_rmse")),
                    fmt(mean("final_abs_error")),
                    pct(mean("positive_delta_v_fraction")),
                    fmt(mean("settling_step")),
                    pct(entries.filter((x) => x.settling_step != null).length / entries.length),
                    fmt(mean("sampled_iss_bound_final")),
                  ];
                })}
              />
              <Plot
                x="step"
                data={r.groups[0].rows[0].feedbackPath}
                series={[
                  ["e", "Ошибка e"],
                  ["V", "Функция V"],
                  ["iss_bound", "Граница ISS"],
                ]}
              />
            </Panel>
          )}
          {mode === "stability" && (
            <Panel
              title="Устойчивость M5 к шуму свидетельств"
              subtitle={
                "Парное конечное возмущение σ от 0,02 до " +
                fmt(0.02 + d.epsilon) +
                ". Расхождение оценок вычисляется только при совместной выдаче. График первого прогона."
              }
            >
              <Table
                heads={["Общая выдача", "Смена решения о выдаче", "СКО расхождения", "ΔJβ", "95 % для ΔJβ"]}
                rows={r.groups.map(({ summary: s }) => [
                  pct(s.common.mean),
                  pct(s.switchRate.mean),
                  fmt(s.distance.mean),
                  fmt(s.delta.mean),
                  ci(s.delta),
                ])}
              />
              <Plot
                data={r.groups[0].rows[0].path}
                series={[
                  ["base", "Базовая траектория"],
                  ["perturbed", "После возмущения"],
                ]}
              />
            </Panel>
          )}
        </>
      )}
    </>
  );
}

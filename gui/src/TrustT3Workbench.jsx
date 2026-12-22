import React, { useEffect, useRef, useState } from "react";
import { T3_WORKBENCH_DEFAULTS, T3_ARTICLE_PRESET } from "./trustT3/workbench.js";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import {
  ExperimentLayout,
  ExperimentProgress,
  ExperimentPanel as Panel,
  ExperimentKpi as Kpi,
} from "./ExperimentLayout.jsx";
import {
  StudyControls,
  StudyResults,
  AgentDiagnostics,
  DataArchive,
  Mechanism,
  defaults,
  modeLabels,
  protocols,
} from "./T3Research.jsx";
import { MotionProvider } from "./E1Motion.jsx";
const pct = (x) => (Number.isFinite(x) ? (100 * x).toFixed(2) + " %" : "—");
const num = (x) => (Number.isFinite(x) ? x.toFixed(5) : "—");
export function useT3Workbench(active, mode, section) {
  const protocol = section ?? "agent";
  const [p, setP] = useState(T3_WORKBENCH_DEFAULTS),
    [designs, setDesigns] = useState({});
  const [archive, setArchive] = useState({}),
    [running, setRunning] = useState(false),
    [error, setError] = useState(""),
    [interrupted, setInterrupted] = useState(false),
    [progress, setProgress] = useState(null);
  const fixed = mode === "t3" && protocol !== "agent";
  const key = fixed ? protocol : mode === "t3" ? "trace" : mode;
  const design = {
    ...defaults,
    protocol,
    seed: { comparison: 20261225, calibration: 20261226 }[key] ?? 20270118,
    ...designs[key],
  };
  const { result, elapsed } = running || interrupted || error ? {} : (archive[key] ?? {});
  const seed = section === "data" ? "—" : key === "paper" ? "по протоколу" : fixed ? design.seed : p.seed;
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) stop();
    clear();
  }, [active, mode, protocol]);
  useEffect(
    () => () => {
      ref.current?.terminate();
      ref.current = null;
    },
    [],
  );
  const stop = () => {
    ref.current?.terminate();
    ref.current = null;
    setRunning(false);
    setInterrupted(true);
  };
  const clear = () => {
    setProgress(null);
    setError("");
    setInterrupted(false);
  };
  const change = (key, value) => {
    setP((x) => (key === "preset" ? value : { ...x, [key]: value }));
    setArchive((old) => Object.fromEntries(Object.entries(old).filter(([id]) => id in protocols)));
    clear();
  };
  const configure = (name, value) => {
    clear();
    setDesigns((old) => ({ ...old, [key]: { ...old[key], [name]: value } }));
    setArchive((old) => ({ ...old, [key]: undefined }));
  };
  const reset = () => {
    if (section) {
      setArchive(old => ({ ...old, [key]: undefined }));
      setDesigns(old => ({ ...old, [key]: undefined }));
      if (!fixed) setP(T3_WORKBENCH_DEFAULTS);
      clear();
      return;
    }
    setDesigns({});
    setArchive({});
    setP(T3_WORKBENCH_DEFAULTS);
    clear();
  };
  const newSeed = () => (fixed ? configure : change)("seed", Math.floor(Math.random() * 2147483648));
  const start = () => {
    if (ref.current || mode === "data") return;
    clear();
    setRunning(true);
    const started = performance.now();
    try {
      const w = new Worker(new URL("./trustT3/workbench.worker.js", import.meta.url), { type: "module" });
      ref.current = w;
      const finish = () => {
        w.terminate();
        if (ref.current === w) {
          ref.current = null;
          setRunning(false);
          setProgress(null);
        }
      };
      w.onmessage = ({ data }) => {
        if (ref.current !== w) return;
        if (data.progress) {
          setProgress(data.progress);
          return;
        }
        if (data?.ok === true)
          setArchive((old) => ({
            ...old,
            [key]: { result: data.result, elapsed: performance.now() - started },
          }));
        else setError(data?.error ?? "Ошибка вычислительного потока");
        finish();
      };
      w.onerror = () => {
        if (ref.current !== w) return;
        setError("Ошибка запуска вычислительного потока T3");
        finish();
      };
      w.postMessage({ mode, p, design: { ...design, seed: key === "paper" ? 0 : seed } });
    } catch (e) {
      stop();
      setError(String(e?.message ?? e));
    }
  };
  const status = running
    ? "Выполняется"
    : error
      ? "Ошибка расчёта"
      : result
        ? "Расчёт завершён"
        : interrupted
          ? "Расчёт прерван"
          : "Готов к запуску";
  const footer = progress
    ? `Прогоны: ${progress.completed} / ${progress.total}`
    : result?.trajectory
      ? `Шаги: ${result.trajectory.length} / ${p.horizon}`
      : protocols[section] ?? modeLabels[mode];
  return {
    section,
    mode,
    design,
    configure,
    archive,
    progress,
    footer,
    fixed,
    seed,
    p,
    result,
    error,
    running,
    interrupted,
    status,
    elapsed,
    change,
    start,
    stop,
    reset,
    newSeed,
  };
}

function T3Sidebar({ model, profileSelector, playIcon }) {
  const { p, change, start, running } = model;
  const fields = [
    ["n", "Число агентов", 3, 160],
    ["actualFaults", "Число нарушителей в генераторе", 0, Math.floor((p.n - 1) / 2)],
    ["badBound", "Проектная верхняя граница нарушителей", 0, Math.floor((p.n - 1) / 2)],
    ["horizon", "Горизонт, такты", 100, 300],
    ["seed", "Начальное значение генератора", 0, 2147483647],
  ];

  return (
    <aside className="sidebar r27-unified-settings">
      <div className="sidebar-scroll">
        <h2>Параметры</h2>
        {profileSelector && <h3>Параметры доверия</h3>}
        {profileSelector}
        {model.section === "data" && <p>Здесь собраны завершённые расчёты E7. Изменение параметров или сброс очищает результат только выбранного подраздела.</p>}
        <StudyControls model={model} />
        {!model.fixed && model.mode !== "data" && (
          <>
            <div className="sidebar-section">
              <h3>Параметры моделирования</h3>
              <button
                type="button"
                className="inline-action"
                disabled={running}
                onClick={() => change("preset", p.articleNetwork ? T3_WORKBENCH_DEFAULTS : T3_ARTICLE_PRESET)}
              >
                {p.articleNetwork ? "Вернуть исходные параметры" : "Применить вариант А из статьи"}
              </button>
              {p.articleNetwork && (
                <p>
                  Сеть статьи · устаревшие сообщения исключаются, качество нарушителя 0,05. Параметры можно
                  менять.
                </p>
              )}
              {fields.map(([key, label, min, max]) => (
                <label className="field" key={key}>
                  <span className="field-label">
                    <span className="field-term">{label}</span>
                  </span>
                  <input
                    data-testid={`t3-${key}`}
                    aria-label={label}
                    type="number"
                    min={min}
                    max={max}
                    step="1"
                    value={p[key]}
                    disabled={running}
                    onChange={(e) => change(key, e.target.value === "" ? "" : Number(e.target.value))}
                  />
                </label>
              ))}
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Сценарий</span>
                </span>
                <select
                  data-testid="t3-scenario"
                  aria-label="Сценарий"
                  value={p.scenario}
                  disabled={running}
                  onChange={(e) => change("scenario", e.target.value)}
                >
                  <option value="collusion">Сговор</option>
                  <option value="dynamic">Динамический</option>
                  <option value="on_off">Периодическое воздействие</option>
                  <option value="static_bias">Постоянное смещение</option>
                  <option value="subtle_bias">Малое смещение</option>
                </select>
              </label>
            </div>
            <div className="sidebar-section">
              <h3>Обнаружение и наблюдатели</h3>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Детектор</span>
                </span>
                <select
                  data-testid="t3-detector"
                  aria-label="Детектор"
                  value={p.detector}
                  disabled={running}
                  onChange={(e) => change("detector", e.target.value)}
                >
                  <option value="fixed">Фиксированный CUSUM</option>
                  <option value="cusum">Контекстный CUSUM (исследование)</option>
                  <option value="eprocess">Контекстный e-процесс (исследование)</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Статистика детектора</span>
                </span>
                <select
                  data-testid="t3-contextStatistic"
                  aria-label="Статистика детектора"
                  value={p.contextStatistic}
                  disabled={running}
                  onChange={(e) => change("contextStatistic", e.target.value)}
                >
                  <option value="median">Групповая медиана</option>
                  <option value="boundedMean">Средняя с учётом границы нарушителей</option>
                  <option value="sparseMean">Средняя с консервативной обработкой пропусков</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Состав наблюдателей</span>
                </span>
                <select
                  data-testid="t3-rosterMode"
                  aria-label="Состав наблюдателей"
                  value={p.rosterMode}
                  disabled={running}
                  onChange={(e) => change("rosterMode", e.target.value)}
                >
                  <option value="global">Глобальный</option>
                  <option value="local">Локальный фиксированный</option>
                  <option value="hybrid">Гибридный фиксированный</option>
                  <option value="bank">Банк фиксированных составов (T3.14)</option>
                  <option value="adaptive">Единый адаптивный состав (T3.15)</option>
                  <option value="variable">Переменная размерность (T3.16, исследование)</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Размер состава (0 — автоматически)</span>
                </span>
                <input
                  data-testid="t3-rosterSize"
                  type="number"
                  min="0"
                  max={p.n - 1}
                  step="1"
                  value={p.rosterSize}
                  disabled={running || p.rosterMode === "global" || p.rosterMode === "variable"}
                  onChange={(e) => change("rosterSize", Number(e.target.value))}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Память доставки адаптивного состава (0–0,99)</span>
                </span>
                <input
                  data-testid="t3-adaptiveMemory"
                  type="number"
                  min="0"
                  max=".99"
                  step=".05"
                  value={p.adaptiveMemory}
                  disabled={running || !["adaptive", "variable"].includes(p.rosterMode)}
                  onChange={(e) => change("adaptiveMemory", Number(e.target.value))}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Квалификация переменного состава</span>
                </span>
                <select
                  data-testid="t3-variableWindow"
                  value={p.variableWindow}
                  disabled={running || p.rosterMode !== "variable"}
                  onChange={(e) => change("variableWindow", Number(e.target.value))}
                >
                  <option value={0}>Отложенная повторная квалификация</option>
                  <option value={24}>Скользящее окно 24 такта</option>
                  <option value={32}>Скользящее окно 32 такта</option>
                  <option value={40}>Скользящее окно 40 тактов</option>
                </select>
              </label>
            </div>
            <div className="sidebar-section">
              <h3>Доставка и восстановление</h3>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Порог восстановления общей доставки</span>
                </span>
                <input
                  data-testid="t3-restartDeliveryFloor"
                  type="number"
                  min="0"
                  max="1"
                  step=".05"
                  value={p.restartDeliveryFloor}
                  disabled={running || p.rosterMode !== "variable" || p.variableWindow !== 0}
                  onChange={(e) => change("restartDeliveryFloor", Number(e.target.value))}
                />
              </label>
              <label className="bool-field">
                <input
                  data-testid="t3-advisory"
                  type="checkbox"
                  checked={p.advisory}
                  disabled={running}
                  onChange={(e) => change("advisory", e.target.checked)}
                />
                <span className="bool-label">
                  <span className="field-term">
                    Деградированная рекомендация оператору (без автоматического допуска)
                  </span>
                </span>
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Ожидание отсутствующих свидетельств</span>
                </span>
                <input
                  data-testid="t3-missingPatience"
                  type="number"
                  min="3"
                  max={p.horizon}
                  step="1"
                  value={p.missingPatience}
                  disabled={running}
                  onChange={(e) => change("missingPatience", Number(e.target.value))}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Подтверждения восстановления</span>
                </span>
                <input
                  data-testid="t3-restartGoodTicks"
                  type="number"
                  min="1"
                  max={p.horizon}
                  step="1"
                  value={p.restartGoodTicks}
                  disabled={running}
                  onChange={(e) => change("restartGoodTicks", Number(e.target.value))}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  <span className="field-term">Вероятность потери сообщения (0–1)</span>
                </span>
                <input
                  data-testid="t3-messageLoss"
                  type="number"
                  min="0"
                  max="1"
                  step=".01"
                  value={p.messageLoss}
                  disabled={running}
                  onChange={(e) => change("messageLoss", Number(e.target.value))}
                />
              </label>
            </div>
            <div className="sidebar-section">
              <h3>Сетевые и контекстные воздействия</h3>
              <label className="bool-field">
                <input
                  data-testid="t3-partitionStress"
                  type="checkbox"
                  checked={p.partitionStress}
                  disabled={running}
                  onChange={(e) => change("partitionStress", e.target.checked)}
                />
                <span className="bool-label">
                  <span className="field-term">
                    Фрагментация сети на тактах 41–{p.articleNetwork ? 120 : 100}
                  </span>
                </span>
              </label>
              <label className="bool-field">
                <input
                  data-testid="t3-dynamicTopology"
                  type="checkbox"
                  checked={p.dynamicTopology}
                  disabled={running}
                  onChange={(e) => change("dynamicTopology", e.target.checked)}
                />
                <span className="bool-label">
                  <span className="field-term">Случайная смена доменов фрагментации каждые 20 тактов</span>
                </span>
              </label>
              <label className="bool-field">
                <input
                  data-testid="t3-freshTopology"
                  type="checkbox"
                  checked={p.freshTopology}
                  disabled={running || !p.dynamicTopology}
                  onChange={(e) => change("freshTopology", e.target.checked)}
                />
                <span className="bool-label">
                  <span className="field-term">
                    Новая случайная фрагментация вместо конечного набора доменов
                  </span>
                </span>
              </label>
              <label className="bool-field">
                <input
                  data-testid="t3-restartUnqualified"
                  type="checkbox"
                  checked={p.restartUnqualified}
                  disabled={running}
                  onChange={(e) => change("restartUnqualified", e.target.checked)}
                />
                <span className="bool-label">
                  <span className="field-term">Повторная квалификация после ранней деградации</span>
                </span>
              </label>
              <label className="bool-field">
                <input
                  data-testid="t3-contextUncertain"
                  type="checkbox"
                  checked={p.contextUncertain}
                  disabled={running}
                  onChange={(e) => change("contextUncertain", e.target.checked)}
                />
                <span className="bool-label">
                  <span className="field-term">
                    Заранее объявленная неопределённость контекста (номинальный или деградированный)
                  </span>
                </span>
              </label>
              <label className="bool-field">
                <input
                  data-testid="t3-contextStress"
                  type="checkbox"
                  checked={p.contextStress}
                  disabled={running}
                  onChange={(e) => change("contextStress", e.target.checked)}
                />
                <span className="bool-label">
                  <span className="field-term">Общая деградация качества на тактах 41–100</span>
                </span>
              </label>
            </div>
          </>
        )}
      </div>
      {model.mode !== "data" && (
        <button className="run-button" onClick={start} disabled={running}>
          {playIcon}
          {running ? "Выполняется…" : "Запустить эксперимент"}
        </button>
      )}
    </aside>
  );
}

const dash = { secondary: "6 3", warning: "3 3", critical: "9 3 2 3", success: "6 3" };
function TrajectoryChart({ data, series, continuous = false }) {
  return (
    <ResponsiveContainer width="100%" height={355}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="step" />
        {continuous ? <YAxis domain={["auto", "auto"]} /> : <YAxis allowDecimals={false} />}
        <Tooltip />
        <Legend verticalAlign="top" iconType="circle" iconSize={9} />
        {series.map(([key, name, tone]) => (
          <Line
            key={key}
            dataKey={key}
            name={name}
            stroke={`var(--wb-${tone})`}
            strokeDasharray={dash[tone]}
            strokeWidth={2}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export default function TrustT3Workbench({ navigation, model, profileSelector, playIcon }) {
  const { p, result, running, error, status, interrupted } = model;
  const full = result?.trajectory && result.rows.find((row) => row.method === "m5_full");
  const exportJSON = () => {
    if (!result) return;
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = "imas-t3-experiment.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <MotionProvider scope={model.section ? "E7" : "E1"} active={model.mode !== "data"} view={model.mode} running={running} result={result}>
      <ExperimentLayout
        studyId={model.section ? "mechanism" : "trust"}
        navigation={navigation}
        sidebar={<T3Sidebar model={model} profileSelector={profileSelector} playIcon={playIcon} />}
        title={modeLabels[model.mode]}
        description="Последовательная квалификация агентов и робастное коллективное решение. Расчёт выполняется независимо от T1 и T2."
        aiSectionVisible={model.section==="comparison"}
        aiResult={result}
        aiRunning={running}
        aiTitle="Сравнение механизмов доверия T1, T2 и T3"
        progress={
          <ExperimentProgress
            running={running}
            interrupted={interrupted && !error}
            progress={
              model.progress
                ? { ...model.progress, message: status }
                : {
                    message: status,
                    completed: result?.trajectory?.length ?? (result ? 1 : 0),
                    total: result?.trajectory ? p.horizon : 1,
                    percent: result ? 100 : 0,
                    indeterminate: running,
                  }
            }
          />
        }
        error={
          error ? (
            <div role="alert" className="error-banner">
              {error}
            </div>
          ) : null
        }
      >
        <div className="r27-note">
          <strong>Модель доверия T3</strong> · Синтетические данные. Контекстные границы не прошли
          эксплуатационную калибровку. Автоматическое принятие решений не разрешено.
        </div>
        {model.mode === "t3" && <Mechanism model={model} />}
        {!model.fixed && model.mode !== "data" && (
          <>
            {p.rosterMode === "variable" ? (
              <div className="r27-note">
                Выбор размера и состава до текущего наблюдения. Граница нарушителей неизменна. Скользящая
                квалификация расходует общий риск по всем возможным концам окон; отложенный режим ждёт
                восстановления общей доставки. Ни один вариант не разрешает эксплуатационное автоматическое
                решение.
              </div>
            ) : p.rosterMode === "adaptive" ? (
              <div className="r27-note">
                Состав фиксирован по размеру, но меняется по истории проверенной доставки, без использования
                текущих свидетельств. Один статистический процесс на агента; граница нарушителей не
                уменьшается. Накопленная оценка относится к выбранному потоку, а не к мгновенному доверию.
              </div>
            ) : p.rosterMode !== "global" ? (
              <div className="r27-note">
                Состав задаётся до начала моделирования по объявленным доменам связи. Глобальная граница
                нарушителей не уменьшается. Фиксированный состав не адаптируется к непредсказуемой смене
                топологии. Для банка доступен выбор только среди заранее заданных составов.
              </div>
            ) : null}
            {p.contextStatistic === "sparseMean" ? (
              <div className="r27-note">
                При неполной связи верхнее дополнение используется только в детекторе, нижняя медиана — только
                для допуска. Требуются различные зарегистрированные группы, заранее выбранный состав на
                текущий такт и обоснованный контекст.
              </div>
            ) : null}
            {p.contextStatistic === "boundedMean" ? (
              <div className="r27-note">
                Средняя требует полный фиксированный состав различных групп наблюдателей, контекстный детектор
                и обоснованную нижнюю границу. Пропуски не дают права на допуск.
              </div>
            ) : null}
            {p.actualFaults > p.badBound ? (
              <div className="r27-note">
                Проектная граница ниже фактического числа нарушителей: стресс-режим, гарантия полного усечения
                не применяется.
              </div>
            ) : null}
          </>
        )}
        {model.mode === "data" ? (
          <DataArchive archive={model.archive} mechanism={Boolean(model.section)} />
        ) : !result ? (
          <div className="wb-trace-pending" aria-busy={running}>
            {running
              ? "Идёт расчёт. Показатели появятся после получения результата."
              : `Запустите эксперимент · ${model.section ? protocols[model.section] : modeLabels[model.mode]}`}
          </div>
        ) : !result.trajectory ? (
          <StudyResults result={result} exportJSON={exportJSON} />
        ) : (
          <>
            {model.mode === "t3" && <AgentDiagnostics result={result} />}
            {full && (
              <div className="kpi-grid" aria-label="Показатели M5 с полным усечением">
                <Kpi label="Доступность M5" value={pct(full.decision_coverage)} note="Полное усечение" />
                <Kpi
                  label="Правильные решения"
                  value={pct(full.probability_correct)}
                  note="M5 за весь горизонт"
                />
                <Kpi label="RMSE M5" value={num(full.rmse_to_truth)} note="По принятым решениям" />
                <Kpi label="Обнаружение" value={pct(full.detection_rate)} note="M5 с полным усечением" />
              </div>
            )}
            <Panel
              title="Показатели полного горизонта"
              headerAside={
                <button className="inline-action" onClick={exportJSON}>
                  Экспорт JSON
                </button>
              }
            >
              <div className="r27-table-scroll">
                <table className="r27-table">
                  <thead>
                    <tr>
                      <th>Метод</th>
                      <th>Доступность</th>
                      <th>Правильные решения</th>
                      <th>Ошибка</th>
                      <th>Отказ</th>
                      <th>RMSE (принятые)</th>
                      <th>Задержка</th>
                      <th>Обнаружение</th>
                      <th>Ложный карантин</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r) => (
                      <tr key={r.method}>
                        <th>
                          {
                            {
                              proposed_robust: "M4",
                              m5_full: "M5, полное усечение",
                              m5_partial: "M5, частичное усечение",
                            }[r.method]
                          }
                        </th>
                        <td>{pct(r.decision_coverage)}</td>
                        <td>{pct(r.probability_correct)}</td>
                        <td>{pct(r.decision_coverage - r.probability_correct)}</td>
                        <td>{pct(1 - r.decision_coverage)}</td>
                        <td>{num(r.rmse_to_truth)}</td>
                        <td>{num(r.mean_detection_delay_steps)}</td>
                        <td>{pct(r.detection_rate)}</td>
                        <td>{r.false_honest_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                M5 с частичным усечением — исследовательский контроль, не обладает гарантией полного усечения.
                Пропущенные решения не заменяются нулём.
              </p>
            </Panel>
            <Panel title="Траектория коллективного решения" chartFrame>
              <TrajectoryChart
                data={result.trajectory}
                continuous
                series={[
                  ["truth", "Эталон", "secondary"],
                  ["m5_full", "M5, полное усечение", "accent"],
                  ["proposed_robust", "M4", "warning"],
                ]}
              />
            </Panel>
            <Panel title="Состояние допуска агентов" chartFrame>
              <TrajectoryChart
                data={result.trajectory}
                series={[
                  ["honest_admitted", "Штатные, допущены", "accent"],
                  ["byzantine_admitted", "Нарушители, допущены", "warning"],
                  ["honest_quarantined", "Штатные, карантин", "secondary"],
                  ["byzantine_quarantined", "Нарушители, карантин", "critical"],
                ]}
              />
            </Panel>
            {result.trajectory.some((x) => x.availability) ? (
              <>
                <Panel title="Диагностика доступности свидетельств" chartFrame>
                  <p>Потеря кворума или контекста не является доказательством компрометации.</p>
                  <TrajectoryChart
                    data={result.trajectory}
                    series={[
                      ["availability.noQuorum", "Нет кворума", "warning"],
                      ["availability.persistentQuorumLoss", "Устойчивая потеря кворума", "critical"],
                      ["availability.noContext", "Нет контекста", "secondary"],
                    ]}
                  />
                </Panel>
              </>
            ) : null}
            {result.passport.rosterBank ? (
              <>
                <Panel title="Выбор контура наблюдения (состояние после такта)" chartFrame>
                  <p>
                    Банк использует раздельную квалификацию; общий риск{" "}
                    {pct(result.passport.rosterBank.totalRisk)} распределён между{" "}
                    {result.passport.rosterBank.members.length} контурами. Карантин любого контура блокирует
                    допуск. Выбор действует со следующего такта.
                  </p>
                  <TrajectoryChart
                    data={result.trajectory}
                    series={[
                      ...result.passport.rosterBank.members.map((m, i) => [
                        `rosterBank.selected.${m.id}`,
                        m.id,
                        ["accent", "warning", "success"][i % 3],
                      ]),
                      ["rosterBank.vetoed", "Запрет всех контуров", "critical"],
                    ]}
                  />
                </Panel>
              </>
            ) : null}
            {result.passport.adaptiveRoster ? (
              <>
                <Panel title="Адаптация состава наблюдателей" chartFrame>
                  <p>
                    Общий бюджет {pct(result.passport.adaptiveRoster.totalRisk)};{" "}
                    {result.passport.adaptiveRoster.sizes
                      ? `допустимые размеры: ${result.passport.adaptiveRoster.sizes.join(", ")}`
                      : `размер состава ${result.passport.adaptiveRoster.groups}`}
                    ; выбор по телеметрии предыдущих тактов. Число замен суммируется по всем агентам.
                  </p>
                  <TrajectoryChart
                    data={result.trajectory}
                    series={[
                      ["adaptiveRoster.replacements", "Замены наблюдателей", "warning"],
                      ["adaptiveRoster.selectedObserved", "Получено в выбранных составах", "accent"],
                      ["adaptiveRoster.telemetryObserved", "Все проверенные доставки", "secondary"],
                    ]}
                  />
                </Panel>
              </>
            ) : null}
            {result.advisorySummary ? (
              <>
                <Panel title="Деградированный режим поддержки оператора" chartFrame>
                  <p>
                    Предложено рекомендаций: {result.advisorySummary.offered}; совпали с модельным эталоном:{" "}
                    {result.advisorySummary.correctOffline}; недоступны: {result.advisorySummary.unavailable}.
                    Эти значения не входят в доступность квалифицированных решений. Требуется независимая
                    проверка оператором.
                  </p>
                  <TrajectoryChart
                    data={result.trajectory}
                    continuous
                    series={[
                      ["advisory.value", "Рекомендация", "secondary"],
                      ["m5_full", "Квалифицированное решение", "accent"],
                    ]}
                  />
                </Panel>
              </>
            ) : null}
            {model.mode === "trace" && <AgentDiagnostics result={result} />}
            <details>
              <summary>Паспорт эксперимента</summary>
              <pre className="e2-json-preview">{JSON.stringify(result.passport, null, 2)}</pre>
            </details>
          </>
        )}
      </ExperimentLayout>
    </MotionProvider>
  );
}

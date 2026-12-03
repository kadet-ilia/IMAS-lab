import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import "./styles.css";
import { ResearchStudy, ResearchHelp } from "./Research2027.jsx";
import {MonteCarloPlanner} from "./MonteCarloPlanner.jsx";
import { TopologyPlayback,baselineReplay } from "./ExperimentVisuals.jsx";
import LyapunovPanel from "./LyapunovPanel.jsx";
import TrustAnalyticsPanel from "./TrustAnalyticsPanel.jsx";
import {decisionDomain} from "./trustPresentation.js";
import {T2_DEFAULTS} from "./trustArticleModel.js";
import {pairedEffect} from "./trustAnalytics.js";
import {traceMetric} from "./trustTraceDiagnostics.js";
import FigureExportPicker from "./FigureExportPicker.jsx";
import {runBrowserExperiment,stopBrowserExperiment} from "./trustBrowserClient.js";
import {validateConfig,TRUST_MODEL_VERSION} from "./trustEngine.js";
import {factorialRanges} from "./trustEngine.js";
import {CONTROLLER,PAIR,AGGREGATOR_METRICS,CONTROLLER_METRICS,PAIR_METRICS} from "./e1SensitivityP0.js";
import {formatE1Effect} from "./e1MonteCarlo.js";
import E1MonteCarloDashboard from "./E1MonteCarloDashboard.jsx";
import E1ScientificCampaignPanel from "./E1ScientificCampaignPanel.jsx";
import {defaultAttackPhases} from "./attackProfiles.js";
import {TRUST_METHOD_DEFINITIONS,TRUST_METHOD_IDS,TRUST_METHOD_LABELS,TRUST_METHOD_SHORT_LABELS,TRUST_METHOD_COLORS} from "./trustMethods.js";
import {MAX_STABILITY_STEPS} from "./phaseScheduling.js";
import {passportForStudy,METRIC_PASSPORT_VERSION} from "./metricPassport.js";
import {ExperimentLayout,ExperimentPanel as Panel,ExperimentKpi as Kpi,ExperimentParameterTooltip as ParameterTooltip,ExperimentProgress as ProgressStrip} from "./ExperimentLayout.jsx";

const METHODS=TRUST_METHOD_LABELS;
const SHORT_METHODS=TRUST_METHOD_SHORT_LABELS;

const COLORS = {
  ...TRUST_METHOD_COLORS,
  danger: "#ef6558",
  warning: "#f0be37",
  grid: "#e6eaef",
  violet: "#7657c8",
};

const DEFAULT_CONFIG = {
  ...T2_DEFAULTS,
  seed: 20260716,
  n_agents: 50,
  n_byzantine: 10,
  n_sybil_agents: 0,
  sybil_activation_step: 20,
  n_steps: 200,
  n_runs: 100,
  n_sensitivity_runs: 20,
  factorial_runs_per_point: 6,
  factorial_max_points: 64,
  bootstrap_samples: 1000,
  parallel_workers: 0,
  desired_action: 0.6,
  attack_start_step: 20,
  attack_direction: -1,
  honest_quality: 0.92,
  byzantine_quality: 0.1,
  honest_noise_sigma: 0.2,
  observer_noise_sigma: 0.02,
  static_bias: 4,
  subtle_bias: 0.65,
  collusion_bias: 1.5,
  on_off_period: 10,
  on_off_attack_steps: 4,
  trust_window_steps: 20,
  forgetting_factor: 0.95,
  initial_trust: 0.5,
  trust_prior_strength: 2,
  minimum_weight: 0.05,
  reputation_damping: 0.85,
  isolation_enabled: true,
  isolation_threshold: 0.25,
  isolation_patience: 3,
  minimum_evidence_steps: 8,
  isolation_cooldown_steps: 30,
  trim_each_side: 10,
  clip_radius: 1.25,
  safe_action_min: -2,
  safe_action_max: 2,
  correctness_tolerance: 0.5,
  network_enabled: false,
  network_topology: "complete",
  network_edge_probability: 0.25,
  small_world_neighbors: 4,
  small_world_rewire_probability: 0.1,
  message_loss_probability: 0,
  message_delay_min_steps: 0,
  message_delay_max_steps: 0,
  max_message_staleness_steps: 5,
  bandwidth_messages_per_step: 100000,
  partition_enabled: false,
  partition_start_step: 70,
  partition_end_step: 110,
  partition_fraction: 0.5,
  record_source_events: false,
  source_event_limit: 50000,
};

const PARAMETER_TOOLTIPS = {
  n_agents: "Общее число легитимных агентов в модели. Чем больше N, тем устойчивее честное большинство, но тем дольше расчет и сложнее сетевое взаимодействие.",
  n_byzantine: "Число византийских агентов, которые могут выдавать искаженные значения. Рост f повышает ошибку консенсуса и усложняет обнаружение атак.",
  n_steps: "Длительность одного прогона в дискретных шагах. Большое T лучше показывает динамику доверия, изоляции и восстановления после атаки.",
  n_runs: "Число независимых прогонов в серии Монте-Карло. Больше прогонов дают стабильнее статистику и доверительные интервалы, но увеличивают время расчета.",
  scenario: "Тип поведения нарушителей. Сценарий определяет форму атаки: постоянное смещение, слабое скрытое смещение, согласованную атаку или периодическое включение.",
  attack_start_step: "Шаг, с которого нарушители начинают искажать предложения. Более ранняя атака дольше влияет на доверие, репутацию и итоговую ошибку.",
  attack_intensity: "Готовый уровень силы атаки. Повышает величины смещений нарушителей, поэтому обычно снижает точность и вероятность правильного решения.",
  trust_window_steps: "Сколько последних шагов используется при оценке доверия. Большое окно сглаживает случайный шум, малое быстрее реагирует на смену поведения.",
  forgetting_factor: "В модели используется коэффициент сохранения прошлых свидетельств φ=1−λ. Поле «Скорость забывания (λ)» показывает 1−φ: увеличение λ ускоряет забывание, уменьшение — продлевает влияние старых наблюдений.",
  initial_trust: "Стартовое доверие к агентам до накопления свидетельств. Высокое значение медленнее наказывает нарушителей, низкое делает систему изначально осторожной.",
  minimum_weight: "Минимальный вес агента при агрегировании. Не дает полностью обнулить вклад агента, но слишком высокий минимум ослабляет защиту от нарушителей.",
  isolation_enabled: "Включает управляющую изоляцию после оценки свидетельств. Выключение позволяет анализировать вклад изоляции отдельно от выбора агрегатора, не отключая вычисление доверия.",
  isolation_threshold: "Порог локальной медианной Beta-оценки после получения свидетельств текущего такта (не смешанной репутации EigenTrust). Увеличение порога делает изоляцию более агрессивной.",
  isolation_patience: "Сколько раз подряд агент должен быть ниже порога перед изоляцией. Большое k уменьшает ложные срабатывания, но замедляет реакцию на атаку.",
  isolation_cooldown_steps: "Минимальное время до восстановления изолированного агента. Большое значение дольше удерживает нарушителей вне решения, но медленнее возвращает ошибочно изолированных.",
  network_enabled: "Включает ограничения сетевой доставки сообщений. При включении доверие строится только по доступным наблюдениям, поэтому потери и разделения сильнее влияют на результат.",
  n_sybil_agents: "Число ложных Sybil-идентичностей. Увеличивает эффективную долю нарушителей и может разрушить честное большинство.",
  sybil_activation_step: "Шаг появления Sybil-идентичностей. Поздняя активация проверяет, успела ли система накопить доверие до усиления атаки.",
  network_topology: "Структура связей между агентами. Топология влияет на доступность наблюдений, связность сети и скорость распространения искажений.",
  network_edge_probability: "Вероятность неориентированного ребра между двумя различными вершинами в G(N,p). Кольцевой остов не добавляется; при p=0 рёбра отсутствуют.",
  small_world_neighbors: "Число соседей в модели малого мира. Больше соседей повышает связность и надежность доставки, но приближает сеть к плотной.",
  small_world_rewire_probability: "Вероятность перенаправления ребер в топологии малого мира. Рост значения добавляет дальние связи и меняет баланс локальности и связности.",
  message_loss_probability: "Вероятность потери каждого сообщения. Рост потерь уменьшает число свидетельств, снижает качество доверия и может задерживать обнаружение.",
  message_delay_min_steps: "Минимальная задержка постановки предложения на доставку в шагах. Отдельные сообщения-свидетельства обрабатываются в текущем такте без собственной очереди задержек.",
  message_delay_max_steps: "Максимальная задержка предложений агентов. Задержки не применяются к свидетельствам; для них действуют потери и ограничение остаточной пропускной способности.",
  max_message_staleness_steps: "Максимальный возраст доставленного предложения относительно такта формирования. Устаревшие предложения исключаются из решения; свидетельства по отдельной очереди не переносятся.",
  bandwidth_messages_per_step: "Бюджет сообщений на такт: сначала расходуется на доставку накопленных предложений, остаток — на свидетельства. Непоместившиеся предложения остаются в очереди, свидетельства отклоняются.",
  partition_enabled: "Включает временное разделение сети на сегменты. Разделение снижает связность и проверяет устойчивость метода при частичной видимости.",
  partition_start_step: "Шаг начала разделения сети. Если разделение совпадает с атакой, влияние нарушителей обычно усиливается.",
  partition_end_step: "Шаг завершения разделения сети. Длинное разделение дольше ограничивает обмен наблюдениями.",
  partition_fraction: "Доля узлов в отделенном сегменте. Определяет масштаб нарушения связности и доставки сообщений.",
  bootstrap_samples: "Число bootstrap-перевыборок для интервалов сравнения методов. Больше выборок стабильнее, но медленнее.",
  parallel_workers: "Число параллельных браузерных Web Workers (не более 4). 0 — автоматический выбор в зависимости от доступных аппаратных ядер.",
  n_sensitivity_runs: "Число прогонов для каждой точки однофакторного анализа. Больше прогонов уменьшают случайный разброс оценки чувствительности.",
  factorial_runs_per_point: "Число прогонов на точку многофакторного плана. Повышает надежность оценки главных эффектов и взаимодействий.",
  factorial_max_points: "Допустимо 32 (ортогональный регулярный полуплан I=ABCDEF, разрешение VI) или 64 (полный двухуровневый план). Случайные подвыборки не допускаются, так как искажают оценки эффектов.",
  desired_action: "Истинное или желаемое скалярное действие, относительно которого считается ошибка. Сдвиг меняет базовую цель консенсуса.",
  honest_noise_sigma: "Стандартное отклонение шума корректных агентов. Больший шум затрудняет отличить честные ошибки от атаки.",
  reputation_damping: "Коэффициент демпфирования EigenTrust. Высокое значение сильнее учитывает сетевую репутацию, низкое быстрее ослабляет ее влияние.",
  minimum_evidence_steps: "Номер первого такта, с которого допускается управляющая изоляция. Это минимальное число прошедших шагов, а не требование получить столько индивидуальных свидетельств по каждому агенту.",
  trim_each_side: "Сколько крайних значений отбрасывается с каждой стороны при усеченном среднем. Рост повышает робастность к выбросам, но может терять полезные честные данные.",
  clip_radius: "Радиус ограничения выбросов вокруг центральной оценки. Малое значение жестче ограничивает экстремальные предложения, большое пропускает больше вариативности.",
  correctness_tolerance: "Допустимое отклонение от истинного действия для метрики правильного решения. Большой допуск повышает P(правильное решение), малый делает критерий строже.",
};

const SCENARIOS = [
  ["collusion", "Согласованная (злонамеренная координация)"],
  ["static_bias", "Постоянное сильное смещение"],
  ["subtle_bias", "Малозаметное смещение"],
  ["on_off", "Периодическая on-off-атака"],
  ["dynamic", "Фазовая динамическая атака (стандартный профиль)"],
];

const ATTACK_LEVELS = {
  low: { label: "Низкая", static_bias: 0.8, subtle_bias: 0.2, collusion_bias: 0.5 },
  medium: { label: "Средняя", static_bias: 2, subtle_bias: 0.4, collusion_bias: 0.9 },
  high: { label: "Высокая", static_bias: 4, subtle_bias: 0.65, collusion_bias: 1.5 },
};

const METRIC_LABELS = {
  rmse_to_truth: "RMSE",
  mae_to_truth: "MAE",
  probability_correct: "P(правильное решение)",
  consensus_error: "Ошибка консенсуса",
  detection_rate: "Полнота обнаружения",
  mean_detection_time_steps: "Время обнаружения",
  delivery_ratio: "Доля доставленных сообщений",
};

const FACTOR_LABELS = {
  n_byzantine: "Число нарушителей f",
  isolation_threshold: "Порог изоляции τiso",
  trust_window_steps: "Окно доверия",
  forgetting_factor: "Коэффициент забывания",
  attack_intensity_multiplier: "Интенсивность атаки",
  honest_noise_sigma: "Шум корректных агентов",
};

function Icon({ name }) {
  const paths = {
    play: <path d="M7 4.8 18.4 12 7 19.2Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />,
    stop: <rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" />,
    reset: <path d="M5 8V4m0 0h4M5 4l3.2 3.2A7 7 0 1 1 5.6 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
    seed: <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
    download: <path d="M12 3v11m0 0 4-4m-4 4-4-4M5 18v2h14v-2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
    export: <path d="M12 15V4m0 0 4 4m-4-4L8 8M5 13v7h14v-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
    fullscreen: <path d="M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
    help: <><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="M9.8 9.1a2.4 2.4 0 1 1 3.7 2c-1 .6-1.5 1.1-1.5 2.2M12 17h.01" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}

function FieldLabel({ label, tooltip }) {
  return <span className="field-label"><span>{label}</span><ParameterTooltip text={tooltip} /></span>;
}

function NumberField({ label, value, min, max, step = 1, onChange, hint, id, tooltip }) {
  const [draft,setDraft]=useState(Number.isFinite(value)?String(value):"");
  const [focused,setFocused]=useState(false);
  const [error,setError]=useState("");
  const skipNextBlur=useRef(false);
  useEffect(()=>{
    if(!focused)setDraft(Number.isFinite(value)?String(value):"");
  },[value,focused]);
  useEffect(()=>{setError("");},[value]);
  const commit=()=>{
    if(skipNextBlur.current){skipNextBlur.current=false;setFocused(false);setDraft(Number.isFinite(value)?String(value):"");setError("");return;}
    const v=draft.trim()===""?NaN:Number(draft);
    if(!Number.isFinite(v)||step===1&&!Number.isInteger(v)||
       min!=null&&v<min||max!=null&&v>max){
      setError("Недопустимое значение "+label+". Диапазон "+(min??"−∞")+"…"+(max??"+∞")+".");
      // Restore the last committed value synchronously with the validation error.
      setDraft(Number.isFinite(value)?String(value):"");
      setFocused(false);
      return;
    }
    setError("");setFocused(false);if(v!==value)onChange(v);
  };
  return (
    <label className="field" htmlFor={id}>
      <FieldLabel label={label} tooltip={tooltip} />
      <input id={id} aria-label={label} type="number" value={draft}
        min={min} max={max} step={step} aria-invalid={Boolean(error)}
        onFocus={()=>setFocused(true)}
        onChange={event=>{setDraft(event.target.value);setError("");}}
        onBlur={commit}
        onKeyDown={event=>{if(event.key==="Enter")event.currentTarget.blur();
          if(event.key==="Escape"){skipNextBlur.current=true;setDraft(Number.isFinite(value)?String(value):"");setError("");event.currentTarget.blur();}}}
      />
      {error?<small role="alert" className="imas-validation-error">{error}</small>:hint?<small>{hint}</small>:null}
    </label>
  );
}

function SelectField({ label, value, onChange, children, tooltip }) {
  return <label className="field"><FieldLabel label={label} tooltip={tooltip} /><select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>{children}</select></label>;
}

function BoolField({ label, checked, onChange, hint, tooltip }) {
  return <label className="bool-field"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span className="bool-label"><span>{label}</span><ParameterTooltip text={tooltip} />{hint ? <small>{hint}</small> : null}</span></label>;
}

const metricNumber=(value,digits=3)=>Number.isFinite(value)?value.toFixed(digits):"—";
// Show genuinely small nonzero factorial contrasts rather than misleading "-0.00000".
const sensitivityNumber=(value,digits=5)=>{
  if(!Number.isFinite(value))return "—";
  if(value===0)return (0).toFixed(digits);
  return Math.abs(value)<0.5*10**(-digits)?value.toExponential(2):value.toFixed(digits);
};
const metricPercent=(value,digits=2)=>Number.isFinite(value)?(100*value).toFixed(digits)+"%":"—";
function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function formatSeconds(value) {
  if (!Number.isFinite(value)) return "—";
  const seconds = Math.max(0, Math.round(value));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes} мин ${seconds % 60} с` : `${seconds} с`;
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function buildReputationChart(rows, nAgents, field="reputation") {
  const map = new Map();
  rows.forEach((row) => {
    const item = map.get(row.step) || { step: row.step, honestValues: [], byzantineValues: [], sybilValues: [] };
    item[`a${row.agent}`] = Number.isFinite(row[field])?row[field]:null;
    item[row.sybil ? "sybilValues" : row.byzantine ? "byzantineValues" : "honestValues"].push(Number.isFinite(row[field])?row[field]:null);
    map.set(row.step, item);
  });
  const groupMean=values=>{const finite=values.filter(Number.isFinite);return finite.length?average(finite):null;};
  const chart = [...map.values()].map((item) => ({ ...item, honestMean: groupMean(item.honestValues), byzantineMean: groupMean(item.byzantineValues), sybilMean: groupMean(item.sybilValues) }));
  const types = new Map();
  rows.filter((row) => row.step === 1).forEach((row) => types.set(row.agent, row.sybil ? "sybil" : row.byzantine ? "byzantine" : "honest"));
  return { chart, types, agents: Array.from({ length: nAgents }, (_, index) => index + 1) };
}

function StateHeatmap({ states, agents, steps }) {
  const stride = Math.max(1, Math.ceil(steps / 80));
  const sampledSteps = Array.from({ length: Math.ceil(steps / stride) }, (_, index) => Math.min(steps, index * stride + 1));
  const lookup = useMemo(() => new Map(states.map((item) => [`${item.agent}-${item.step}`, item.state])), [states]);
  return (
    <div className="heatmap-wrap">
      <div className="heatmap" style={{ gridTemplateColumns: `38px repeat(${sampledSteps.length}, minmax(3px, 1fr))` }}>
        <div />
        {sampledSteps.map((step, index) => <div className="heat-label top" key={`s-${step}`}>{index % 10 === 0 ? step : ""}</div>)}
        {Array.from({ length: agents }, (_, index) => index + 1).flatMap((agent) => [
          <div className="heat-label" key={`l-${agent}`}>{agent}</div>,
          ...sampledSteps.map((step) => {
            const state = lookup.get(`${agent}-${step}`) || "unknown";
            return <div className={`heat-cell ${state}`} title={`Агент ${agent}; шаг ${step}; состояние: ${state}`} key={`${agent}-${step}`} />;
          }),
        ])}
      </div>
      <div className="heat-legend"><span><i className="honest" />Корректный</span><span><i className="byzantine" />Византийский</span><span><i className="sybil" />Sybil</span><span><i className="isolated" />Изолирован</span><span><i className="dormant" />Не активирован</span></div>
    </div>
  );
}

function Sidebar({ config, setConfig, scenario, setScenario, attackLevel, setAttackLevel, onRun, running,onManualStepsChange }) {
  const set = (key) => (value) => setConfig((current) => ({ ...current, [key]: value }));
  const ratio = ((config.n_byzantine / Math.max(config.n_agents, 1)) * 100).toFixed(1);
  const effectiveTotal = config.n_agents + config.n_sybil_agents;
  const effectiveBad = config.n_byzantine + config.n_sybil_agents;
  const honestMajority = effectiveTotal > 2 * effectiveBad;
  const updateAgents = (value) => set("n_agents")(value);
  const updateSteps = (value) => onManualStepsChange(value);
  let configError=null;
  try{validateConfig(config);}catch(e){configError=e.message;}
  const changeLevel = (value) => {
    const level = ATTACK_LEVELS[value];
    setAttackLevel(value);
    setConfig((current) => ({ ...current, static_bias: level.static_bias, subtle_bias: level.subtle_bias, collusion_bias: level.collusion_bias }));
  };
  return (
    <aside className="sidebar r27-unified-settings">
      <div className="sidebar-scroll">
        <h2>Параметры эксперимента</h2>
        <NumberField label="N — число легитимных агентов" value={config.n_agents} min={3} max={120} onChange={updateAgents} tooltip={PARAMETER_TOOLTIPS.n_agents} />
        <NumberField label="f — число византийских агентов" value={config.n_byzantine} min={0} max={Math.floor((config.n_agents - 1) / 2)} onChange={set("n_byzantine")} hint={`f/N = ${ratio} %`} tooltip={PARAMETER_TOOLTIPS.n_byzantine} />
        <div className="two-fields"><NumberField label="Число шагов (T)" value={config.n_steps} min={1} max={MAX_STABILITY_STEPS} onChange={updateSteps} tooltip={PARAMETER_TOOLTIPS.n_steps} /><NumberField label="Число прогонов" value={config.n_runs} min={2} max={10000} onChange={set("n_runs")} tooltip={PARAMETER_TOOLTIPS.n_runs} /></div>

        <div className="sidebar-section">
          <h3>Сценарий атаки</h3>
          <SelectField label="Сценарий" value={scenario} onChange={setScenario} tooltip={PARAMETER_TOOLTIPS.scenario}>{SCENARIOS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</SelectField>
          <NumberField label={scenario==="dynamic"?"Базовая длительность фазы (такты)":"Время начала атаки (шаг)"} value={config.attack_start_step} min={1} max={config.n_steps} onChange={set("attack_start_step")} tooltip={PARAMETER_TOOLTIPS.attack_start_step} />
          <SelectField label="Интенсивность атаки" value={attackLevel} onChange={changeLevel} tooltip={PARAMETER_TOOLTIPS.attack_intensity}>{Object.entries(ATTACK_LEVELS).map(([value, item]) => <option value={value} key={value}>{item.label}</option>)}</SelectField>
        </div>

        <div className="sidebar-section">
          <h3>Параметры доверия</h3>
          <SelectField label="Профиль доверия E1" value={config.trust_model} onChange={set("trust_model")}><option value="T1">T1 — Beta + EigenTrust</option><option value="T2">T2 — рекуррентное и интегральное доверие</option></SelectField>
          {config.trust_model==="T2"?<><p>Синтетическое скалярное свидетельство q, формулы (9), (11)–(14); T2 не подтверждает модель ИС СН.</p><NumberField label="T2: память λ" value={config.t2_lambda} min={0} max={.99} step={.01} onChange={set("t2_lambda")}/><NumberField label="T2: вес прямого доверия α" value={config.t2_alpha} min={0} max={1} step={.05} onChange={set("t2_alpha")}/><BoolField label="T2: пороговый допуск" checked={config.t2_admission_enabled} onChange={set("t2_admission_enabled")}/><NumberField label="T2: порог допуска" value={config.t2_admission_threshold} min={0} max={1} step={.05} onChange={set("t2_admission_threshold")}/><BoolField label="T2: накопительный критерий" checked={config.t2_cusum_enabled} onChange={set("t2_cusum_enabled")}/><NumberField label="T2: минимальное качество μq" value={config.t2_quality_floor} min={0} max={1} step={.05} onChange={set("t2_quality_floor")}/><NumberField label="T2: порог zlim" value={config.t2_cusum_limit} min={0} max={100000} step={.1} onChange={set("t2_cusum_limit")}/></>:null}
          <NumberField label="Окно наблюдения (шагов)" value={config.trust_window_steps} min={2} max={100} onChange={set("trust_window_steps")} tooltip={PARAMETER_TOOLTIPS.trust_window_steps} />
          <NumberField label="Скорость забывания (λ)" value={Number((1 - config.forgetting_factor).toFixed(3))} min={0} max={0.4} step={0.01} onChange={(value) => set("forgetting_factor")(1 - value)} tooltip={PARAMETER_TOOLTIPS.forgetting_factor} />
          <NumberField label="Начальное доверие (w₀)" value={config.initial_trust} min={0.05} max={0.95} step={0.05} onChange={set("initial_trust")} tooltip={PARAMETER_TOOLTIPS.initial_trust} />
          <NumberField label="Минимальный вес (wmin)" value={config.minimum_weight} min={0} max={0.5} step={0.01} onChange={set("minimum_weight")} tooltip={PARAMETER_TOOLTIPS.minimum_weight} />
        </div>

        <div className="sidebar-section">
          <h3>Параметры изоляции</h3>
          <BoolField label="Включить управляющую изоляцию" checked={config.isolation_enabled} onChange={set("isolation_enabled")} tooltip={PARAMETER_TOOLTIPS.isolation_enabled} />
          <NumberField label="Порог изоляции (τiso)" value={config.isolation_threshold} min={0.05} max={0.9} step={0.01} onChange={set("isolation_threshold")} tooltip={PARAMETER_TOOLTIPS.isolation_threshold} />
          <NumberField label="Подтверждений для изоляции (k)" value={config.isolation_patience} min={1} max={20} onChange={set("isolation_patience")} tooltip={PARAMETER_TOOLTIPS.isolation_patience} />
          <NumberField label="Охлаждение изоляции (шагов)" value={config.isolation_cooldown_steps} min={1} max={100} onChange={set("isolation_cooldown_steps")} tooltip={PARAMETER_TOOLTIPS.isolation_cooldown_steps} />
        </div>

        <details className="advanced network-settings">
          <summary>Сетевая модель и Sybil-атака</summary>
          <div className="advanced-body">
            <BoolField label="Учитывать сетевые ограничения" checked={config.network_enabled} onChange={set("network_enabled")} tooltip={PARAMETER_TOOLTIPS.network_enabled} />
            <NumberField label="Число Sybil-идентичностей" value={config.n_sybil_agents} min={0} max={40} onChange={set("n_sybil_agents")} hint={`Итого ${effectiveTotal} агентов; нарушителей ${effectiveBad}. ${honestMajority ? "Честное большинство сохранено" : "Честное большинство нарушено"}`} tooltip={PARAMETER_TOOLTIPS.n_sybil_agents} />
            {config.n_sybil_agents > 0 ? <NumberField label="Активация Sybil (шаг)" value={config.sybil_activation_step} min={1} max={config.n_steps} onChange={set("sybil_activation_step")} tooltip={PARAMETER_TOOLTIPS.sybil_activation_step} /> : null}
            {config.network_enabled ? <>
              <SelectField label="Топология" value={config.network_topology} onChange={set("network_topology")} tooltip={PARAMETER_TOOLTIPS.network_topology}><option value="complete">Полносвязная</option><option value="ring">Кольцевая</option><option value="random">Случайный граф</option><option value="small_world">Малый мир</option></SelectField>
              {config.network_topology === "random" ? <NumberField label="Вероятность ребра" value={config.network_edge_probability} min={0} max={1} step={0.01} onChange={set("network_edge_probability")} tooltip={PARAMETER_TOOLTIPS.network_edge_probability} /> : null}
              {config.network_topology === "small_world" ? <><NumberField label="Число соседей k" value={config.small_world_neighbors} min={2} max={20} step={2} onChange={set("small_world_neighbors")} tooltip={PARAMETER_TOOLTIPS.small_world_neighbors} /><NumberField label="Вероятность перенаправления" value={config.small_world_rewire_probability} min={0} max={1} step={0.01} onChange={set("small_world_rewire_probability")} tooltip={PARAMETER_TOOLTIPS.small_world_rewire_probability} /></> : null}
              <NumberField label="Вероятность потери сообщения" value={config.message_loss_probability} min={0} max={1} step={0.01} onChange={set("message_loss_probability")} tooltip={PARAMETER_TOOLTIPS.message_loss_probability} />
              <div className="two-fields"><NumberField label="Мин. задержка" value={config.message_delay_min_steps} min={0} max={20} onChange={set("message_delay_min_steps")} tooltip={PARAMETER_TOOLTIPS.message_delay_min_steps} /><NumberField label="Макс. задержка" value={config.message_delay_max_steps} min={config.message_delay_min_steps} max={20} onChange={set("message_delay_max_steps")} tooltip={PARAMETER_TOOLTIPS.message_delay_max_steps} /></div>
              <NumberField label="Допустимая устарелость" value={config.max_message_staleness_steps} min={0} max={50} onChange={set("max_message_staleness_steps")} tooltip={PARAMETER_TOOLTIPS.max_message_staleness_steps} />
              <NumberField label="Пропускная способность, сообщ./шаг" value={config.bandwidth_messages_per_step} min={1} max={1000000} onChange={set("bandwidth_messages_per_step")} tooltip={PARAMETER_TOOLTIPS.bandwidth_messages_per_step} />
              <BoolField label="Моделировать разделение сети" checked={config.partition_enabled} onChange={set("partition_enabled")} tooltip={PARAMETER_TOOLTIPS.partition_enabled} />
              {config.partition_enabled ? <><div className="two-fields"><NumberField label="Начало разделения" value={config.partition_start_step} min={1} max={config.n_steps} onChange={set("partition_start_step")} tooltip={PARAMETER_TOOLTIPS.partition_start_step} /><NumberField label="Конец разделения" value={config.partition_end_step} min={config.partition_start_step} max={config.n_steps} onChange={set("partition_end_step")} tooltip={PARAMETER_TOOLTIPS.partition_end_step} /></div><NumberField label="Доля узлов в сегменте" value={config.partition_fraction} min={0.05} max={0.95} step={0.05} onChange={set("partition_fraction")} tooltip={PARAMETER_TOOLTIPS.partition_fraction} /></> : null}
            </> : null}
          </div>
        </details>

        <details className="advanced">
          <summary>Статистика и вычисления</summary>
          <div className="advanced-body">
            <NumberField label="Bootstrap-выборок" value={config.bootstrap_samples} min={100} max={10000} step={100} onChange={set("bootstrap_samples")} tooltip={PARAMETER_TOOLTIPS.bootstrap_samples} />
            <NumberField label="Браузерных потоков (0 — авто)" value={config.parallel_workers} min={0} max={32} onChange={set("parallel_workers")} tooltip={PARAMETER_TOOLTIPS.parallel_workers} />
            <NumberField label="Прогонов на точку чувствительности" value={config.n_sensitivity_runs} min={1} max={100} onChange={set("n_sensitivity_runs")} tooltip={PARAMETER_TOOLTIPS.n_sensitivity_runs} />
            <NumberField label="Прогонов на точку факторного плана" value={config.factorial_runs_per_point} min={1} max={50} onChange={set("factorial_runs_per_point")} tooltip={PARAMETER_TOOLTIPS.factorial_runs_per_point} />
            <NumberField label="Точек факторного плана (32 или 64)" value={config.factorial_max_points} min={32} max={64} step={32} onChange={set("factorial_max_points")} tooltip={PARAMETER_TOOLTIPS.factorial_max_points} />
             <MonteCarloPlanner studyId="trust" runs={config.n_runs} maxRuns={10000} onChangeRuns={set("n_runs")}/>
          </div>
        </details>

        <details className="advanced">
          <summary>Дополнительно</summary>
          <div className="advanced-body">
            <NumberField label="Желаемое действие x*" value={config.desired_action} min={-2} max={2} step={0.05} onChange={set("desired_action")} tooltip={PARAMETER_TOOLTIPS.desired_action} />
            <NumberField label="СКО шума корректного агента" value={config.honest_noise_sigma} min={0.01} max={1} step={0.01} onChange={set("honest_noise_sigma")} tooltip={PARAMETER_TOOLTIPS.honest_noise_sigma} />
            <NumberField label="Коэффициент EigenTrust γ" value={config.reputation_damping} min={0} max={0.99} step={0.01} onChange={set("reputation_damping")} tooltip={PARAMETER_TOOLTIPS.reputation_damping} />
            <NumberField label="Минимум наблюдений" value={config.minimum_evidence_steps} min={1} max={100} onChange={set("minimum_evidence_steps")} tooltip={PARAMETER_TOOLTIPS.minimum_evidence_steps} />
            <NumberField label="Усечение с каждой стороны" value={config.trim_each_side} min={0} max={Math.floor((config.n_agents - 1) / 2)} onChange={set("trim_each_side")} tooltip={PARAMETER_TOOLTIPS.trim_each_side} />
            <NumberField label="Радиус ограничения выбросов" value={config.clip_radius} min={0.05} max={10} step={0.05} onChange={set("clip_radius")} tooltip={PARAMETER_TOOLTIPS.clip_radius} />
            <NumberField label="Допуск правильного решения" value={config.correctness_tolerance} min={0.01} max={2} step={0.05} onChange={set("correctness_tolerance")} tooltip={PARAMETER_TOOLTIPS.correctness_tolerance} />
             <BoolField label="Журнал исходных событий (только трассировка)" checked={config.record_source_events} onChange={set("record_source_events")} hint="При превышении лимита расчёт завершается явной ошибкой: данные не усекаются." />
             {config.record_source_events?<NumberField label="Максимум событий в журнале" value={config.source_event_limit} min={1} max={250000} onChange={set("source_event_limit")}/>:null}
          </div>
        </details>
      </div>
      {configError?<p className="imas-validation-error" role="alert">{configError}. Исправьте параметры перед расчётом.</p>:null}
      <button className="run-button" onClick={onRun} disabled={running||Boolean(configError)}><Icon name="play" />{running ? "Выполняется…" : "Запустить эксперимент"}</button>
    </aside>
  );
}

function formatChartValue(value, name) {
  if(value===null||value===undefined||!Number.isFinite(Number(value))&&!Array.isArray(value))return ["нет решения",name];
  if (Array.isArray(value)) return [`${Number(value[0]).toFixed(3)} … ${Number(value[1]).toFixed(3)}`, name];
  return [Number(value).toFixed(3), name];
}

function BandControls({ hasBands, runCount, mode, setMode, bandMethod, setBandMethod, showTolerance, setShowTolerance, onRunBands, running }) {
  return <div className="chart-tools">{hasBands ? <span className="stat-badge">R={runCount}; s, ddof=1; q5/q25/q75/q95</span> : <button className="inline-action" onClick={onRunBands} disabled={running}><Icon name="play" />Рассчитать области</button>}<select className="compact-select" aria-label="Метод статистических областей" value={bandMethod} disabled={!hasBands} onChange={event=>setBandMethod(event.target.value)}>{TRUST_METHOD_DEFINITIONS.map(m=><option key={m.id} value={m.id}>{m.short}</option>)}</select><select className="compact-select" value={mode} disabled={!hasBands} onChange={(event) => setMode(event.target.value)}><option value="none">Только выбранный прогон</option><option value="sigma">±1s/±2s (разброс)</option><option value="quantile">P25–P75/P5–P95</option><option value="both">Все области</option></select><label><input type="checkbox" checked={showTolerance} onChange={(event) => setShowTolerance(event.target.checked)} />±δ</label></div>;
}

function DecisionAreas({ hasBands, mode, method="proposed_robust" }) {
 if(!hasBands)return null;
 const title=SHORT_METHODS[method]||method;
 return <>
  {["sigma","both"].includes(mode)?<>
   <Area dataKey={method+"_band2"} name={title+" ±2s (разброс)"} stroke="none" fill="#dcecff" fillOpacity={.62} isAnimationActive={false}/>
   <Area dataKey={method+"_band1"} name={title+" ±1s (разброс)"} stroke="none" fill="#bdd8ff" fillOpacity={.72} isAnimationActive={false}/>
  </>:null}
  {["quantile","both"].includes(mode)?<>
   <Area dataKey={method+"_band90"} name={title+" P5–P95"} stroke="none" fill="#eadffc" fillOpacity={.47} isAnimationActive={false}/>
   <Area dataKey={method+"_band50"} name={title+" P25–P75"} stroke="none" fill="#d4c0f5" fillOpacity={.62} isAnimationActive={false}/>
  </>:null}
 </>;
}

function TimeRangeSelector({children,start,end,onZoom,onDrag}){
  const gesture=useRef(null);
  const locate=(event)=>{
    const grid=event.currentTarget.querySelector(".recharts-cartesian-grid");
    const rect=grid?.getBoundingClientRect();
    if(!rect || rect.width < 10 || event.clientY < rect.top || event.clientY > rect.bottom) return null;
    const fraction=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    return Math.round(start+fraction*(end-start));
  };
  const begin=event=>{
    if(event.button!==0 || end<=start)return;
    const step=locate(event);
    if(step===null)return;
    gesture.current={from:step,to:step};
    onDrag([step,step]);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move=event=>{
    if(!gesture.current)return;
    const grid=event.currentTarget.querySelector(".recharts-cartesian-grid");
    const rect=grid?.getBoundingClientRect();
    if(!rect || rect.width<10)return;
    const fraction=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    const step=Math.round(start+fraction*(end-start));
    gesture.current.to=step;
    onDrag([gesture.current.from,step]);
  };
  const finish=event=>{
    const current=gesture.current;
    if(!current)return;
    move(event);
    const a=Math.min(current.from,current.to),b=Math.max(current.from,current.to);
    gesture.current=null;
    onDrag(null);
    if(b>a)onZoom(a,b);
    if(event.currentTarget.hasPointerCapture?.(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const cancel=()=>{
    gesture.current=null;
    onDrag(null);
  };
  return <div className="trust-zoom-surface" onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel}>
    {children}
  </div>;
}

function SingleRun({ data, config, trajectoryStatistics, onRunBands, running,onExportSvg }) {
  const [bandMode, setBandMode] = useState("none");
  const [trustField,setTrustField]=useState("isolationScore");
  const [bandMethod,setBandMethod] = useState("proposed_robust");
  const [showTolerance, setShowTolerance] = useState(false);
  const [zoomRange, setZoomRange] = useState(null);
  const [dragRange, setDragRange] = useState(null);
  const [selectedTick,setSelectedTick]=useState(null);
  const trustReplay=useMemo(()=>baselineReplay(data,config),[data,config]);
  useEffect(()=>{setZoomRange(null);setDragRange(null);setSelectedTick(null);setTrustField("isolationScore");},[data]);
  if (!data) return <><TopologyPlayback replay={trustReplay} compact onExportSvg={onExportSvg}/><div className="empty">Запустите эксперимент для построения трассировки и расчёта показателей.</div></>;
  const robust = data.metrics.find((item) => item.method === "proposed_robust");
  const totalAgents = data.configuration.effective_agent_count ?? config.n_agents;
  const detection=data.isolation_audit;
  const baseline=data.metrics.find(item=>item.method==="trimmed_unweighted");
  const effect=Number.isFinite(baseline?.rmse)&&baseline.rmse>0&&Number.isFinite(robust?.rmse)?(baseline.rmse-robust.rmse)/baseline.rmse:null;
  const failures=data.series.filter(row=>row.robustness?.conditional_trim_guarantee===false).length;
  const missing=data.series.filter(row=>row.robustness?.conditional_trim_guarantee==null).length;
  const phases=[];for(const row of data.series){const prev=phases.at(-1);if(prev&&prev.intensity===row.attack_intensity)prev.end=row.step;else phases.push({start:row.step,end:row.step,intensity:row.attack_intensity});}
  const hasBands = Array.isArray(trajectoryStatistics) && trajectoryStatistics.length === data.series.length;
  const statisticsByStep = new Map((trajectoryStatistics || []).map((row) => [row.step, row]));
  const runCount = hasBands ? trajectoryStatistics[0]?.run_count ?? config.n_runs : 0;
  const decisionChart = data.series.map((row) => ({ ...row, tolerance_band: [row.truth - config.correctness_tolerance, row.truth + config.correctness_tolerance], ...(statisticsByStep.get(row.step) || {}) }));
  const rep = buildReputationChart(data.reputation, totalAgents,trustField);
  const allSteps = data.series.map(row => Number(row.step)).filter(Number.isFinite);
  const firstStep = Math.min(...allSteps);
  const lastStep = Math.max(...allSteps);
  const clampStep = value => Math.max(firstStep, Math.min(lastStep, Math.round(Number(value))));
  const startStep = zoomRange ? Math.max(firstStep, Math.min(lastStep, zoomRange[0])) : firstStep;
  const endStep = zoomRange ? Math.max(startStep, Math.min(lastStep, zoomRange[1])) : lastStep;
  const selectedStep=Math.max(startStep,Math.min(endStep,selectedTick??endStep));
  const selectStep=step=>{if(Number.isFinite(step))setSelectedTick(Math.max(startStep,Math.min(endStep,Math.round(step))));};
  const selectedSeries=data.series.filter(row=>row.step>=startStep&&row.step<=endStep);
  const intervalM4=traceMetric(selectedSeries,"proposed_robust",data.configuration.correctness_tolerance);
  const intervalEffect=pairedEffect(selectedSeries,data.configuration.correctness_tolerance);
  const currentDetection=data.analytics?.detection_timeline.find(row=>row.step===selectedStep);
  const visibleDecision = decisionChart.filter(row => row.step >= startStep && row.step <= endStep);
  const decisionYDomain=decisionDomain(visibleDecision,Object.keys(METHODS),{showTolerance,hasBands,bandMode,bandMethod});
  const visibleReputation = rep.chart.filter(row => row.step >= startStep && row.step <= endStep);
  const changeZoom = (from, to) => {
    if (!Number.isFinite(from) || !Number.isFinite(to)) return;
    const a = clampStep(from), b = clampStep(to);
    if (a <= b) setZoomRange([a, b]);
  };
  const zoomSelection = dragRange && dragRange[0] !== dragRange[1] ?
    <ReferenceArea x1={Math.min(...dragRange)} x2={Math.max(...dragRange)} strokeOpacity={0.2} fill="#5195cf" fillOpacity={0.22} /> : null;

  const metricChart = [
    { metric: "RMSE (↓)", ...Object.fromEntries(data.metrics.map((item) => [item.method, item.rmse])) },
    { metric: "MAE (↓)", ...Object.fromEntries(data.metrics.map((item) => [item.method, item.mae])) },
    { metric: "Смещение |bias| (↓)", ...Object.fromEntries(data.metrics.map((item) => [item.method, Number.isFinite(item.bias)?Math.abs(item.bias):null])) },
  ];
  const networkVisible = config.network_enabled || config.n_sybil_agents > 0 || data.summary.delivery_ratio < 0.999;
  return <>
    {data.analytics&&<div className="kpi-grid" aria-label="Основные показатели E1"><Kpi label="RMSE M4" value={metricNumber(intervalM4.rmse,4)} note={`Выданные оценки; такты ${startStep}–${endStep}`} /><Kpi label="Парный эффект M4/M3" value={metricPercent(intervalEffect.relative,3)} note={`Общие такты: ${intervalEffect.paired_steps}; отрицательное — ухудшение`} /><Kpi label="Выявлено нарушителей" value={currentDetection?currentDetection.tp+" / "+currentDetection.eligible:"Н/Д"} note={"TPR к такту "+selectedStep+": "+metricPercent(currentDetection?.tpr)} /><Kpi label="Ложные изоляции" value={currentDetection?currentDetection.fp+" / "+detection.honest_count:"Н/Д"} note={"FPR к такту "+selectedStep+": "+metricPercent(currentDetection?.fpr)} /></div>}
    <div className="trust-overview-grid e1-overview-ratio">
      <TopologyPlayback replay={trustReplay} compact onExportSvg={onExportSvg} />
      <Panel title="Сводная таблица результатов расчёта доверия" subtitle="Результаты одного прогона для всех методов агрегирования">
        <div className="table-wrap trust-summary-table"><table><thead><tr><th>Метод</th><th>RMSE</th><th>MAE</th><th>Смещение со знаком</th><th>Правильность (все такты)</th><th>Покрытие</th><th>Точность при выдаче</th></tr></thead>
        <tbody>{data.metrics.map(item=><tr key={item.method}><td>{METHODS[item.method]||item.method}</td><td>{metricNumber(item.rmse,4)}</td><td>{metricNumber(item.mae,4)}</td><td>{metricNumber(item.bias,4)}</td><td>{metricPercent(item.probability_correct)}</td><td>{metricPercent(item.decision_coverage)}</td><td>{metricPercent(item.accuracy_accepted)}</td></tr>)}</tbody></table></div>
      </Panel>
    </div>
    {data.partial ? <div className="partial-banner">Отображены частичные результаты: выполнено {data.summary.completed_steps} из {config.n_steps} шагов.</div> : null}
    <Panel title="Паспорт эксперимента E1" subtitle={(data.experiment_passport?.trust_model||"T1")+"; общий контроллер изоляции для M1–M4. T2 — математическое ядро, не полная модель статьи."}>
      <p>Версия: {data.modelVersion}; seed: {data.configuration.seed}; сценарий: {data.scenario}; прогон: {data.run_index}; схема ГСЧ: {data.experiment_passport?.rng_scheme||"не указана"}. Начало воздействия: {data.summary.first_attack_step??"нет"}. Контроль трассы: {data.trace_integrity?.valid?"выполнен":"не доступен"}.</p>
    </Panel>
    {!data.analytics&&<div className="kpi-grid"><Kpi label="RMSE M4" value={metricNumber(robust.rmse)} note="По выданным оценкам за весь прогон" /><Kpi label="Эффект M4 относительно M3" value={metricPercent(effect,3)} note="Отрицательное значение — ухудшение" /><Kpi label="Выявлено нарушителей" value={detection?detection.detected_count+" / "+detection.attack_eligible_count:"—"} note={detection?"Полнота: "+metricPercent(detection.detection_rate)+"; без возможности атаки: "+detection.unexposed_count:"Нет диагностики"} /><Kpi label="Ложная изоляция корректных" value={detection?detection.false_honest_count+" / "+detection.honest_count:"—"} note={detection?"FPR: "+metricPercent(detection.false_honest_rate)+"; преждевременные: "+detection.premature_byzantine_count:"Нет диагностики"} /></div>}
    <Panel title="Контроль предпосылок усечения" subtitle="Истинные классы доступны только исследователю. Условия относятся к ограниченным значениям до выходной проекции, а не к гарантии точности или безопасности.">
      <p>Средняя задержка (только выявленные): {metricNumber(detection?.mean_detection_delay_steps,2)} тактов; невыявлено (цензурировано): {detection?.right_censored_count??"—"}. Правильность M4 по всем тактам: {metricPercent(robust.probability_correct)}; покрытие M4: {metricPercent(robust.decision_coverage)}; активны корректные на последнем такте: {metricPercent(data.summary.preserved_functionality)}; изолировано сейчас (все): {detection?.isolated_current??"—"}.</p>
      <p>Нарушение хотя бы одного достаточного условия: {failures} тактов; без доступных предложений / не определено: {missing}. Полное выявление (от первого воздействия): {detection?.all_detected_delay_steps??"не наблюдалось"}.</p>
      <details><summary>Пошаговая диагностика условий и номинальной полосы</summary><div className="table-wrap large"><table><thead><tr><th>Такт</th><th>n доступных</th><th>f доступных</th><th>k факт.</th><th>Остаток</th><th>n&gt;2f</th><th>k≥f</th><th>n&gt;2k</th></tr></thead><tbody>{data.series.map(row=>{const r=row.robustness;const fmt=x=>x==null?"—":x?"Да":"Нет";return <tr key={row.step}><td>{row.step}</td><td>{r?.available_count??"—"}</td><td>{r?.byzantine_available??"—"}</td><td>{r?.effective_trim_each_side??"—"}</td><td>{r?.retained_count??"—"}</td><td>{fmt(r?.honest_majority)}</td><td>{fmt(r?.sufficient_trim)}</td><td>{fmt(r?.nonempty_remainder)}</td></tr>})}</tbody></table></div><p>Номинальная полоса ±1,96σ/√n — диагностическая, не доверительный интервал: {data.metrics.map(m=>SHORT_METHODS[m.method]+": "+metricPercent(m.nominal_band_rate)).join("; ")}.</p></details>
    </Panel>
    <div className="trust-zoom-toolbar" role="group" aria-label="Общий масштаб временных графиков">
      <span className="trust-zoom-title">Общий масштаб по оси X</span>
      <label>С шага <input type="number" aria-label="Начальный шаг увеличения" min={firstStep} max={endStep} value={startStep} onChange={e=>changeZoom(Number(e.target.value),endStep)} /></label>
      <label>По шаг <input type="number" aria-label="Конечный шаг увеличения" min={startStep} max={lastStep} value={endStep} onChange={e=>changeZoom(startStep,Number(e.target.value))} /></label>
      <button type="button" className="trust-zoom-reset" onClick={()=>{setZoomRange(null);setDragRange(null);}} disabled={!zoomRange}>Показать весь интервал</button>
      <label>Такт анализа <input type="number" aria-label="Выбранный такт E1" min={startStep} max={endStep} value={selectedStep} onChange={e=>selectStep(Number(e.target.value))}/></label>
      <span className="trust-zoom-hint">Масштаб и выбранный такт общие для аналитической панели. Графики решений и доверия поддерживают выделение интервала мышью.</span>
    </div>
    <div className="main-grid trust-synced-grid" data-zoom-from={startStep} data-zoom-to={endStep} data-decision-points={visibleDecision.length} data-reputation-points={visibleReputation.length} data-decision-y-min={decisionYDomain[0]} data-decision-y-max={decisionYDomain[1]}>
      <Panel title="Динамика решений и оценок" subtitle={hasBands ? `Линии прогона; доступен межпрогонный разброс (R=${runCount}), не доверительные интервалы` : "Для межпрогонного разброса выполните Монте-Карло."} headerAside={<BandControls hasBands={hasBands} runCount={runCount} mode={bandMode} setMode={setBandMode} bandMethod={bandMethod} setBandMethod={setBandMethod} showTolerance={showTolerance} setShowTolerance={setShowTolerance} onRunBands={onRunBands} running={running} />}>
        <TimeRangeSelector start={startStep} end={endStep} onZoom={changeZoom} onDrag={setDragRange}><ResponsiveContainer width="100%" height={320}><ComposedChart data={visibleDecision} syncId="e1-analytics" syncMethod="value" margin={{ top: 12, right: 18, left: -10, bottom: 8 }}><CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="step" tick={{ fontSize: 10 }} label={{ value: "Шаг", position: "insideBottom", offset: -4, fontSize: 10 }} /><YAxis domain={decisionYDomain} allowDataOverflow tick={{ fontSize: 10 }} label={{ value: "Значение", angle: -90, position: "insideLeft", fontSize: 10 }} /><Tooltip contentStyle={{ fontSize: 11, borderColor: "#d8e0e8" }} formatter={formatChartValue} /><Legend wrapperStyle={{ fontSize: 10, paddingTop: 6 }} />{showTolerance ? <Area dataKey="tolerance_band" name="Допустимое отклонение ±δ" stroke="none" fill="#dff4ea" fillOpacity={0.52} isAnimationActive={false} /> : null}<DecisionAreas hasBands={hasBands} mode={bandMode} method={bandMethod} />{phases.filter(p=>p.intensity>0&&p.end>=startStep&&p.start<=endStep).map(p=><ReferenceArea key={p.start} x1={Math.max(startStep,p.start)} x2={Math.min(endStep,p.end)} fill={COLORS.danger} fillOpacity={.08} strokeOpacity={0}/>)}{data.summary.first_attack_step!=null&&data.summary.first_attack_step>=startStep&&data.summary.first_attack_step<=endStep?<ReferenceLine x={data.summary.first_attack_step} stroke={COLORS.danger} strokeDasharray="4 4" label={{ value: "Начало атаки", fill: COLORS.danger, fontSize: 9, position: "insideTopRight" }} />:null}<Line dataKey="truth" name="Желаемое действие (x*)" stroke="#7d8792" strokeDasharray="5 4" dot={false} strokeWidth={1.4} isAnimationActive={false} /><Line dataKey="arithmetic_mean" name={METHODS.arithmetic_mean} stroke={COLORS.arithmetic_mean} strokeDasharray="5 3" dot={false} strokeWidth={1.6} isAnimationActive={false} /><Line dataKey="trust_weighted_mean" name={METHODS.trust_weighted_mean} stroke={COLORS.trust_weighted_mean} dot={false} strokeWidth={1.8} isAnimationActive={false} /><Line dataKey="trimmed_unweighted" name={METHODS.trimmed_unweighted} stroke={COLORS.trimmed_unweighted} dot={false} strokeWidth={1.8} isAnimationActive={false} />{hasBands&&bandMode!=="none" ? <Line dataKey={bandMethod+"_mean"} name={SHORT_METHODS[bandMethod]+": среднее по прогонам"} stroke="#6d8caf" strokeDasharray="4 3" dot={false} strokeWidth={1.5} isAnimationActive={false} /> : null}<Line dataKey="proposed_robust" name={METHODS.proposed_robust} stroke={COLORS.proposed_robust} dot={false} strokeWidth={2.2} isAnimationActive={false} /><ReferenceLine x={selectedStep} stroke="#64748b" strokeDasharray="3 3"/>{zoomSelection}</ComposedChart></ResponsiveContainer></TimeRangeSelector>
      </Panel>
      <Panel title="Динамика доверия: отдельный показатель" subtitle={trustField==="isolationScore"?"Индекс после обновления свидетельств; порог применим только к нему. Группы включают все идентичности, в том числе изолированные.":"Оценки перед получением свидетельств текущего такта; порог изоляции неприменим. Группы включают все идентичности, в том числе неактивные."} headerAside={<select aria-label="Показатель доверия" value={trustField} onChange={e=>setTrustField(e.target.value)}><option value="isolationScore">Управляющий индекс</option><option value="reputation">Глобальная репутация</option><option value="localTrust">Локальная медиана</option>{data.configuration.trust_model==="T2"?<option value="weightedRecommendation">Взвешенные рекомендации T2</option>:<option value="eigenReputation">EigenTrust</option>}</select>}>
        <TimeRangeSelector start={startStep} end={endStep} onZoom={changeZoom} onDrag={setDragRange}><ResponsiveContainer width="100%" height={320}><LineChart data={visibleReputation} syncId="e1-analytics" syncMethod="value" margin={{ top: 12, right: 16, left: -10, bottom: 8 }}><CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="step" tick={{ fontSize: 10 }} /><YAxis domain={[0, 1]} tick={{ fontSize: 10 }} /><Tooltip contentStyle={{ fontSize: 10 }} formatter={(value, name) => [Number(value).toFixed(3), name]} />{trustField==="isolationScore"?<ReferenceLine y={data.configuration.isolation_threshold} stroke={COLORS.trust_weighted_mean} strokeDasharray="5 4" label={{ value: "Порог управляющего индекса", fill: COLORS.trust_weighted_mean, fontSize: 9 }} />:null}{rep.agents.map((agent) => <Line key={agent} dataKey={`a${agent}`} name={`Агент ${agent}`} stroke={rep.types.get(agent) === "sybil" ? COLORS.violet : rep.types.get(agent) === "byzantine" ? COLORS.danger : COLORS.trust_weighted_mean} strokeOpacity={0.24} dot={false} strokeWidth={0.8} legendType="none" isAnimationActive={false} />)}<Line dataKey="honestMean" name="Корректные" stroke={COLORS.trust_weighted_mean} dot={false} strokeWidth={2.1} isAnimationActive={false} /><Line dataKey="byzantineMean" name="Византийские" stroke={COLORS.danger} dot={false} strokeWidth={2.1} isAnimationActive={false} />{config.n_sybil_agents > 0 ? <Line dataKey="sybilMean" name="Sybil" stroke={COLORS.violet} dot={false} strokeWidth={2.1} isAnimationActive={false} /> : null}<Legend wrapperStyle={{ fontSize: 10 }} /><ReferenceLine x={selectedStep} stroke="#64748b" strokeDasharray="3 3"/>{zoomSelection}</LineChart></ResponsiveContainer></TimeRangeSelector>
      </Panel>
    </div>
    <TrustAnalyticsPanel data={data} start={startStep} end={endStep} tick={selectedStep} onStep={selectStep} trustField={trustField}/>
    {!data.analytics&&networkVisible ? <Panel title="Сетевые ограничения и доступность данных" subtitle="Размер компоненты связности, число доступных предложений и доля доставки сообщений"><ResponsiveContainer width="100%" height={260}><LineChart data={data.network_series} margin={{ top: 12, right: 40, left: -5, bottom: 10 }}><CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="step" tick={{ fontSize: 10 }} /><YAxis yAxisId="count" domain={[0, totalAgents]} tick={{ fontSize: 9 }} /><YAxis yAxisId="ratio" orientation="right" domain={[0, 1]} tick={{ fontSize: 9 }} /><Tooltip contentStyle={{ fontSize: 10 }} /><Legend wrapperStyle={{ fontSize: 9 }} /><Line yAxisId="count" dataKey="largest_component" name="Крупнейшая компонента" stroke={COLORS.proposed_robust} dot={false} strokeWidth={2} isAnimationActive={false} /><Line yAxisId="count" dataKey="available_agents" name="Доступные предложения" stroke={COLORS.arithmetic_mean} dot={false} isAnimationActive={false} /><Line yAxisId="ratio" dataKey="delivery_ratio" name="Доля доставки" stroke={COLORS.trust_weighted_mean} dot={false} isAnimationActive={false} /><ReferenceLine yAxisId="count" x={config.partition_start_step} stroke={COLORS.warning} strokeDasharray="4 4" /></LineChart></ResponsiveContainer></Panel> : null}
    <div className={data.analytics?"":"lower-grid"}>
      {!data.analytics&&<Panel title="Сравнение методов (итоговые метрики)"><ResponsiveContainer width="100%" height={405}><BarChart data={metricChart} margin={{ top: 8, right: 8, left: -10, bottom: 30 }} barGap={1}><CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="metric" interval={0} tick={{ fontSize: 8 }} /><YAxis domain={[0, "auto"]} tick={{ fontSize: 9 }} /><Tooltip contentStyle={{ fontSize: 10 }} formatter={(value, name) => [Number(value).toFixed(3), METHODS[name]]} />{Object.keys(METHODS).map((method) => <Bar key={method} dataKey={method} name={method} fill={COLORS[method]} radius={[2, 2, 0, 0]} isAnimationActive={false} />)}<Legend formatter={(value) => SHORT_METHODS[value]} wrapperStyle={{ fontSize: 9 }} /></BarChart></ResponsiveContainer></Panel>}
      {!data.analytics&&<Panel title="Состояния агентов (тепловая карта)" className="heat-panel"><StateHeatmap states={data.states} agents={totalAgents} steps={data.series.length} /></Panel>}
      <Panel title="События изоляции" subtitle={`Показано событий: ${data.events.length}`}><div className="table-wrap"><table><thead><tr><th>Шаг</th><th>Агент</th><th>Тип</th><th>Индекс/порог</th><th>Подтв.</th><th>Длит.</th></tr></thead><tbody>{data.events.length ? data.events.map((event, index) => <tr key={`${event.agent}-${event.step}-${index}`}><td>{event.step}</td><td>{event.agent}</td><td className={event.type === "false_positive" ? "danger-text" : ""}>{event.prematureByzantineIsolation?"Преждевременная":event.type === "sybil" ? "Sybil" : event.type === "byzantine" ? "Визант." : "Ложная"}</td><td>{metricNumber(event.isolationScore)} / {metricNumber(event.threshold)}</td><td>{event.confirmations}</td><td>{event.duration}</td></tr>) : <tr><td colSpan="6" className="muted-cell">События отсутствуют</td></tr>}</tbody></table></div></Panel>
    </div>
  </>;
}

function MonteCarlo({data,onRun,running,config,scenario,campaign,pilot,onCampaign,onPilot}){
 return <><E1MonteCarloDashboard data={data} onRun={onRun} running={running} download={downloadBlob}/><E1ScientificCampaignPanel config={config} scenario={scenario} data={campaign} pilotData={pilot} running={running} onRun={onCampaign} onPilot={onPilot} download={downloadBlob}/></>;
}

const SENSITIVITY_NAMES={
 rmse_to_truth:"RMSE (при наличии оценки)",mae_to_truth:"MAE (при наличии оценки)",bias:"Систематическое смещение",
 probability_correct:"Доля правильных оценок (все такты)",decision_coverage:"Покрытие решений",
 attack_rmse:"RMSE на активных тактах атаки",attack_coverage:"Покрытие на активных тактах атаки",
 detection_rate:"Полнота обнаружения",false_honest_rate:"Доля ошибочно изолированных корректных агентов",
 mean_detection_delay_steps:"Средняя задержка выявленных, такты",preserved_functionality:"Доля корректных агентов, активных в конце прогона",
 trust_separation:"Разность оценок изоляции корректных и нарушителей",trust_honest:"Оценка изоляции корректных",
 trust_bad:"Оценка изоляции нарушителей",trim_guarantee_rate:"Доля тактов с выполненными предпосылками усечения",
 trim_effective_mean:"Фактическое число усечений с каждой стороны",trim_reduced_rate:"Доля тактов с уменьшенным усечением",
 right_censored_count:"Не выявлены к концу прогона",trust_comparable_ticks:"Такты атаки с обеими активными группами",trim_evaluable_ticks:"Такты с допущенными предложениями",no_available_ticks:"Такты без допущенных предложений",delivery_ratio:"Доля доставленных сообщений"};
const sensitivityScopeName=m=>m===CONTROLLER?"Общий контроллер / диагностика":m===PAIR?"Парный контраст М3 − М4":SHORT_METHODS[m]||m;
const sensitivityFactorName=f=>({t2_lambda:"Коэффициент памяти T2",t2_alpha:"Вес прямого доверия T2"}[f]||FACTOR_LABELS[f]||f);
const sensitivityStatus=s=>({undefined:"Не определено",single_observation:"Один повтор",constant_observed:"Наблюдаемая константа",constant_within_cells:"Нулевая внутригрупповая дисперсия",incomplete_replicates:"Неполные повторы",inactive_factor:"Неактивный фактор",no_uncertainty:"Недостаточно повторов",estimated:"Оценено"}[s]||"—");
function Sensitivity({ data, mode, setMode, onRun, running,config,options,setOptions }) {
 const [metric,setMetric]=useState("rmse_to_truth"),[scope,setScope]=useState("proposed_robust");
 const controllerMetrics=[...CONTROLLER_METRICS,...((data?.configuration||config).network_enabled?["delivery_ratio"]:[])];
 const availableMetrics=scope===CONTROLLER?controllerMetrics:scope===PAIR?PAIR_METRICS:AGGREGATOR_METRICS;
 const selectedMetric=availableMetrics.includes(metric)?metric:availableMetrics[0];
 const oneRows=data?.mode==="one_factor"?(scope===CONTROLLER?data.controller_points:scope===PAIR?data.paired_points:data.aggregate_points||data.sensitivity)||[]:[];
 const plottedMethods=scope===CONTROLLER||scope===PAIR?[scope]:TRUST_METHOD_IDS;
 const oneChart=[...new Set(oneRows.map(x=>x.n_byzantine))].sort((a,b)=>a-b).map(f=>{
  const point={n_byzantine:f};
  for(const method of plottedMethods){const stat=oneRows.find(x=>x.n_byzantine===f&&x.method===method)?.statistics?.[selectedMetric];const v=stat?.mean??null;
   point[method]=v;point[method+"_interval"]=Number.isFinite(v)&&Number.isFinite(stat?.ci95_low)&&Number.isFinite(stat?.ci95_high)?[v-stat.ci95_low,stat.ci95_high-v]:null;}
  return point;
 });
 const effects=(data?.main_effects||[]).filter(x=>x.method===scope&&x.metric===selectedMetric).map(x=>({...x,label:sensitivityFactorName(x.factor)}));
 const interactions=(data?.interaction_effects||[]).filter(x=>x.method===scope&&x.metric===selectedMetric);
 const ready=effects.filter(x=>x.estimable&&Number.isFinite(x.effect_high_minus_low)).length;
 const factorDefaults=useMemo(()=>{try{return factorialRanges(validateConfig(config));}catch{return {}; }},[config]);
 const maxF=Math.floor((config.n_agents-1)/2);
 const defaultF=[...new Set(Array.from({length:6},(_,i)=>Math.round(maxF*i/5)))].join("; ");
 const fText=options.fText??defaultF;
 const ranges=Object.fromEntries(Object.entries(factorDefaults).map(([k,v])=>[k,options.ranges?.[k]||v.map(String)]));
 const controls=<div className="action-controls"><select aria-label="Область показателя чувствительности" value={scope} onChange={e=>setScope(e.target.value)}>{TRUST_METHOD_DEFINITIONS.map(m=><option key={m.id} value={m.id}>{m.short}</option>)}<option value={CONTROLLER}>Общий контроллер / диагностика</option><option value={PAIR}>Парный контраст М3 − М4</option></select><select aria-label="Показатель чувствительности" value={selectedMetric} onChange={e=>setMetric(e.target.value)}>{availableMetrics.map(k=><option key={k} value={k}>{SENSITIVITY_NAMES[k]}</option>)}</select></div>;
 const companionMetric=selectedMetric==="attack_rmse"?"attack_coverage":selectedMetric==="rmse_to_truth"||selectedMetric==="mae_to_truth"||selectedMetric==="bias"?"decision_coverage":selectedMetric==="mean_detection_delay_steps"?"detection_rate":selectedMetric==="trust_separation"||selectedMetric==="trust_honest"||selectedMetric==="trust_bad"?"trust_comparable_ticks":selectedMetric==="trim_guarantee_rate"?"trim_evaluable_ticks":null;
 const statRow=(x,i)=><tr key={i}><td>{x.n_byzantine??x.design_index+1}</td><td>{sensitivityNumber(x.statistics?.[selectedMetric]?.mean,5)}</td><td>{x.statistics?.[selectedMetric]?.n??"—"} / {x.runs}</td><td>{x.statistics?.[selectedMetric]?.missing??"—"}</td><td>{sensitivityNumber(x.statistics?.[selectedMetric]?.ci95_low,5)} … {sensitivityNumber(x.statistics?.[selectedMetric]?.ci95_high,5)}</td><td>{sensitivityStatus(x.statistics?.[selectedMetric]?.status)}</td>{companionMetric?<td>{sensitivityNumber(x.statistics?.[companionMetric]?.mean,5)}</td>:null}</tr>;
 const effectRow=(e,i)=><tr key={i}><td>{e.label||e.factors.map(sensitivityFactorName).join(" × ")}</td><td>{sensitivityNumber(e.effect,5)}</td><td>{sensitivityNumber(e.ci95_low,5)} … {sensitivityNumber(e.ci95_high,5)}</td><td>{e.min_replicates_per_cell}</td><td>{e.missing_cells}</td><td>{sensitivityNumber(e.pHolm,5)}</td><td>{e.holmReject05===null?"Нет проверки":e.holmReject05?"Да":"Нет"}</td><td>{sensitivityStatus(e.status)}</td></tr>;
 const effectTable=(rows)=><div className="table-wrap large"><table><thead><tr><th>Фактор</th><th>Контраст</th><th>95% ДИ (без коррекции)</th><th>Мин. валидных повторов</th><th>Нет ячеек</th><th>p Холма</th><th>FWER 5%</th><th>Статус</th></tr></thead><tbody>{rows.map(effectRow)}</tbody></table></div>;
 return <div className="tab-stack">
 <div className="tab-action sensitivity-action"><div><h2>Анализ чувствительности</h2><p>Однофакторный, многофакторный и абляционный планы. Метрики оценивания, общего контроллера и парный контраст разделены.</p></div><div className="action-controls"><select value={mode} onChange={e=>setMode(e.target.value)}><option value="one_factor">Однофакторный анализ</option><option value="factorial">Многофакторный план</option><option value="ablation">Абляция on–off / изоляция</option></select><button className="secondary-button" onClick={()=>onRun(mode)} disabled={running}><Icon name="play"/>Выполнить</button></div></div>
 {mode!=="ablation"?<Panel title="Уровни факторов" subtitle="Вводятся фактические значения; недопустимые и совпадающие уровни отклоняются до запуска.">
 {mode==="one_factor"?<label>Число нарушителей (целые через ;), 0…{maxF}<input aria-label="Значения числа нарушителей" value={fText} onChange={e=>setOptions(prev=>({...prev,fText:e.target.value}))} disabled={running}/></label>:<div className="table-wrap"><table><thead><tr><th>Фактор</th><th>Нижний</th><th>Верхний</th></tr></thead><tbody>{Object.entries(ranges).map(([k,v])=><tr key={k}><td>{sensitivityFactorName(k)}</td>{v.map((x,i)=><td key={i}><input type="number" step="any" aria-label={sensitivityFactorName(k)+(i?" верхний":" нижний")} value={x} onChange={e=>setOptions(prev=>({...prev,ranges:{...prev.ranges,[k]:v.map((y,j)=>j===i?e.target.value:y)}}))} disabled={running}/></td>)}</tr>)}</tbody></table></div>}
 <button type="button" disabled={running} onClick={()=>setOptions({})}>Восстановить уровни по умолчанию</button>
 <p className="r27-note">Настройки относятся к следующему запуску. Ниже показываются фактические уровни последнего завершённого или частичного эксперимента.</p>
 </Panel>:null}
 {data?.partial?<div className="partial-banner">Сохранены частичные результаты: {data.completed_tasks} из {data.requested_tasks}. Подтверждающие проверки отключены.</div>:null}
 {data?.sensitivityPassport?<Panel title="Паспорт исследуемой модели" subtitle={data.sensitivityPassport.trust_model_description}>
 <p className="r27-note">{data.sensitivityPassport.model_scope}. {data.sensitivityPassport.pair}</p>
 <p className="r27-note">{data.sensitivityPassport.trust_separation} {data.sensitivityPassport.trim} {data.sensitivityPassport.delay}</p>
 <p className="r27-note">{data.sensitivityPassport.intervals} {data.sensitivityPassport.delivery}.</p>
 </Panel>:null}
 {mode==="one_factor"?(oneChart.length?<><Panel title="Однофакторная чувствительность" subtitle={sensitivityScopeName(scope)+" · "+SENSITIVITY_NAMES[selectedMetric]} headerAside={controls}>
 <ResponsiveContainer width="100%" height={420}><LineChart data={oneChart} margin={{top:18,right:30,left:0,bottom:15}}><CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3"/><XAxis dataKey="n_byzantine" type="number" domain={["dataMin","dataMax"]} label={{value:"Число нарушителей f",position:"insideBottom",offset:-8}}/><YAxis/><Tooltip formatter={v=>sensitivityNumber(v,5)}/><ReferenceLine y={0} stroke="#87929d"/><Legend/>{plottedMethods.map(method=><Line key={method} dataKey={method} name={sensitivityScopeName(method)} stroke={COLORS[method]||COLORS.proposed_robust} strokeWidth={method===scope?2.6:1.6} dot={{r:3}} connectNulls={false} isAnimationActive={false}><ErrorBar dataKey={method+"_interval"} direction="y" width={5}/></Line>)}</LineChart></ResponsiveContainer>
 </Panel><Panel title="Интервальные оценки и валидные повторы"><div className="table-wrap"><table><thead><tr><th>f</th><th>Среднее</th><th>Валидные / завершённые</th><th>Нет отклика / повтора</th><th>95% ДИ</th><th>Статус</th>{companionMetric?<th>{SENSITIVITY_NAMES[companionMetric]}</th>:null}</tr></thead><tbody>{oneRows.filter(x=>x.method===scope).map(statRow)}</tbody></table></div></Panel></>:<Panel title="Однофакторный анализ" headerAside={controls}><p>Нет оценок для выбранной области. Запустите эксперимент.</p></Panel>):
 mode==="factorial"?(effects.length?<><Panel title="Главные эффекты факторов" subtitle="Разность средних на верхнем и нижнем уровнях; отдельная шкала для каждого отклика" headerAside={controls}>
 <p className="r27-note" data-factorial-ready={ready} data-factorial-total={effects.length}>Определено {ready} из {effects.length} главных эффектов. {data.designMetadata?.inferenceLimit}</p>
 <p className="r27-note">Модель: {data.designMetadata?.trust_model}; {data.designMetadata?.amplitude_semantics}. {data.designMetadata?.inactive_factors?.length?"Неактивные факторы: "+data.designMetadata.inactive_factors.map(sensitivityFactorName).join(", "):""}</p>
 <ResponsiveContainer width="100%" height={370}><BarChart data={effects} layout="vertical" margin={{top:10,right:30,left:150,bottom:10}}><CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3"/><XAxis type="number"/><YAxis type="category" dataKey="label" width={145}/><Tooltip formatter={v=>sensitivityNumber(v,5)}/><ReferenceLine x={0} stroke="#87929d"/><Bar dataKey="effect" fill={COLORS[scope]||COLORS.proposed_robust}/></BarChart></ResponsiveContainer>
 </Panel><Panel title="Интервальные оценки главных эффектов" subtitle="Независимые ячейки; аппроксимация Уэлча–Саттертуэйта. Holm применяется к p-значениям, не к интервалам."><p className="r27-note">Проверено {data.multipleTesting?.tested??0} из {data.multipleTesting?.planned??0} запланированных контрастов. {data.factorialUncertainty?.caveat}</p>{effectTable(effects)}</Panel><Panel title="Двухфакторные взаимодействия — все 15">{effectTable(interactions)}</Panel>
 <Panel title="Фактические уровни и параметры плана"><div className="table-wrap"><table><thead><tr><th>Фактор</th><th>Нижний</th><th>Верхний</th></tr></thead><tbody>{Object.entries(data.factor_ranges||{}).map(([k,v])=><tr key={k}><td>{sensitivityFactorName(k)}</td><td>{v[0]}</td><td>{v[1]}</td></tr>)}</tbody></table></div><p>Ранг {data.designMetadata?.rank??"—"} / {data.designMetadata?.columns??"—"}. Точек {data.designMetadata?.points??"—"}.</p></Panel>
 <details><summary>Численные результаты по точкам плана</summary><div className="table-wrap large"><table><thead><tr><th>Точка</th><th>Среднее</th><th>Валидные / завершённые</th><th>Нет отклика / повтора</th><th>95% ДИ</th><th>Статус</th>{companionMetric?<th>{SENSITIVITY_NAMES[companionMetric]}</th>:null}</tr></thead><tbody>{(scope===CONTROLLER?data.controller_points:scope===PAIR?data.paired_points:data.design_points||[]).filter(x=>x.method===scope).map(statRow)}</tbody></table></div></details></>:<Panel title="Многофакторный план" headerAside={controls}><p>Запустите эксперимент.</p></Panel>):
 data?.mode==="ablation"?<><Panel title="Абляционный эксперимент: режим атаки × управляющая изоляция"><div className="table-wrap large"><table><thead><tr><th>Режим</th><th>Изоляция</th><th>Метод</th><th>R</th><th>Правильность</th><th>При атаке</th><th>В паузе</th><th>Покрытие</th><th>RMSE</th></tr></thead><tbody>{(data.ablation_rows||[]).map((x,i)=><tr key={i}><td>{x.attack_schedule}</td><td>{x.isolation_enabled?"Да":"Нет"}</td><td>{sensitivityScopeName(x.method)}</td><td>{x.runs}</td><td>{metricPercent(x.unconditional_correct)}</td><td>{metricPercent(x.attack_on_correct)}</td><td>{metricPercent(x.attack_off_correct)}</td><td>{metricPercent(x.decision_coverage)}</td><td>{metricNumber(x.conditional_rmse)}</td></tr>)}</tbody></table></div></Panel>
 <Panel title="Показатели общего контроллера — один раз на режим"><div className="table-wrap large"><table><thead><tr><th>Режим</th><th>Полнота</th><th>FPR</th><th>Задержка выявленных</th><th>Не выявлены</th><th>Разность доверия</th></tr></thead><tbody>{(data.ablation_controller_rows||[]).map(x=><tr key={x.arm_id}><td>{x.arm_id}</td><td>{metricPercent(x.detection_rate)}</td><td>{metricPercent(x.false_honest_rate)}</td><td>{metricNumber(x.mean_detection_delay_steps)}</td><td>{metricNumber(x.right_censored_count)}</td><td>{metricNumber(x.trust_separation)}</td></tr>)}</tbody></table></div></Panel>
 <Panel title="Абляционные контрасты" subtitle="Полная запланированная семья; Holm для p-значений, интервалы без поправки."><p className="r27-note">{data.multipleTesting?.tested??0} / {data.multipleTesting?.planned??0}; {data.multipleTesting?.limitation}</p><div className="table-wrap large"><table><thead><tr><th>Сравнение A − B</th><th>Метрика</th><th>Пар</th><th>Разность</th><th>95% ДИ</th><th>p Холма</th></tr></thead><tbody>{(data.ablation_contrasts||[]).map((x,i)=><tr key={i}><td title={x.definition}>{x.armA} / {sensitivityScopeName(x.methodA)} − {x.armB} / {sensitivityScopeName(x.methodB)}</td><td>{SENSITIVITY_NAMES[x.metric]||x.metric}</td><td>{x.n_pairs}</td><td>{metricNumber(x.difference_mean,4)}</td><td>{metricNumber(x.ci95_low,4)} … {metricNumber(x.ci95_high,4)}</td><td>{metricNumber(x.pHolm,5)}</td></tr>)}</tbody></table></div></Panel></>:<div className="empty">Запустите абляционный эксперимент.</div>}
 </div>;
}

function downloadBlob(name, content, type) {
  const mimeType = type.includes("charset=") ? type : `${type};charset=utf-8`;
  const blob = new Blob([content], { type: mimeType });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

function DataTab({ trace, monteCarlo, sensitivityByMode,stability,campaign }) {
  const items = [
    ["Реестр четырёх методов", "Наименования, ключи и различия математических алгоритмов для всех разделов расчёта доверия.", "trust_methods.json", TRUST_METHOD_DEFINITIONS],
    ["Паспорта ключевых показателей", "Формулы, знаменатели, единицы и правила интерпретации отсутствующих значений · "+METRIC_PASSPORT_VERSION, "trust_metric_passport.json", passportForStudy("trust")],
    ["Трассировка одного прогона", "Решения, репутации, состояния агентов, сетевые показатели и события изоляции.", "trace.json", trace],
     ["Поканальный журнал сообщений", "Предложения и свидетельства по тактам с независимым балансовым контролем.", "communication_ledger.json", trace?.message_ledger],
     ["Журнал исходных событий", "Необязательные детальные события одного прогона; доступно после включения настройки.", "source_events.json", trace?.source_event_log],
    ["Серия Монте-Карло", "Паспорт, прогонные метрики, статистика, парные эффекты и скалярный первичный архив.", "monte_carlo.json", monteCarlo],
    ["Научная кампания E1 P2","Протокол, пилотная и контрольная серии, факторные ветви, анализ цензурирования, проверки теоремы и исходные скалярные данные.","e1_campaign.json",campaign],
    ["Первичные скалярные траектории E1", "По каждому завершённому прогону и такту: четыре оценки, интенсивность, групповые индексы доверия и счётчики изоляции. Без матриц исходных свидетельств.", "e1_mc_primary.json", monteCarlo?.analytical_panel?.primary_archive],
    ["Однофакторная чувствительность", "Изменение показателей при варьировании числа нарушителей.", "sensitivity_one_factor.json", sensitivityByMode.one_factor],
    ["Многофакторная чувствительность", "Точки факторного плана, главные эффекты и взаимодействия.", "sensitivity_factorial.json", sensitivityByMode.factorial],
    ["Абляция: атака и управляющая изоляция", "Четыре режима, раздельные вклады агрегатора и контроллера, ограничения парности.", "sensitivity_ablation.json", sensitivityByMode.ablation],
    ["Устойчивость и точность: полная запись", "Все четыре метода, параметры фаз и обратной связи, индивидуальные и обобщённые результаты.", "stability.json", stability],
  ];
  return <div className="data-grid">{items.map(([title, text, filename, value]) => <section className="data-row" key={title}><div><h3>{title}</h3><p>{text}</p>{value?.log_file ? <small>Основной журнал: {value.log_file}</small> : null}{value?.trajectory_log_file ? <small>Пошаговая статистика: {value.trajectory_log_file}</small> : null}{value?.bootstrap_log_file ? <small>Bootstrap: {value.bootstrap_log_file}</small> : null}</div><button onClick={() => downloadBlob(filename, JSON.stringify(value, null, 2), "application/json;charset=utf-8")} disabled={!value}><Icon name="download" />Скачать JSON</button></section>)}</div>;
}

function Formula({ number, children }) {
  return <div className="formula"><span>{children}</span><b>({number})</b></div>;
}

const HELP_SECTIONS = [
  ["purpose", "Назначение и постановка задачи"], ["configuration", "Исходные параметры и сценарии"], ["agents", "Агенты и модель нарушителя"],
  ["trust", "Модель доверия"], ["reputation", "Глобальная репутация EigenTrust"], ["isolation", "Изоляция и восстановление"],
  ["aggregation", "Четыре агрегатора"], ["network", "Сетевая модель и транспорт"], ["sybil", "Sybil-атака"],
  ["statistics", "Межпрогонная статистика"], ["bootstrap", "Парный bootstrap"], ["distributions", "Распределения"],
  ["sensitivity", "Анализ чувствительности"], ["lyapunov", "Устойчивость по Ляпунову и точность"], ["ablation", "Абляционный эксперимент"],
  ["provenance-new", "Первичные события и баланс сообщений"], ["mc-panel","Аналитическая панель Монте-Карло E1"], ["mc-p2","Научная кампания E1: P2"], ["parallel", "Параллельное выполнение и кэш"],
  ["process", "Порядок проведения"], ["up34-parity", "Межъязыковая верификация"], ["software", "Программный комплекс"],
  ["interpretation", "Интерпретация результатов"], ["glossary", "Термины"], ["limits", "Границы применимости"],
];

function TrustHelpArticle() {
  return <article className="help-article"><h2 className="help-article-title">Расчёт доверия: математическая модель и порядок эксперимента</h2>
    <section id="purpose"><h2>Назначение и постановка задачи</h2><p>Эксперимент E1 моделирует выработку скалярного коллективного решения при наличии корректных, византийских и дополнительных Sybil-идентичностей. Сравниваются четыре алгоритма агрегирования при заданных сценариях атак, доверия, управляющей изоляции и сетевой доставки. Оцениваются модельные ошибки решений, частота правильных решений, обнаружение нарушителей и работоспособность информационного обмена; результаты сами по себе не подтверждают защищённость реальной системы.</p><p>В E1 предусмотрены два отдельных профиля: T1 — дисконтированная Beta-модель и регуляризованный EigenTrust; T2 — рекуррентное прямое доверие, взвешенные рекомендации по оценкам предыдущего такта, интегральное доверие, медианный допуск и накопительный критерий из статьи ИМАС_2_2026 (9), (11)–(14). Разделы ниже о Beta и EigenTrust относятся к T1. T2 использует синтетическое q, не отдельную предметную модель трёх компонентов (8). В пределах одного такта репутация для решения рассчитывается по истории предшествующих свидетельств; затем формируются и доставляются предложения, выполняется агрегирование, после чего поступают свидетельства текущего такта и принимается решение об изоляции. Событие изоляции, зарегистрированное на такте t, уже не изменяет выданное на этом такте решение.</p><div className="process-strip"><span>История свидетельств</span><i>→</i><span>Доверие и репутация</span><i>→</i><span>Предложения и доставка</span><i>→</i><span>Коллективное решение</span><i>→</i><span>Новые свидетельства и изоляция</span></div></section>
    <section id="configuration"><h2>Исходные параметры и сценарии</h2><p>Боковая панель задаёт общий состав агентов, горизонт T, число независимых прогонов R, сценарий, параметры оценки доверия, политику изоляции, сетевые ограничения и число повторов статистических исследований. При исходных значениях выбраны согласованная атака и высокий уровень её интенсивности; сеть без ограничений, Sybil-идентичности отсутствуют. Параметр f ограничен условием N&gt;2f, общее число N+N<sub>sybil</sub> не превышает 160.</p><table className="help-table"><thead><tr><th>Параметр</th><th>Значение по умолчанию</th><th>Назначение</th></tr></thead><tbody>
<tr><td>N; f; T; R</td><td>{DEFAULT_CONFIG.n_agents}; {DEFAULT_CONFIG.n_byzantine}; {DEFAULT_CONFIG.n_steps}; {DEFAULT_CONFIG.n_runs}</td><td>Легитимные агенты; византийские агенты; такты; прогоны Монте-Карло</td></tr>
<tr><td>Начало атаки; Sybil</td><td>{DEFAULT_CONFIG.attack_start_step}; {DEFAULT_CONFIG.n_sybil_agents}</td><td>Первый атакующий такт; дополнительные идентичности</td></tr>
<tr><td>Окно W; скорость забывания λ</td><td>{DEFAULT_CONFIG.trust_window_steps}; {1-DEFAULT_CONFIG.forgetting_factor}</td><td>История свидетельств; λ=1−φ</td></tr>
<tr><td>Начальное доверие; сила априорного распределения</td><td>{DEFAULT_CONFIG.initial_trust}; {DEFAULT_CONFIG.trust_prior_strength}</td><td>Параметры Beta-модели (второй задаётся конфигурацией модели)</td></tr>
<tr><td>Порог τ<sub>iso</sub>; подтверждения k</td><td>{DEFAULT_CONFIG.isolation_threshold}; {DEFAULT_CONFIG.isolation_patience}</td><td>Условия изоляции на основе локального постериорного индекса</td></tr>
<tr><td>Первый разрешённый такт изоляции; охлаждение</td><td>{DEFAULT_CONFIG.minimum_evidence_steps}; {DEFAULT_CONFIG.isolation_cooldown_steps}</td><td>Временные ограничения контроллера</td></tr>
<tr><td>Усечение; радиус выбросов</td><td>{DEFAULT_CONFIG.trim_each_side}; {DEFAULT_CONFIG.clip_radius}</td><td>Параметры двух усечённых методов</td></tr>
<tr><td>Допуск δ; эталон x*</td><td>{DEFAULT_CONFIG.correctness_tolerance}; {DEFAULT_CONFIG.desired_action}</td><td>Критерий правильности и истинное значение для расчёта ошибок</td></tr>
</tbody></table><p>Сценарии: постоянное смещение, малозаметное смещение, периодическая on–off-атака и согласованная атака. Выбор «Низкая», «Средняя» либо «Высокая» задаёт сразу три амплитуды: static_bias, subtle_bias и collusion_bias. Начало атаки применяется ко всем стандартным сценариям; для on–off после него повторяются периоды активности (по умолчанию 4 такта из 10). В режиме «Устойчивость и точность» вместо стандартного сценария используется отдельное расписание динамических фаз.</p></section>
    <section id="agents"><h2>Агенты и модель нарушителя</h2><p>Число легитимных агентов N включает N−f корректных и f византийских; N<sub>sybil</sub> ложных идентичностей добавляется сверх N. Идентификаторы византийских агентов выбираются псевдослучайно в начале прогона. Эталонное действие x* постоянно на протяжении моделирования. До начала атаки предложения всех идентичностей формируются по модели корректного агента; после активации применяются заданные смещения и специальные распределения шума для атакующих.</p><Formula number="1">x<sub>i</sub>(t)=x*+ε<sub>i</sub>(t), ε<sub>i</sub>(t)∼N(0,σ<sub>h</sub>²), если воздействие на i отсутствует.</Formula><Formula number="2">x<sub>i</sub><sup>adv</sup>(t)=x*+d·b<sub>s</sub>·a(t)+η<sub>i</sub>(t), a(t)∈[0,5], d∈{'{'}−1,+1{'}'}.</Formula><p>В стандартных сценариях интенсивность a(t) равна нулю до начала атаки и единице на активных тактах. При «Постоянной» и «Малозаметной» атаке η имеет СКО 0,05; при согласованной атаке формируется общий шум со СКО 0,02 и индивидуальный со СКО 0,01; для Sybil — общий со СКО 0,005 и индивидуальный со СКО 0,002. Это синтетические программные параметры, не эмпирически измеренные характеристики реальных нарушителей. Направление смещения d задаётся параметром attack_direction (по умолчанию −1).</p></section>
    <section id="trust"><h2>Дисконтированная Beta-модель доверия</h2><p>Для упорядоченной пары (i,j), где i — наблюдатель, j — оцениваемый агент, накапливаются дробные свидетельства e<sub>ij</sub>∈[0,1]. Априорные параметры: α₀=w₀·ν и β₀=(1−w₀)·ν, где w₀ — начальное доверие, ν — сила априорного распределения. В каждом такте используются не более W последних матриц свидетельств, с весом φ<sup>k</sup>, где φ=1−λ; в интерфейсе λ именуется «Скорость забывания». Чем больше λ, тем быстрее затухают старые свидетельства. Отсутствующие наблюдения, обозначенные NaN, пропускаются; при их отсутствии сохраняется априорная оценка.</p><Formula number="3">α<sub>ij</sub>(t)=α₀+Σ<sub>k=0</sub><sup>min(W,t)−1</sup>φ<sup>k</sup>e<sub>ij</sub>(t−k), по имеющимся e<sub>ij</sub>.</Formula><Formula number="4">β<sub>ij</sub>(t)=β₀+Σ<sub>k=0</sub><sup>min(W,t)−1</sup>φ<sup>k</sup>[1−e<sub>ij</sub>(t−k)], по имеющимся e<sub>ij</sub>.</Formula><Formula number="5">w<sub>ij</sub>(t)=α<sub>ij</sub>(t)/(α<sub>ij</sub>(t)+β<sub>ij</sub>(t)).</Formula><p>Генератор свидетельств использует вероятностный показатель качества наблюдаемого агента (honest_quality либо byzantine_quality при активной атаке), бернуллиевское событие и шум наблюдателя с ограничением результата интервалом [0,1]. При активной атаке византийский наблюдатель выдаёт согласованные свидетельства 0,98 о нарушителях и 0,02 о корректных агентах; самонаблюдение всегда задаётся числом honest_quality. При отсутствии активной атаки оценки всех наблюдателей генерируются по общей модели честного наблюдения. Эти величины являются допущениями симулятора, а не калиброванными вероятностями надёжности агентов.</p></section>
    <section id="reputation"><h2>Глобальная репутация</h2><p>Для каждого агента j локальный индекс s<sub>j</sub> рассчитывается медианой w<sub>ij</sub> по наблюдателям i, принадлежащим его текущей компоненте связности. Дополнительно для всех активных агентов, независимо от разбиения на компоненты, составляется матрица C: c<sub>ij</sub>∝max(0,w<sub>ij</sub>−0,5), строки нормируются к сумме 1; при нулевой строке применяется равномерное распределение. Регуляризованный стационарный вектор EigenTrust вычисляется с равномерным телепортационным вектором и γ&lt;1. После нахождения решения он нормируется по максимальной компоненте, а не по сумме, чтобы получить r<sub>j</sub>∈[0,1].</p><Formula number="6">r<sup>prob</sup>=γC<sup>T</sup>r<sup>prob</sup>+(1−γ)v, v<sub>i</sub>=1/n<sub>active</sub>; r<sub>i</sub>=r<sub>i</sub><sup>prob</sup>/max<sub>j</sub>r<sub>j</sub><sup>prob</sup>.</Formula><Formula number="7">w̃<sub>i</sub>=0,7·s<sub>i</sub>+0,3·r<sub>i</sub>.</Formula><p>Полученная репутация используется для взвешивания предложений; она не является апостериорной вероятностью честности. Компонентная локальная медиана и глобальный EigenTrust имеют разные области агрегирования: при разделении сети глобальная составляющая не вычисляется независимо для каждой компоненты. Это ограничение необходимо учитывать при трактовке физической доступности наблюдений и межкомпонентного обмена.</p></section>
    <section id="isolation"><h2>Изоляция и восстановление</h2><p>Управляющий индекс изоляции — локальная медианная Beta-оценка s<sub>i</sub><sup>post</sup>, пересчитанная после поступления свидетельств текущего такта, а не смешанная репутация EigenTrust. Проверка начинается лишь с такта t≥t<sub>min</sub> («Минимум наблюдений» в интерфейсе — это номер первого разрешённого такта, а не минимальное число свидетельств на агента). Условие ниже порога τ<sub>iso</sub> должно выполняться k последовательных проверок при активном агенте. После периода охлаждения агент может восстановить участие; повторная изоляция возможна. Влияние изоляции на решения проявляется со следующего такта.</p><Formula number="8">I<sub>i</sub>(t)=1, если t≥t<sub>min</sub>, агент активен и s<sub>i</sub><sup>post</sup>(t)&lt;τ<sub>iso</sub> на k последовательных проверках.</Formula><p>Доля обнаружения рассчитывается среди нарушителей, для которых в горизонте наблюдения предусмотрен хотя бы один атакующий такт после активации идентичности. Обнаружение — первая изоляция не ранее индивидуального момента возможности атаки. Преждевременные изоляции латентных нарушителей учитываются отдельно от доли ложных изоляций корректных агентов (FPR). При отсутствии оцениваемых нарушителей полнота не определена; при отсутствии обнаружений задержка не определена. Невыявленные к концу прогона наблюдения цензурированы справа. При отключении изоляции доверие продолжает рассчитываться.</p></section>
    <section id="t2-trust"><h2>Профиль T2: рекуррентная модель статьи</h2><p>При наличии свидетельства D(t)=λD(t−1)+(1−λ)q(t); без свидетельства D сохраняется. В активной компоненте E_j=Σ_i(τ_i(t−1)+ε)D_ij/Σ_i(τ_i(t−1)+ε); τ_j=median_i[αD_ij+(1−α)E_j]. При отсутствии новых свидетельств о цели оценки сохраняются. Допуск τ≥ϑin выполняется над доставленными предложениями до агрегирования. После текущих свидетельств z_j=max(0,z_j+μq−median(q_ij)); при отсутствии свидетельств z сохраняется. Изоляция при z&gt;zlim или после k подтверждённых последовательных нарушений порога; отсутствие свидетельства прерывает последовательность. После охлаждения z обнуляется, доверие сохраняется. Самонаблюдения сохранены по модели E1; идентичности и истинные классы не являются входом контроллера. Изоляция и допуск — разные процедуры. Модель не проверяет достоверность q на реальных данных.</p><p>Вклад доверительных весов, ограничения, усечения и проекции исследуется на одинаковом наборе предложений. Для сравнения контроллеров нужны парные прогоны с адресованными экзогенными событиями. Выводы одного прогона не статистическое подтверждение.</p></section><section id="aggregation"><h2>Робастное агрегирование</h2><p>Для четырёх методов применяется одна и та же совокупность доступных предложений. Обозначим A(t) — множество индексов, для которых имеется допустимое доставленное значение, n=|A(t)|. Арифметический агрегатор выдаёт среднее исходных x<sub>i</sub>; доверительно-взвешенный — среднее с весами q<sub>i</sub>=max(w̃<sub>i</sub>,w<sub>min</sub>). Эти два метода не применяют ни усечение, ни проекцию на безопасный диапазон. В двух робастных методах предложения предварительно ограничиваются вокруг медианы, сортируются и симметрично усекаются по порядковой статистике; отличие комбинированного метода — использование весов q<sub>i</sub> оставшихся агентов, тогда как усечённый невзвешенный метод использует единичные веса.</p><Formula number="9">c(t)=median{'{'}x<sub>i</sub>(t):i∈A(t){'}'}; x<sub>arith</sub>=Σ<sub>A</sub>x<sub>i</sub>/n; x<sub>weighted</sub>=Σ<sub>A</sub>q<sub>i</sub>x<sub>i</sub>/Σ<sub>A</sub>q<sub>i</sub>.</Formula><Formula number="10">x′<sub>i</sub>=clip(x<sub>i</sub>,c−R<sub>clip</sub>,c+R<sub>clip</sub>), k′=min(k,⌊(n−1)/2⌋).</Formula><Formula number="11">x<sub>trim</sub>=Π<sub>S</sub>[|K|<sup>−1</sup>Σ<sub>i∈K</sub>x′<sub>i</sub>]; x<sub>comb</sub>=Π<sub>S</sub>[Σ<sub>i∈K</sub>q<sub>i</sub>x′<sub>i</sub>/Σ<sub>i∈K</sub>q<sub>i</sub>].</Formula><p>Здесь K — множество после удаления k′ наименьших и k′ наибольших ограниченных предложений, а S=[safe_action_min,safe_action_max] — допустимый интервал двух робастных выходов. Число удаляемых значений ограничено фактически доступной выборкой. При n=0 каждый агрегатор возвращает null — отказ, не подменяемый нулём или эталоном. При n&gt;0 отдельного порога уверенности, обусловливающего отказ, нет. Следовательно, P(правильное решение) — частота попадания в допуск при наличии выхода; вероятность отказа и RMSE по выданным решениям следует рассматривать отдельно.</p><p>Выходная проекция имеется только у двух усечённых методов. Поэтому различия между ними и обычным средним могут одновременно объясняться усечением, ограничением выбросов и проекцией; эффект этих операций не идентифицируется по простому сравнению конечных результатов.</p></section>
    <section id="network"><h2>Сетевая модель и учёт доставки</h2><p>При отключённой сетевой модели (настройка по умолчанию) действует полный обмен между активными агентами без потерь и задержек, даже если в сохранённой конфигурации задан иной тип топологии. При включении сетевых ограничений используются полносвязная, кольцевая, случайная неориентированная G(N,p) без обязательного кольцевого остова и конструктивная small-world-топология. В базовом случайном графе каждое неориентированное ребро присутствует независимо с вероятностью p. При включении Sybil дополнительно добавляются связи ложных идентичностей между собой и с первыми min(N,f+2) легитимными агентами, так что результирующий граф уже не является чистым G(N,p). При включённом разделении на каждом такте отключаются межсегментные рёбра, а изолированные и неактивированные узлы исключаются из текущей связности.</p><Formula number="12">A<sub>ij</sub>(t)=A<sub>ij</sub><sup>0</sup>·1{'{'}i,j активны{'}'}·1{'{'}разделение выключено или g<sub>i</sub>=g<sub>j</sub>{'}'}.</Formula><p>Предложения к агрегатору формируются только от узлов крупнейшей текущей компоненты. Для каждой попытки передачи предложения моделируется независимая потеря с вероятностью p<sub>loss</sub>, после чего сообщение попадает в очередь с целочисленной задержкой d∈[d<sub>min</sub>,d<sub>max</sub>]. Бюджет bandwidth_messages_per_step расходуется сначала на доставку созревших предложений. При недостатке бюджета предложение остаётся в очереди, пока не будет доставлено или не истечёт допустимый возраст; при отсутствии нового сообщения разрешено использовать последнее доставленное значение источника не старше max_message_staleness_steps.</p><Formula number="13">P{'{'}потеря предложения при попытке{'}'}=p<sub>loss</sub>, d∈[d<sub>min</sub>,d<sub>max</sub>]; P<sub>delivery,общая</sub>=N<sub>delivered</sub>/N<sub>attempted</sub>.</Formula><p>Матрица свидетельств обрабатывается отдельно: доступные пары наблюдатель–агент формируются внутри каждой компоненты связности (не только крупнейшей); для них применяются потери и оставшийся после предложений бюджет сообщений. Недоставленные по пропускной способности свидетельства исключаются из текущего такта, но в отдельную очередь не ставятся; к свидетельствам не применяется модель задержки предложений. Самонаблюдения не теряются из-за вероятностной потери, однако могут быть отброшены из-за исчерпания бюджета.</p><p>Ведётся поканальный накопительный баланс: попытки = доставлено + потеряно + отклонено по бюджету + просрочено + ожидает в очереди. Последние два слагаемых могут быть ненулевыми для предложений; у свидетельств очередь отсутствует. Накопленная доля доставки учитывает оба канала и не равна просто 1−p<sub>loss</sub> при конечном бюджете, задержках, разбиениях и незавершённых сообщениях. Значение delivery_ratio=1 при отключённых сетевых ограничениях является следствием допущений модели, а не результатом исследования реальной сети.</p></section>
    <section id="sybil"><h2>Sybil-атака</h2><p>Sybil-идентичности добавляются сверх N легитимных агентов, остаются неактивными до sybil_activation_step и затем включаются в формирование предложений, свидетельств и процедуру изоляции. При наличии нескольких ложных идентичностей для них принудительно создаются взаимные связи; в модели также предусмотрены связи с первыми min(N,f+2) легитимными агентами. Они передают согласованные смещённые предложения и не являются независимыми реальными субъектами угрозы. Ограничение N&gt;2f применяется к числу легитимных идентичностей, а после включения Sybil честное большинство может быть нарушено.</p><Formula number="14">N<sub>eff</sub>=N+N<sub>sybil</sub>, f<sub>eff</sub>=f+N<sub>sybil</sub>; честное большинство, если N<sub>eff</sub>&gt;2f<sub>eff</sub>.</Formula></section>
    
    <section id="statistics"><h2>Межпрогонная статистика и показатели</h2><p>В режиме «Один прогон» используются T тактов с одним и тем же эталоном x*. Показатель probability_correct — доля тактов, когда решение определено и |x<sub>m</sub>(t)−x*|≤δ; отказ включается в знаменатель и не считается правильным решением. decision_coverage — доля тактов с выданным решением; abstention_probability=1−decision_coverage; accuracy_accepted — правильность среди выданных решений (null при их отсутствии). RMSE и MAE рассчитываются только по тактам с численно определённым решением, bias — средняя подписанная ошибка. Ошибка консенсуса относится к медиане доступных честных предложений, а не обязательно к эталону x*.</p><p>Полнота обнаружения — доля выявленных идентичностей среди тех, для которых предусмотрена возможность атаки после активации. Средняя задержка считается от индивидуального начала возможности атаки только по выявленным; время полного обнаружения не определено при неполном выявлении. Для корректных агентов FPR рассчитывается по уникальным агентам, когда-либо изолированным. Доля сохранённой функциональности оценивается по числу активных честных агентов на последнем такте относительно исходного числа честных. Показатели обнаружения и доставки общие для одного прогона и могут совпадать в строках всех четырёх агрегаторов, поскольку управляющий контроллер в них не переключается.</p><p>Диагностический nominal_band_rate — доля доступных для расчёта шагов, когда ошибка решения не превосходит 1,96σ<sub>h</sub>/√n<sub>h</sub>, где n<sub>h</sub> — число доступных честных предложений. Эта полоса при параметрах генератора <strong>не является доверительным интервалом робастного оценивателя</strong> и не доказывает номинальную вероятность покрытия.</p><p>В режиме «Монте-Карло» сохраняются траектории независимых прогонов. Для каждого шага отказы исключаются из условных средних, выборочного СКО и квантилей; число доступных результатов ведётся отдельно. При числе валидных решений 1 возвращается нулевое вычислительное СКО для графической полосы, что не доказывает отсутствие неопределённости. Прогонные RMSE усредняются как отдельные результаты и не тождественны общему RMSE по всем принятым тактам. При R≥2 интервалы прогонных средних оцениваются нормальной аппроксимацией ±1,96s/√R и не являются строгими интервалами при произвольных распределениях.</p><Formula number="15">s(t)=√[(R<sub>valid</sub>−1)<sup>−1</sup>Σ<sub>r</sub>(x<sup>(r)</sup>(t)−x̄(t))²], если R<sub>valid</sub>≥2.</Formula><Formula number="16">B<sub>σ,k</sub>(t)=[x̄(t)−ks(t),x̄(t)+ks(t)], k∈{'{'}1,2{'}'}.</Formula><Formula number="17">B<sub>90</sub>(t)=[Q<sub>0.05</sub>(t),Q<sub>0.95</sub>(t)], B<sub>50</sub>(t)=[Q<sub>0.25</sub>(t),Q<sub>0.75</sub>(t)].</Formula><p>Выборочное СКО и квантильные области показывают разброс прогонов, а не неопределённость параметров реальной ИМАС.</p></section>
    <section id="bootstrap"><h2>Парный bootstrap различий методов</h2><p>Сравнивается комбинированный метод с тремя альтернативами по четырём показателям: RMSE, MAE, P(правильное решение) и ошибке консенсуса (12 контрастов при наличии валидных значений). Для каждого контраста берутся пары результатов одного и того же индекса прогона; индекс совместно перевыбирается с возвращением. Для ошибок положительное значение benefit означает уменьшение ошибки у комбинированного метода, для правильности — увеличение доли правильных решений.</p><Formula number="18">Δ<sub>b</sub>=R<sub>pair</sub><sup>−1</sup>Σ<sub>r∈S<sub>b</sub></sub>[L<sub>base</sub><sup>(r)</sup>−L<sub>comb</sub><sup>(r)</sup>] (для ошибок).</Formula><p>95%-й percentile-bootstrap-интервал задаётся квантилями 0,025 и 0,975 распределения повторных средних. Доля перевыборок с положительным эффектом не является вероятностью истинного превосходства. Интервалы без поправки на 12 потенциальных сравнений предназначены для описательного анализа и не подтверждают статистическую значимость всего семейства гипотез.</p></section>
    <section id="distributions"><h2>Распределения результатов</h2><p>Для каждого из четырёх методов отдельно формируются гистограммы и сводки min, P5, P25, медиана, P75, P95, max, среднее и СКО. Доступные показатели: RMSE, MAE, доля правильных решений, полнота и задержка обнаружения. Неопределённые результаты (null) исключаются из числовой выборки; для интерпретации важно учитывать, сколько прогонов оказалось допустимыми. Несколько групп или асимметрия распределения не описываются одним средним.</p></section>
    <section id="sensitivity"><h2>Анализ чувствительности</h2><p>В режиме «Чувствительность» доступны три самостоятельных плана. (1) Однофакторный: изменение числа византийских агентов f при неизменном числе усечений trim_each_side, заданном в общей конфигурации; рассчитываются прогонные средние RMSE, MAE, Bias, правильности и покрытия, включая активную фазу атаки; отдельно — общие показатели контроллера и парные разности М3−М4. При f=0 полнота обнаружения и разделимость групп не определены. (2) Шестифакторный двухуровневый: f, порог изоляции, множитель смещения предложений, СКО шума и два параметра выбранной модели доверия: окно и забывание для T1 (Beta/EigenTrust); коэффициент памяти и вес прямого доверия для T2 (рекуррентное ядро статьи). Допустимые физические уровни можно менять; число усечений фиксируется. (3) Абляция: сравнение постоянной и периодической атаки при включённой и выключенной изоляции; подробности приведены ниже.</p><p>Для многофакторного плана используется полный 2⁶=64 либо регулярный полуплан 2⁽⁶⁻¹⁾=32 с I=ABCDEF (разрешение VI); произвольные случайные подмножества не используются. В полуплане главные эффекты смешаны с пятикратными взаимодействиями, двухфакторные — с четырёхфакторными. Основным показателем на экране является RMSE, поскольку бинарная правильность может насыщаться значением 1, а при выключенной сети показатель доставки исключён из исследуемых откликов. Нулевой эффект по такому показателю не означает отсутствия влияния параметра на все свойства модели.</p><Formula number="19">E<sub>j</sub>=mean(y|z<sub>j</sub>=+1)−mean(y|z<sub>j</sub>=−1).</Formula><Formula number="20">E<sub>jk</sub>=mean(y|z<sub>j</sub>z<sub>k</sub>=+1)−mean(y|z<sub>j</sub>z<sub>k</sub>=−1).</Formula><p>Оценки контрастов строятся по средним внутри всех точек с определённым откликом. Для однофакторных средних используется интервал Стьюдента, для факторных контрастов — аппроксимация Уэлча–Саттертуэйта по независимым ячейкам. Нулевая выборочная дисперсия не доказывает отсутствие неопределённости; при отсутствии валидных повторов эффект или интервал не определён. Для всех запланированных главных и двухфакторных контрастов применяется поправка Холма к p-значениям, без тестирования частичных, вырожденных и неактивных контрастов. Интервалы остаются нескорректированными, приближёнными и не включают неопределённость модели. Контраст относится к заданным двум уровням, а не к производной по единице параметра.</p><p>Разность М3−М4 рассчитывается внутри одной реализации; проверяется совпадение множества принятых тактов. Для RMSE положительная разность означает преимущество М4, для правильности — М3. Показатели изоляции учитываются один раз на прогон. Разделимость доверия рассчитывается по сопоставимым активным тактам атаки, когда обе группы представлены; число таких тактов показывается отдельно. Доля тактов с выполненными условиями усечения относится к фактически допущенным предложениям до выходной проекции, а не к гарантии точности.</p></section>
    <section id="lyapunov"><h2>Оценка устойчивости по Ляпунову и точности коллективных решений</h2>
     <p>Режим «Устойчивость и точность» исследует частную одномерную модель с обратной связью, использующую погрешности коллективных оценок действующего ядра доверия. В принятой вспомогательной постановке целевой объект имеет постоянное равновесие x*=0 в координатах ошибки e=x−x*. Этот вспомогательный объект не отождествляется с полной ИМАС: устойчивость обучения доверия, изменения топологии, сети и общей модели поддержки принятия решений требует отдельного исследования.</p>
     <Formula number="21">δ<sub>m</sub>(t)=ŷ<sub>m</sub>(t)−y*, e<sub>m</sub>(t+1)=(1−k)e<sub>m</sub>(t)−kδ<sub>m</sub>(t), 0&lt;k&lt;2.</Formula>
     <p>Здесь ŷ<sub>m</sub> — результат одного из четырёх агрегаторов (арифметического, доверительно-взвешенного, усечённого без доверительных весов и комбинированного доверительно-усечённого), y* — фиксированная эталонная оценка. При отсутствии решения объект удерживает состояние e(t+1)=e(t); такой шаг включается в статистику отказов и не считается корректным решением.</p>
     <Formula number="22">V(e)=e², ΔV(t)=V(e(t+1))−V(e(t)).</Formula>
     <Formula number="23">δ(t)=0 ⇒ V(t+1)=(1−k)²V(t), ρ=|1−k|&lt;1.</Formula>
     <Formula number="24">|e(t+1)|≤ρ|e(t)|+k|δ(t)|; |e(t)|≤ρ<sup>t</sup>|e(0)|+kΣ<sub>j=0</sub><sup>t−1</sup>ρ<sup>t−1−j</sup>|δ(j)|.</Formula>
     <p>Формула (24) применима при наличии решения на каждом шаге. При отказе сохраняется предыдущее состояние и вычисленная рекуррентная граница. В отсутствие возмущений и отказов номинальная модель асимптотически устойчива. При ненулевом постоянном смещении целевая точка обычно не является равновесием, поэтому заключение об асимптотической устойчивости в этой точке недопустимо. Для ограниченных возмущений скалярная модель обладает свойством «вход–состояние» (ISS); оценка предельного радиуса k·D/(1−ρ), построенная по максимальному |δ| в конечной выборке, характеризует только исследованные прогоны.</p>
     <p>Профиль атаки задаётся произвольным числом фаз в одном горизонтальном ряду с горизонтальной прокруткой (не более одного начала фазы на такт моделирования) (первый шаг, форма изменения и интенсивность от 0 до 5). Интенсивность 0 означает отсутствие воздействия; положительное значение масштабирует смещение византийских предложений и влияет на статистическую достоверность свидетельств. Предусмотрены постоянная, линейная, экспоненциальная, параболическая и гиперболическая формы изменения интенсивности. Для непостоянных форм задаются начальное и конечное значения; интерполяция нормирована по длительности фазы, конечная точка достигается на её последнем шаге. Экспоненциальная форма имеет нормировку (exp(4u)−1)/(exp(4)−1), параболическая u², гиперболическая 5u/(1+4u), где u∈[0,1]. Можно исследовать включение атаки, отключение, повторное воздействие и изменение интенсивности. На каждом шаге сохраняются активность атаки, решения всех методов, ошибка δ, состояние e, значения V и ΔV, а также проверяемая верхняя оценка |e|.</p>
     <p>Исходные параметры модели доверия и сетевой среды принимаются из общей боковой панели. Выбранный сценарий атаки в данном режиме заменяется расписанием динамических фаз. Параметры k, e(0), ε, R и расписание задаются отдельно. Новая фаза начинается через не менее чем A шагов после предыдущей, где A — «Время начала атаки (шаг)» боковой панели. При добавлении фазы горизонт рассчитывается по формуле T<sub>общ</sub>=(M+1)·A, где M — число фаз, A — минимальный интервал между началами фаз из боковой панели. Например, для 14 фаз при A=20 получается T=300. Ручное изменение T и начал фаз сохраняется. Технический предел горизонта составляет 50000 шагов, без отдельного ограничения числа фаз. Прогресс отображается как доля выполненных тактов всех прогонов; оценка оставшегося времени не является доказательством сложности или гарантированного завершения расчёта.</p>
     <p>В разделе фаз сохраняется самостоятельный профиль JSON. По завершении исследования внизу страницы можно выгрузить полный машиночитаемый протокол JSON с исходными параметрами, первичными траекториями четырёх методов по каждому прогону, функциями Ляпунова, сводными характеристиками, парными сравнениями и методологическими оговорками. Размер архива растёт с T и R. Завершённые результаты устойчивости сохраняются в локальной IndexedDB по ключу, содержащему все параметры и версии математических моделей, и восстанавливаются при повторном запуске без пересчёта.</p>
     <p>Показатели достижения цели: эмпирическая вероятность правильного коллективного решения (все такты, включая отказы), RMSE оценок на шагах выдачи решений, точность в фазах действия и отсутствия атаки, RMSE состояния, конечная ошибка |e(T)|, доля шагов с ΔV&gt;0 среди выданных решений, число отказов и время окончательного попадания в допуск. Метрики сравниваются на парных экзогенных данных одних и тех же прогонов. Для средних эффектов выводятся описательные приближённые интервалы ±1,96·s/√R; они не корректируются на множественные проверки.</p>
     <p>Алгоритм: 1) задать k, e(0), ε, R и фазы активности атаки; 2) получить траектории динамического доверия, агрегирования и изоляции; 3) использовать последовательность δ каждого метода как возмущение замкнутой модели; 4) рассчитать e, V, ΔV и ограничивающую последовательность ISS; 5) сопоставить четыре метода по точности и показателям состояния; 6) экспортировать JSON и CSV; 7) сохранить каждый график или схему отдельно в SVG/PNG, каждую таблицу — в CSV/PNG через кнопку «Сохранить» в заголовке панели. Принципиальное ограничение: методика даёт доказанное свойство введённой скалярной обратной связи и вычислительные характеристики выбранной ИМАС, но не является доказательством устойчивости всего сложного объекта.</p>
    </section>
    <section id="ablation"><h2>Абляционный эксперимент: атака и управляющая изоляция</h2><p>Реализован план 2×2: расписание атаки (on–off либо постоянное смещение) × политика управляющей изоляции (включена/отключена). Для каждого из четырёх сочетаний результаты четырёх агрегаторов рассчитываются на общих исходных данных; получается 16 сочетаний условий и методов. Используются исходные параметры текущей конфигурации, число прогонов на точку чувствительности и одинаковая максимальная амплитуда смещения у сравниваемых расписаний.</p><Formula number="25">Δ<sub>iso</sub>=mean<sub>r</sub>[P<sub>correct,on</sub><sup>(r)</sup>−P<sub>correct,off</sub><sup>(r)</sup>], при фиксированных методе и расписании.</Formula><p>Программа вычисляет 36 запланированных парных контрастов: эффект изоляции на правильность и покрытие; эффект комбинированного агрегатора против трёх альтернатив; различие расписаний атаки. На совпадающих адресах экзогенных событий используются согласованные псевдослучайные потоки, но активные множества и состояния контроллера могут расходиться. При наличии не менее 10 валидных пар применяется двусторонний sign-flip-тест, а p-значения корректируются методом Холма для всей запланированной семьи (недоступные проверки учитываются консервативно) (FWER 0,05); отображаемые 95%-е bootstrap-интервалы остаются нескорректированными. Sign-flip требует допущения обменности знаков разностей при нулевой гипотезе, которое совпадением seed не доказывается.</p><p>Частоты правильных решений при активной атаке и в паузах считаются отдельно; предатаковые шаги не включаются в интервал паузы. Отключение изоляции не отключает формирование доверия выбранного профиля, а сравнение методов при фиксированном контроллере не является полной декомпозицией причинных эффектов всех операций алгоритма.</p></section>
    <section id="provenance-new"><h2>Первичные события и контроль учёта сообщений</h2><p>В детальной трассировке одного прогона на каждом такте сохраняются раздельные накопительные балансы канала предложений и канала свидетельств: N<sub>попыток</sub>=N<sub>доставлено</sub>+N<sub>потеряно</sub>+N<sub>отклонено</sub>+N<sub>просрочено</sub>+N<sub>ожидает</sub>. Нарушение равенства вызывает ошибку. Для предложений очередь может сохранять отправленные, но ещё не доставленные сообщения; свидетельства обрабатываются без отдельной очереди.</p><p>При включённой настройке «Журнал исходных событий (только трассировка)» протокол содержит исходную топологию, группы разделения, идентичности нарушителей, сформированные предложения и исходы доставки, а также свидетельства с отметками получено/потеряно/отклонено/не предпринималась попытка. Журнал относится только к одному подробному прогону; при превышении установленного лимита генерация завершается ошибкой и неполный архив не маркируется как полный. Схематическое изображение графа в блоке пошагового воспроизведения не восстанавливает реальные рёбра, задержки и маршруты из этого журнала. Для научной реконструкции используйте JSON исходных событий и поканальный журнал, а не изображение.</p></section>
    <section id="mc-panel"><h2>Аналитическая панель Монте-Карло E1</h2><p>Паспорт и ключевой парный контраст M3−M4 предшествуют сравнительным диаграммам. Интервалы средних по независимым прогонам отличаются от квантильных областей разброса; RMSE на такте вычисляется по выданным оценкам всех прогонов, а итоговая RMSE — среднее прогонных RMSE. Групповые средние доверия рассчитываются по активным до обновления агентам, порог изоляции сопоставляется только с постериорным индексом. Кривые TPR/FPR отражают накопленные уникальные события, а задержка — только выявленных. Префиксные 95%-е интервалы сходимости описательные и не задают правило остановки. Экспорт JSON включает все скалярные траектории завершённых реализаций; матрицы наблюдений в архив не входят. Каждый график сохраняется отдельно.</p></section>
    <section id="mc-p2"><h2>Научная кампания E1: P2</h2><p>Фиксированный протокол: отдельная пилотная серия и контрольная серия с другим seed, восемь независимых по контроллеру ветвей T1/T2 × изоляция вкл./выкл. × атака/контроль. Внутри контрольного блока одинаковые адреса экзогенных событий. Чистая ветвь сохраняет латентные и Sybil-идентичности, но исключает злонамеренное поведение; допуск T2 сохраняется при выключении изоляции. Восемь операторных вариантов клиппинг × усечение × веса используют одинаковые предложения на каждом такте и фиксированную проекцию. KM описывает время до первой постатакующей изоляции с правым цензурированием; зависимость агентов не позволяет применять независимые интервалы Greenwood. Отдельный пилот позволяет рассчитать объём контрольной серии по ожидаемому эффекту и мощности; контрольный R фиксируется до запуска. Локальный реестр seed не допускает повторно объявить использованный seed новым. Основная гипотеза и практический порог задаются заранее; парный критерий Стьюдента для превосходства и TOST для эквивалентности, границы Хёффдинга для прогонных долей TPR/FPR. При неполной, малой, вырожденной серии или недостаточном покрытии вывод не определён. Тесты условий усечения на всех тактах не доказывают устойчивость всей системы. Синтетическая научная приёмка не является внешней валидацией.</p></section>
    <section id="parallel"><h2>Параллельное выполнение, прогресс и локальный кэш</h2><p>Один прогон E1, серия Монте-Карло, пилотная и контрольная кампании P2, однофакторный план, многофакторный план и абляция выполняются браузерным JavaScript-ядром, задачи распределяются между Web Workers (не более четырёх одновременно). Полный результат и подтверждённые контрольные точки завершённых задач сохраняются в IndexedDB на стороне пользователя. При неизменных параметрах и версиях модели остановленную серию можно продолжить; при изменении конфигурации создаётся отдельный ключ кэша, и результаты старого расчёта не смешиваются с новыми. Частичные результаты должны быть явно обозначены и не интерпретируются как завершённый факторный план.</p><p>Внешний сервер Python или Node.js и API удалённого расчёта опубликованному интерфейсу не требуются. Сохранение в IndexedDB не равно воспроизводимости между разными версиями кода или генератора случайных чисел; для независимой проверки необходимо дополнительно экспортировать исходную конфигурацию, версию модели и машиночитаемые результаты.</p></section>
    <section id="process"><h2>Порядок проведения эксперимента</h2><ol>
<li>Выбрать «Расчёт доверия» и режим «Один прогон», «Монте-Карло», «Чувствительность» (один фактор, полный/дробный план или абляция), «Устойчивость и точность» либо «Данные».</li>
<li>Задать N, f, T, сценарий и интенсивность атаки, параметры окна Beta-доверия, репутации, изоляции, усечения и при необходимости сетевой среды.</li>
<li>Проверить допустимость конфигурации; зафиксировать seed и выбрать число повторов для статистической серии.</li>
<li>Сформировать исходную топологию и множество нарушителей; в каждом такте определить активные агенты и компоненты связности.</li>
<li>По истории свидетельств прошлых тактов оценить локальное доверие и EigenTrust, сформировать предложения, выполнить доставку в пределах бюджета и рассчитать четыре коллективных решения.</li>
<li>Оценить ошибки текущих решений, сформировать новые свидетельства, обновить историю и локальные индексы; после временной проверки выполнить возможные изоляции.</li>
<li>Повторить модель для требуемых тактов и независимых прогонов; рассчитать межпрогонную статистику, bootstrap-контрасты либо факторные эффекты в соответствии с выбранным режимом.</li>
<li>Сопоставить качество решений и их покрытие, полноту обнаружения, последствия ложных изоляций, доставку и ограничения модели; сохранить необходимые JSON-данные, отдельные SVG/PNG-рисунки и таблицы.</li></ol></section>
    <section id="up34-parity"><h2>Независимая межъязыковая проверка и границы сравнения</h2><p>JavaScript-ядро контролируется независимой Python-реализацией на 174 наборах общих численных исходных данных: Beta-доверие, EigenTrust, робастное усечение, наблюдаемые веса, графовое распространение, верхнехвостовой ущерб и 12-тактовый транспорт с очередью. Для E1 выполнено независимое восстановление по журналу исходных событий трёх полных трасс по 17 тактов без сетевых ограничений и пяти трасс по 19 тактов с сетью, включая связность, очереди, потери, задержки, репутации, решения и изоляцию. Топология и случайные исходы сообщений рассматриваются как заданные экзогенные входы. Эти испытания подтверждают согласованность проверенных алгоритмов на заданных входах, а не достоверность стохастических распределений и не применимость синтетических угроз к реальной системе.</p><p>Историческая программа experiment.py не является математически эквивалентной текущей JavaScript-версии: она добавляет кольцевой остов при случайном графе с p=0, иначе обрабатывает свидетельства неактивных агентов и может сохранять последнее решение при отсутствии новых сообщений. Также отличаются правила транспортной просрочки, определения обнаружения и генераторы случайных чисел. Поэтому перенос численных результатов между версиями без повторного моделирования и согласования допущений недопустим. В E2 и E6 доступно ограниченное по объёму архивирование всей серии первичных наблюдений и исходных графовых событий соответственно. Контроль итоговых долей и оценок проводится по записям архива; выборочные усечённые архивы запрещены. Исчерпывающая научная приёмка UP-36 не завершена.</p></section>
    <section id="software"><h2>Описание программного комплекса</h2><table className="help-table"><thead><tr><th>Компонент</th><th>Назначение</th></tr></thead><tbody>
<tr><td><code>gui/src/trustEngine.js</code></td><td>Модель свидетельств, Beta-доверие, EigenTrust, четыре агрегатора, изоляция, сетевая доставка и статистические планы. Актуальная версия: <code>{TRUST_MODEL_VERSION}</code>.</td></tr>
<tr><td><code>gui/src/trustMethods.js</code> и <code>gui/src/metricPassport.js</code></td><td>Единый реестр агрегаторов, определения и проверка ключевых показателей и пропусков.</td></tr>
<tr><td><code>gui/src/factorialAudit.js</code> и <code>gui/src/statistics2027.js</code></td><td>Валидация ортогонального двухуровневого плана, факторные контрасты, парные статистические проверки.</td></tr>
<tr><td><code>gui/src/lyapunovStudy.js</code> и <code>gui/src/lyapunovWorker.js</code></td><td>Вспомогательный скалярный объект с обратной связью, динамический профиль атаки и независимые прогоны.</td></tr>
<tr><td><code>gui/src/trustWorker.js</code> и <code>gui/src/trustBrowserClient.js</code></td><td>Пул вычислительных потоков, контрольные точки и IndexedDB.</td></tr>
<tr><td><code>gui/src/main.jsx</code>, <code>gui/src/ExperimentVisuals.jsx</code></td><td>Панели эксперимента, графики, схематическое воспроизведение, экспорт результатов.</td></tr>
<tr><td><code>experiment.py</code></td><td>Историческая Python-реализация с отличающимися параметризацией, генератором случайных чисел и отдельными правилами моделирования; не используется действующим браузерным интерфейсом и не является взаимозаменяемым вычислительным эталоном.</td></tr></tbody></table></section>
    <section id="interpretation"><h2>Интерпретация результатов</h2><ul>
<li>Сравнение методов по P(правильное решение) необходимо сопровождать RMSE/MAE и долей выданных решений; рост условной точности при частых отказах сам по себе не означает улучшения качества системы.</li>
<li>Узкие σ- и квантильные области указывают лишь на малый разброс в исследованной синтетической серии, но не доказывают физическую воспроизводимость или надёжность будущих решений.</li>
<li>Различие между средним и медианой указывает на асимметрию либо выбросы только в контексте имеющейся конечной выборки; гистограммы следует анализировать совместно с числом валидных прогонов.</li>
<li>Положительный парный bootstrap-эффект описывает преимущество комбинированного метода по выбранному показателю в конкретной модели; некорректно трактовать долю положительных bootstrap-выборок как апостериорную вероятность превосходства.</li>
<li>Обнаружение и сетевые показатели являются свойствами общего механизма идентификации/изоляции и транспорта; их одинаковость у четырёх агрегаторов ожидаема и не свидетельствует о независимой проверке этих методов.</li>
<li>Отсутствие изменения факторного контраста при насыщении P(правильное решение) либо отключённых сетевых ограничениях не позволяет утверждать нечувствительность всех характеристик ИМАС.</li>
<li>Сводные оценки зависят от выбранных сценариев угроз, диапазонов параметров, условного эталона x* и псевдослучайных реализаций; перенос на реальную ИМАС требует внешней калибровки и независимых испытаний.</li></ul></section>
    <section id="glossary"><h2>Термины и обозначения</h2><dl className="glossary"><dt>ИМАС</dt><dd>Интеллектуальная мультиагентная система.</dd><dt>Византийский агент</dt><dd>Участник, способный передавать произвольные или согласованно ложные данные.</dd><dt>Sybil-атака</dt><dd>Создание одним нарушителем множества ложных идентичностей.</dd><dt>Квантильная область</dt><dd>Интервал между заданными квантилями эмпирического распределения.</dd><dt>Парный bootstrap</dt><dd>Повторная выборка общих индексов прогонов для сравниваемых методов.</dd><dt>Контрольная точка</dt><dd>Сохраненное промежуточное состояние серии, позволяющее возобновить расчет.</dd><dt>Факторный эффект</dt><dd>Изменение среднего отклика между верхним и нижним уровнями фактора.</dd><dt>Компонента связности</dt><dd>Максимальное множество узлов, между которыми существуют сетевые пути.</dd></dl></section>
    <section id="limits"><h2>Границы применимости</h2><p>Модель E1 предназначена для исследовательского сравнения алгоритмов на синтетических данных. Скалярное эталонное действие не заменяет многомерную предметную постановку специальной информационной системы. Сетевая модель агрегирована по агентам и тактам: не моделируются конкретный стек протоколов, криптографические операции, физические каналы передачи, маршрутизация на пакетном уровне, независимые очереди каждого ребра и задержки свидетельств. При разбиении на компоненты EigenTrust вычисляется по всему активному множеству, а не отдельно по связным компонентам; это необходимо учитывать при анализе распределённой доступности данных.</p><p>Управляющая изоляция запускается после оценки свидетельств текущего такта; её влияние на текущее решение отсутствует. Метрики обнаружения опираются на знание истинных меток атакующих идентичностей для оценки результатов, а не на доказанную идентификацию реального нарушителя. Отказы делают RMSE условным по принятым решениям, а факторные эффекты относятся к заданным уровням и типам сценариев; их доверительные интервалы не учитывают неопределённость постановки и множественность проверок, при этом отдельно применяется поправка Холма к p-значениям факторных и абляционных проверок. Вспомогательный результат по Ляпунову доказывает номинальную устойчивость скалярного объекта при установленных предположениях, но не всей ИМАС с эволюцией репутации, топологией и сетью. Практические заключения требуют независимой валидации и калибровки по экспериментальным данным реального объекта или цифрового двойника.</p></section>
  </article>;
}

function App() {
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const onManualStepsChange=(value)=>{
    setConfig(current=>({...current,n_steps:value}));
  };
  const onAutoStepsChange=(value)=>setConfig(current=>({...current,n_steps:value}));
  const [scenario, setScenario] = useState("collusion");
  const [attackLevel, setAttackLevel] = useState("high");
  const [activeTab, setActiveTab] = useState("trace");
  const lastExperimentRef=useRef("trace");
  const [trace, setTrace] = useState(null);
  const [monteCarlo, setMonteCarlo] = useState(null);
  const [campaign,setCampaign]=useState(null);
  const [pilotCampaign,setPilotCampaign]=useState(null);
  const [sensitivityByMode, setSensitivityByMode] = useState({ one_factor: null, factorial: null, ablation: null });
  const [sensitivityMode, setSensitivityMode] = useState("one_factor");
  const [sensitivityOptions,setSensitivityOptions]=useState({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [lastRun, setLastRun] = useState(null);
  const [progress, setProgress] = useState(null);
  const [cacheHit, setCacheHit] = useState(false);
  const runningRef = useRef(false);
  const researchActionsRef = useRef(null);
  const lyapunovActionsRef = useRef(null);
  const [lyapunovRuntime,setLyapunovRuntime] = useState(null);
  const [lyapunovData,setLyapunovData] = useState(null);
  const [researchRuntime,setResearchRuntime] = useState(null);
  useEffect(()=>{if(activeTab!=="help2027")lastExperimentRef.current=activeTab;},[activeTab]);

  const request = async (action, options = {}) => {
    if (runningRef.current) return;
    const mode = options.sensitivityMode || sensitivityMode;
    const requestSignature = JSON.stringify({ scenario, config });
    runningRef.current = true;
    setRunning(true);
    setError("");
    setCacheHit(false);
    setProgress({stage:"queued",completed:0,total:1,percent:0,message:"Подготовка браузерного вычислительного потока"});
    const started=performance.now();
    try {
      const maxF=Math.floor((config.n_agents-1)/2);
      const candidates=[0,Math.round(maxF*.2),Math.round(maxF*.4),Math.round(maxF*.6),Math.round(maxF*.8),maxF];
      const effectiveConfig=scenario==="dynamic"?{...config,attack_schedule:defaultAttackPhases(config.n_steps,config.attack_start_step)}:config;
      const sensitivityInput=action==="sensitivity"?(()=>{
       if(mode==="one_factor"&&sensitivityOptions.fText!==undefined){const parts=sensitivityOptions.fText.split(";").map(x=>x.trim());if(parts.some(x=>!x||!/^\\d+$/.test(x)))throw Error("Укажите целые значения f через точку с запятой");return {f_values:parts.map(Number)};}
       if(mode==="factorial"){const active=factorialRanges(validateConfig(effectiveConfig));const ranges=Object.fromEntries(Object.entries(sensitivityOptions.ranges||{}).filter(([k])=>k in active).map(([k,v])=>{if(v.some(x=>String(x).trim()===""||!Number.isFinite(Number(x))))throw Error("Некорректный диапазон "+k);return [k,v.map(Number)];}));return {factor_ranges:ranges};}
       return {f_values:[...new Set(candidates)]};
      })():{};
      const payload={action,scenario,config:effectiveConfig,sensitivity_mode:mode,...sensitivityInput,...(action==="e1_campaign"?{protocol:options.protocol}:action==="e1_pilot"?{pilotRuns:options.pilotRuns}:{})};
      const terminal=await runBrowserExperiment(payload,progress=>setProgress(progress));
      const body=terminal.result;
      if(!body)throw Error("Вычислительный поток не вернул результата");
      const wrapped={...body,client_signature:requestSignature};
      if(action==="trace")setTrace(wrapped);
      if(action==="monte_carlo")setMonteCarlo(wrapped);
      if(action==="e1_campaign")setCampaign(wrapped);
      if(action==="e1_pilot")setPilotCampaign(wrapped);
      if(action==="sensitivity")setSensitivityByMode(current=>({...current,[mode]:wrapped}));
      setCacheHit(Boolean(terminal.cache_hit));
      setLastRun({action,mode,seconds:(performance.now()-started)/1000,at:new Date(),log:"IndexedDB (локально)",partial:Boolean(body.partial),cacheHit:terminal.cache_hit});
      setProgress({stage:action,completed:1,total:1,percent:100,message:terminal.cache_hit?"Результаты загружены из локального кэша":"Вычисления завершены"});
      if(terminal.state==="stopped"||body.partial)setError("Расчет остановлен. Выполненные прогоны сохранены локально; повторный запуск продолжит серию.");
    }catch(reason){setError(reason.message||String(reason));}
    finally{runningRef.current=false;setRunning(false);}
  };
  useEffect(()=>{request("trace");},[]);
  const stop=()=>stopBrowserExperiment();

  const reset = () => {
    stop();
    lyapunovActionsRef.current?.stop();
    setLyapunovRuntime(null);
    setLyapunovData(null);
    setConfig(DEFAULT_CONFIG);
    setScenario("collusion");
    setAttackLevel("high");
    setTrace(null);
    setMonteCarlo(null);
    setCampaign(null);
    setPilotCampaign(null);
    setSensitivityByMode({ one_factor: null, factorial: null, ablation: null });
    setLastRun(null);
    setProgress(null);
    setError("");
    setActiveTab("trace");
  };
  const newSeed = () => setConfig((current) => ({ ...current, seed: Math.floor((Date.now() + Math.random() * 100000) % 2147483647) }));
  const runForTab = () => activeTab==="stability" ? lyapunovActionsRef.current?.start() : request(activeTab === "mc" ? "monte_carlo" : activeTab === "sensitivity" ? "sensitivity" : "trace", { sensitivityMode });
  const experimentSignature = JSON.stringify({ scenario, config });
  const currentTrace = trace?.client_signature === experimentSignature ? trace : null;
  const currentMonteCarlo = monteCarlo?.client_signature === experimentSignature ? monteCarlo : null;
  const currentCampaign=campaign?.client_signature===experimentSignature?campaign:null;
  const currentPilot=pilotCampaign?.client_signature===experimentSignature?pilotCampaign:null;
  const currentSensitivityByMode = {
    one_factor: sensitivityByMode.one_factor?.client_signature === experimentSignature ? sensitivityByMode.one_factor : null,
    factorial: sensitivityByMode.factorial?.client_signature === experimentSignature ? sensitivityByMode.factorial : null,
    ablation: sensitivityByMode.ablation?.client_signature === experimentSignature ? sensitivityByMode.ablation : null,
  };
  const currentSensitivity = currentSensitivityByMode[sensitivityMode];
  const currentLyapunov=lyapunovData&&JSON.stringify(lyapunovData.sourceConfig)===JSON.stringify(config)?lyapunovData.result:null;
  const exportVisibleCharts = () => {
    const charts = [...document.querySelectorAll(".recharts-responsive-container svg, .boxplot svg, .r27-playback-svg")];
    charts.forEach((chart, index) => downloadBlob(`imas-${activeTab}-figure-${String(index + 1).padStart(2, "0")}.svg`, `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(chart)}`, "image/svg+xml;charset=utf-8"));
  };
  const toggleFullscreen = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  const isResearch=activeTab.startsWith("study-");
  const researchReady=isResearch&&researchRuntime?.studyId===activeTab.slice(6);
  const visibleRunning=isResearch?(researchReady&&Boolean(researchRuntime.running)):activeTab==="stability"?Boolean(lyapunovRuntime?.running):running;
  const visibleSeed=isResearch?(researchReady?researchRuntime.seed:"—"):config.seed;
  const lastTimestamp=isResearch?(researchReady&&researchRuntime.lastCompletedAt?new Date(researchRuntime.lastCompletedAt).toLocaleString("ru-RU"):"—"):(activeTab==="stability"?(lyapunovRuntime?.hasResult?"Результат расчёта":"—"):(lastRun?.at ? lastRun.at.toLocaleString("ru-RU") : "—"));
  const experimentNavigation = (
<nav className={"r27-experiment-navigation"+(activeTab==="help2027"?" r27-help-navigation":"")} aria-label="Выбор эксперимента">
<label htmlFor="imas-experiment-select">Эксперимент
<select id="imas-experiment-select" aria-label="Выбор эксперимента" value={activeTab.startsWith("study-")?activeTab:"trace"} onChange={e=>setActiveTab(e.target.value)}>
<option value="trace">Расчет доверия</option>
<option value="study-uncertainty">Автоматические решения</option>
<option value="study-probgraph">Коллективное решение</option>
<option value="study-petri">Опасные состояния</option>
<option value="study-cascade">Каскадные последствия</option>
<option value="study-misinformation">Нарушение коллективного решения</option>
</select></label>
<div className="r27-mode-tabs" role="group" aria-label="Режим эксперимента">
 {["trace","mc","sensitivity","stability","data"].includes(activeTab)
   ? [["trace","Один прогон"],["mc","Монте-Карло"],["sensitivity","Чувствительность"],["stability","Устойчивость и точность"],["data","Данные"]].map(([id,name])=>
      <button type="button" key={id} className={"r27-mode-tab"+(activeTab===id?" active":"")} aria-pressed={activeTab===id} onClick={()=>setActiveTab(id)}>{name}</button>)
   : <span className="r27-mode-placeholder">Основной режим</span>}
</div>

{activeTab==="help2027"?<button type="button" className="r27-manual-return" onClick={()=>setActiveTab(lastExperimentRef.current)}>Вернуться к экспериментам</button>:null}
<button type="button" className={"r27-nav-right"+(activeTab==="help2027"?" active":"")} onClick={()=>setActiveTab("help2027")}>Справка</button>

</nav>
  );

  return <div className="app-shell"><header className="topbar"><div className="brand"><h1><span className="brand-line">Лабораторно-исследовательский стенд интеллектуальной мультиагентной системы</span><span className="brand-line">поддержки принятия решений по обеспечению кибербезопасности</span></h1></div><div className="top-meta"><span>Статус:</span><strong className={visibleRunning?"busy-text":"ready-text"}>{visibleRunning?"Выполняется":"Готов к запуску"}</strong><span className="meta-separator"/><span>Последний прогон:</span><strong>{lastTimestamp}</strong><span className="meta-separator"/><span>Сид:</span><strong>{visibleSeed}</strong>{!isResearch&&(activeTab==="stability"?lyapunovRuntime?.cacheHit:lastRun?.cacheHit)?<span className="cache-badge">кэш</span>:null}</div><div className="toolbar">
{activeTab!=="help2027"?<>
<button onClick={isResearch?()=>researchActionsRef.current?.newSeed():newSeed} disabled={isResearch?(!researchReady||visibleRunning):running}><Icon name="seed"/>Новый сид</button>
<button className="primary-small" onClick={isResearch?()=>researchActionsRef.current?.start():runForTab} disabled={isResearch?(!researchReady||visibleRunning):(visibleRunning||activeTab==="data")}><Icon name="play"/>Запустить</button>
<button onClick={isResearch?()=>researchActionsRef.current?.stop():activeTab==="stability"?()=>lyapunovActionsRef.current?.stop():stop} disabled={isResearch?(!researchReady||!visibleRunning):!visibleRunning}><Icon name="stop"/>Остановить</button>
<button onClick={isResearch?()=>researchActionsRef.current?.reset():reset} disabled={isResearch?(!researchReady||visibleRunning):visibleRunning}><Icon name="reset"/>Сбросить</button>
</>:null}
<FigureExportPicker activeTab={activeTab}/>
<button className="icon-button" title="Полноэкранный режим" onClick={toggleFullscreen}><Icon name="fullscreen"/></button>
<button className="icon-button" title="Справка" onClick={()=>setActiveTab("help2027")}><Icon name="help"/></button>
</div></header>
    <div className={"workspace"+(activeTab==="help2027"?" research-2027-workspace":"")}>
      {isResearch
        ? <ResearchStudy key={activeTab} studyId={activeTab.slice(6)} navigation={experimentNavigation} ref={researchActionsRef} onRuntimeChange={setResearchRuntime} onExportSvg={exportVisibleCharts}/>
        : activeTab==="help2027"
          ? <main className="content r27-research-content">{experimentNavigation}<ResearchHelp baselineArticle={<TrustHelpArticle/>} baselineSections={HELP_SECTIONS}/></main>
          : <ExperimentLayout
              sidebar={<Sidebar config={config} setConfig={setConfig} scenario={scenario} setScenario={setScenario} attackLevel={attackLevel} setAttackLevel={setAttackLevel} onRun={runForTab} running={visibleRunning} onManualStepsChange={onManualStepsChange}/>}
              navigation={experimentNavigation}
              studyId="trust"
              authors="Авторы · ктн Ушаков И.А. · Трофимова Н.А."
              title="Математическая модель интеллектуальной мультиагентной системы поддержки принятия решений для защищенных информационных систем специального назначения"
              description="Моделирование динамики доверия, репутации и устойчивости коллективного решения при кибервоздействиях."
              progress={activeTab==="stability"?<ProgressStrip running={visibleRunning} progress={{
                 message:lyapunovRuntime?.cacheHit?"Результаты загружены из локального кэша":lyapunovRuntime?.running?"Исследование устойчивости: вычисление траекторий":lyapunovRuntime?.hasResult?"Исследование устойчивости завершено":"Готов к исследованию устойчивости",
                 completed:lyapunovRuntime?.completed??0,total:lyapunovRuntime?.total||1,
                 percent:lyapunovRuntime?.percent??0
               }} cacheHit={Boolean(lyapunovRuntime?.cacheHit)}/>:<ProgressStrip progress={progress} running={running} cacheHit={cacheHit}/>}
              error={error?<div className="error-banner">{error}</div>:null}
            >
              {activeTab==="stability"?<LyapunovPanel ref={lyapunovActionsRef} config={config} onRuntimeChange={setLyapunovRuntime} onAutoStepsChange={onAutoStepsChange} onStudyResult={setLyapunovData}/>:null}
              {activeTab==="trace"?<SingleRun data={currentTrace} config={config} trajectoryStatistics={currentMonteCarlo?.trajectory_statistics} onRunBands={() => request("monte_carlo")} running={running} onExportSvg={exportVisibleCharts}/>:null}
              {activeTab==="mc"?<MonteCarlo data={currentMonteCarlo} onRun={() => request("monte_carlo")} running={running} config={config} scenario={scenario} campaign={currentCampaign} pilot={currentPilot} onCampaign={protocol=>request("e1_campaign",{protocol})} onPilot={pilotRuns=>request("e1_pilot",{pilotRuns})}/>:null}
              {activeTab==="sensitivity"?<Sensitivity data={currentSensitivity} mode={sensitivityMode} setMode={setSensitivityMode} onRun={mode=>request("sensitivity",{sensitivityMode:mode})} running={running} config={config} options={sensitivityOptions} setOptions={setSensitivityOptions}/>:null}
              {activeTab==="data"?<DataTab trace={currentTrace} monteCarlo={currentMonteCarlo} sensitivityByMode={currentSensitivityByMode} stability={currentLyapunov} campaign={currentCampaign}/>:null}
            </ExperimentLayout>}
    </div>
    <footer className="statusbar">
      <span>Шаги: {isResearch?(researchReady?(researchRuntime?.steps??"—"):"—"):activeTab==="stability"?(lyapunovRuntime?.completed??0)+" прогонов / "+(lyapunovRuntime?.total??0):(currentTrace?.series?.at(-1)?.step??0)+" / "+config.n_steps}</span>
      <span>Время: {isResearch?(researchReady&&researchRuntime?.elapsedMs!=null?formatSeconds(researchRuntime.elapsedMs/1000):"—"):(lastRun?formatSeconds(lastRun.seconds):"—")}</span>
      <span>{isResearch?(visibleRunning?"Вычисляется":researchRuntime?.hasResult?"Завершено":"—"):(progress?String(progress.completed??0)+" / "+String(progress.total??0):"—")}</span>
      <span>Сид: {activeTab==="help2027"?"—":visibleSeed}</span>
      <span className="status-log">{isResearch?"Синтетическая модель — результаты требуют независимой валидации":activeTab==="help2027"?"Единая справка по шести экспериментам":lastRun?.log?"Лог: "+lastRun.log:""}</span>
    </footer>
  </div>;
}

createRoot(document.getElementById("root")).render(<App />);

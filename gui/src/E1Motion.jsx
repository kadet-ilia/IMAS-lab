import React, {createContext, useContext, useEffect, useLayoutEffect, useRef, useState} from "react";
import "./e1Motion.css";

const Motion = createContext(null);
const storageKey = scope => "imas.ui." + scope.toLowerCase() + ".motion";
const choices = {full:"Полная", reduced:"Сокращённая", off:"Выкл."};
const media = "(prefers-reduced-motion: reduce)";

function preference(scope) {
  try {
    const saved = localStorage.getItem(storageKey(scope));
    if (Object.hasOwn(choices, saved)) return saved;
  } catch { /* Private browsing can disable storage. */ }
  return "full";
}

export function MotionProvider({active, result, running, scope = "E1", view = scope, children}) {
  const [requested, setRequested] = useState(() => preference(scope));
  const [reduced, setReduced] = useState(() => matchMedia(media).matches);
  useEffect(() => {
    const query = matchMedia(media);
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);
  function choose(value) {
    setRequested(value);
    try { localStorage.setItem(storageKey(scope), value); } catch { /* Session only. */ }
  }
  const mode = reduced && requested === "full" ? "reduced" : requested;
  const previous = useRef({result, view});
  const arrived = () => active && result != null && previous.current.view === view && previous.current.result !== result;
  useLayoutEffect(() => { previous.current = {result, view}; }, [result, view]);
  return <Motion.Provider value={active ? {scope, mode, requested, choose, result, arrived, running} : null}>
    {children}
  </Motion.Provider>;
}

export function useStudyMotion() { return useContext(Motion); }

export function MotionControl() {
  const {scope, mode, requested, choose} = useContext(Motion);
  return <label className="e1-motion-control">Анимация {scope}
    <select value={requested} onChange={event => choose(event.target.value)}>
      {Object.entries(choices).map(([id,label]) =>
        <option key={id} value={id}>{label}</option>)}
    </select>
    {mode !== requested && <small>Сокращена системой</small>}
  </label>;
}

// Only the frame changes. The value is rendered synchronously by ExperimentKpi.
export function useFrameAccent(ref, kind, displayedValue) {
  const context = useContext(Motion);
  const {mode, result, running, arrived} = context ?? {};
  const previous = useRef(null);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = {result, displayedValue};
    const changed = last && last.result === result && !Object.is(last.displayedValue, displayedValue);
    if (!kind || !mode || !result || running || mode === "off" || (!arrived() && !changed)) return;
    const node = ref.current;
    if (!node?.animate) return;
    const color = getComputedStyle(node).getPropertyValue("--wb-accent").trim();
    const reduced = mode === "reduced";
    const animation = node.animate([
      {boxShadow: "inset 0 0 0 " + (reduced ? 1 : 2) + "px " + color},
      {boxShadow: "inset 0 0 0 1px transparent"}
    ], {duration: reduced ? 140 : kind === "chart" ? 300 : 520, easing:"cubic-bezier(.2,0,0,1)"});
    return () => animation.cancel();
  }, [ref, kind, mode, result, running, displayedValue]);
}

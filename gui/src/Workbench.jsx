import React, { useLayoutEffect, useState } from "react";
import "./workbench.css";
import "./theme/tokens.css";
import "./theme/components.css";
import "./theme/sketches.css";

const preferenceKey = "imas.ui.theme";
/* Design System 2026: пять эскизов-тем, переключаются мгновенно. */
export const THEME_SKETCHES = ["obsidian", "aurora", "neon", "light", "mono"];

function isSketch(v) { return THEME_SKETCHES.includes(v); }

function initialTheme() {
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (isSketch(saved)) return saved;
    if (saved === "dark") return "obsidian";
    if (saved === "light") return "light";
  } catch { /* Storage may be unavailable in private contexts. */ }
  return "system";
}

export function ThemeToggle() {
  const [mode, setMode] = useState(initialTheme);
  const [media] = useState(() => window.matchMedia("(prefers-color-scheme: dark)"));
  const [systemDark, setSystemDark] = useState(media.matches);
  const sketch = mode === "system" ? (systemDark ? "obsidian" : "light") : mode;
  useLayoutEffect(() => {
    const sync = () => setSystemDark(media.matches);
    media.addEventListener("change", sync);
    sync();
    return () => media.removeEventListener("change", sync);
  }, [media]);
  useLayoutEffect(() => {
    /* Кроссфейд между эскизами: кратко глушим переходы, чтобы смена была мягкой. */
    document.documentElement.classList.add("theme-morph");
    /* Совместимость: легаси-CSS адресует [data-theme="dark"|"light"] — для них
       всегда остаётся производная схема; сам эскиз пишется в data-sketch. */
    const derived = (sketch === "light" || sketch === "mono") ? "light" : "dark";
    document.documentElement.dataset.theme = isSketch(mode) ? derived : mode;
    document.documentElement.dataset.sketch = sketch;
    const t = setTimeout(() => document.documentElement.classList.remove("theme-morph"), 620);
    return () => clearTimeout(t);
  }, [sketch, mode]);

  function choose(next) {
    setMode(next);
    try { localStorage.setItem(preferenceKey, next); } catch { /* Session only. */ }
  }

  const SKETCH_META = {
    obsidian: { label: "Deep Obsidian", hint: "Эскиз №1 · тёмное стекло, аврора-фон", swatch: "linear-gradient(120deg,#4f8dff,#7c6cff,#2dd4bf)" },
    aurora:   { label: "Aurora Glass",  hint: "Эскиз №2 · светящиеся градиенты, glassmorphism", swatch: "linear-gradient(120deg,#34d399,#22d3ee,#a78bfa,#f472b6)" },
    neon:     { label: "Neon Grid",     hint: "Эскиз №3 · киберпанк, неоновая сетка", swatch: "linear-gradient(120deg,#22d3ee,#818cf8,#e879f9)" },
    light:    { label: "Porcelain",     hint: "Эскиз №4 · светлый минимализм", swatch: "linear-gradient(120deg,#2563eb,#7c3aed,#0d9488)" },
    mono:     { label: "Mono Research", hint: "Эскиз №5 · печатный монохром", swatch: "linear-gradient(120deg,#17150f,#857e70)" },
  };

  return <div className="theme-switch">
    <div className="sketch-picker" role="radiogroup" aria-label="Эскиз оформления">
      {THEME_SKETCHES.map(id => (
        <button key={id} type="button" role="radio" aria-checked={sketch === id}
          className={"sketch-dot" + (sketch === id ? " active" : "")}
          style={{ "--swatch": SKETCH_META[id].swatch }}
          title={SKETCH_META[id].label + " — " + SKETCH_META[id].hint}
          onClick={() => choose(id)}>
          <span className="sketch-dot-core" aria-hidden="true" />
        </button>
      ))}
    </div>
    <button type="button" className="icon-button" aria-label="Быстрое переключение тема/свет"
      title="Переключить светлое/тёмное восприятие"
      onClick={() => choose(sketch === "light" || sketch === "mono" ? "obsidian" : "light")}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {sketch === "light" || sketch === "mono"
          ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>
          : <path d="M21 13a9 9 0 1 1-10-10 7.5 7.5 0 0 0 10 10Z"/>}
      </svg>
    </button>
  </div>;
}

export function ModeButton({ active, onClick, children }) {
  return <button type="button" className={"r27-mode-tab" + (active ? " active" : "")}
    aria-pressed={active} onClick={onClick}>{children}</button>;
}

export function SkipToExperiment() {
  return (
    <button type="button" className="wb-skip"
      onClick={() => document.getElementById("imas-experiment-select")?.focus()}>
      К выбору эксперимента
    </button>
  );
}

// Native buttons keep their normal Tab order. Only Escape returns to the opener.
export function useDisclosureFocus(open, setOpen) {
  const trigger = React.useRef(null);
  const id = React.useId();
  return {
    triggerProps: { ref: trigger, "aria-controls": open ? id : undefined },
    panelId: id,
    containerProps: {
      onKeyDown(event) {
        if (!open || event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      },
      onBlur(event) {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      },
    },
  };
}

export function SettingsToggle() {
  const [open, setOpen] = useState(false);
  const trigger = React.useRef(null);
  const fromKeyboard = React.useRef(false);
  useLayoutEffect(() => {
    if (!open || !fromKeyboard.current) return;
    const sidebar = document.querySelector(".workspace > aside.sidebar");
    const controls = sidebar?.querySelectorAll("input:enabled, select:enabled, button:enabled, summary");
    Array.from(controls ?? []).find(node => node.getClientRects().length)?.focus();
  }, [open]);
  React.useEffect(() => {
    if (!open) return;
    const close = event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    const narrow = matchMedia("(max-width: 1119px)");
    const resize = () => { if (!narrow.matches) setOpen(false); };
    narrow.addEventListener("change", resize);
    window.addEventListener("keydown", close);
    return () => {
      narrow.removeEventListener("change", resize);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  return <button type="button" ref={trigger} className="wb-settings"
    aria-expanded={open} onClick={event => {
      fromKeyboard.current = event.detail === 0;
      setOpen(value => !value);
    }}>
    {open ? "Скрыть параметры" : "Параметры"}
  </button>;
}

import React, { useLayoutEffect, useState } from "react";
import "./workbench.css";

const preferenceKey = "imas.ui.theme";

function initialTheme() {
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (saved === "dark" || saved === "light") return saved;
  } catch { /* Storage may be unavailable in private contexts. */ }
  return "system";
}

export function ThemeToggle() {
  const [mode, setMode] = useState(initialTheme);
  const [media] = useState(() => window.matchMedia("(prefers-color-scheme: dark)"));
  const [systemDark, setSystemDark] = useState(media.matches);
  const dark = mode === "system" ? systemDark : mode === "dark";
  useLayoutEffect(() => {
    const sync = () => setSystemDark(media.matches);
    media.addEventListener("change", sync);
    sync();
    return () => media.removeEventListener("change", sync);
  }, [media]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  function choose(next) {
    setMode(next);
    try { localStorage.setItem(preferenceKey, next); } catch { /* Session only. */ }
  }

  return <div className="theme-switch">
    <button type="button" className="icon-button" aria-label="Тёмная тема"
      aria-pressed={dark} title={dark ? "Включить светлую тему" : "Включить тёмную тему"}
      onClick={() => choose(dark ? "light" : "dark")}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {dark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>
          : <path d="M21 13a9 9 0 1 1-10-10 7.5 7.5 0 0 0 10 10Z"/>}
      </svg>
    </button>
    <select aria-label="Оформление" value={mode} onChange={event => choose(event.target.value)}>
      <option value="system">Системное</option>
      <option value="light">Светлое</option>
      <option value="dark">Тёмное</option>
    </select>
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

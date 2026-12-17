/* One preference contract for the launch scene and the workbench. */
(() => {
  const ids = Object.freeze(["obsidian","emerald","neon","light","mono"]);
  const names = Object.freeze({obsidian:"Deep Obsidian",emerald:"Emerald CyberSec",neon:"Neon Grid",light:"Porcelain",mono:"Mono Research"});
  const key = "imas.ui.theme";
  function normalize(value) {
    if (value === "aurora") return "emerald"; // existing Aurora selections migrate
    if (value === "dark") return "obsidian";
    return ids.includes(value) || value === "system" ? value : null;
  }
  function read() {
    const param = normalize(new URLSearchParams(location.search).get("theme"));
    if (param) return param;
    try {
      const current = normalize(localStorage.getItem(key));
      if (current) return current;
      const old = localStorage.getItem("imas-theme");
      if (old === "light") return "emerald";
      if (old === "dark") return "obsidian";
    } catch { /* private/storage-disabled contexts */ }
    return "emerald";
  }
  const resolve = (mode, dark = matchMedia("(prefers-color-scheme: dark)").matches) =>
    mode === "system" ? (dark ? "obsidian" : "light") : normalize(mode) || "emerald";
  const scheme = id => ["emerald","light","mono"].includes(id) ? "light" : "dark";
  function apply(mode, dark) {
    const id = resolve(mode, dark), root = document.documentElement;
    root.dataset.sketch = id;
    root.dataset.theme = scheme(id);
    root.dataset.themeMode = mode;
    return id;
  }
  function save(mode) {
    mode = normalize(mode) || "emerald";
    let saved = false;
    try { localStorage.setItem(key, mode); saved = true; } catch {}
    // Consume a theme URL after persisting it, so Back/reload uses the latest preference.
    const url = new URL(location.href);
    if (!saved) url.searchParams.set("theme", mode);
    else url.searchParams.delete("theme");
    if (url.href !== location.href) {
      try { history.replaceState(history.state, "", url); } catch {}
    }
    return saved;
  }
  function workspaceURL(mode,experiment) {
    const target = new URL("/workspace.html", location.href);
    if(/^E[1-6]$/.test(experiment))target.searchParams.set("experiment",experiment);
    target.searchParams.set("theme",normalize(mode)||"emerald");
    return target.href;
  }
  function catalogURL(mode) {
    const target = new URL("/intro.html", location.href);
    target.searchParams.set("view","experiments");
    target.searchParams.set("theme",normalize(mode)||"emerald");
    return target.href;
  }
  function landingURL(mode) {
    const target = new URL("/intro.html", location.href);
    target.searchParams.set("theme",normalize(mode)||"emerald");
    return target.href;
  }
  globalThis.IMASTheme = Object.freeze({ids,names,key,normalize,read,resolve,scheme,apply,save,workspaceURL,landingURL,catalogURL});
})();

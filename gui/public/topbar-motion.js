// One event-driven canvas for the workbench, catalogue and architecture.
globalThis.mountTopbarMatrix = function (canvas, still) {
  const bar = canvas?.parentElement;
  if (!canvas || !bar) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let frame = 0,
    pointer = null;
  const paint = () => {
    frame = 0;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2),
      pw = Math.round(w * dpr),
      ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle =
      getComputedStyle(bar).getPropertyValue("--matrix-color").trim() ||
      getComputedStyle(bar).getPropertyValue("--accent").trim() ||
      "#4f8dff";
    for (let y = 8, row = 0; y < h; y += 16, row++)
      for (let x = 8, col = 0; x < w; x += 16, col++) {
        const variation = ((row * 73 + col * 137 + row * col * 17) % 97) / 96;
        const p =
          pointer && !still
            ? Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / 104) **
              2
            : 0;
        ctx.globalAlpha = 0.1 + 0.19 * variation + 0.52 * p;
        ctx.beginPath();
        ctx.arc(x, y, 0.55 + variation * 0.83 + p * 2.85, 0, Math.PI * 2);
        ctx.fill();
      }
    ctx.globalAlpha = 1;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const move = (e) => {
    if (still || e.pointerType === "touch") return;
    const r = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    schedule();
  };
  const leave = () => {
    pointer = null;
    schedule();
  };
  const resize = new ResizeObserver(schedule);
  resize.observe(bar);
  const theme = new MutationObserver(schedule);
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-sketch"],
  });
  bar.addEventListener("pointermove", move, { passive: true });
  bar.addEventListener("pointerleave", leave);
  window.addEventListener("resize", schedule);
  schedule();
  return () => {
    resize.disconnect();
    theme.disconnect();
    bar.removeEventListener("pointermove", move);
    bar.removeEventListener("pointerleave", leave);
    window.removeEventListener("resize", schedule);
    if (frame) cancelAnimationFrame(frame);
  };
};
document.querySelectorAll("[data-interactive-header]").forEach((bar) => {
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = bar.querySelector("canvas.topbar-dot-matrix");
  let release;
  function mount() {
    release?.();
    release = mountTopbarMatrix(canvas, media.matches);
  }
  mount();
  media.addEventListener("change", mount);
});

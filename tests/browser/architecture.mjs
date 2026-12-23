// Run with Node after building gui. Set IMAS_BASE_URL to check an existing dev server.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { once } from "node:events";
import { createLocalServer } from "../../gui/server/localServer.mjs";

const { chromium } = createRequire(
  new URL("../../gui/package.json", import.meta.url),
)("playwright-core");
const executablePath = process.env.IMAS_CHROMIUM_PATH;
const browser = await chromium.launch(
  executablePath ? { executablePath } : { channel: "chrome" },
);
const server = process.env.IMAS_BASE_URL ? null : createLocalServer();
try {
  if (server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
  }
  const base =
    process.env.IMAS_BASE_URL || "http://127.0.0.1:" + server.address().port;
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://**", (route) => route.abort());
  const frame = page.frameLocator("#architecture-view iframe");
  async function checkHeader(view) {
    const canvas = view.locator(".topbar-dot-matrix");
    await page.mouse.move(1, 450);
    await canvas.evaluate(async (el) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const baseline = await canvas.evaluate(el => el.toDataURL());
    const bounds = await canvas.boundingBox();
    await page.mouse.move(bounds.x + bounds.width * .7, bounds.y + bounds.height / 2);
    await canvas.evaluate(async (el, initial) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (el.toDataURL() === initial) throw Error("No pointer response in header");
    }, baseline);
    await page.mouse.move(1, 450);
  }
  for (const path of [
    "/intro.html?view=experiments",
    "/workspace.html?experiment=E7",
  ]) {
    await page.goto(base + path);
    const launch = page.locator("[data-open-architecture]").first();
    await launch.waitFor();
    await checkHeader(page);
    if (path.includes("intro")) await page.locator(".hoTop #hoTheme").click();
    const runs = page.getByLabel("Число прогонов", { exact: true }).first();
    if (path.includes("E7")) {
      await runs.fill("7");
      await runs.blur();
    }
    const original = await launch.elementHandle();
    await launch.click();
    await frame.locator("#svgCallout").waitFor();
    await checkHeader(frame);
    assert.equal(
      await frame.locator("html").getAttribute("data-theme-mode"),
      await page.locator("html").getAttribute("data-theme-mode"),
    );
    for (const mode of [
      "obsidian",
      "light",
      "mono",
      "emerald",
      "system",
      "neon",
    ]) {
      await frame.locator('#themes [data-theme="' + mode + '"]').click();
      await page.waitForFunction(
        (mode) => document.documentElement.dataset.themeMode === mode,
        mode,
      );
      assert.equal(
        await frame.locator("html").getAttribute("data-sketch"),
        await page.locator("html").getAttribute("data-sketch"),
      );
    }
    await frame.locator("#returnToStand").click();
    await page.locator("#architecture-view").waitFor({ state: "detached" });
    assert.equal(page.url(), base + path);
    assert.ok(await original.evaluate((button) => button.isConnected));
    if (path.includes("E7")) assert.equal(await runs.inputValue(), "7");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("imas.ui.theme")),
      "neon",
    );
  }
  await page.locator("[data-open-architecture]").first().click();
  await frame.locator("#svgCallout").waitFor();
  await frame.locator("#phaseSeek").evaluate((input) => {
    input.value = input.max;
    input.dispatchEvent(new Event("input"));
  });
  assert.ok(await frame.locator("#approve").isVisible());
  await page.goBack();
  await page.locator("#architecture-view").waitFor({ state: "detached" });
  await page.goForward();
  await frame.locator("#expandGraph").click();
  await frame.locator(".map-open #graph").waitFor();
  const issues = await frame.locator("#graph").evaluate((graph) => {
    const errors = [];
    const borders = [...graph.querySelectorAll(".band,.imas-boundary")].map(
      (el) => el.getBBox(),
    );
    const edges = graph.querySelectorAll("#edges path");
    if (edges.length !== 74) errors.push("edge count");
    for (const line of edges) {
      const points = line
        .getAttribute("d")
        .split(/[ML]/)
        .slice(1)
        .map((pair) => pair.trim().split(/\s+/).map(Number));
      const [x, y] = points.at(-1),
        [u, v] = points.at(-2);
      if (Math.hypot(x - u, y - v) < 16) errors.push(line.id + " short end");
      for (let i = 1; i < points.length; i++) {
        const [a, b] = points[i - 1],
          [c, d] = points[i];
        for (const r of borders) {
          if (
            a === c &&
            Math.min(Math.abs(a - r.x), Math.abs(a - r.x - r.width)) < 4 &&
            Math.max(b, d) > r.y &&
            Math.min(b, d) < r.y + r.height
          )
            errors.push(line.id + " vertical");
          if (
            b === d &&
            Math.min(Math.abs(b - r.y), Math.abs(b - r.y - r.height)) < 4 &&
            Math.max(a, c) > r.x &&
            Math.min(a, c) < r.x + r.width
          )
            errors.push(line.id + " horizontal");
        }
      }
    }
    const panel = graph
      .querySelector("#transport rect")
      .getBoundingClientRect();
    const arrow = graph
      .querySelector(".channel-switch:last-child")
      .getBoundingClientRect();
    if (panel.right - arrow.right < 4) errors.push("channel control");
    return errors;
  });
  assert.deepEqual(issues, []);
  await frame.locator("#loop").uncheck();
  const cycles = await frame.locator("#scenario").evaluate((select) => {
    const doc = select.ownerDocument;
    const next = doc.querySelector("#next"),
      approve = doc.querySelector("#approve");
    const seek = doc.querySelector("#phaseSeek");
    return [...select.options].map((opt) => {
      select.value = opt.value;
      select.dispatchEvent(new Event("change"));
      const values = [+seek.value];
      const count = doc.querySelectorAll("#timeline button").length;
      for (let i = 1; i < count; i++) {
        if (!approve.hidden) approve.click();
        next.click();
        values.push(+seek.value);
      }
      seek.value = seek.max;
      seek.dispatchEvent(new Event("input"));
      return { values, end: doc.querySelector("#phaseReadout").textContent };
    });
  });
  assert.equal(cycles.length, 8);
  assert.equal(
    cycles.reduce((sum, c) => sum + c.values.length, 0),
    95,
  );
  for (const { values, end } of cycles) {
    assert.equal(values[0], 0);
    assert.ok(values.every((v, i) => !i || v > values[i - 1]));
    assert.equal(end, "100%");
  }
  assert.deepEqual(errors, []);
  console.log(
    "Architecture OK: both entry points, palettes, 74 paths, 95 stages.",
  );
} finally {
  await browser.close();
  server?.close();
}

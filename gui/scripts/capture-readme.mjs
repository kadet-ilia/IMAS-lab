import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readFileSync, writeFileSync, mkdtempSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { selectE2Route } from "../../tests/browser/e2Navigation.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const output = join(root, "docs", "screenshots");
const temp = mkdtempSync(join(tmpdir(), "imas-readme-"));
const candidates = [
  process.env.IMAS_CHROMIUM_PATH, process.env.CHROME_PATH,
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ...[process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
    .filter(Boolean).map(p => join(p, "Google", "Chrome", "Application", "chrome.exe")),
].filter(Boolean);
const executablePath = candidates.find(p => existsSync(p));
const url = "http://127.0.0.1:4173/?workspace=1";
const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const shots = [
  { file: "e1-trust.png", title: "E1 — Расчёт доверия: рабочая область и результаты одного прогона" },
  { file: "e2-decisions.png", title: "E2 — Эффективность решений: демонстрационная калибровка" },
  { file: "help.png", title: "Единая справка: навигация и математическое описание" },
];
let browser;
try {
  if (!executablePath) throw Error("Set IMAS_CHROMIUM_PATH to an installed Chromium/Chrome executable.");
  browser = await chromium.launch({ executablePath, headless: true, args: ["--disable-dev-shm-usage"] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 1, colorScheme: "light", locale: "ru-RU", reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => { localStorage.setItem("imas.ui.theme", "light"); sessionStorage.setItem("imas-e2-presentation-v1", "detailed"); });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.getByText("Динамика решений и оценок").waitFor({ timeout: 45000 });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(temp, shots[0].file), animations: "disabled" });

  await page.getByRole("combobox", { name: "Выбор эксперимента" }).selectOption("study-uncertainty");
  await selectE2Route(page, "A1.1");
  await page.getByRole("combobox", { name: "Режим исследования" }).selectOption("custom");
  await page.getByRole("spinbutton", { name: "R — число калибровок" }).fill("2");
  await page.getByRole("spinbutton", { name: "M — наблюдений на условный закон" }).fill("500");
  await page.locator(".topbar").getByRole("button", { name: "Запустить", exact: true }).click();
  await page.locator('[data-e2-phase="complete"]').waitFor({ timeout: 90000 });
  await page.locator(".r27-summary-panel .r27-table tbody tr").first().waitFor({ timeout: 45000 });
  await page.getByRole("combobox", { name: "Метод KPI" }).selectOption("6");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(temp, shots[1].file), animations: "disabled" });

  await page.locator(".r27-experiment-navigation").getByRole("button", { name: "Справка", exact: true }).click();
  await page.getByRole("heading", { name: "Единая справка по экспериментальному комплексу IMAS-lab" }).waitFor({ timeout: 30000 });
  await page.screenshot({ path: join(temp, shots[2].file), animations: "disabled" });
  if (errors.length) throw Error("Browser errors: " + errors.join("; "));

  const metadata = { sourceCommit, browser: browser.version(), viewport: { width: 1600, height: 1100 }, theme: "light", e2Demo: { route: "A1.1", R: 2, M: 500 }, files: shots.map(s => {
    const bytes = readFileSync(join(temp, s.file));
    if (bytes.length < 1000 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw Error("Invalid PNG: " + s.file);
    return { ...s, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  }) };
  const path = join(root, "README.md");
  const readme = readFileSync(path, "utf8");
  const marker = /<!-- screenshots:start -->[\s\S]*?<!-- screenshots:end -->/g;
  if ([...readme.matchAll(marker)].length !== 1) throw Error("README screenshot marker missing or duplicated");
  const lines = ["<!-- screenshots:start -->", "Снимки реального интерфейса Chromium, полученные из ревизии " + sourceCommit.slice(0, 12) + ". E2 использует демонстрационную серию, а не научный результат.", ""];
  for (const s of shots) lines.push("**" + s.title + "**", "", "![" + s.title + "](docs/screenshots/" + s.file + ")", "");
  lines.push("[Протокол и контрольные суммы](docs/screenshots/SCREENSHOTS.md)", "<!-- screenshots:end -->");
  mkdirSync(output, { recursive: true });
  for (const s of shots) copyFileSync(join(temp, s.file), join(output, s.file));
  writeFileSync(join(output, "manifest.json"), JSON.stringify(metadata, null, 2) + "\n");
  writeFileSync(path, readme.replace(marker, () => lines.join("\n")));
  console.log(JSON.stringify(metadata, null, 2));
} finally {
  if (browser) await browser.close();
  rmSync(temp, { recursive: true, force: true });
}

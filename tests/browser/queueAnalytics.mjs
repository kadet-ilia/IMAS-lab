import {selectE2Mode} from "./e2Navigation.mjs";
import fs, { createReadStream, createWriteStream } from "node:fs";
import { mkdir, chmod, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { createBrotliDecompress } from "node:zlib";
import { pipeline } from "node:stream/promises";
const resolveGui = createRequire(new URL("../../gui/package.json",import.meta.url));
const {default: chromiumPackage} = await import(pathToFileURL(resolveGui.resolve("@sparticuz/chromium")).href);
const {chromium: playwright} = resolveGui("playwright-core");

const here = fileURLToPath(new URL("../../gui/",import.meta.url));
const runtime = path.join(here, ".verify-runtime");
const bundledExecutable = path.join(runtime, "chromium");
const runtimeMarker = path.join(runtime, ".complete");

async function extractTar(source, destination) {
  await mkdir(destination, { recursive: true });
  // Extract from an intermediate file: piping into tar stdin can close
  // prematurely under heavily loaded GitHub Actions containers.
  const archive = path.join(runtime, path.basename(source) + ".tmp.tar");
  await pipeline(createReadStream(source), createBrotliDecompress(), createWriteStream(archive));
  try {
    const tar = spawn("tar", ["--no-same-owner", "-xf", archive, "-C", destination], { stdio: "ignore" });
    const code = await new Promise((resolve, reject) => {
      tar.on("error", reject);
      tar.on("close", resolve);
    });
    if (code !== 0) throw new Error("tar extraction failed: " + source + ", code " + code);
  } finally {
    await rm(archive, { force: true });
  }
}

async function ensureBundledChromium() {
  if (!fs.existsSync(runtimeMarker)) {
    const bin = path.join(here, "node_modules", "@sparticuz", "chromium", "bin");
    await mkdir(runtime, { recursive: true });
    if (!fs.existsSync(bundledExecutable) || fs.statSync(bundledExecutable).size === 0) {
      await pipeline(
        createReadStream(path.join(bin, "chromium.br")),
        createBrotliDecompress(),
        createWriteStream(bundledExecutable),
      );
      await chmod(bundledExecutable, 0o755);
    }
    await extractTar(path.join(bin, "fonts.tar.br"), runtime);
    await extractTar(path.join(bin, "swiftshader.tar.br"), runtime);
    await extractTar(path.join(bin, "al2023.tar.br"), runtime);
    fs.writeFileSync(runtimeMarker, "ok\n");
  }
  return bundledExecutable;
}

const explicitPath = process.env.IMAS_CHROMIUM_PATH || process.env.CHROME_PATH;
// A system browser is used only when explicitly requested. The bundled browser
// avoids enterprise policies that can block localhost in managed installations.
const systemExecutable = explicitPath && fs.existsSync(explicitPath) ? explicitPath : null;
const usingSystemBrowser = Boolean(systemExecutable);
const executablePath = systemExecutable || await ensureBundledChromium();
const launchArgs = usingSystemBrowser
  ? ["--no-sandbox", "--disable-dev-shm-usage"]
  : chromiumPackage.args;
const launchEnv = usingSystemBrowser
  ? process.env
  : {
      ...process.env,
      FONTCONFIG_PATH: path.join(runtime, "fonts"),
      LD_LIBRARY_PATH: [path.join(runtime, "lib"), process.env.LD_LIBRARY_PATH].filter(Boolean).join(":"),
    };

const browser = await playwright.launch({ executablePath, args: launchArgs, headless: true, env: launchEnv });
import assert from "node:assert/strict";
const page=await browser.newPage({viewport:{width:1491,height:1023}});
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const number=async(name,value)=>page.getByRole("spinbutton",{name,exact:true}).fill(String(value));
const select=async(name,value)=>page.getByRole("combobox",{name,exact:true}).selectOption(value);
const tab=async(name)=>page.getByRole("group",{name:"Аналитические вкладки СМО"}).getByRole("button",{name,exact:true}).click();
const start=async()=>{await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});await page.getByTestId("queue-analytics").waitFor();};
const exported=async(name)=>{const [f]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name,exact:true}).click()]);return JSON.parse(fs.readFileSync(await f.path(),"utf8"));};
try{
 await page.goto("http://127.0.0.1:4173/?workspace=1",{waitUntil:"domcontentloaded"});
 await select("Выбор эксперимента","study-uncertainty");
 await selectE2Mode(page,"СМО");
 await select("Источник автоматизации","manual");
 for(const [k,v] of [["Число запросов к операторам",200],["Исключить первых запросов",20],["Доля автоматизации",.9],["Повторностей",2]])await number(k,v);
 await start();await page.getByTestId("queue-primary-kpis").waitFor();await page.getByTestId("queue-scientific-conclusion").waitFor();await tab("Аналитический эталон");await page.getByRole("img",{name:"Карта стационарности M/M/s"}).waitFor();await tab("Распределения");
 const station=await exported("Скачать JSON");assert.equal(station.queueAnalyticsSchema,"queue-p1-1");assert.equal(station.records.length,2);
 for(const mode of ["closed","joint","heterogeneous","heterogeneousDesign"]){
  await select("Вид исследования СМО",mode);
  for(const [k,v] of [["Горизонт потока (ч)",1],["Разогрев (ч)",0],["Поток запросов λ (1/ч)",30],["Повторностей",2],["M — объём калибровки на закон",100]])await number(k,v);
  if(mode==="joint"){for(const [k,v] of [["Минимум операторов",1],["Максимум операторов",1],["Уровни базового порога",1],["Уровни коэффициента связи",1]])await number(k,v);}
  if(mode==="heterogeneous"||mode==="heterogeneousDesign")await page.getByRole("textbox",{name:"Состав операторов JSON"}).fill(JSON.stringify([{name:"A",rate:4,fp:.1,fn:.2,cost:.3,hourly:1,reserve:false},{name:"B",rate:5,fp:.05,fn:.1,cost:.4,hourly:1,reserve:true}]));
  if(mode==="heterogeneousDesign"){await select("Назначение ролей","fixed");for(const [k,v] of [["Максимум выбранных операторов",1],["Число уровней коэффициента",1],["Уровни порога включения",1]])await number(k,v);}
  await start();await tab("Сводка");await page.getByTestId("queue-primary-kpis").waitFor();await page.getByRole("img",{name:"Диаграмма потоков исходов СМО"}).waitFor();await select("Класс исходов СМО","threat");await select("Класс исходов СМО","benign");await select("Класс исходов СМО","all");
  await tab("Динамика и ресурсы");await page.getByTestId("queue-synchronized-dynamics").waitFor();const detail=page.getByRole("button",{name:"Диагностика занятости операторов и жизненного цикла заявок"});if(await detail.getAttribute("aria-expanded")==="false")await detail.click();await page.getByRole("img",{name:"Тепловая карта операторов"}).waitFor();
  await select("Повтор СМО","0");await page.getByRole("img",{name:"Диаграмма времени заявок"}).waitFor();
  await tab("Сравнение и допустимость");if(mode==="joint"||mode==="heterogeneousDesign"){await tab("Проектирование");await page.getByTestId("queue-project-admissibility").waitFor();}await tab("Результаты E2");await page.getByTestId("queue-deadline-archive").waitFor();await page.getByTestId("queue-reserve-archive").waitFor();
  await tab("Верификация и экспорт");const out=await exported("Аналитика и выбранные данные JSON");assert.equal(out.schema,"queue-p1-1");assert.equal(out.selection.rep,"0");assert.equal(out.selection.telemetry.length,48);assert.ok(out.selection.balancesByClass);assert.ok(Array.isArray(out.selection.cohortDecisions));
  const raw=await exported("Скачать JSON");assert.equal(raw.queueAnalytics.mode,mode);assert.ok(raw.records.every(r=>r.outcomes.every(o=>o.telemetry.schema==="queue-telemetry-2")));
 }
 assert.deepEqual(errors,[]);console.log("E2_QUEUE_P1_BROWSER_ACCEPTANCE stationary closed joint heterogeneous heterogeneousDesign");
}finally{await browser.close();}

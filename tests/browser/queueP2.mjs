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
try{
 await page.goto("http://127.0.0.1:4173/?workspace=1",{waitUntil:"domcontentloaded"});
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");
 await selectE2Mode(page,"СМО");
 await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption("scientificP2");
 for(const [name,value] of [["Число операторов P2",2],["Средняя производительность P2 (1/ч)",4],["Мест ожидания P2",4],["Горизонт P2 (ч)",10],["Разогрев P2 (ч)",2],["Повторов на сценарий P2",2]])await page.getByRole("spinbutton",{name,exact:true}).fill(String(value));
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 await page.getByTestId("queue-p2").waitFor();await page.getByTestId("queue-p2a-load-comparison").waitFor();
 await page.getByRole("combobox",{name:"Сценарий СМО P2"}).selectOption("0.9|poisson|exponential");
 await page.getByRole("combobox",{name:"Показатель СМО P2"}).selectOption("blocking");
 const [file]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const out=JSON.parse(fs.readFileSync(await file.path(),"utf8"));assert.equal(out.queueP2Schema,"queue-p2a-2");assert.equal(out.records.length,54);assert.equal(out.tables.queueP2.complete,true);assert.equal(out.tables.queueP2.groups.length,27);assert.deepEqual(errors,[]);
 await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption("scientificFullP2");
 for(const name of ["Пилотных повторов P2","Подтверждающих повторов P2"])await page.getByRole("spinbutton",{name,exact:true}).fill("2");
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:120000});await page.getByTestId("queue-full-p2").waitFor();await page.getByTestId("queue-p2-primary-kpis").waitFor();await page.getByTestId("queue-p2-conclusion").waitFor();await page.getByTestId("queue-p2-evidence-map").waitFor();await page.getByRole("combobox",{name:"Ограничение карты P2"}).selectOption("endFN");
 await page.getByRole("combobox",{name:"Политика P2"}).selectOption("info-feedback");await page.getByRole("combobox",{name:"Показатель связанной СМО"}).selectOption("endFN");await page.getByRole("button",{name:"Дедлайн и резерв (архив)",exact:true}).click();await page.getByTestId("queue-deadline-archive").waitFor();await page.getByTestId("queue-reserve-archive").waitFor();await page.getByRole("button",{name:"Сводка и допустимость",exact:true}).click();
 const [f2]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);const b=JSON.parse(fs.readFileSync(await f2.path(),"utf8"));assert.equal(b.queueFullP2Schema,"queue-p2bc-1");assert.equal(b.records.length,72);assert.equal(b.tables.queueFullP2.complete,true);assert.equal(b.tables.queueFullP2.groups.length,288);assert.deepEqual(errors,[]);
 await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption("scientificCapacityP2");
 for(const name of ["Пилотных повторов P2","Подтверждающих повторов P2"])await page.getByRole("spinbutton",{name,exact:true}).fill("2");
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:180000});
 await page.getByTestId("queue-capacity-grid").waitFor();await page.getByRole("combobox",{name:"Источник данных P2d"}).selectOption("archive");
 await page.getByTestId("queue-capacity-kpis").waitFor();await page.getByTestId("queue-selected-evidence").waitFor();await page.getByRole("combobox",{name:"Источник данных P2d"}).selectOption("current");
 const [f3]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);const cap=JSON.parse(fs.readFileSync(await f3.path(),"utf8"));assert.equal(cap.queueCapacityP2Schema,"queue-p2-capacity-1");assert.equal(cap.records.length,72);assert.equal(cap.tables.queueCapacityP2.complete,true);assert.deepEqual(errors,[]);
 for(const [mode,kind] of [["scientificStressP2","stress"],["scientificIngressP2","ingress"]]){await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption(mode);await page.getByRole("spinbutton",{name:"Повторов P2f/g",exact:true}).fill("2");await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:180000});await page.getByTestId("queue-extension-"+kind).waitFor();await page.getByRole("combobox",{name:"Источник данных P2f/g"}).selectOption("archive");await page.getByTestId("queue-extension-effects").waitFor();await page.getByRole("combobox",{name:"Источник данных P2f/g"}).selectOption("current");}
 assert.deepEqual(errors,[]);console.log("E2_QUEUE_P2_BROWSER_ACCEPTANCE");
}finally{await browser.close();}

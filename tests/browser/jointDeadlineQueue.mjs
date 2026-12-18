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
 await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption("acquisitionQueue");
 await page.getByRole("checkbox",{name:"Сквозной дедлайн и общие ресурсы источников"}).check();
 await page.getByRole("textbox",{name:"Индивидуальные источники JSON"}).fill(JSON.stringify([{name:"S",u0:.1,u1:.9,availability:.95,delay:1,cost:.02,radius:.03,capacity:2,initialTokens:2,refill:10,units:1,slots:1,cooldown:.01}]));
 for(const [name,value] of [["Горизонт потока (ч)","1"],["Разогрев (ч)","0"],["Поток запросов λ (1/ч)","20"],["Повторностей","1"],["Сквозной дедлайн завершения (ч)","0.2"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 await page.getByTestId("queue-analytics").waitFor();
 await page.getByTestId("queue-cohort-correctness").waitFor();
 await page.getByRole("group",{name:"Аналитические вкладки СМО"}).getByRole("button",{name:"Динамика и ресурсы",exact:true}).click();
 await page.getByTestId("queue-synchronized-dynamics").waitFor();
 const detail=page.getByRole("button",{name:"Диагностика занятости операторов и жизненного цикла заявок"});if(await detail.getAttribute("aria-expanded")==="false")await detail.click();
 await page.getByRole("img",{name:"Тепловая карта операторов"}).waitFor();
 await page.getByTestId("queue-legacy").locator("summary").click();
 for(const name of ["Сквозной дедлайн и причины потерь","Общие ресурсы источников","Точный малый эталон совместного распределения"])await page.getByRole("heading",{name,exact:true}).waitFor();
 const [file]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const payload=JSON.parse(fs.readFileSync(await file.path(),"utf8"));assert.equal(payload.queueAnalyticsSchema,"queue-p1-1");assert.equal(payload.queueAnalytics.mode,"acquisitionQueue");const records=payload.records;assert.equal(records.length,1);assert.equal(records[0].summary.length,4);assert.ok(records[0].jointBenchmark);assert.ok(records[0].outcomes.every(v=>v.resourceLedger));
 assert.deepEqual(errors,[]);console.log("E2.29_BROWSER_ACCEPTANCE joint deadline and resource ledger");
}finally{await browser.close();}

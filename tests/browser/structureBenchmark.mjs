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
 await selectE2Mode(page,"Оптимизация");
 await page.getByRole("combobox",{name:"Вид оптимизации / расширения"}).selectOption("structure");
 await page.getByRole("combobox",{name:"Поиск разбиения"}).selectOption("nsga2");
 for(const [name,value] of [["Размер популяции","12"],["Число поколений","2"],["Бюджет уникальных разбиений","24"],["Размер каждого блока данных","100"],["Объём независимого теста структуры","200"],["Вес изменения структуры","0.1"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 await page.getByRole("navigation",{name:"Вкладки оптимизации"}).getByRole("button",{name:"Верификация и данные",exact:true}).click();
 await page.getByRole("heading",{name:"Полнота и качество поиска",exact:true}).waitFor();
 await page.getByRole("heading",{name:"Точный фронт и найденное приближение",exact:true}).waitFor();
 const chart=page.getByRole("img",{name:"Точный эталонный и приближённый фронты",exact:true});
 await chart.waitFor();
 const points=await chart.locator("circle").count();
 assert.ok(points>0);
 const refRows=await page.getByTestId("structure-reference-front").locator("tbody tr").count();
 const approxRows=await page.getByTestId("structure-approximate-front").locator("tbody tr").count();
 await page.getByRole("heading",{name:"Диагностика предпосылок на независимом тесте",exact:true}).waitFor();
 const diagnostics=page.getByTestId("structure-test-diagnostics");
 const displayed=await diagnostics.locator("tbody tr").evaluateAll(rows=>rows.map(r=>({policy:r.cells[0].textContent,x:Number(r.cells[1].textContent),N:Number(r.cells[2].textContent),jointTV:r.cells[3].getAttribute("data-raw-tv"),groups:JSON.parse(r.cells[4].getAttribute("data-raw-groups"))})));
 const [file]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const r=JSON.parse(fs.readFileSync(await file.path(),"utf8")).records[0];
 assert.equal(r.benchmark.dimensions,5);assert.ok(r.benchmark.found<=24&&r.benchmark.universe===196);
 assert.equal(points,r.benchmark.referenceFront.length+r.benchmark.approximateFront.length);
 assert.equal(refRows,Math.min(25,r.benchmark.referenceFront.length));
 assert.equal(approxRows,Math.min(25,r.benchmark.approximateFront.length));
 assert.equal(r.diagnostics.length,6);
 assert.deepEqual(displayed,r.diagnostics.map(v=>({policy:v.policy,x:v.x,N:v.N,jointTV:v.jointTV===null?null:String(v.jointTV),groups:v.exchangeability})));
 assert.deepEqual(errors,[]);
 console.log("E2.24_BROWSER_ACCEPTANCE "+JSON.stringify({universe:r.benchmark.universe,found:r.benchmark.found,diagnostics:r.diagnostics.length}));
}finally{await browser.close();}

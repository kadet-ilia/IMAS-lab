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
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");
 await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Динамика",exact:true}).click();
 await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("monitor");
 for(const [name,value] of [["Размеры групп (через запятую)","1,1,1,1"],["u при X=0 (через запятую)","0.2,0.2,0.2,0.2"],["u при X=1 (через запятую)","0.8,0.8,0.8,0.8"],["Корреляции ρ (через запятую)","0,0,0,0"]])await page.getByRole("textbox",{name,exact:true}).fill(value);
 await page.getByRole("combobox",{name:"Механизм изменения"}).selectOption("higherOrder");
 await page.getByRole("combobox",{name:"Тест зависимости"}).selectOption("omnibus");
 await page.getByRole("combobox",{name:"Получение истинных меток"}).selectOption("selective");
 await page.getByRole("combobox",{name:"Восстановление после сигнала"}).selectOption("observedKL");
 await page.getByRole("combobox",{name:"Контроль после повторного допуска"}).selectOption("on");
 for(const [name,value] of [["Порядок паритетной зависимости","4"],["Количество запросов","300"],["Размер окна каждого класса","100"],["Короткое окно","20"],["Минимум аудитов каждого класса","20"],["Объём независимого эталона","500"],["Повторов на режим","1"],["Размер нового калибровочного блока","100"],["Размер независимого контрольного блока","100"],["Базовая вероятность случайного аудита","0.5"],["Дополнительная вероятность аудита эскалации","0.75"],["Цена одного аудита","0.02"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 await page.getByTestId("dynamics-analytics").getByRole("heading",{name:"Динамика — аналитическая панель",exact:true}).waitFor();
 await page.locator("summary").filter({hasText:"Исходные специализированные графики и протоколы (диагностические данные)"}).click();
 await page.getByRole("heading",{name:"Селективная разметка и стоимость аудитов",exact:true}).waitFor();
 await page.getByRole("heading",{name:"Оценки риска по известным вероятностям включения",exact:true}).waitFor();
 const [file]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const r=JSON.parse(fs.readFileSync(await file.path(),"utf8")).records;
 assert.equal(r.length,2);assert.ok(r.every(v=>v.audit&&v.referenceStats.some(a=>a.feature==="x0:parity0_1_2_3")&&v.summary.every(a=>Number.isFinite(a.totalLoss))));
 assert.deepEqual(errors,[]);console.log("E2.23_BROWSER_ACCEPTANCE selective omnibus recovery guard");
}finally{await browser.close();}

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
 await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("regroup");
 await page.getByRole("combobox",{name:"Допуск реконфигурации"}).selectOption("economic");
 for(const [name,value] of [["Размеры групп (через запятую)","2,2"],["u при X=0 (через запятую)","0.15,0.15"],["u при X=1 (через запятую)","0.85,0.85"],["Корреляции ρ (через запятую)","0.5,0.5"]])await page.getByRole("textbox",{name,exact:true}).fill(value);
 for(const [name,value] of [["Количество запросов","300"],["Размер каждого блока данных","80"],["Повторов исследования","1"],["Минимальный интервал поиска (запросы)","100"],["Максимум аудитов кандидата","100"],["Горизонт окупаемости","100"],["Внешний горизонт стабильности","100"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 await page.getByTestId("dynamics-analytics").getByRole("heading",{name:"Динамика — аналитическая панель",exact:true}).waitFor();
 await page.locator("summary").filter({hasText:"Исходные специализированные графики и протоколы (диагностические данные)"}).click();
 for(const name of ["Экономика реконфигурации","Прогноз и фактическая окупаемость","Последовательные проверки фиксированных кандидатов"])await page.getByRole("heading",{name,exact:true}).waitFor();
 const [file]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const records=JSON.parse(fs.readFileSync(await file.path(),"utf8")).records;
 assert.equal(records.length,2);assert.ok(records.every(r=>r.economics&&r.summary.every(v=>Number.isFinite(v.operatingCost))));
 assert.deepEqual(errors,[]);console.log("E2.26_BROWSER_ACCEPTANCE economic mode and JSON");
}finally{await browser.close();}

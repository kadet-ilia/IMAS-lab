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
import {makeBatchArchive} from "../../gui/src/automaticDecisions/batchArchive.js";
const page=await browser.newPage({viewport:{width:1491,height:1023}});
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const button=name=>page.getByRole("button",{name,exact:true});
const status=text=>page.getByRole("status").filter({hasText:text}).waitFor({timeout:60000});
const download=async name=>{
 const [file]=await Promise.all([page.waitForEvent("download"),button(name).click()]);
 return JSON.parse(fs.readFileSync(await file.path(),"utf8"));
};
const upload=async a=>{
 await page.getByLabel("Импорт архива серии",{exact:true}).setInputFiles({name:"archive.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(a))});
};
const clear=async()=>{
 await button("Удалить контрольную точку серии").click();
 await status("Готов к запуску");
};
const run=async()=>{await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();await status("Экспериментальная серия завершена");};
try{
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");
 await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Серии экспериментов",exact:true}).click();
 await page.getByRole("heading",{name:"Переносимые архивы серий",exact:true}).waitFor();
 await page.getByRole("combobox",{name:"План конфигураций"}).selectOption("lhs");
 for(const [name,value] of [["Число различных конфигураций","4"],["Параллельных потоков","2"],["M — объём калибровки на закон","100"],["R — калибровок на точку","2"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
 await run();
 const baseline=await download("Скачать JSON"),archive=await download("Сохранить архив серии");
 assert.equal(baseline.records.length,8);assert.equal(archive.manifest.complete,true);
 // Full import into an empty checkpoint, including restoration after resetting settings.
 await clear();await button("Восстановить параметры по умолчанию").click();
 await upload(archive);await status("Архив загружен");
 assert.deepEqual((await download("Скачать JSON")).records,baseline.records);
 // A corrupted archive cannot change displayed or persisted results.
 const broken=structuredClone(archive);broken.items[0].payload+=" ";
 await upload(broken);await page.locator(".error-banner").getByText("Повреждена запись 0",{exact:false}).waitFor();
 assert.deepEqual((await download("Скачать JSON")).records,baseline.records);
 // A valid but conflicting archive is also rejected, without overwriting.
 const different=structuredClone(baseline.records);different[0].summary[0].loss+=.123;
 await upload(await makeBatchArchive(archive.manifest.config,different,archive.manifest.draft));
 await page.locator(".error-banner").getByText("Конфликт сохранённых расчётов",{exact:false}).waitFor();
 assert.deepEqual((await download("Скачать JSON")).records,baseline.records);
 // Import a partial prefix and resume, then verify every retained record.
 await clear();
 const partial=await makeBatchArchive(archive.manifest.config,baseline.records.slice(0,3),archive.manifest.draft);
 await upload(partial);await status("Архив загружен");
 assert.deepEqual((await download("Скачать JSON")).records,baseline.records.slice(0,3));
 await run();
 const resumed=await download("Скачать JSON");
 assert.equal(resumed.records.length,8);
 assert.deepEqual(resumed.records.slice(0,3),baseline.records.slice(0,3));
 // Timing is not deterministic; mathematical records and unit identities must be.
 const stable=a=>a.map(({ms,...v})=>v);
 assert.deepEqual(stable(resumed.records),stable(baseline.records));
 assert.deepEqual(errors,[]);
 console.log("E2.31_BROWSER_ACCEPTANCE "+JSON.stringify({records:8,prefix:3,fullImport:true,corruptionRejected:true,conflictRejected:true,resumed:true}));
}finally{await browser.close();}

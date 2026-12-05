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
const button=name=>page.locator("main.content").getByRole("button",{name,exact:true});
const status=text=>page.getByRole("status").filter({hasText:text}).waitFor({timeout:60000});
const download=async name=>{const [file]=await Promise.all([page.waitForEvent("download"),button(name).click()]);return JSON.parse(fs.readFileSync(await file.path(),"utf8"));};
try{
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");

 await selectE2Mode(page,"Серии экспериментов");
 await page.getByRole("combobox",{name:"План конфигураций"}).selectOption("lhs");
 for(const [name,value] of [["Число различных конфигураций","40"],["Параллельных потоков","2"],["M — объём калибровки на закон","100"],["R — калибровок на точку","1"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();await status("Экспериментальная серия завершена");
 await selectE2Mode(page,"Анализ закономерностей");
 await page.getByRole("combobox",{name:"Внутренняя завершённая серия"}).locator("option").filter({hasText:"40 ед."}).waitFor({state:"attached"});
 assert.equal(await page.locator('input[type="file"]').count(),0);
 await page.getByRole("button",{name:"Открыть внутреннюю серию",exact:true}).click();await status("Внутренняя серия готова к анализу");
 await page.getByRole("spinbutton",{name:"Минимум конфигураций в правиле"}).fill("3");
 await page.getByRole("spinbutton",{name:"Уровень метрики"}).fill("10");
 await button("Выявить закономерности").click();
 await page.getByText("Поиск: 20; проверка: 20;",{exact:false}).waitFor();
 const descriptive=await download("Скачать анализ JSON");
 assert.ok(descriptive.symbolic&&descriptive.rules.every(v=>v.p===null));
 await page.getByLabel("Новых iid-конфигураций",{exact:true}).fill("16");
 await page.getByLabel("Целевых конфигураций",{exact:true}).fill("4");
 await button("Заморозить проспективный план").click();
 await status("План заморожен");
 const frozen=await download("Скачать замороженный план");
 assert.equal(frozen.freshPlan.length,16);assert.equal(frozen.challengePlan.length,4);
 await button("Выполнить независимую проверку").click();await status("Обе фазы завершены");
 const result=await download("Скачать полный протокол проверки");
 assert.deepEqual(result.frozenPlan,frozen);assert.equal(result.confirmationRecords.length,16);assert.equal(result.challengeRecords.length,4);
 assert.ok(result.fresh.rules.every(v=>v.pHolm!==null)&&result.targeted.rules.every(v=>v.p===null));
 if(descriptive.rules.length||result.fresh.rules.length){await page.getByTestId("sensitivity-hypothesis-registry").waitFor({state:"attached"});const registry=await download("Скачать реестр гипотез JSON");assert.ok(registry.registry.filter(r=>r.family==="retrospective").length===descriptive.rules.length);assert.ok(registry.registry.filter(r=>r.family==="prospective").length===result.fresh.rules.length);}
 assert.equal(await button("Выполнить независимую проверку").isDisabled(),true);
 assert.deepEqual(errors,[]);
 console.log("E2.32_BROWSER_ACCEPTANCE "+JSON.stringify({source:40,confirmation:16,targeted:4,rules:result.fresh.rules.length,internalSeriesVerified:true,frozen:true}));
}finally{await browser.close();}

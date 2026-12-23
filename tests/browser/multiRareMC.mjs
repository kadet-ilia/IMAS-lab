import {selectE2Mode,inspectRareMC} from "./e2Navigation.mjs";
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
 await selectE2Mode(page,"Монте-Карло");
 await page.getByRole("button",{name:"Расширенный Монте-Карло",exact:true}).click();
 await page.getByRole("combobox",{name:"Метод имитации"}).selectOption("multiRare");
 for(const [name,value] of [["Генераций на метод с пилотом","1000"],["Объём независимого пилота","200"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await page.getByRole("checkbox",{name:"Экспорт частот для независимого аудита"}).check();
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 const visiblePilot=await inspectRareMC(page,6);
 const [file]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const payload=JSON.parse(fs.readFileSync(await file.path(),"utf8"));const {records}=payload;assert.ok(records.length>0);
 assert.equal(payload.complete,true);assert.equal(payload.config.mcVariant,"multiRare");
 await page.getByTestId("a1-equal-budget").waitFor({state:"visible"});
 const [p2file]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Пакет A1 JSON",exact:true}).click()]);
 const p2=JSON.parse(fs.readFileSync(await p2file.path(),"utf8"));assert.equal(p2.status,"complete");assert.equal(p2.scientificAcceptance,false);assert.ok(p2.budget.length);assert.ok(p2.budget.every(v=>v.workVerified));

 const first=records.find(r=>r.unit.rep===0);assert.ok(first);assert.deepEqual(visiblePilot,first.pilot);
 for(const r of records){assert.equal(r.summary.length,6);assert.equal(r.trace.length,24);assert.equal(new Set(r.summary.map(v=>v.totalGroupDraws)).size,1);assert.ok(r.audits.every(v=>Array.isArray(v.hist)));}
 assert.deepEqual(errors,[]);console.log("E2.49_BROWSER_ACCEPTANCE pilot, intervals and audit export");
}finally{await browser.close();}

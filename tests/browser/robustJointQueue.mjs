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
 const picker=page.locator('select[aria-label="Вид исследования СМО"]');
 await picker.selectOption("robustJoint");
 const horizon=page.locator('input[aria-label="Горизонт когорты (такты)"]');
 try{
  await horizon.waitFor({state:"visible",timeout:10000});
  assert.equal(await picker.inputValue(),"robustJoint");
  await horizon.fill("2");
 }catch(e){
  console.log("E2.48_BROWSER_DIAGNOSTIC",JSON.stringify({selection:await picker.inputValue().catch(()=>null),labels:await page.locator("aside input, aside select, aside textarea").evaluateAll(a=>a.map(v=>[v.tagName,v.type,v.getAttribute("aria-label"),v.value]).slice(0,100)),errors}));
  throw e;
 }
 await page.getByRole("textbox",{name:"Заявки E2.48 JSON"}).fill(JSON.stringify([{arrival:0,deadline:2,p:[.4,.6]},{arrival:0,deadline:1,p:[.3,.5]}]));
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 await page.getByTestId("queue-analytics").waitFor();
 await page.getByRole("combobox",{name:"Политика M15",exact:true}).selectOption({index:1});
 const legacy=page.getByTestId("queue-legacy");
 const outer=legacy.locator(":scope > summary");assert.equal(await outer.count(),1);
 if(!await legacy.evaluate(e=>e.open))await outer.click();
 await legacy.getByRole("heading",{name:"E2.48 — совместный робастный допуск M15",exact:true}).waitFor();
 for(const name of ["E2.48 — совместный робастный допуск M15","Совместный выбор штата и политики","Сквозные ошибки и законы"])await page.getByRole("heading",{name,exact:true}).waitFor();
 const [file]=await Promise.all([page.waitForEvent("download"),page.locator("main.content").getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const payload=JSON.parse(fs.readFileSync(await file.path(),"utf8"));assert.equal(payload.queueAnalyticsSchema,"queue-p1-1");assert.equal(payload.queueAnalytics.scope,"finite_cohort_robust_bounds_not_CI");const records=payload.records;assert.equal(records.length,1);const r=records[0];assert.equal(r.designs.length,2);assert.ok(r.policies.length>=14&&r.lowerBound<=r.upperBound+1e-8);assert.ok(r.selected===null||r.summary.find(v=>v.selected).feasible);assert.deepEqual(errors,[]);console.log("E2.48_BROWSER_ACCEPTANCE joint M15 and policy export");
}finally{await browser.close();}

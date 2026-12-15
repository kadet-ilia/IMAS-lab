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
import {selectE2Route,selectE2Service} from "./e2Navigation.mjs";
import {E2_AREAS,SENSITIVITY_OWNERS} from "../../gui/src/automaticDecisions/researchNavigation.js";
const page=await browser.newPage({viewport:{width:1491,height:1023}});
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const group=page.getByRole("group",{name:"Режим эксперимента",exact:true});
const combo=name=>page.getByRole("combobox",{name,exact:true});
const presets={
 "A1.1":["Экспериментальная серия","fixed"],"A1.2":["Экспериментальная серия","matched"],
 "A1.4":["Метод имитации","rare"],"A1.5":["Вид анализа","alternatives"],
 "A2.1":["Вид анализа","grid"],"A2.2":["Вид анализа","sobol"],"A2.3":["Вид анализа","interaction"],
 "A3.2":["Тип нарушения","dependenceRobust"],"A3.3":["Внутренний сценарий наблюдений","observations"],"A3.4":["Тип нарушения","compoundP2"],"A3.5":["Вид анализа","families"],
 "A4.2":["Вид динамического исследования","adaptive"],"A4.3":["Вид динамического исследования","monitor"],"A4.4":["Вид динамического исследования","sequential"],
 "A5.1":["Вид оптимизации / расширения","grid"],"A5.2":["Вид оптимизации / расширения","structure"],"A5.4":["Вид оптимизации / расширения","jointP2"],
 "A6.1":["Вид исследования СМО","stationary"],"A6.2":["Вид исследования СМО","closed"],"A6.3":["Вид исследования СМО","heterogeneous"],"A6.4":["Вид исследования СМО","joint"]
};
try{
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await combo("Выбор эксперимента").selectOption("study-uncertainty");
 await group.locator('[data-e2-area="A1"]').waitFor();
 assert.equal(await group.getByRole("button").count(),6);
 assert.deepEqual(await group.getByRole("button").allTextContents(),E2_AREAS.map(a=>a.title));
 let visited=0,checkboxes=0;
 for(const area of E2_AREAS){
  for(const r of area.routes){
   await selectE2Route(page,r.id);
   assert.equal(await group.locator('[aria-pressed="true"]').count(),1);
   assert.equal(await group.locator('[aria-pressed="true"]').getAttribute("data-e2-area"),area.id);
   assert.equal(await page.locator("[data-e2-active]").getAttribute("data-e2-runner"),r.runner);
   assert.equal(await page.locator('input[type="file"]').count(),0);
   if(presets[r.id])assert.equal(await combo(presets[r.id][0]).inputValue(),presets[r.id][1],r.id);
   if(r.runner==="sensitivity"){
    const opts=await combo("Вид анализа").locator("option").evaluateAll(a=>a.map(v=>v.value));
    assert.deepEqual(opts.slice().sort(),SENSITIVITY_OWNERS[area.id].slice().sort(),r.id);
   }
   if(r.id==="A3.3")assert.equal(await page.getByRole("checkbox",{name:"Автоматически выявить группы"}).count(),0);
   if(r.id==="A5.3"){
    const c=page.getByRole("checkbox",{name:"Автоматически выявить группы"});
    assert.equal(await c.isChecked(),true);assert.equal(await c.isDisabled(),true);
    assert.equal(await combo("Вид калибровочных наблюдений").count(),0);
   }
   for(const c of await page.locator('aside.sidebar input[type="checkbox"]:visible').all()){
    const b=await c.boundingBox();assert.ok(b&&Math.abs(b.width-14)<=1&&Math.abs(b.height-14)<=1,r.id+" checkbox "+JSON.stringify(b));checkboxes++;
   }
   visited++;
  }
  const last=area.routes.at(-1).id;
  await selectE2Service(page,"batch");
  assert.equal(await combo("Исследование E2").isDisabled(),true);
  assert.equal(await group.locator('[aria-pressed="true"]').getAttribute("data-e2-area"),area.id);
  await page.getByRole("button",{name:"К исследованию",exact:true}).click();
  await page.locator('[data-e2-active="'+last+'"]').waitFor();
  assert.equal(await combo("Исследование E2").inputValue(),last);
 }
 await selectE2Service(page,"verification");
 await page.getByText("Реестр всех 50 этапов, источники и ограничения",{exact:true}).click();
 assert.equal(await page.locator(".e2-research-table tbody tr").count(),50);
 await combo("Научное направление E2").selectOption("archive");
 assert.deepEqual(await page.locator(".e2-research-table tbody tr").evaluateAll(a=>a.map(r=>r.dataset.stage)),["E2.8","E2.34"]);
 assert.equal(await group.getByRole("button").count(),6);
 await combo("Выбор эксперимента").selectOption("trace");
 await group.getByRole("button",{name:"Динамика доверия и выявление нарушителей",exact:true}).waitFor();
 assert.equal(await group.locator("[data-e2-area]").count(),0);
 assert.equal(await group.getByRole("button").count(),5);
 assert.deepEqual(errors,[]);
 console.log("E2_R3_BROWSER_ACCEPTANCE "+JSON.stringify({areas:6,routes:visited,checkboxes,archiveOnly:true,sharedServices:true,e1Unchanged:true}));
}finally{await browser.close();}

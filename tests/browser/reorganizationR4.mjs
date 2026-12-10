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
import {selectE2Route} from "./e2Navigation.mjs";
const page=await browser.newPage({viewport:{width:1491,height:1023}});
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const select=(name,v)=>page.getByRole("combobox",{name,exact:true}).selectOption(v);
const number=(name,v)=>page.getByRole("spinbutton",{name,exact:true}).fill(String(v));
const route=id=>selectE2Route(page,id,{detailed:false});
const start=()=>page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
const done=()=>page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
const download=async name=>{const [f]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name,exact:true}).click()]);return JSON.parse(fs.readFileSync(await f.path(),"utf8"));};
const view=page.locator(".e2-result-layout");
const details=page.getByRole("button",{name:"Подробный режим",exact:true});
const compact=page.getByRole("button",{name:"Основные результаты",exact:true});
async function checkView(name,exportName="Скачать JSON"){
 assert.equal(await view.getAttribute("data-e2-view"),"compact",name);
 const primary=view.locator('[data-e2-role="primary"]:visible');
 await primary.first().waitFor({timeout:30000});
 const closed=view.locator('[data-e2-role="diagnostic"][data-e2-expanded="false"]:visible');
 const count=await closed.count();
 if(count){
  const first=closed.first(),body=first.locator(":scope > .panel-body, :scope > div[hidden]");
  if(await body.count())assert.equal(await body.first().isVisible(),false,name);
 }
 const before=await download(exportName);
 await details.click();assert.equal(await view.getAttribute("data-e2-view"),"detailed");
 assert.equal(await view.locator('[data-e2-role="diagnostic"][data-e2-expanded="false"]').count(),0);
 await compact.click();assert.equal(await view.getAttribute("data-e2-view"),"compact");
 const after=await download(exportName);
 // Selection-dependent view exports may differ; compare immutable scientific records only.
 for(const k of ["records","raw","tables","rows","certificate","summary","decisions"])if(k in before)assert.deepEqual(after[k],before[k],name+" "+k);
 return {area:name,collapsed:count,recordsPreserved:true};
}
try{
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await select("Выбор эксперимента","study-uncertainty");
 const evidence=[];
 await route("A1.1");await select("Режим исследования","custom");await number("R — число калибровок",2);await number("M — наблюдений на условный закон",500);await start();
 await page.locator('[data-e2-phase="complete"]').waitFor({timeout:60000});
 await page.getByRole("img",{name:"Автоматизация и потери, фронт Парето"}).waitFor();
 assert.equal(await view.locator(".r27-research-kpis > .kpi:visible").count(),6);
 const topology=view.locator(".e2-disclosure").filter({has:page.getByRole("button",{name:"Структура ИМАС и матрица сценариев"})});
 assert.equal(await topology.getAttribute("data-e2-expanded"),"false");
 await topology.getByRole("button").first().click();assert.equal(await topology.getAttribute("data-e2-expanded"),"true");
 assert.equal(await view.evaluate(el=>{
  const summary=el.querySelector(".r27-study-summary"),top=el.querySelector(".r27-study-topline"),kpis=el.querySelector(".r27-research-kpis");
  return !!(summary&&top&&kpis&&(summary.compareDocumentPosition(top)&Node.DOCUMENT_POSITION_FOLLOWING)&&(top.compareDocumentPosition(kpis)&Node.DOCUMENT_POSITION_FOLLOWING));
 }),true,"Topology must follow passport and precede KPI");
 const metric=page.getByRole("combobox",{name:"Показатель сравнительных графиков",exact:true});
 const hint=page.getByTestId("e2-comparison-explanation");
 const beforeMetric=await download("Скачать JSON");
 const beforeKpi=await view.locator(".r27-research-kpis > .kpi").allTextContents();
 const beforeTable=await view.locator(".r27-summary-panel tbody").textContent();
 await metric.selectOption("miss_given_threat");
 assert.equal(await hint.getAttribute("data-metric"),"miss_given_threat");
 assert.match(await hint.textContent(),/miss\/π/);
 assert.deepEqual(await view.locator(".r27-research-kpis > .kpi").allTextContents(),beforeKpi);
 assert.equal(await view.locator(".r27-summary-panel tbody").textContent(),beforeTable);
 const afterMetric=await download("Скачать JSON");
 for(const k of ["records","raw","tables","runEvidence","scientificConclusions"])assert.deepEqual(afterMetric[k],beforeMetric[k],"Metric selection must not alter "+k);
 await metric.selectOption("loss");
 const parameter=page.getByRole("spinbutton",{name:"M — наблюдений на условный закон",exact:true});
 await page.waitForFunction(()=>!!document.querySelector('input[aria-label="M — наблюдений на условный закон"]')?.getAttribute("aria-description"));
 const iconAnchor=parameter.locator("..").locator("[data-e2-help]").first();await iconAnchor.hover();
 const popup=page.locator(".e2-context-popup");await popup.waitFor();assert.match(await popup.textContent(),/частоты|наблюдений/i);
 await page.keyboard.press("Escape");assert.equal(await popup.isVisible(),false);
 await parameter.focus();await popup.waitFor();assert.ok((await popup.textContent()).length>25);
 await page.keyboard.press("Escape");
 await page.waitForFunction(()=>[...document.querySelectorAll("main[data-study=uncertainty] .r27-research-kpis > .kpi .kpi-label")].every(e=>e.hasAttribute("data-e2-help")));
 await topology.getByRole("button").first().click();
 evidence.push(await checkView("A1"));
 for(const [id,name] of [["A2.1","A2"],["A3.1","A3"],["A5.1","A5"]]){
  await route(id);await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");await number("M — объём калибровки на закон",100);
  if(name==="A2"){await select("Вид анализа","two");await number("Уровней первого фактора",2);await number("Уровней второго фактора",2);await number("R — калибровок на точку",1);}
  if(name==="A3"){await number("Уровней интенсивности (0–1)",2);await number("R — калибровок на точку",1);}
  if(name==="A5"){await number("Независимых калибровок",1);await number("Независимый синтетический тест",100);await number("Максимум групп",2);await number("Максимум агентов в группе",3);}
  await start();await done();
  if(name==="A5"){
   const forest=page.getByTestId("optimization-test-gain");
   if(await forest.count()){
    const chart=forest.getByRole("img",{name:"Парные выигрыши относительно базовой конфигурации"});
    const margins=page.getByRole("img",{name:"Нормированные запасы ограничений",exact:true});
    const checkSize=async()=>{
      await chart.waitFor();
      const [a,b]=await Promise.all([chart.boundingBox(),margins.boundingBox()]);
      assert.ok(a && b && a.width>0 && a.height>0 && Math.abs(a.width-b.width)<1 && Math.abs(a.height-b.height)<1,
        "Gain and margins charts must have equal dimensions");
    };
    await checkSize();
    const total=Number(await forest.getAttribute("data-total"));
    assert.equal(await chart.locator("[data-gain-row]").count(),Math.min(10,total));
    if(total>10){await forest.getByRole("button",{name:"Следующие оценки"}).click();assert.equal(await forest.getAttribute("data-page"),"2");await checkSize();await forest.getByRole("button",{name:"Предыдущие оценки"}).click();}
   }
  }
  evidence.push(await checkView(name));
 }
 await route("A4.1");await number("Коэффициент адаптации k",1);await start();await page.getByRole("heading",{name:"Динамика отклонения и функция Ляпунова",exact:true}).waitFor();evidence.push(await checkView("A4","Экспорт JSON"));
 await route("A6.1");await select("Источник автоматизации","manual");await number("Число запросов к операторам",200);await number("Исключить первых запросов",20);await number("Повторностей",1);await start();await done();
 await page.getByTestId("queue-analytics").waitFor();
 const deck=view.locator(".e2-figure-deck:visible").first();await deck.waitFor();
 assert.ok(Number(await deck.getAttribute("data-e2-figure-page-size"))<=3);
 if(await deck.getByRole("button",{name:"Следующие"}).count()&&await deck.getByRole("button",{name:"Следующие"}).isEnabled()){
  await deck.getByRole("button",{name:"Следующие"}).click();assert.equal(await deck.getByRole("button",{name:"Предыдущие"}).isEnabled(),true);
 }
 // Queue is a specialized panel with context role; confirm it and original export.
 const q=await download("Скачать JSON");await details.click();await compact.click();const q2=await download("Скачать JSON");assert.deepEqual(q2.records,q.records);evidence.push({area:"A6",recordsPreserved:true});
 assert.equal(evidence.length,6);
 assert.deepEqual(errors,[]);
 console.log("E2_R4_BROWSER_ACCEPTANCE "+JSON.stringify(evidence));
}finally{await browser.close();}

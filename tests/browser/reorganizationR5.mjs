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
import {createHash} from "node:crypto";
import {E2_AREAS} from "../../gui/src/automaticDecisions/researchNavigation.js";
import {selectE2Route,selectE2Service} from "./e2Navigation.mjs";
const area=process.argv[2]??"all",output=process.argv[3]??"r5-routes.json";
const routes=E2_AREAS.filter(a=>area==="all"||a.id===area).flatMap(a=>a.routes);
assert.ok(routes.length,"Unknown area "+area);
const evidence=[],hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const near=(x,y,t=1e-8)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=t,`${x} != ${y}`);
function sciencePayload(x){
 // Exclude view context, elapsed wall time and ephemeral presentation metadata only.
 return Object.fromEntries(["config","records","raw","tables","rawTables","certificate","summary","decisions","dataHash","dataResult","checkpoints","exact","pairHist","paired","rules","symbolic","confirmationRecords","challengeRecords","frozenPlan"].filter(k=>Object.hasOwn(x,k)).map(k=>[k,x[k]]));
}
async function runRoute(r){
 const context=await browser.newContext({viewport:{width:1491,height:1023},acceptDownloads:true});
 const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 const combo=n=>page.getByRole("combobox",{name:n,exact:true});
 const select=(n,v)=>combo(n).selectOption(v);
 const number=(n,v)=>page.getByRole("spinbutton",{name:n,exact:true}).fill(String(v));
 const box=(n,v)=>page.getByRole("textbox",{name:n,exact:true}).fill(v);
 const button=n=>page.getByRole("button",{name:n,exact:true});
 const start=()=>page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 const done=()=>page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:180000});
 const download=async n=>{const [f]=await Promise.all([page.waitForEvent("download",{timeout:30000}),button(n).click()]);return JSON.parse(fs.readFileSync(await f.path(),"utf8"));};
 const groups=async(n=3,size=2)=>{await box("Размеры групп (через запятую)",Array(n).fill(size).join(","));await box("u при X=0 (через запятую)",Array(n).fill(".2").join(","));await box("u при X=1 (через запятую)",Array(n).fill(".8").join(","));await box("Корреляции ρ (через запятую)",Array(n).fill(size===1?"0":".3").join(","));};
 const common=async()=>{await groups();await number("M — объём калибровки на закон",100);};
 const configure=async pairs=>{for(const [n,v] of pairs)await number(n,v);};
 const view=page.locator(".e2-result-layout");
 let exportName="Скачать JSON";
 try{
  await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
  await select("Выбор эксперимента","study-uncertainty");
  await selectE2Route(page,r.id,{detailed:false});
  assert.equal(await page.locator("[data-e2-active]").getAttribute("data-e2-runner"),r.runner);
  assert.equal(await view.getAttribute("data-e2-view"),"compact");
  assert.equal(await page.locator('input[type="file"]').count(),0);
  for(const c of await page.locator('aside.sidebar input[type="checkbox"]:visible').all()){
   const b=await c.boundingBox();assert.ok(b&&Math.abs(b.width-14)<=1&&Math.abs(b.height-14)<=1,"checkbox dimensions");
  }
  switch(r.id){
   case "A1.1":case "A1.2":
    await select("Режим исследования","custom");await select("Экспериментальная серия",r.id==="A1.1"?"fixed":"matched");
    await configure([["R — число калибровок",2],["M — наблюдений на условный закон",500]]);
    await start();await page.locator('[data-e2-phase="complete"]').waitFor({timeout:180000});break;
   case "A1.3":
    await configure([["N — число имитаций",3000],["M — объём калибровки",500]]);
    await start();await page.getByRole("heading",{name:"Итоговая таблица Монте-Карло",exact:true}).waitFor({timeout:180000});break;
   case "A1.4":
    await common();await configure([["R — калибровок на точку",1],["Имитаций на калибровку (фиксированное N)",1000]]);
    await page.getByRole("checkbox",{name:"Точное сравнение M6",exact:true}).check();await start();await done();break;
   case "A1.5":
    await common();await configure([["R — калибровок на точку",1],["Объём отдельной калибровки риска",100],["Объём независимого теста",1000]]);await start();await done();break;
   case "A2.1":
    await common();await configure([["Уровней первого фактора",2],["R — калибровок на точку",1]]);await start();await done();break;
   case "A2.2":
    await common();await number("Размер матриц A и B",4);await start();await done();break;
   case "A2.3":
    await common();await configure([["Уровней по каждой оси",2],["R — калибровок на точку",1]]);await start();await done();break;
   case "A2.4":
    await selectE2Service(page,"batch",{detailed:false});await select("План конфигураций","lhs");
    await groups();await configure([["Число различных конфигураций",40],["Параллельных потоков",2],["M — объём калибровки на закон",100],["R — калибровок на точку",1]]);
    await start();await done();await selectE2Route(page,r.id,{detailed:false});
    await combo("Внутренняя завершённая серия").locator("option").filter({hasText:"40 ед."}).waitFor({state:"attached"});
    await button("Открыть внутреннюю серию").click();
    await page.getByRole("status").filter({hasText:"Внутренняя серия готова к анализу"}).waitFor({timeout:30000});
    await configure([["Минимум конфигураций в правиле",3],["Уровень метрики",10]]);
    // Use the explicitly labelled local analysis button rather than starting a second batch.
    await page.locator("main.content").getByRole("button",{name:"Выявить закономерности",exact:true}).click();
    await page.getByText("Поиск: 20; проверка: 20;",{exact:false}).waitFor();
    exportName="Скачать анализ JSON";break;
   case "A3.1":
    await common();await configure([["Уровней интенсивности (0–1)",2],["R — калибровок на точку",1]]);await start();await done();break;
   case "A3.2":
    await groups(3,1);await configure([["Уровней интенсивности (0–1)",2],["M — объём калибровки на закон",300],["R — калибровок на точку",1]]);
    await select("Калибровка зависимости","graph");await select("Структура графа","chain");await select("Совместный тестовый закон","chain");await number("Остаточная TV относительно дерева",0);await start();await done();break;
   case "A3.3":
    await select("Вид калибровочных наблюдений","identified");await start();await done();break;
   case "A3.4":
    await configure([["M — объём калибровки на закон",100],["P2: уровней на фактор",2],["R — калибровок на точку",1]]);await start();await done();break;
   case "A3.5":
    await common();await number("R — калибровок на точку",1);await start();await done();break;
   case "A4.1":
    await number("Коэффициент адаптации k",1);await start();
    await page.getByRole("heading",{name:"Динамика отклонения и функция Ляпунова",exact:true}).waitFor({timeout:180000});exportName="Экспорт JSON";break;
   case "A4.2":
    await common();await configure([["Количество запросов",100],["Размер окна каждого класса",50]]);await start();await done();break;
   case "A4.3":
    await common();await configure([["Количество запросов",200],["Объём независимого эталона",200],["Повторов на режим",1],["Минимум аудитов каждого класса",20]]);await start();await done();break;
   case "A4.4":
    await common();await configure([["Число этапов раскрытия",3],["R — калибровок на точку",1]]);await start();await done();break;
   case "A5.1":
    await common();await configure([["Независимых калибровок",1],["Независимый синтетический тест",100],["Максимум групп",2],["Максимум агентов в группе",3]]);await start();await done();break;
   case "A5.2":
    await groups(2);await configure([["Размер каждого блока данных",100],["Объём независимого теста структуры",200],["Повторов исследования",1],["Требуемая автоматизация",0],["Допустимые потери",1000],["Максимальная условная FN",1],["Максимальная условная FP",1]]);await start();await done();break;
   case "A5.3":
    assert.equal(await page.getByRole("checkbox",{name:"Автоматически выявить группы"}).isChecked(),true);await start();await done();break;
   case "A5.4":
    await configure([["Повторов исследования",1],["Размер каждого блока данных",100],["Объём каждого тестового блока",100],["Требуемая автоматизация",0],["Допустимые потери",1000],["Максимальная условная FN",1],["Максимальная условная FP",1]]);await start();await done();break;
   case "A6.1":
    await select("Источник автоматизации","manual");await configure([["Число запросов к операторам",200],["Исключить первых запросов",20],["Доля автоматизации",.9],["Повторностей",2]]);await start();await done();break;
   case "A6.2":case "A6.3":case "A6.4":
    await common();await configure([["Горизонт потока (ч)",1],["Разогрев (ч)",0],["Поток запросов λ (1/ч)",30],["Повторностей",2]]);
    if(r.id==="A6.3")await box("Состав операторов JSON",JSON.stringify([{name:"A",rate:4,fp:.1,fn:.2,cost:.3,hourly:1,reserve:false},{name:"B",rate:5,fp:.05,fn:.1,cost:.4,hourly:1,reserve:true}]));
    if(r.id==="A6.4")await configure([["Минимум операторов",1],["Максимум операторов",1],["Уровни базового порога",1],["Уровни коэффициента связи",1]]);
    await start();await done();break;
   default:throw Error("Unimplemented route "+r.id);
  }
  const x=await download(exportName);
  assert.ok(Object.keys(sciencePayload(x)).length,"missing scientific payload");
  if(r.runner==="general"){
   assert.equal(x.complete,true);assert.equal(x.runEvidence.integrity,true);assert.equal(x.records.length,2);
   assert.equal(x.config.series,r.id==="A1.1"?"fixed":"matched");
   const q=x.tables[x.selectedContext.series].find(v=>v.scenario===x.selectedContext.scenario&&v.method===x.selectedContext.method);
   assert.ok(q,"selected table row missing");const cells=await view.locator(".e2-decision-matrix td[data-mass]").evaluateAll(a=>a.map(v=>Number(v.dataset.mass)));
   assert.equal(cells.length,6);[q.true_negative,q.false,1-q.threat_prior-q.true_negative-q.false,q.miss,q.true_positive,q.threat_prior-q.miss-q.true_positive].forEach((v,i)=>near(v,cells[i]));
   near(cells.reduce((a,b)=>a+b),1);near(cells[0]+cells[1]+cells[3]+cells[4],q.coverage);
   await view.getByTestId("a1-scenario-effects").waitFor({state:"attached"});
   await view.getByTestId("a1-rejection-mass").waitFor({state:"attached"});
   if(r.id==="A1.2")await view.getByTestId("a1-matched-effects").waitFor({state:"attached"});
  }else if(r.runner==="mc"){
   assert.equal(x.n,3000);assert.equal(x.checkpoints.length,16);assert.ok(x.exact);assert.equal(x.pairHist.flat(2).reduce((a,b)=>a+b,0),3000);
   await view.getByTestId("a1-mc-quality").waitFor({state:"attached"});
   await view.getByTestId("a1-loss-ledger").waitFor({state:"attached"});
  }else if(r.runner==="stability"){
   assert.equal(x.certificate.rho,0);assert.equal(x.summary.settlingSteps,1);assert.equal(x.summary.finalNorm,0);assert.equal(x.summary.simplexValidAll,true);
  }else if(r.runner==="patterns"){
   assert.ok(x.symbolic);assert.ok(Array.isArray(x.rules));assert.ok(x.rules.every(v=>v.p===null));if(x.rules.length)await view.getByTestId("sensitivity-hypothesis-registry").waitFor({state:"attached"});
  }else{
   assert.equal(x.complete,true);assert.ok(x.tables?.rows?.length,r.id+" empty result");
   assert.equal(x.seriesProtocol.complete,true);assert.equal(x.seriesProtocol.phase,"complete");assert.equal(x.seriesProtocol.completed,x.seriesProtocol.planned);assert.equal(x.seriesProtocol.scientificAcceptance,false);assert.equal(x.seriesProtocol.operationalApproval,false);
   assert.equal(x.seriesProtocol.completed,r.runner==="data"?1:x.records.length);
   await view.getByTestId("p2-series-protocol").waitFor({state:"attached"});
   assert.equal(await view.getByTestId("p2-series-protocol").getAttribute("data-completed"),String(x.seriesProtocol.completed));
   for(const [k,v] of Object.entries(r.preset))assert.deepEqual(x.config[k],v,r.id+" preset "+k);
   if(r.runner==="data"){assert.equal(x.dataResult.synthetic,true);assert.equal(x.dataResult.certified,false);if(r.id==="A3.3")assert.ok(x.dataResult.partial?.identified);else assert.ok(x.dataResult.grouping);}
   else assert.ok(x.records?.length,r.id+" no records");
   if(r.id==="A3.2")assert.ok(x.records.every(v=>v.scope.graphResidualTrueUpper<1e-12));
   if(r.id==="A3.4")assert.equal(x.robustnessP2Schema,"robustness-p2-1");
   if(r.id==="A5.4")assert.equal(x.optimizationP2Schema,"optimization-p2-1");
   if(r.id==="A2.1"){await view.getByTestId("sensitivity-local-p1").waitFor({state:"attached"});}
   if(r.id==="A2.2"){await view.getByTestId("sensitivity-rank-status").waitFor({state:"attached"});assert.ok(x.tables.globalComparison?.length);}
   if(r.id==="A2.3"){assert.ok(x.tables.rows.some(v=>Number.isFinite(v.interactionM6)));}
   if(r.id==="A1.4"){assert.ok(x.tables.rows.every(v=>Number.isFinite(v.exactMiss)&&v.maxWeight<=v.weightBound+1e-10));await view.getByTestId("a1-mc-quality").waitFor({state:"attached"});}
   if(r.id==="A1.5"){await view.getByTestId("a1-policy-panel").waitFor({state:"attached"});await view.getByTestId("a1-decision-view").waitFor({state:"attached"});await view.getByRole("combobox",{name:"Политика, калибровка и эпоха A1",exact:true}).selectOption({label:"PAC — средний риск · R1"});await view.getByTestId("a1-admission-map").waitFor({state:"attached"});}
  }
  // Distinguish an unavailable guarantee from operational approval.
  for(const k of ["scientificAcceptance","operationalApproval","operationalAcceptance"])if(k in x)assert.equal(x[k],false);
  assert.ok(await view.locator(".kpi:visible, .panel-body table:visible, .panel-body svg:visible").count()>0,"no analytical output");
  if(r.id.startsWith("A1.")){const panel=view.getByTestId("a1-p2-panel");await panel.waitFor({state:"attached"});const p=await download("Пакет A1 JSON");assert.equal(p.schema,"e2-a1-p2-report-1");assert.equal(p.scientificAcceptance,false);assert.equal(p.operationalApproval,false);assert.equal(p.status,"complete");assert.ok(p.rows.length);}

  await button("Подробный режим").click();assert.equal(await view.getAttribute("data-e2-view"),"detailed");
  const y=await download(exportName);assert.deepEqual(sciencePayload(y),sciencePayload(x),r.id+" data changed in detailed view");
  await button("Основные результаты").click();assert.equal(await view.getAttribute("data-e2-view"),"compact");
  const z=await download(exportName);assert.deepEqual(sciencePayload(z),sciencePayload(x),r.id+" data changed after return");
  assert.deepEqual(errors,[]);assert.equal(await page.locator('input[type="file"]').count(),0);
  return {id:r.id,runner:r.runner,status:"passed",records:x.records?.length??null,rows:x.tables?.rows?.length??null,payloadHash:hash(sciencePayload(x)),exportsStable:true};
 }catch(e){return {id:r.id,runner:r.runner,status:"failed",error:String(e),pageErrors:errors};}
 finally{await context.close();}
}
try{for(const r of routes){const result=await runRoute(r);evidence.push(result);console.log("E2_R5_ROUTE "+JSON.stringify(result));fs.writeFileSync(output,JSON.stringify({commit:process.env.GITHUB_SHA??null,area,routes:evidence},null,2));}}
finally{await browser.close();}
assert.equal(evidence.length,routes.length);
assert.ok(evidence.every(v=>v.status==="passed"),JSON.stringify(evidence.filter(v=>v.status!=="passed")));

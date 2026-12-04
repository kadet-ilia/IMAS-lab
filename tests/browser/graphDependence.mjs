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
const button=name=>page.getByRole("button",{name,exact:true});
const combo=name=>page.getByRole("combobox",{name,exact:true});
const run=async()=>{
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:90000});
 const [file]=await Promise.all([page.waitForEvent("download"),button("Скачать JSON").click()]);
 return JSON.parse(fs.readFileSync(await file.path(),"utf8"));
};
try{
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await combo("Выбор эксперимента").selectOption("study-uncertainty");
 await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Робастность",exact:true}).click();
 await combo("Тип нарушения").selectOption("dependenceRobust");
 for(const [name,value] of [["Размеры групп (через запятую)","1,1,1"],["u при X=0 (через запятую)","0.2,0.3,0.3"],["u при X=1 (через запятую)","0.8,0.7,0.7"],["Корреляции ρ (через запятую)","0,0,0"]])await page.getByRole("textbox",{name,exact:true}).fill(value);
 for(const [name,value] of [["Уровней интенсивности (0–1)","2"],["M — объём калибровки на закон","300"],["R — калибровок на точку","1"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
 await combo("Калибровка зависимости").selectOption("graph");
 await combo("Структура графа").selectOption("chain");
 await combo("Совместный тестовый закон").selectOption("chain");
 await page.getByRole("spinbutton",{name:"Остаточная TV относительно дерева",exact:true}).fill("0");
 const g=await run();assert.equal(g.records.length,2);
 assert.ok(g.records.every(r=>r.summary.length===4&&r.scope.graphResidualTrueUpper<1e-12));
 await button("Диагностика").click();
 await page.getByRole("heading",{name:"Графовая факторизация: рёбра и калибровка",exact:true}).waitFor();
 await page.getByRole("img",{name:"Дерево межгрупповых связей",exact:true}).waitFor();
 assert.equal(g.robustnessAnalyticsSchema,"robustness-p1-1");
 assert.ok(g.robustnessAnalytics.transitions.every(v=>v.scope==="R1_to_variant_same_current_observation"));
 await button("Данные и экспорт").click();
 const [view]=await Promise.all([page.waitForEvent("download"),button("Скачать выбранный контекст JSON").click()]);
 const context=JSON.parse(fs.readFileSync(await view.path(),"utf8"));assert.equal(context.schema,"robustness-p1-1");assert.ok(context.graph.nodes.length===3);
 await combo("Калибровка зависимости").selectOption("residualGlobal");
 await page.getByRole("spinbutton",{name:"Бюджет узлов глобального поиска",exact:true}).fill("3");
 const l=await run();assert.equal(l.records.length,2);assert.ok(l.records.every(r=>r.summary.length===3&&r.scope.globalCalls>0&&r.scope.globalGap>=0));
 assert.deepEqual(errors,[]);
 console.log("E2.21_BROWSER_ACCEPTANCE "+JSON.stringify({graph:true,global:true,records:4,export:true}));
}finally{await browser.close();}

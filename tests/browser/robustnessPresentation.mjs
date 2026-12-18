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
 await selectE2Mode(page,"Робастность");
 await page.getByRole("combobox",{name:"Тип нарушения"}).selectOption("drift");
 await page.getByRole("spinbutton",{name:"Уровней интенсивности (0–1)"}).fill("2");
 await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("2");
 const run=async()=>{await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:120000});};
 await run();
 await page.getByTestId("robust-profile-grid").waitFor();
 await page.getByTestId("robust-conclusion").waitFor();
 await page.getByTestId("robust-tv-intervals").waitFor();
 await page.getByTestId("robust-hidden-degradation").waitFor();
 await page.getByRole("button",{name:"Данные и экспорт",exact:true}).click();
 const [file]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Скачать выбранный контекст JSON",exact:true}).click()]);
 const out=JSON.parse(fs.readFileSync(await file.path(),"utf8"));assert.equal(out.viewSchema,"robustness-view-2");assert.equal(out.conclusion.operationalApproval,false);
 await page.getByRole("combobox",{name:"Тип нарушения"}).selectOption("compoundP2");
 await page.getByRole("spinbutton",{name:"P2: уровней на фактор"}).fill("2");
 await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("2");
 await run();
 await page.getByTestId("robust-p2-map").getByRole("button",{name:"P2: узел 3",exact:true}).click();
 assert.equal(await page.getByRole("combobox",{name:"P2: точка результатов"}).inputValue(),"3");
 await page.getByRole("combobox",{name:"P2: статус карты"}).selectOption("certificateScope");
 await page.getByRole("button",{name:"Профили и эффекты P2",exact:true}).click();
 await page.getByTestId("robust-factor-effects").waitFor();
 await page.getByTestId("robust-p2-matched").waitFor();
 const [f]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Скачать выбранный контекст P2 JSON",exact:true}).click()]);
 const v=JSON.parse(fs.readFileSync(await f.path(),"utf8"));assert.equal(v.viewSchema,"robustness-view-2");assert.equal(v.selection.case,3);assert.equal(v.operationalApproval,false);
 await page.getByRole("button",{name:"Данные и экспорт P2",exact:true}).click();
 await page.getByRole("heading",{name:"Первичные результаты и законы-свидетели",exact:true}).waitFor();
 assert.deepEqual(errors,[]);console.log("ROB_P1_BROWSER_ACCEPTANCE");
}finally{await browser.close();}

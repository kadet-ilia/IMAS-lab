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
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");
 await selectE2Mode(page,"Верификация");
 await page.getByRole("heading",{name:"Матрица верификации E2.20–E2.35",exact:true}).waitFor();
 assert.equal(await page.locator('input[type="file"]').count(),0);
 await page.getByTestId("p2-catalog-summary").waitFor();
 assert.equal(await page.locator("[data-review]").count(),6);
 const [catalogFile]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Экспорт исторического реестра JSON",exact:true}).click()]);
 const catalog=JSON.parse(fs.readFileSync(await catalogFile.path(),"utf8"));
 assert.equal(catalog.total,50);assert.equal(new Set(catalog.entries.map(r=>r.id)).size,50);assert.equal(catalog.scientificAcceptance,false);assert.equal(catalog.operationalApproval,false);
 assert.equal(Object.values(catalog.byArea).reduce((a,b)=>a+b,0),50);
 const registry=page.locator("summary").filter({hasText:"Реестр всех 50 этапов, источники и ограничения"});
 if(!await registry.locator("..").evaluate(e=>e.open))await registry.click();
 await page.getByRole("combobox",{name:"Статус исторического исследования"}).selectOption(catalog.entries[0].status);
 assert.equal(await page.locator("[data-stage]").count(),catalog.byStatus[catalog.entries[0].status]);
 await page.getByRole("button",{name:"Выполнить локальную проверку",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Локальные проверки завершены"}).waitFor({timeout:60000});
 await page.getByText("3 / 4",{exact:true}).waitFor();
 await page.getByRole("heading",{name:"Локальный протокол",exact:true}).waitFor();
 await page.getByText("not_run",{exact:true}).waitFor();
 await page.getByText("Не выполнялся",{exact:true}).waitFor();
 await page.route("**/e2-fixtures.json",r=>r.fulfill({contentType:"application/json",body:"{}"}));
 await page.getByRole("button",{name:"Выполнить локальную проверку",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Локальные проверки завершены"}).waitFor({timeout:60000});
 await page.getByText("failed",{exact:true}).waitFor();
 await page.getByText("2 / 4",{exact:true}).waitFor();
 assert.deepEqual(errors,[]);console.log("E2.35_BROWSER_ACCEPTANCE historical registry, runtime checks, bad fixture rejected");
}finally{await browser.close();}

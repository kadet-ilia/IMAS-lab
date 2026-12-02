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
import {REQUIRED_CHECKS} from "../../gui/src/automaticDecisions/verificationReport.js";
const page=await browser.newPage({viewport:{width:1491,height:1023}});
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const p={schema:"imas-e2-verification-v1",commit:"a".repeat(40),scientificAcceptance:false,operationalAcceptance:false,checks:REQUIRED_CHECKS.map(id=>({id,status:"not_run",command:"fixture only",exitCode:null,logSha256:null,metrics:null}))};
const payload=JSON.stringify(p),sha256=createHash("sha256").update(payload).digest("hex");
const upload=async v=>page.getByLabel("Отчёт итоговой верификации",{exact:true}).setInputFiles({name:"fixture.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(v))});
try{
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");
 await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Верификация",exact:true}).click();
 await page.getByRole("heading",{name:"Матрица верификации E2.20–E2.35",exact:true}).waitFor();
 await upload({payload,sha256});await page.getByRole("status").filter({hasText:"Целостность протокола проверена"}).waitFor();
 await page.getByText("0 / 9",{exact:true}).waitFor();
 assert.equal(await page.locator("main .r27-table tbody tr").count(),25);
 await upload({payload:payload+" ",sha256});await page.getByRole("alert").filter({hasText:"Нарушена целостность"}).waitFor();
 assert.deepEqual(errors,[]);console.log("E2.35_BROWSER_ACCEPTANCE complete registry, partial report, corrupt report rejected");
}finally{await browser.close();}

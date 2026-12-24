import {experimentById} from "../../gui/src/experimentCatalog.js";
import {selectE2Mode,selectE2Route,assertNoE2Services,selectE2Analysis} from "./e2Navigation.mjs";
import {seedHistoricalBatch} from "./historicalBatchFixture.js";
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
// Use a single live browser context: closing the first context can terminate
// the bundled single-process Chromium before the rest of the smoke tests.
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, reducedMotion:"reduce" });
const page = await context.newPage();
async function checkTabBrand() {
  const icon = page.locator('head link[rel="icon"]');
  if (await page.title() !== "IMAS" || await icon.count() !== 1 || await icon.getAttribute("href") !== "/imas.svg")
    throw Error("Unexpected IMAS tab title or icon on " + page.url());
  const loaded = await icon.evaluate(async link => {
    const image = new Image();
    image.src = link.href;
    await image.decode();
    return image.naturalWidth > 0;
  });
  if (!loaded) throw Error("IMAS favicon failed to load");
}
const threeCDN="https://cdn.jsdelivr.net/**";
await page.route(threeCDN,route=>route.abort());
// Root route, shared themes, fallback when Three.js is unavailable, and return.
await page.goto("http://127.0.0.1:4173/",{waitUntil:"domcontentloaded"});
await page.waitForURL(url=>url.pathname==="/intro.html");
await page.locator("#entryBtn").waitFor();
await checkTabBrand();
await page.waitForFunction(()=>document.documentElement.dataset.sketch==="emerald");
if(await page.locator("#imas-app").count())throw Error("Workspace mounted on the landing");
for(const id of ["neon","light","mono","obsidian","emerald"]){
  await page.locator("#themeToggle").click();
  await page.waitForFunction(id=>document.documentElement.dataset.sketch===id&&localStorage.getItem("imas.ui.theme")===id,id);
}
await page.locator("#themeToggle").click();
await page.waitForFunction(()=>document.documentElement.dataset.sketch==="neon");
// The same DOM must survive the handoff; only a tile click may open a workspace.
if(await page.locator("#handoffVariant").count())throw Error("Obsolete transition selector on the landing");
await page.evaluate(()=>{
  window.__pickerDocumentSentinel="same-document";
  window.__previewSeen=false;
  const catalog=document.querySelector("#handoff");
  new MutationObserver(()=>{if(!catalog.hidden&&!catalog.classList.contains("carousel-ready"))window.__previewSeen=true;}).observe(catalog,{attributes:true});
});
await page.locator("#entryBtn").click();
const pickerURL=url=>url.pathname==="/intro.html"&&url.searchParams.get("view")==="experiments";
await page.waitForURL(pickerURL,{timeout:30000});
await checkTabBrand();
await page.locator("#handoff.catalog-ready").waitFor();
await page.getByRole("heading",{name:"Выбор эксперимента",exact:true}).waitFor();
if(await page.evaluate(()=>window.__previewSeen))throw Error("Intermediate preview appeared before the interactive carousel");
if(await page.locator("#handoffCanvas,#hoProgress,#hoStatus").count())throw Error("Obsolete handoff elements remain");
if(await page.evaluate(()=>window.__pickerDocumentSentinel)!=="same-document")throw Error("The completed picker was replaced");
if(await page.locator("html").getAttribute("data-sketch")!=="neon")throw Error("Theme was lost during landing handoff");
if(await page.locator("#imas-experiment-select").count())throw Error("Workspace unexpectedly mounted in the picker");
const cards=page.locator("#hoPreview .previewTile");
if(await cards.count()!==7)throw Error("Expected seven experiments");
const article=page.locator("#hoArticle");
const definitions=[
  ["E1","trace","Математическая модель интеллектуальной мультиагентной системы"],
  ["E2","study-uncertainty","Модель распределённой поддержки принятия решений"],
  ["E3","study-probgraph","Графо-вероятностная модель реализации угроз"],
  ["E4","study-petri","Формальное моделирование"],
  ["E5","study-cascade","Метод оценки рисков нарушения функционирования"],
  ["E7","t3","Метод статистически обоснованного управления доверием"],
  ["E6","study-misinformation","Метод оценки рисков нарушения процессов коллективного принятия решений"],
];
const variants=["rail","orbital","coverflow","drum","helix"];
const carouselPicker=page.locator("#pickerVariant");
const selectExperiment=async id=>{
  await page.getByRole("button",{name:"Выбрать "+id,exact:true}).click();
  await page.waitForFunction(id=>window.IMASPicker.stats().front===Number(id.slice(1))-1&&window.IMASPicker.stats().selected===id&&window.IMASPicker.stats().settled,id);
};
for(const variant of variants){
  await carouselPicker.selectOption(variant);
  await page.waitForFunction(v=>window.IMASPicker.stats().variant===v&&document.querySelector("#pickerScene").dataset.variant===v,variant);
  await selectExperiment("E6");
  await article.getByRole("heading",{name:/^Метод оценки рисков нарушения процессов коллективного принятия решений/}).waitFor();
  await selectExperiment("E1");
  await page.locator("#pickerTilt").click();
  if(await page.locator("#pickerTilt").getAttribute("aria-pressed")!=="true")throw Error("Tilt control "+variant);
  await page.locator("#pickerTilt").click();
}
await carouselPicker.selectOption("rail");
for(const [id,,title] of definitions){
  await selectExperiment(id);
  await article.getByRole("heading",{name:new RegExp("^"+title)}).waitFor();
  for(const field of ["Цель исследования","Реквизиты публикации"])await article.getByText(field,{exact:true}).waitFor();
  for(const field of ["Связь с экспериментом","Оцениваемые показатели"])if(await article.getByText(field,{exact:true}).count())throw Error("Deprecated article field "+field);
  const url=new URL(await page.locator("#pickerOpenExperiment").getAttribute("href"));
  if(url.pathname!=="/workspace.html"||url.searchParams.get("experiment")!==id||url.searchParams.get("theme")!=="neon")throw Error("Wrong experiment link "+id);
}
await selectExperiment("E1");
// A side card hover changes the permanent passport without navigating.
await page.locator('.previewTile[data-experiment="E2"]').dispatchEvent("pointerenter",{pointerType:"mouse"});
await article.getByRole("heading",{name:/^Модель распределённой поддержки принятия решений/}).waitFor();
await selectExperiment("E1");
for(const id of ["light","mono","obsidian","emerald"]){
  await page.locator("#hoTheme").click();
  await page.waitForFunction(id=>document.documentElement.dataset.sketch===id&&localStorage.getItem("imas.ui.theme")===id,id);
}
await page.waitForFunction(()=>new URL(document.querySelector("#pickerOpenExperiment").href).searchParams.get("theme")==="emerald");
await page.emulateMedia({reducedMotion:"no-preference"});
const before=await page.evaluate(()=>window.IMASPicker.stats().field.frames);
await page.mouse.move(70,160);
await page.waitForFunction(before=>{const f=window.IMASPicker.stats().field;return f.frames>before+2&&f.nodes>=30&&f.edges>0&&f.peak>0;},before);
await page.emulateMedia({reducedMotion:"reduce"});
for(const width of [1920,1280,800,390]){
  await page.setViewportSize({width,height:900});
  for(const variant of variants){
    await carouselPicker.selectOption(variant);
    await selectExperiment("E7");
    await page.waitForFunction(v=>{const s=document.querySelector("#pickerScene");return s.dataset.renderedVariant===v&&s.dataset.renderedSize===s.clientWidth+"x"+s.clientHeight;},variant);
    const geometry=await page.evaluate(()=>{
      const grid=document.querySelector("#hoPreview").getBoundingClientRect(),panel=document.querySelector("#hoArticle").getBoundingClientRect();
      const stage=document.querySelector("#pickerScene").getBoundingClientRect(),card=document.querySelector(".previewTile.pickerFront").getBoundingClientRect();
      return {overflow:document.documentElement.scrollWidth>innerWidth+2,
        overlap:grid.left<panel.right-1&&grid.right>panel.left+1&&grid.top<panel.bottom-1&&grid.bottom>panel.top+1,
        horizontalClip:grid.left<0||grid.right>innerWidth+1||panel.left<0||panel.right>innerWidth+1,
        cardClip:card.left<stage.left-4||card.right>stage.right+4||card.top<stage.top-4||card.bottom>stage.bottom+4};
    });
    if(geometry.overflow||geometry.overlap||geometry.horizontalClip||geometry.cardClip)throw Error("Carousel layout: "+variant+" "+width+" "+JSON.stringify(geometry));
  }
}
await page.setViewportSize({width:1280,height:720});
await carouselPicker.selectOption("helix");
await page.reload({waitUntil:"domcontentloaded"});
await page.locator("#handoff.carousel-ready").waitFor();
if(await carouselPicker.inputValue()!=="helix")throw Error("Carousel preference lost on reload");
for(const [id,tab] of definitions){
  await selectExperiment(id);
  await page.locator("#pickerOpenExperiment").click();
  await page.waitForURL(url=>url.pathname==="/workspace.html"&&url.searchParams.get("experiment")===id,{timeout:30000});
  await page.waitForFunction(tab=>document.querySelector("#imas-experiment-select")?.value===tab,tab);
  if(id==="E1"){
    for(const name of ["Deep Obsidian","Emerald CyberSec","Neon Grid","Porcelain","Mono Research"]){
      await page.getByRole("radio",{name,exact:true}).click();
      await page.waitForFunction(name=>document.querySelector('[role="radio"][aria-label="'+name+'"]')?.getAttribute("aria-checked")==="true",name);
      // Theme morph intentionally interpolates surfaces for 450ms. Assert the settled colors, not the preceding animation frame.
      await page.waitForFunction(()=>{
        const root=getComputedStyle(document.documentElement),node=document.createElement("span");
        const color=key=>{node.style.color=root.getPropertyValue(key).trim();return getComputedStyle(node).color;};
        document.body.append(node);
        try{
          const surface=color("--bg-panel-solid"),bg=color("--bg-deep");
          return [".topbar",".workspace > aside.sidebar",".workspace > main.content"].every((sel,i)=>{
            const element=document.querySelector(sel);
            return element&&getComputedStyle(element).backgroundColor===(i===2?bg:surface);
          });
        }finally{node.remove();}
      },{},{timeout:4000});
      const result=await page.evaluate(()=>{
        const root=getComputedStyle(document.documentElement);
        const roles=[["--wb-accent","--accent"],["--wb-selection","--accent"],["--wb-bg","--bg-deep"],["--wb-surface","--bg-panel-solid"],["--wb-focus","--accent"]];
        const mismatched=roles.filter(([a,b])=>root.getPropertyValue(a).trim()!==root.getPropertyValue(b).trim());
        const normalize=value=>{const el=document.createElement("span");el.style.color=value;document.body.append(el);const color=getComputedStyle(el).color;el.remove();return color;};
        const expected=normalize(root.getPropertyValue("--bg-panel-solid").trim());
        const surfaces=[".topbar",".workspace > aside.sidebar",".workspace > main.content"].map(selector=>{
          const el=document.querySelector(selector);
          return [selector,el?getComputedStyle(el).backgroundColor:null,selector.endsWith("main.content")?normalize(root.getPropertyValue("--bg-deep").trim()):expected];
        });
        return {mismatched,surfaces};
      });
      if(result.mismatched.length||result.surfaces.some(([,actual,expected])=>actual!==expected))throw Error("Theme chrome mismatch "+name+" "+JSON.stringify(result));
    }
    await page.getByRole("radio",{name:"Emerald CyberSec",exact:true}).click();
    await page.waitForFunction(()=>document.documentElement.dataset.sketch==="emerald");
  }
  if(await page.locator("html").getAttribute("data-sketch")!=="emerald")throw Error("Theme lost at "+id);
  await page.locator(".topbar").getByRole("button",{name:"Открыть каталог экспериментов",exact:true}).click();
  await page.waitForURL(pickerURL);
  await page.locator("#handoff.catalog-ready").waitFor();
  if(!await page.evaluate(()=>window.imasCatalogDirect))throw Error("Direct picker replayed the scene");
  await cards.first().waitFor();
}
await page.locator("#hoHome").click();
await page.waitForURL(url=>url.pathname==="/intro.html"&&!url.searchParams.has("view"));
await page.waitForFunction(()=>document.documentElement.dataset.sketch==="emerald");
await page.locator("#entryBtn").click();
await page.waitForURL(pickerURL,{timeout:30000});
await cards.first().waitFor();
if(await page.locator("html").getAttribute("data-sketch")!=="emerald")throw Error("Theme was lost during repeated entry");
await page.reload({waitUntil:"domcontentloaded"});
await page.locator("#handoff.catalog-ready").waitFor();
await page.goto("http://127.0.0.1:4173/experiments.html",{waitUntil:"domcontentloaded"});
await page.waitForURL(pickerURL);
await page.locator("#handoff.catalog-ready").waitFor();
await page.unroute(threeCDN);
await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
await page.setViewportSize({width:1491,height:1023});
await page.emulateMedia({reducedMotion:"no-preference"});
console.log("IMAS_LANDING_ACCEPTANCE direct catalog, 5 carousel layouts, neural field, 5 themes, 7 article routes, return and reload");
await page.addInitScript(()=>sessionStorage.setItem("imas-e2-presentation-v1","detailed"));
const errors = [];
const warnings = [];
const apiCalls=[];
page.on("request",request=>{if(new URL(request.url()).pathname.startsWith("/api/"))apiCalls.push(request.url());});
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
  if (message.type() === "warning") warnings.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

await page.goto("http://127.0.0.1:4173/?workspace=1", { waitUntil: "domcontentloaded", timeout: 30000 });
await page.waitForURL(url=>url.pathname==="/workspace.html");
await checkTabBrand();
try {
  await page.getByText("Динамика решений и оценок").waitFor({ timeout: 30000 });
} catch (error) {
  const diagnostic = await page.evaluate(() => ({
    title: document.title,
    url: location.href,
    body: document.body?.innerText?.slice(0, 1200),
    scriptSrcs: Array.from(document.scripts, node => node.src),
    root: document.getElementById("root")?.outerHTML?.slice(0, 1500)
  }));
  console.error("IMAS_BROWSER_BOOT_DIAGNOSTIC", JSON.stringify({diagnostic, errors, warnings}));
  throw error;
}

const standardHeading = "Экспериментально-исследовательский стенд интеллектуальной мультиагентной системы поддержки принятия решений по обеспечению кибербезопасности";
async function assertStandardWorkspace(section) {
  const workspace = page.locator(".workspace");
  const structure = await workspace.evaluate(el => ({
    children:[...el.children].map(x=>({tag:x.tagName.toLowerCase(),sidebar:x.classList.contains("sidebar"),content:x.classList.contains("content")})),
    display:getComputedStyle(el).display,
    columns:getComputedStyle(el).gridTemplateColumns
  }));
  if(structure.children.length!==2 ||
     structure.children[0].tag!=="aside" || !structure.children[0].sidebar ||
     structure.children[1].tag!=="main" || !structure.children[1].content) {
    throw Error(section+": workspace must contain two direct siblings <aside.sidebar> + <main.content>: "+JSON.stringify(structure));
  }
  const aside = await workspace.locator(":scope > aside.sidebar").boundingBox();
  const main = await workspace.locator(":scope > main.content").boundingBox();
  if(!aside||!main||aside.width<150||main.width<350||main.x<aside.x+aside.width-2){
    throw Error(section+": workspace columns are not adjacent: "+JSON.stringify({aside,main}));
  }
  if((await page.locator("h1").count())!==1 ||
     (await page.locator("h1").first().getAttribute("title"))!==standardHeading){
    throw Error(section+": the only h1 must be the unified laboratory heading");
  }
  if(!(await workspace.locator(":scope > main.content > nav.r27-experiment-navigation").count())){
    throw Error(section+": experiment navigation must be inside the content sibling");
  }
}
await assertStandardWorkspace("Расчет доверия");
const titleGeometry=await page.locator(".topbar").evaluate(el=>{
 const brand=el.querySelector(".brand h1"),toolbar=el.querySelector(".toolbar");
 const a=brand.getBoundingClientRect(),b=toolbar.getBoundingClientRect(),bar=el.getBoundingClientRect();
 const select=document.getElementById("imas-experiment-select");
 return {
  text:brand.innerText.replace(/\s+/g," ").trim(),left:a.left,right:a.right,top:a.top,bottom:a.bottom,
  toolbarLeft:b.left,toolbarTop:b.top,toolbarRight:b.right,toolbarBottom:b.bottom,barLeft:bar.left,barRight:bar.right,barTop:bar.top,barBottom:bar.bottom,
  scrollWidth:brand.scrollWidth,clientWidth:brand.clientWidth,scrollHeight:brand.scrollHeight,clientHeight:brand.clientHeight,
  font:getComputedStyle(brand).fontSize,
  selectFont:getComputedStyle(select).fontSize,
  labelFont:getComputedStyle(select.closest("label")).fontSize,
  optionFont:getComputedStyle(select.options[0]).fontSize
 };
});
if(titleGeometry.text!==standardHeading||
 (titleGeometry.right>titleGeometry.toolbarLeft+2 && titleGeometry.left<titleGeometry.toolbarRight-2 &&
  titleGeometry.bottom>titleGeometry.toolbarTop+2 && titleGeometry.top<titleGeometry.toolbarBottom-2)||
 titleGeometry.top<titleGeometry.barTop-2||titleGeometry.bottom>titleGeometry.barBottom+2||
 titleGeometry.scrollWidth>titleGeometry.clientWidth+2||
 titleGeometry.scrollHeight>titleGeometry.clientHeight+2||
 !await page.locator(".topbar #imas-experiment-select").isVisible()){
 throw Error("Unified IMAS-Lab header or study picker is clipped: "+JSON.stringify(titleGeometry));
}
// A4/B2/C1/D4 browser regression checks.
await page.emulateMedia({reducedMotion:"no-preference"});
const redesignHeader=page.locator(".topbar");
await redesignHeader.getByRole("heading",{name:standardHeading,level:1,exact:true}).waitFor();
if(await redesignHeader.locator(".brand-core .brand-agent").count()!==6 || await redesignHeader.locator(".brand-core .brand-packet").count()!==9)throw Error("A4 graph incomplete");
await page.waitForFunction(()=>document.querySelector(".stand-letter")?.getAnimations().length>0);
const samples=await redesignHeader.locator(".stand-letter").evaluateAll(letters=>{
 const anim=letters.flatMap(letter=>letter.getAnimations());
 for(const a of anim){a.pause();a.currentTime=100;}
 const first=letters.filter(x=>Number(getComputedStyle(x).opacity)>.9).length;
 for(const a of anim)a.currentTime=6000;
 const full=letters.filter(x=>Number(getComputedStyle(x).opacity)>.9).length;
 for(const a of anim)a.currentTime=13900;
 const blank=letters.filter(x=>Number(getComputedStyle(x).opacity)>.05).length;
 for(const a of anim){a.currentTime=0;a.play();}
 return {first,full,blank,total:letters.length};
});
if(samples.first>=samples.total||samples.full!==samples.total||samples.blank!==0)throw Error("B2 phases incorrect: "+JSON.stringify(samples));
const dotMatrix=redesignHeader.locator(".topbar-dot-matrix");
await page.waitForFunction(()=>document.querySelector(".topbar-dot-matrix")?.width>300);
await redesignHeader.evaluate(node=>node.dispatchEvent(new PointerEvent("pointerleave")));
await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const baselineDots=await dotMatrix.evaluate(node=>node.toDataURL());
await dotMatrix.evaluate(node=>{const r=node.getBoundingClientRect();node.parentElement.dispatchEvent(new PointerEvent("pointermove",{pointerType:"mouse",clientX:r.left+r.width*.5,clientY:r.top+r.height*.5}));});
await page.waitForFunction(before=>document.querySelector(".topbar-dot-matrix").toDataURL()!==before,baselineDots);
await redesignHeader.evaluate(node=>node.dispatchEvent(new PointerEvent("pointerleave")));
await page.waitForFunction(before=>document.querySelector(".topbar-dot-matrix").toDataURL()===before,baselineDots);
const pauseMotion=redesignHeader.getByRole("button",{name:"Отключить анимацию верхней панели"});
await pauseMotion.click();
await page.waitForFunction(()=>document.querySelector(".topbar")?.dataset.motion==="still"&&[...document.querySelectorAll(".stand-letter")].every(el=>Number(getComputedStyle(el).opacity)===1));
await pauseMotion.click();
await page.emulateMedia({reducedMotion:"reduce"});
await page.waitForFunction(()=>document.querySelector(".topbar")?.dataset.motion==="still");
if(!await pauseMotion.isDisabled())throw Error("Reduced motion must take precedence");
// Restore the original browser motion policy; freeze only the header for later screenshots.
await page.emulateMedia({reducedMotion:"no-preference"});
await page.waitForFunction(()=>document.querySelector(".topbar")?.dataset.motion==="animated");
await pauseMotion.click();
const redesignPicker=redesignHeader.getByRole("radiogroup",{name:"Эскиз оформления"});
if(await redesignPicker.getByRole("radio").count()!==5 || await redesignPicker.locator(".sketch-preview-chart").count()!==5)throw Error("D4 miniatures missing");
await redesignHeader.getByRole("button",{name:"Автоматическая тема"}).click();
for (const colorScheme of ["dark","light"]) {
  await page.emulateMedia({colorScheme});
  await page.waitForFunction(mode=>document.documentElement.dataset.theme===mode,colorScheme);
}
for(const [label,s,t] of [["Deep Obsidian","obsidian","dark"],["Emerald CyberSec","emerald","light"],["Neon Grid","neon","dark"],["Mono Research","mono","light"],["Porcelain","light","light"]]){
  const button=redesignPicker.getByRole("radio",{name:label,exact:true});
  await button.click();
  await page.waitForFunction(([s,t])=>document.documentElement.dataset.sketch===s&&document.documentElement.dataset.theme===t&&localStorage.getItem("imas.ui.theme")===s,[s,t]);
  if(await button.getAttribute("aria-checked")!=="true")throw Error("Invalid theme selection: "+label);
}
await redesignPicker.getByRole("radio",{name:"Porcelain",exact:true}).press("ArrowRight");
await page.waitForFunction(()=>document.documentElement.dataset.sketch==="mono");
await redesignPicker.getByRole("radio",{name:"Deep Obsidian",exact:true}).click();
await page.emulateMedia({colorScheme:"light"});
if(await page.locator("html").getAttribute("data-theme")!=="dark")throw Error("Explicit theme overridden");
await redesignPicker.getByRole("radio",{name:"Porcelain",exact:true}).click();
// Global ink: live gradient movement on actual toolbar and dynamically mounted controls.
const inkButton=redesignHeader.getByRole("button",{name:"Новый сид",exact:true});
await inkButton.scrollIntoViewIfNeeded();
const inkRect=await inkButton.boundingBox();
if(!inkRect||inkRect.width<10)throw Error("Ink test button is not visible");
await page.mouse.move(inkRect.x+inkRect.width*.2,inkRect.y+inkRect.height*.35);
await page.waitForFunction(()=>document.querySelector('[data-imas-ink-active]')?.style.getPropertyValue("--imas-ink-strength")>.8);
const inkFirst=await inkButton.evaluate(el=>({image:getComputedStyle(el).backgroundImage,x:parseFloat(el.style.getPropertyValue("--imas-ink-x")),angle:el.style.getPropertyValue("--imas-ink-angle")}));
await page.mouse.move(inkRect.x+inkRect.width*.8,inkRect.y+inkRect.height*.65,{steps:6});
await page.waitForFunction(first=>{const el=document.querySelector('[data-imas-ink-active]');return el&&parseFloat(el.style.getPropertyValue("--imas-ink-x"))>first+30},inkFirst.x);
const inkSecond=await inkButton.evaluate(el=>({image:getComputedStyle(el).backgroundImage,angle:el.style.getPropertyValue("--imas-ink-angle")}));
if(!inkFirst.image.includes("radial-gradient")||!inkSecond.image.includes("conic-gradient")||inkFirst.image===inkSecond.image||inkFirst.angle===inkSecond.angle)throw Error("Ink gradient does not follow cursor");
await page.mouse.move(0,Math.min(inkRect.y+inkRect.height+80,900));
await page.waitForFunction(()=>!document.querySelector('[data-imas-ink-active]'));
await page.evaluate(()=>{
 const host=document.createElement("div");host.id="ink-test-fixture";
 host.innerHTML='<button type="button" id="ink-dynamic">Ink test</button><button type="button" disabled id="ink-disabled">Disabled</button>';
 document.body.append(host);
 const b=host.querySelector("#ink-dynamic");
 b.style.backgroundImage="linear-gradient(90deg,red,blue)";
 b.addEventListener("click",()=>b.dataset.clicked="yes");
});
const dynamicInk=page.locator("#ink-dynamic");
const dispatchInk=(locator)=>locator.evaluate(el=>{const r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent("pointermove",{bubbles:true,pointerType:"mouse",clientX:r.left+r.width/2,clientY:r.top+r.height/2}));});
await dispatchInk(dynamicInk);
await page.waitForFunction(()=>document.querySelector("#ink-dynamic").hasAttribute("data-imas-ink-active"));
if(!await dynamicInk.evaluate(el=>getComputedStyle(el).backgroundImage.includes("linear-gradient")))throw Error("Ink replaced existing gradient");
await dynamicInk.evaluate(el=>el.click());
if(await dynamicInk.getAttribute("data-clicked")!=="yes")throw Error("Ink intercepted button activation");
await page.emulateMedia({reducedMotion:"reduce"});
await page.waitForFunction(()=>!document.querySelector('[data-imas-ink-active]'));
await dispatchInk(dynamicInk);
if(await dynamicInk.getAttribute("data-imas-ink-active")!==null)throw Error("Ink ignores reduced motion");
await page.emulateMedia({reducedMotion:"no-preference"});
await dispatchInk(page.locator("#ink-disabled"));
if(await page.locator("#ink-disabled").getAttribute("data-imas-ink-active")!==null)throw Error("Disabled button animated");
await page.evaluate(()=>document.querySelector("#ink-test-fixture")?.remove());
const trustSummary=page.locator(".trust-summary-table tbody tr");
if((await trustSummary.count())!==4)throw Error("One-run results must contain four shared trust methods");
const trustNames=await trustSummary.locator("td:first-child").allTextContents();
const expectedTrust=[
 ["arithmetic_mean","M1 — Арифметическое среднее"],
 ["trust_weighted_mean","M2 — Среднее с учётом доверия"],
 ["trimmed_unweighted","M3 — Покоординатное усечённое среднее без доверительных весов (робастный метод)"],
 ["proposed_robust","M4 — Доверительно-усечённое среднее (комбинированный метод)"]
];
const actualTrust=await trustSummary.evaluateAll(rows=>rows.map(r=>[r.dataset.method,r.cells[0].textContent.trim()]));
if(JSON.stringify(actualTrust)!==JSON.stringify(expectedTrust))
 throw Error("One-run table method identity or definition mismatch: "+JSON.stringify(actualTrust));

// UP-02: editing is transactional. Replacing N or T must never mutate f, trim,
// attack start, or other fields, including during intermediate typing.
const inputN=page.getByRole("spinbutton",{name:"N — число легитимных агентов"});
const inputF=page.getByRole("spinbutton",{name:"f — число византийских агентов"});
const inputT=page.getByRole("spinbutton",{name:"Число шагов (T)"});
const inputAttack=page.getByRole("spinbutton",{name:"Время начала атаки (шаг)"});
const initialF=await inputF.inputValue(),initialAttack=await inputAttack.inputValue();
await inputN.fill("15");await inputN.press("Tab");
if((await inputN.inputValue())!=="15"||(await inputF.inputValue())!==initialF)
 throw Error("UP-02: editing N silently rewrote f");
await inputN.fill("50");await inputN.press("Tab");
await inputT.fill("3"); // Temporary intermediate input, without committing it.
await inputT.fill("300");await inputT.press("Tab");
if((await inputT.inputValue())!=="300"||(await inputAttack.inputValue())!==initialAttack)
 throw Error("UP-02: editing T silently rewrote attack_start_step");
await inputT.fill("200");await inputT.press("Tab");
// NZ-10: invalid numeric input must show a durable error and preserve old value.
await inputN.fill("7.5");await inputN.press("Tab");
await page.locator(".imas-validation-error").getByText("Недопустимое значение N", {exact:false}).waitFor();
if((await inputN.inputValue())!=="50")throw Error("NZ-10: fractional N committed");
if(!(await page.locator(".imas-validation-error").count()))throw Error("NZ-10: validation error lost on blur");
await inputN.fill("13");await inputN.press("Escape");
if((await inputN.inputValue())!=="50")throw Error("NZ-10: Escape committed discarded value");
if((await page.locator(".imas-validation-error").count()))throw Error("NZ-10: stale error after Escape");
await inputN.fill("16");await inputN.press("Enter");
if((await inputN.inputValue())!=="16")throw Error("NZ-10: Enter did not commit valid N");
await inputN.fill("50");await inputN.press("Tab");



// Compare the actual structural shell and computed design tokens, not only class names.
async function pageChromeSnapshot(){
 return await page.locator(".workspace").evaluate(workspace=>{
  const sidebar=workspace.querySelector(":scope > aside.sidebar");
  const content=workspace.querySelector(":scope > main.content");
  const nav=content?.querySelector(":scope > nav.r27-experiment-navigation");
  const heading=content?.querySelector(":scope > details.imas-experiment-heading");
  const progress=content?.querySelector(":scope > .progress-strip");
  const e2 = content?.querySelector(":scope > .e2-result-layout");
  const overview=e2?.querySelector(".e2-disclosure .r27-study-topline > .r27-topology-full")||content?.querySelector(":scope > .trust-overview-grid")||
    content?.querySelector(":scope > .r27-study-topline > .r27-topology-full");
  const topology=overview?.querySelector(":scope > section.r27-replay");
  const graph=topology?.querySelector(".r27-playback-svg")?.getBoundingClientRect();
  if(!graph || graph.width<=0 || Math.abs(graph.width-graph.height)>1){
    throw Error("Expected a square playback SVG in "+content.dataset.study+": "+JSON.stringify(graph));
  }
  const summary=overview?.querySelector(":scope > section.panel")||
    content?.querySelector(":scope > .r27-study-topline > section.r27-summary-panel")||
    (e2||content)?.querySelector(":scope > section.r27-summary-panel");
  const kpis=(e2||content)?.querySelector(":scope > .kpi-grid");
  const controls=sidebar?.querySelector(":scope > button.run-button");
  if(!sidebar||!content||!nav||!heading||!progress||!topology||!summary||!kpis||!controls){
   throw Error("Missing unified experiment shell element: "+JSON.stringify({sidebar:!!sidebar,content:!!content,nav:!!nav,heading:!!heading,progress:!!progress,topology:!!topology,summary:!!summary,kpis:!!kpis,controls:!!controls}));
  }
  const css=(node,names)=>Object.fromEntries(names.map(x=>[x,getComputedStyle(node)[x]]));
  const box=node=>{const r=node.getBoundingClientRect();return {width:r.width,height:r.height,x:r.x,y:r.y}};
  const childNames=node=>Array.from(node.children).map(x=>x.tagName.toLowerCase()+"."+(x.className&&typeof x.className==="string"?x.className.split(/\s+/).sort().join("."):""));
  return {
   workspace:css(workspace,["display","gridTemplateColumns"]),
   sidebarClass:sidebar.className.split(/\s+/).sort().join(" "),
   contentClass:content.className.split(/\s+/).sort().join(" "),
   sidebar:css(sidebar,["display","gridTemplateRows","backgroundColor","borderRightWidth"]),
   content:css(content,["display","overflowY","paddingLeft","paddingRight","backgroundColor"]),
   nav:css(nav,["display","paddingTop","paddingBottom","backgroundColor","borderBottomWidth","position"]),
   heading:css(heading,["display","paddingLeft","paddingTop","marginBottom"]),
   headingChildren:Array.from(heading.children).map(x=>x.tagName.toLowerCase()+"."+x.className),
   headingTitle:css(heading.querySelector("h2"),["fontSize","fontWeight","lineHeight","color"]),
   progress:css(progress,["minHeight","paddingTop","paddingBottom"]),
   overview:css(overview,["display","gridTemplateColumns","gap"]),
   topology:css(topology,["paddingTop","paddingLeft","borderRadius"]),
   summary:css(summary,["borderRadius","backgroundColor","borderTopWidth"]),
   summaryParts:childNames(summary),
   kpiClass:kpis.className.includes("kpi-grid"),
   kpiCount:kpis.querySelectorAll(":scope > .kpi").length,
   kpiParts:childNames(kpis.querySelector(":scope > .kpi")),
   sidebarParts:childNames(sidebar).slice(0,2),
   mainParts:childNames(content).slice(0,3),
   geometry:{sidebar:box(sidebar),content:box(content),nav:box(nav),heading:box(heading),topology:box(topology),summary:box(summary),kpis:box(kpis)}
  };
 });
}
const baselineChrome=await pageChromeSnapshot();
if(baselineChrome.kpiCount!==4)throw Error("Trust must have four KPI cards");
const navSignature=()=>page.locator('main.content > nav.r27-experiment-navigation').evaluate(node=>Array.from(node.children).filter(child=>!child.classList?.contains("r27-export-control")).map(child=>({tag:child.tagName.toLowerCase(),className:typeof child.className==="string"?child.className:"",role:child.getAttribute("role"),type:child.getAttribute("type")})));
const trustNavigation=await navSignature();
const toolbarSignature=()=>page.locator(".topbar .toolbar").evaluate(node=>Array.from(node.children).map(child=>({tag:child.tagName.toLowerCase(),className:child.className||"",title:child.title||""})));
const trustToolbar=await toolbarSignature();
// All five trust modes must preserve the shared page shell.
const modeGroup=page.getByRole("group",{name:"Режим эксперимента"});
const trustModes=[["trace","Динамика доверия и выявление нарушителей"],["mc","Монте-Карло"],["sensitivity","Чувствительность"],["stability","Устойчивость и точность"],["data","Данные"]];
if((await modeGroup.getByRole("button").count())!==trustModes.length)throw Error("Five trust mode buttons must be visible");
for(const [id,name] of trustModes){
  const button=modeGroup.getByRole("button",{name,exact:true});
  await button.click();
  if((await button.getAttribute("aria-pressed"))!=="true")throw Error("Trust mode did not become active: "+name);
  if((await page.getByRole("combobox",{name:"Выбор эксперимента"}).inputValue())!=="trace")throw Error("Trust mode switch changed main experiment");
  if(JSON.stringify(await navSignature())!==JSON.stringify(trustNavigation))throw Error("Main navigation changed when switching trust mode: "+name);
  if((await page.locator("main[data-study='trust'] > .imas-experiment-heading").count())!==1)throw Error("Trust heading missing after mode switch: "+name);
  await assertStandardWorkspace(name);
  if(id==="stability"){
   await page.getByText("Устойчивость по Ляпунову и точность коллективных оценок").waitFor();
   const header=page.locator(".lyapunov-study .tab-action");
   if((await header.getByText("Четыре метода:",{exact:false}).count())!==1||
      (await header.getByText("Цель:",{exact:false}).count())!==1)
     throw Error("Research description and goal must be inside tab-action");
   if((await page.locator(".lyapunov-study > p.r27-note").count())!==0)
     throw Error("Research description must not be split outside tab-action");
   if((await page.getByRole("spinbutton",{name:"Коэффициент обратной связи k"}).count())!==1)
    throw Error("Stability tab must expose Lyapunov feedback control");
   if((await page.getByText("Динамическая активность атаки").count())!==1)
    throw Error("Stability tab must expose an attack phase editor");
  }
}
// Lyapunov: real Web Worker run and export, not merely static JSX verification.
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Устойчивость и точность"}).click();
const stepInput=page.getByRole("spinbutton",{name:"Число шагов (T)"});
await stepInput.fill("40");await stepInput.press("Tab");
// "Время начала атаки" is the interval A between phases.
const gapInput=page.getByRole("spinbutton",{name:"Время начала атаки (шаг)"});
await gapInput.fill("5");await gapInput.press("Tab");
await page.getByRole("spinbutton",{name:"Число прогонов устойчивости"}).fill("1");
await page.getByRole("button",{name:"Типовой профиль on–off–усиление"}).click();
// A sixth and seventh phase must use T=(M+1)*A, independently of manual T.
for(const phase of [6,7]){
 await page.getByRole("button",{name:/Добавить фазу/}).click();
 if((await page.getByRole("spinbutton",{name:"Начало фазы "+phase}).count())!==1)
  throw Error("Cannot add phase "+phase);
 if((await stepInput.inputValue())!==String((phase+1)*5))
  throw Error("Automatic T must be (phase count + 1)*attack interval A");
}
if((await page.getByRole("spinbutton",{name:"Начало фазы 6"}).inputValue())!=="26"||
   (await page.getByRole("spinbutton",{name:"Начало фазы 7"}).inputValue())!=="31")
 throw Error("New phase must begin after the configured interval");
await stepInput.fill("70");await stepInput.press("Tab");
if((await stepInput.inputValue())!=="70")throw Error("Automatic T must permit manual override");
await stepInput.fill("40");await stepInput.press("Tab");
await page.getByRole("combobox",{name:"Закон изменения фазы 2"}).selectOption("linear");
if((await page.getByRole("combobox",{name:"Закон изменения фазы 2"}).locator('option:checked').innerText())!=="Линейное")
 throw Error("Linear profile must be labeled Линейное");
await page.getByRole("spinbutton",{name:"Конечная интенсивность фазы 2"}).fill("2");
if((await page.locator(".lyapunov-phase-grid > .lyapunov-phase").count())!==7)
 throw Error("Seven attack phases must share the single-row phase grid");
const phasePositions=await page.locator(".lyapunov-phase-grid > .lyapunov-phase").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
if(Math.max(...phasePositions)-Math.min(...phasePositions)>3)
 throw Error("Attack phases unexpectedly wrapped to multiple rows");
// Profile-only export is available even before computing a result.
const [phaseJsonFile]=await Promise.all([
 page.waitForEvent("download",{timeout:15000}),
 page.getByRole("button",{name:"Сохранить: Динамическая активность атаки"}).click()
]);
const phaseJson=JSON.parse(fs.readFileSync(await phaseJsonFile.path(),"utf8"));
if(phaseJson.numberOfPhases!==7||phaseJson.minimumPhaseGap!==5||
   phaseJson.phaseParameters.length!==7||phaseJson.simulationSteps!==40||phaseJson.automaticHorizon!==40)
 throw Error("Phase JSON export missed attack schedule and sidebar parameters");
const helpMarkers=page.locator(".lyapunov-inputs .parameter-tooltip");
if((await helpMarkers.count())!==4)throw Error("All four stability parameters need help tooltips");
await helpMarkers.first().hover();
await helpMarkers.first().locator('[role="tooltip"]').waitFor({state:"visible",timeout:5000});
await page.getByRole("spinbutton",{name:"Число прогонов устойчивости"}).fill("1");
await page.getByRole("button",{name:"Выполнить исследование"}).click();
try{
 await page.locator(".lyapunov-study .kpi-grid .kpi").first().waitFor({timeout:20000});
}catch(cause){
 const status=await page.locator(".lyapunov-study").innerText();
 throw Error("Lyapunov browser diagnosis: "+JSON.stringify({status:status.slice(0,1500),consoleErrors:errors.slice(-5)}),{cause});
}
const [lyapFile]=await Promise.all([
 page.waitForEvent("download",{timeout:15000}),
 page.getByRole("button",{name:"Экспорт JSON"}).click()
]);
const lyapData=JSON.parse(fs.readFileSync(await lyapFile.path(),"utf8"));
const progressInfo=await page.locator(".progress-strip").innerText();
if(!progressInfo.includes("100.0%"))throw Error("Stability progress bar must display 100% after completion");
if(lyapData.runs?.length!==1 || lyapData.summary?.length!==4 ||
  lyapData.series?.length!==lyapData.configuration.n_steps+1 ||
  !Number.isFinite(lyapData.nominal.unforced_lyapunov_factor) ||
  !lyapData.series.some(row=>row.attack_intensity>1) ||
  !lyapData.series.some(row=>row.attack_intensity===0) ||
  !(lyapData.series[8].attack_intensity>1&&lyapData.series[8].attack_intensity<2)){
 throw Error("Lyapunov worker: incomplete trajectories or incorrect dynamic activity");
}
// Export one specific chart, one table, and check the MIME formats.
const chartPanel=page.locator(".lyapunov-study .panel").filter({has:page.getByText("Профиль атакующего воздействия", {exact:true})}).first();
await chartPanel.getByRole("button",{name:/Сохранить объект:/}).click();
const [svgFile]=await Promise.all([page.waitForEvent("download"),chartPanel.getByRole("button",{name:"SVG",exact:true}).click()]);
const svgSource=fs.readFileSync(await svgFile.path(),"utf8");
if(!svgSource.includes("<svg")||!svgSource.includes("xmlns"))throw Error("Individual chart SVG export is invalid");
await chartPanel.getByRole("button",{name:/Сохранить объект:/}).click();
const [pngFile]=await Promise.all([page.waitForEvent("download"),chartPanel.getByRole("button",{name:"PNG",exact:true}).click()]);
const pngBytes=fs.readFileSync(await pngFile.path());
if(pngBytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")throw Error("Individual chart PNG export is invalid");
const tablePanel=page.locator(".lyapunov-study .panel").filter({has:page.getByText("Сравнение показателей достижения цели исследования",{exact:true})}).first();
await tablePanel.getByRole("button",{name:/Сохранить объект:/}).click();
const [csvFile]=await Promise.all([page.waitForEvent("download"),tablePanel.getByRole("button",{name:"CSV",exact:true}).click()]);
const csvSource=fs.readFileSync(await csvFile.path(),"utf8");
if(!csvSource.includes("Доверительно-усечённое среднее")||!csvSource.includes("Покоординатное усечённое среднее"))
 throw Error("Individual four-method table CSV export is incomplete");
await tablePanel.getByRole("button",{name:/Сохранить объект:/}).click();
const [tablePng]=await Promise.all([page.waitForEvent("download"),tablePanel.getByRole("button",{name:"PNG",exact:true}).click()]);
if(fs.readFileSync(await tablePng.path()).subarray(0,8).toString("hex")!=="89504e470d0a1a0a")
 throw Error("Individual table PNG export is invalid");
// The universal picker also enumerates objects from manually authored panels.
await page.getByRole("button",{name:"Сохранить отдельный график, таблицу или схему"}).click();
const picker=page.getByRole("group",{name:"Выбор объекта для экспорта"});
if((await picker.getByRole("button",{name:/Сохранить \d+ в SVG/}).count())<1||
   (await picker.getByRole("button",{name:/Сохранить \d+ в CSV/}).count())<1)
 throw Error("Universal export picker must enumerate charts and tables");
await page.getByRole("button",{name:"Сохранить отдельный график, таблицу или схему"}).click();
await page.locator(".lyapunov-study").screenshot({path:path.join(here,"stability.png")});
const [archiveFile]=await Promise.all([
 page.waitForEvent("download",{timeout:15000}),
 page.getByRole("button",{name:"Сохранить полный протокол JSON"}).click()
]);
const archive=JSON.parse(fs.readFileSync(await archiveFile.path(),"utf8"));
if(archive.archiveFormat!=="imas-lyapunov-research-archive"||
   archive.inputs.trustConfiguration.n_steps!==40||
   archive.inputs.lyapunovParameters.phases.length!==7||
   archive.results.runs[0].trajectory.length!==40||
   archive.results.runs[0].feedback.proposed_robust.length!==41)
 throw Error("Full research archive does not contain sufficient inputs or per-run traces");
// A repeat of identical inputs must load the committed full result from IndexedDB.
await page.getByRole("button",{name:"Выполнить исследование"}).click();
await page.locator(".progress-strip").getByText("Результаты загружены из локального кэша").waitFor({timeout:15000});
if(!(await page.locator(".progress-strip").innerText()).includes("100.0%")||
 (await page.locator(".progress-strip em").innerText())!=="кэш")
 throw Error("Lyapunov result was not restored from persistent cache with 100% indicator");
const lyapunovVerification={methods:lyapData.summary.length,steps:lyapData.configuration.n_steps,runs:lyapData.runs.length,export:true,individualExports:["SVG","PNG","CSV","table-PNG"],universalPicker:true,phaseExport:true,archive:true};
await modeGroup.getByRole("button",{name:"Данные",exact:true}).click();
const registryRow=page.locator(".data-row").filter({hasText:"Реестр четырёх методов"});
const stabilityRow=page.locator(".data-row").filter({hasText:"Устойчивость и точность: полная запись"});
if((await registryRow.count())!==1||(await stabilityRow.getByRole("button",{name:"Скачать JSON"}).isDisabled()))
 throw Error("Data tab must preserve the shared four-method catalog and complete Lyapunov output");
await modeGroup.getByRole("button",{name:"Устойчивость и точность",exact:true}).click();
await stepInput.fill("200");await stepInput.press("Tab");
await gapInput.fill("20");await gapInput.press("Tab");
await page.getByRole("button",{name:"Типовой профиль on–off–усиление"}).click();
for(let phase=6;phase<=14;phase++)await page.getByRole("button",{name:/Добавить фазу/}).click();
if((await stepInput.inputValue())!=="300"||
 (await page.locator(".lyapunov-phase-grid > .lyapunov-phase").count())!==14)
 throw Error("Regression: 14 phases at 20 steps must produce T=300");
await stepInput.fill("200");await stepInput.press("Tab");
await modeGroup.getByRole("button",{name:"Динамика доверия и выявление нарушителей",exact:true}).click();
await modeGroup.getByRole("button",{name:"Чувствительность",exact:true}).click();
const ablationMode=page.locator(".sensitivity-action select");
await ablationMode.selectOption("ablation");
if((await ablationMode.inputValue())!=="ablation")throw Error("UP-07/09 ablation mode missing from sensitivity control");
if(!(await page.getByText("Запустите абляционный эксперимент.").count()))throw Error("UP-07/09 ablation panel not mounted");
await modeGroup.getByRole("button",{name:"Динамика доверия и выявление нарушителей",exact:true}).click();
if((await page.getByRole("combobox",{name:"Режим исследования"}).count())!==0)throw Error("Trust mode selector should not remain duplicated in sidebar");



async function checkArticle(id){
 const record=experimentById(id);
 const heading=page.locator("main.r27-experiment-content > details.imas-experiment-heading");
 const fields=await heading.locator(":scope > :is(.r27-kicker,.r27-study-title,.r27-study-purpose)").allTextContents();
 if(JSON.stringify(fields)!==JSON.stringify([record.article.authors,record.article.title,record.objective]))throw Error("Article mismatch: "+id);
}
await checkArticle("E1");

async function assertNavButtonsEqual(section){
 const help=page.locator(".r27-experiment-navigation .r27-nav-right");
 const mode=page.locator(".r27-experiment-navigation .r27-mode-tab").first();
 const [helpBox,modeBox,fonts]=await Promise.all([
  help.boundingBox(),mode.count().then(n=>n?mode.boundingBox():null),
  help.evaluate(el=>({helpSize:getComputedStyle(el).fontSize,modeSize:getComputedStyle(document.querySelector(".r27-mode-tab")||el).fontSize}))
 ]);
 if(!helpBox||Math.abs(helpBox.height-39)>1||
    (modeBox&&Math.abs(helpBox.height-modeBox.height)>1)||
    fonts.helpSize!==fonts.modeSize||fonts.helpSize!=="14px")
  throw Error(section+": Help and mode buttons must match height/font: "+JSON.stringify({helpBox,modeBox,fonts}));
}
await assertNavButtonsEqual("Расчет доверия");



const trustOverview = page.locator(".trust-overview-grid");
await trustOverview.waitFor();
const topologyBox = await trustOverview.locator(".r27-replay").boundingBox();
const summaryBox = await trustOverview.locator(".panel").boundingBox();
const replay = trustOverview.locator(".r27-replay-compact");
const replaySvgButton=replay.getByRole("button",{name:"Экспорт графиков в SVG"});
if((await page.locator(".r27-experiment-navigation .r27-export-control").count())!==0||
   (await replaySvgButton.count())!==1)
 throw Error("SVG export must appear only in the compact replay header for trust tracing");
const replayHeader=await replay.locator(".r27-replay-heading").boundingBox();
const svgHeaderButton=await replaySvgButton.boundingBox();
if(!replayHeader||!svgHeaderButton||svgHeaderButton.y<replayHeader.y-1||
  svgHeaderButton.y>replayHeader.y+replayHeader.height+1||
  svgHeaderButton.x<replayHeader.x+replayHeader.width*.5)
 throw Error("SVG export button is not at the upper-right of compact replay");

const figureBox = await replay.locator(".r27-playback-figure").boundingBox();
const notes=replay.locator(".r27-replay-notes summary");
await notes.click();
const playbackInfo = await replay.locator(".r27-playback-aside").boundingBox();
await notes.click();
const playbackControls = await replay.locator(".r27-playback-controls").boundingBox();
if(!figureBox||figureBox.height<180)throw Error("Compact network canvas clipped: "+JSON.stringify(figureBox));
if(!playbackInfo||playbackInfo.height>150)throw Error("Compact network state area too tall: "+JSON.stringify(playbackInfo));
if(!playbackControls||playbackControls.height>90)throw Error("Playback controls use too many rows: "+JSON.stringify(playbackControls));
if((await replay.locator(".r27-replay-notes summary").count())!==1)throw Error("Scientific network caveat should be preserved in collapsed details");

const trendBox=await trustOverview.locator(".lab-trend").boundingBox();
if (!trendBox || !topologyBox || !summaryBox ||
    trendBox.x+trendBox.width>topologyBox.x+2 || Math.abs(trendBox.y-topologyBox.y)>2 ||
    Math.abs(trendBox.x-summaryBox.x)>2 || Math.abs(trendBox.width-summaryBox.width)>2 ||
    summaryBox.y<trendBox.y+trendBox.height-2 ||
    Math.abs(summaryBox.y+summaryBox.height-topologyBox.y-topologyBox.height)>2 ||
    Math.abs(topologyBox.width-Math.max(260,(trendBox.width+topologyBox.width)*4/15))>2 ||
    Math.abs(figureBox.width-figureBox.height)>2) {
  throw Error("E1 requires two stacked left panels and a proportionally smaller network spanning both rows");
}
const traceViewport=page.viewportSize();
try{
  await page.setViewportSize({width:1024,height:900});
  const stacked=await trustOverview.evaluate(el=>{
    const rect=selector=>el.querySelector(selector).getBoundingClientRect();
    const trend=rect(".lab-trend"),summary=rect(":scope > .panel"),network=rect(".r27-replay"),graph=rect(".r27-playback-svg");
    return Math.abs(trend.x-summary.x)<=2&&Math.abs(trend.x-network.x)<=2&&
      summary.y>=trend.bottom-2&&network.y>=summary.bottom-2&&
      Math.abs(graph.width-graph.height)<=2&&graph.width<=440.5;
  });
  if(!stacked)throw Error("Narrow E1 layout must stack trend, summary and network in reading order");
}finally{await page.setViewportSize(traceViewport);}
const pairedPanels = page.locator(".trust-synced-grid > .panel");
if ((await pairedPanels.count()) !== 2) throw new Error("Two synchronized charts are required");
const decisionBounds = await pairedPanels.nth(0).boundingBox();
const reputationBounds = await pairedPanels.nth(1).boundingBox();
if (!decisionBounds || !reputationBounds || Math.abs(decisionBounds.width - reputationBounds.width) > 2) {
  throw new Error("Decision and reputation chart panels must have equal widths");
}
const zoomGrid = page.locator(".trust-synced-grid");
const initialZoom = await zoomGrid.evaluate(node => ({start:+node.dataset.zoomFrom,end:+node.dataset.zoomTo,decision:+node.dataset.decisionPoints,reputation:+node.dataset.reputationPoints}));
if (initialZoom.end - initialZoom.start < 12) throw new Error("Trust simulation has insufficient steps to verify synchronized zoom");
await page.getByRole("spinbutton", {name:"Начальный шаг увеличения"}).fill(String(initialZoom.start + 4));
await page.getByRole("spinbutton", {name:"Конечный шаг увеличения"}).fill(String(initialZoom.end - 4));
const reducedZoom = await zoomGrid.evaluate(node => ({start:+node.dataset.zoomFrom,end:+node.dataset.zoomTo,decision:+node.dataset.decisionPoints,reputation:+node.dataset.reputationPoints}));
if (reducedZoom.start !== initialZoom.start+4 || reducedZoom.end !== initialZoom.end-4 ||
    reducedZoom.decision >= initialZoom.decision || reducedZoom.reputation >= initialZoom.reputation) {
  throw new Error("A common X range must filter both time series");
}
await page.getByRole("button",{name:"Показать весь интервал"}).click();
const resetZoom = await zoomGrid.evaluate(node => ({start:+node.dataset.zoomFrom,end:+node.dataset.zoomTo}));
if (resetZoom.start!==initialZoom.start || resetZoom.end!==initialZoom.end) throw new Error("Reset of synchronized zoom failed");
const analyticsPanel=page.locator('section[aria-label="Аналитическая панель E1"]');
await analyticsPanel.waitFor();
for(const title of ["Матрица прямого доверия","Разделимость доверия","Матрица ошибок обнаружения","Декомпозиция робастного агрегирования","Сравнительная таблица по фазам"]){
 if(await analyticsPanel.getByText(title,{exact:true}).count()!==1)throw Error("Missing E1 analytical block: "+title);
}
const e1Tick=page.getByRole("spinbutton",{name:"Выбранный такт E1"});
const snapshotSelect=analyticsPanel.getByRole("combobox",{name:"Снимок матрицы доверия"});
const snapshotSteps=await snapshotSelect.locator("option").evaluateAll(options=>options.map(o=>Number(o.value)).filter(v=>v>0));
if(!snapshotSteps.length||snapshotSteps[0]!==initialZoom.start||snapshotSteps.at(-1)!==initialZoom.end)throw Error("E1 snapshot endpoints missing");
await snapshotSelect.selectOption(String(snapshotSteps[0]));
if(Number(await e1Tick.inputValue())!==snapshotSteps[0]||Number(await analyticsPanel.getAttribute("data-analytics-tick"))!==snapshotSteps[0])
 throw Error("E1 snapshot selection must synchronize the common tick");
await e1Tick.fill(String(snapshotSteps.at(-1)));
if(Number(await snapshotSelect.inputValue())!==snapshotSteps.at(-1))throw Error("E1 common tick must synchronize the snapshot selector");
if((await analyticsPanel.locator("canvas").count())!==2)throw Error("E1 matrix and state visualization missing");
const e1Pairs=analyticsPanel.locator(".e1-equal-grid");
if(await e1Pairs.count()!==4)throw Error("E1 requires four equal-width panel pairs");
for(let i=0;i<4;i++){
 const pair=e1Pairs.nth(i),left=await pair.locator(":scope > .panel").nth(0).boundingBox(),right=await pair.locator(":scope > .panel").nth(1).boundingBox();
 if(!left||!right||Math.abs(left.width-right.width)>2||Math.abs(left.y-right.y)>2)throw Error("E1 equal-width pair "+i+": "+JSON.stringify({left,right}));
}
const impactGrid=analyticsPanel.locator(".e1-impact-separation-grid");
const impactStack=impactGrid.locator(":scope > .e1-impact-stack");
const separation=impactGrid.locator(":scope > .e1-separation-panel");
const attackPanel=impactStack.locator(":scope > .panel").nth(0),detectionPanel=impactStack.locator(":scope > .panel").nth(1);
if(await attackPanel.getByRole("heading",{name:"Профиль деструктивного воздействия",exact:true}).count()!==1||await detectionPanel.getByRole("heading",{name:"Динамика обнаружения и ложных изоляций",exact:true}).count()!==1||await separation.getByRole("heading",{name:"Разделимость доверия",exact:true}).count()!==1)throw Error("E1 attack/detection/separation order incorrect");
const [attackBox,detectionBox,separationBox]=await Promise.all([attackPanel.boundingBox(),detectionPanel.boundingBox(),separation.boundingBox()]);
if(!attackBox||!detectionBox||!separationBox||Math.abs(attackBox.width-separationBox.width)>2||Math.abs(attackBox.x-detectionBox.x)>2||Math.abs(attackBox.y-separationBox.y)>2||Math.abs(detectionBox.y+detectionBox.height-separationBox.y-separationBox.height)>2||Math.abs(detectionBox.y-attackBox.y-attackBox.height-10)>2||Math.abs(separationBox.x-attackBox.x-attackBox.width-10)>2)throw Error("E1 stacked columns geometry incorrect: "+JSON.stringify({attackBox,detectionBox,separationBox}));
const residualNetwork=analyticsPanel.locator('[data-e1-pair="residual-network"]');
const weightsAvailability=analyticsPanel.locator('[data-e1-pair="weights-availability"]');
const expectedRows=[[residualNetwork,["Остаточное влияние нарушителей","Сетевая и функциональная диагностика"]],[weightsAvailability,["Концентрация доверительных весов","Доступность свидетельств и корректных агентов"]]];
for(const [row,titles] of expectedRows){
 const panels=row.locator(":scope > .panel");
 if(await panels.count()!==2)throw Error("E1 diagnostic row must contain two panels");
 for(let i=0;i<2;i++)if(await panels.nth(i).getByRole("heading",{name:titles[i],exact:true}).count()!==1)throw Error("E1 wrong diagnostic panel order: "+titles[i]);
}
const robustnessPanel=analyticsPanel.locator(":scope > .panel").filter({has:page.getByRole("heading",{name:"Выполнение достаточных условий робастности",exact:true})});
const diagnosticOrder=await residualNetwork.evaluate(node=>node.nextElementSibling?.dataset.e1Pair==="weights-availability"&&node.nextElementSibling?.nextElementSibling?.querySelector("h2")?.textContent==="Выполнение достаточных условий робастности");
if(!diagnosticOrder||await robustnessPanel.count()!==1)throw Error("E1 diagnostic rows and full-width robustness must be consecutive");
const e1Confusion=analyticsPanel.locator(".e1-confusion-wrap"),confusionBox=await e1Confusion.boundingBox();
if(!confusionBox||Math.abs(confusionBox.width-confusionBox.height)>2)throw Error("E1 confusion matrix wrapper not square");
const confusionTableBox=await e1Confusion.locator("table").boundingBox();
if(!confusionTableBox||Math.abs(confusionTableBox.width-confusionTableBox.height)>3)throw Error("E1 confusion matrix table not square");
const confusionCells=await e1Confusion.locator("td").evaluateAll(cells=>cells.map(c=>{const r=c.getBoundingClientRect();return [r.width,r.height];}));
if(confusionCells.some(([w,h])=>Math.abs(w-h)>2))throw Error("E1 individual confusion cells must be square: "+JSON.stringify(confusionCells));
if(await e1Confusion.getByRole("columnheader",{name:"Истинный класс"}).evaluate(n=>getComputedStyle(n).whiteSpace)!=="nowrap")throw Error("E1 true-class heading must not wrap");
const e1Spacing=await analyticsPanel.evaluate(n=>({rows:getComputedStyle(n).rowGap,pairs:[...n.querySelectorAll(".e1-equal-grid")].map(x=>getComputedStyle(x).columnGap)}));
if(e1Spacing.rows!=="10px"||e1Spacing.pairs.some(g=>g!=="10px"))throw Error("E1 panel spacing must be 10px");
if(await zoomGrid.getByRole("checkbox",{name:"Относительная к эталону",exact:true}).count()!==0)throw Error("E1 decision scale toggle must be removed");
if(await zoomGrid.getAttribute("data-decision-relative")!=="true"||await zoomGrid.getByText("Относительная оценка x/x*, безразм.",{exact:true}).count()!==1)throw Error("E1 mandatory normalized axis missing for nonzero reference");
if(await zoomGrid.getByText("Эталон (x/x* = 1)",{exact:true}).count()===0)throw Error("E1 unit reference legend missing");
const decisionUnitTick=pairedPanels.nth(0).locator('text.e1-relative-axis-tick[data-relative-tick="1"]').filter({hasText:/^1$/});
await decisionUnitTick.waitFor({state:"visible",timeout:10000});
if(await decisionUnitTick.count()!==1||!await decisionUnitTick.isVisible())throw Error("E1 relative decision Y-axis must render the exact unit tick; ticks="+JSON.stringify(await pairedPanels.nth(0).locator("text.e1-relative-axis-tick").allTextContents())+" domain="+JSON.stringify(await zoomGrid.evaluate(n=>[n.dataset.decisionYMin,n.dataset.decisionYMax])));
for(const title of ["Экспорт абляции CSV","Экспорт критериев CSV","Экспорт полной траектории CSV"]){
 const button=analyticsPanel.getByRole("button",{name:title,exact:true});
 if(await button.count()!==1||!await button.evaluate(n=>n.classList.contains("panel-export-trigger")&&n.type==="button"))throw Error("E1 CSV export control must use standard project style: "+title);
}
if(await e1Confusion.locator("td.e1-confusion-good").count()!==2||await e1Confusion.locator("td.e1-confusion-error").count()!==2)throw Error("E1 confusion matrix requires four classified cells");
const colors=await e1Confusion.locator("td").evaluateAll(cells=>cells.map(c=>getComputedStyle(c).backgroundColor));
if(colors[0]!==colors[3]||colors[1]!==colors[2]||colors[0]===colors[1])throw Error("E1 confusion colors inconsistent");
const e1Slider=analyticsPanel.getByRole("slider",{name:"Время матрицы доверия"});
await e1Slider.focus();await e1Slider.press("Home");
if(Number(await e1Tick.inputValue())!==snapshotSteps[0])throw Error("E1 matrix slider did not set first saved tick");
await e1Slider.press("ArrowRight");
if(Number(await e1Tick.inputValue())!==snapshotSteps[1])throw Error("E1 matrix slider did not advance to next saved tick");
await snapshotSelect.selectOption(String(snapshotSteps.at(-2)));
await analyticsPanel.getByRole("combobox",{name:"Скорость воспроизведения матрицы"}).selectOption("8");
await analyticsPanel.getByRole("button",{name:"Проиграть матрицу"}).click();
await page.waitForFunction(last=>Number(document.querySelector('[aria-label="Аналитическая панель E1"]')?.dataset.analyticsTick)===last,snapshotSteps.at(-1),{timeout:10000});
await analyticsPanel.getByRole("button",{name:"Проиграть матрицу"}).waitFor();
if(Number(await snapshotSelect.inputValue())!==snapshotSteps.at(-1))throw Error("E1 matrix playback did not reach last saved snapshot");
const matrixSavePanel=analyticsPanel.locator(":scope .panel").filter({has:page.getByRole("heading",{name:"Матрица прямого доверия",exact:true})});
const matrixGeometry=await matrixSavePanel.locator(".e1-direct-matrix").evaluate(n=>{const a=n.getBoundingClientRect(),b=n.parentElement.getBoundingClientRect();return Math.abs(a.x+a.width/2-b.x-b.width/2);});
if(matrixGeometry>2)throw Error("E1 direct matrix is not centered");
const [matrixPng]=await Promise.all([page.waitForEvent("download",{timeout:15000}),matrixSavePanel.getByRole("button",{name:"Сохранить: Матрица прямого доверия",exact:true}).click()]);
const matrixBytes=fs.readFileSync(await matrixPng.path());
if(!matrixPng.suggestedFilename().endsWith(".png")||matrixBytes.readUInt32BE(16)<300||matrixBytes.readUInt32BE(16)!==matrixBytes.readUInt32BE(20))throw Error("E1 matrix PNG must be a high-resolution square");
if(await matrixSavePanel.getByRole("button",{name:"Матрица PNG",exact:true}).count())throw Error("E1 duplicate matrix export control");
const [matrixPngAlt]=await Promise.all([page.waitForEvent("download",{timeout:15000}),matrixSavePanel.getByRole("button",{name:"Сохранить: Матрица прямого доверия",exact:true}).click()]);
if(matrixPngAlt.suggestedFilename()!==matrixPng.suggestedFilename()||!matrixBytes.equals(fs.readFileSync(await matrixPngAlt.path())))throw Error("E1 repeated matrix export must save the same snapshot");
const stateSavePanel=analyticsPanel.locator(":scope .panel").filter({has:page.getByRole("heading",{name:"Состояния агентов: истинный класс и управляющее состояние",exact:true})});
if(await stateSavePanel.getByRole("button",{name:/Карта PNG/}).count())throw Error("E1 duplicate state map export");
const [statePng]=await Promise.all([page.waitForEvent("download",{timeout:15000}),stateSavePanel.getByRole("button",{name:"Сохранить: Состояния агентов: истинный класс и управляющее состояние",exact:true}).click()]);
const stateBytes=fs.readFileSync(await statePng.path());
if(!statePng.suggestedFilename().endsWith(".png")||stateBytes.readUInt32BE(16)<1000||stateBytes.readUInt32BE(20)<100)throw Error("E1 labelled state map PNG missing");
const e1StateAxis=analyticsPanel.locator(".e1-state-axis span");
const e1StateAgents=analyticsPanel.locator(".e1-state-agents > div");
if(await e1StateAgents.count()===0||await e1StateAxis.count()<2||await analyticsPanel.locator(".e1-state-gridlines line").count()<=await e1StateAgents.count())throw Error("E1 state heatmap labels/grid missing");
const e1AxisValues=await e1StateAxis.evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.step)));
if(e1AxisValues[0]!==initialZoom.start||e1AxisValues.at(-1)!==initialZoom.end)throw Error("E1 state axis endpoints incorrect");
const e1Y=await zoomGrid.evaluate(node=>[+node.dataset.decisionYMin,+node.dataset.decisionYMax]);
if(!e1Y.every(Number.isFinite)||e1Y[0]>=e1Y[1])throw Error("E1 invalid dynamic decision domain");
const e1Presentation={overviewRatio:topologyBox.width/summaryBox.width,equalPairs:4,impactSeparationStack:true,spacing:"10px",matrixPng:true,statePng:true,diagnosticOrder:true,matrixPlayback:true,confusionSquare:true,stateAxisLabels:e1AxisValues.length,decisionDomain:e1Y};

await page.getByRole("spinbutton",{name:"Начальный шаг увеличения"}).fill(String(initialZoom.start+2));
if(Number(await analyticsPanel.getAttribute("data-analytics-start"))!==initialZoom.start+2)throw Error("E1 analytical range is not synchronized");
await page.getByRole("button",{name:"Показать весь интервал"}).click();


const firstPlot = page.locator(".trust-synced-grid .recharts-wrapper").first();
await firstPlot.scrollIntoViewIfNeeded();
const plot = await firstPlot.boundingBox();
if(!plot)throw Error("Missing decision chart for drag zoom");
const dragY = plot.y + Math.min(120, plot.height * .36);
await page.mouse.move(plot.x+plot.width*.34,dragY);
await page.mouse.down();
await page.mouse.move(plot.x+plot.width*.71,dragY,{steps:12});
await page.mouse.up();
const draggedZoom = await zoomGrid.evaluate(node => ({start:+node.dataset.zoomFrom,end:+node.dataset.zoomTo}));
if(draggedZoom.start <= initialZoom.start || draggedZoom.end >= initialZoom.end){
 throw Error("Mouse-selected X interval did not synchronize zoom: "+JSON.stringify(draggedZoom));
}
await page.getByRole("button",{name:"Показать весь интервал"}).click();



await page.getByText("Сетевая модель и Sybil-атака", { exact: true }).click();
await page.getByLabel("Число Sybil-идентичностей").waitFor();
await page.getByText("Статистика и вычисления", { exact: true }).click();
await page.getByLabel("Bootstrap-выборок").waitFor();
await page.getByLabel("Браузерных потоков (0 — авто)").waitFor();

const legacyControls = {
  sybil: await page.getByLabel("Число Sybil-идентичностей").count(),
  bootstrap: await page.getByLabel("Bootstrap-выборок").count(),
  parallelWorkers: await page.getByLabel("Браузерных потоков (0 — авто)").count(),
};
const dashboardScreenshot = path.join(here, "dashboard.png");
await page.screenshot({ path: dashboardScreenshot, fullPage: false });

await page.getByRole("button", { name: "Справка", exact: true }).click();
await page.getByRole("heading", { name: "Справка IMAS" }).waitFor();
await page.locator(".r27-help-branch").count().then(count=>{if(count!==8)throw Error("Expected the overview and seven documentation tree groups");});
await page.getByRole("searchbox", {name:"Поиск по содержанию справки"}).fill("Модель доверия");
if(!(await page.getByRole("link", {name:"Модель доверия"}).count()))throw Error("Baseline mathematical help not indexed");
await page.getByRole("searchbox", {name:"Поиск по содержанию справки"}).fill("");
await page.locator(".r27-help-branch").filter({hasText:"Автоматические решения"}).locator("summary").first().click();
await page.getByRole("heading", {name:"Маргинализация неполных наблюдений"}).waitFor();

const helpScreenshot = path.join(here, "help.png");
await page.screenshot({ path: helpScreenshot, fullPage: false });

const legacyHelpSections = await page.locator(".help-toc a").count();

const researchTabs = ["Автоматические решения", "Реализация угроз", "Опасные состояния", "Каскадные последствия", "Нарушение коллективного решения"];
const researchValues = ["study-uncertainty","study-probgraph","study-petri","study-cascade","study-misinformation"];
for (let i=0; i<researchTabs.length; i++) {
  await page.getByRole("combobox", { name: "Выбор эксперимента" }).selectOption(researchValues[i]);
  await page.locator("main.r27-experiment-content > .imas-experiment-heading > h2.r27-study-title").waitFor({ state:"attached", timeout: 10000 });
  await assertStandardWorkspace(researchTabs[i]);
  const expectedNavigation = [...trustNavigation];
  if (i === 0) {
    const index = expectedNavigation.findIndex(part => part.className === "r27-mode-tabs");
    if (index < 0) throw Error("Missing shared mode tabs");
    expectedNavigation.splice(index + 1, 0, {tag:"div",className:"e2-study-navigation",role:"group",type:null});
    const routes = page.locator("nav.r27-experiment-navigation > .e2-study-navigation");
    await assertNoE2Services(page);
    for (const name of ["Исследование E2"]) {
      const select = routes.getByRole("combobox", {name, exact:true});
      if (!await select.isVisible() || !await select.locator("option").count()) throw Error("Missing E2 selector: "+name);
    }
  }
  if(JSON.stringify(await navSignature())!==JSON.stringify(expectedNavigation))throw Error(researchTabs[i]+": different experiment navigation markup");
  if(i===0){const modes=page.getByRole("group",{name:"Режим эксперимента"});if(await modes.getByRole("button",{name:"Эффективность решений",exact:true}).getAttribute("aria-pressed")!=="true"||await modes.getByRole("button").count()!==6)throw Error("E2 navigation mismatch");}else {if((await page.getByRole("group",{name:"Режим эксперимента"}).getByText("Основной режим").count())!==1)throw Error("Research mode placeholder must preserve the shared navigation");if((await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button").count())!==0)throw Error("Trust-only modes displayed in unrelated experiment");}
  if(JSON.stringify(await toolbarSignature())!==JSON.stringify(trustToolbar))throw Error(researchTabs[i]+": different toolbar markup");


  if (i === 0) {
    const disclosure = page.locator(".e2-result-layout .e2-disclosure").filter({has:page.locator(".r27-study-topline")});
    if (await disclosure.getAttribute("data-e2-expanded") === "false") await disclosure.locator(".e2-disclosure-trigger").click();
    await disclosure.locator(".r27-replay").waitFor({state:"visible"});
  }
  const currentChrome=await pageChromeSnapshot();
  const comparable=structure=>{
   const {geometry,...rest}=structure;
   // Dimensions and runtime states vary; compare shared structure, not active/idle calculation state.
   const mainParts=rest.mainParts.map(name=>name.includes("progress-strip")?name.replace(/\.(?:running|done)\b/g,""):name);
   return {...rest,mainParts,overview:{display:structure.overview.display,gap:structure.overview.gap}};
  };
  const base=comparable(baselineChrome),actual=comparable(currentChrome);
  // E1 alone stacks the trend and summary beside the smaller network card.
  for(const node of ["topology","summary"]){
    if(currentChrome[node].borderRadius==="0px") throw Error("Missing card radius: "+node);
  }
  // Compare the common shell, not the intentionally distinct scientific body.
  for(const key of ["overview","mainParts","topology","summary"]){delete base[key];delete actual[key];}
  if (i === 0) base.kpiCount = 6; // E2 has six primary metrics.
  if(JSON.stringify(base)!==JSON.stringify(actual)){
   const differences=Object.keys(base).filter(k=>JSON.stringify(base[k])!==JSON.stringify(actual[k])).map(k=>({component:k,trust:base[k],research:actual[k]}));
   throw Error("Different markup/design tokens for "+researchTabs[i]+": "+JSON.stringify(differences));
  }
  for(const key of ["sidebar","content","nav","kpis"]){
   const a=baselineChrome.geometry[key],b=currentChrome.geometry[key];
   if(Math.abs(a.width-b.width)>3){
    throw Error("Different "+key+" horizontal dimension for "+researchTabs[i]+": "+JSON.stringify({trust:a,research:b}));
   }
  }
  if(currentChrome.kpiCount!==(i===0?6:4))throw Error("Unexpected primary KPI count: "+researchTabs[i]);

  await assertNavButtonsEqual(researchTabs[i]);
  await checkArticle("E"+(i+2));
  if ((await page.locator(".r27-theory-short").count())!==0) throw new Error("Inline mathematical theory must only be in unified help: "+researchTabs[i]);
  if ((await page.locator("main.r27-experiment-content .r27-formula").count())!==0) throw new Error("Unwanted formula on experiment page: "+researchTabs[i]);
  if (!(await page.locator(".r27-unified-settings input[type=number]").count())) throw new Error("Missing parameter inputs: " + researchTabs[i]);
  if (!(await page.locator(".r27-playback-svg").count())) throw new Error("Missing topology graph: " + researchTabs[i]);

  const researchMain = page.locator("main.r27-experiment-content");
  const chromeSpacing=await researchMain.evaluate(root=>{
    const blocks=[...root.children].filter(element=>element.getBoundingClientRect().height>0);
    return blocks.slice(2).map((block,index)=>
      block.getBoundingClientRect().top-blocks[index+1].getBoundingClientRect().bottom
    );
  });
  if(chromeSpacing.some(gap=>Math.abs(gap-10)>.75))throw Error(researchTabs[i]+": inconsistent spacing "+chromeSpacing);
  const surface = await researchMain.evaluate(el=>({
    overflowY:getComputedStyle(el).overflowY,
    nested:el.querySelectorAll(".r27-root,.r27-study-content,.r27-results").length,
    panelCount:el.querySelectorAll("section.panel").length,
    directHead:el.querySelector(":scope > details.imas-experiment-heading > h2.r27-study-title")?.textContent?.trim(),
    author:el.querySelector(":scope > details.imas-experiment-heading > .r27-kicker")?.textContent?.trim()
  }));
  if(surface.overflowY!=="auto" || surface.nested!==0 || surface.panelCount<1){
    throw Error(researchTabs[i]+": research layout must share the trust content scroller and independent panels: "+JSON.stringify(surface));
  }
  const researchOverview=researchMain.locator(".r27-study-topline > .r27-topology-full");
  const summaryInTopline=researchMain.locator(":scope > .r27-study-topline > section.panel.r27-summary-panel");
  const summaryBelowTopline=researchMain.locator(i===0 ? ":scope > .e2-result-layout > section.panel.r27-summary-panel" : ":scope > section.panel.r27-summary-panel");
  const petriStudy=researchValues[i]==="study-petri";
  if((await researchOverview.locator(":scope > .r27-replay-compact").count())!==1||
     (await summaryInTopline.count())!==(petriStudy?1:0)||
     (await summaryBelowTopline.count())!==(petriStudy?0:1)){
    throw Error(researchTabs[i]+": summary must be beside Petri replay only in E4; remaining studies retain below-summary placement");
  }
  if(petriStudy){
    const left=await researchOverview.boundingBox(),right=await summaryInTopline.boundingBox();
    if(!left||!right||Math.abs(left.y-right.y)>3||
       Math.abs(left.width-right.width)>3||Math.abs(right.x-left.x-left.width-12)>5){
      throw Error("E4: Petri graph and results table must occupy adjacent equal-width columns: "+JSON.stringify({left,right}));
    }
  }
  // All six studies must show exactly one SVG action in the replay header,
  // with none left in the navigation bar.
  const replayPanel=researchOverview.locator(":scope > .r27-replay-compact");
  const replayExport=replayPanel.locator(".r27-replay-heading-actions > button.r27-export-control");
  if((await page.locator(".r27-experiment-navigation .r27-export-control").count())!==0||
     (await researchMain.locator("button.r27-export-control").count())!==1||
     (await replayExport.count())!==1)
    throw Error(researchTabs[i]+": SVG export must live only in compact replay header");
  const headerRect=await replayPanel.locator(".r27-replay-heading").boundingBox();
  const buttonRect=await replayExport.boundingBox();
  if(!headerRect||!buttonRect||
     buttonRect.x<headerRect.x+headerRect.width*.5||
     buttonRect.x+buttonRect.width>headerRect.x+headerRect.width+2||
     buttonRect.y<headerRect.y-2||
     buttonRect.y>headerRect.y+headerRect.height+2)
    throw Error(researchTabs[i]+": SVG action not aligned to upper-right replay corner");
  const topbar=page.locator(".topbar");
  for(const label of ["Новый сид","Запустить","Остановить","Сбросить"]){
    if((await topbar.getByRole("button",{name:label,exact:true}).count())!==1){
      throw Error(researchTabs[i]+": absent shared toolbar action "+label);
    }
  }
  if((await topbar.getByText("Автономный локальный эксперимент").count())!==0){
    throw Error(researchTabs[i]+": legacy study-specific topbar must be removed");
  }
  if(researchValues[i]==="study-petri"){
    const policy=page.getByRole("combobox",{name:"Политика изоляции"});
    if((await policy.inputValue())!=="0")throw Error("UP-22 default Petri policy must remain nondeterministic");
    await policy.selectOption("1");
    if((await policy.inputValue())!=="1")throw Error("UP-22 mandatory Petri controller selection does not persist");
    await topbar.getByRole("button",{name:"Сбросить",exact:true}).click();
    if((await policy.inputValue())!=="0")throw Error("UP-22 Petri reset did not restore optional policy");
  }

}
await page.getByRole("combobox", { name: "Выбор эксперимента" }).selectOption("study-uncertainty");
const seedInput = page.locator(".r27-unified-settings input[aria-label=\"Начальное зерно генератора\"]");
// Verify the shipped article assets through the real browser and start a fixed article calibration.
const bundled=await page.evaluate(async()=>{const response=await fetch("e2-fixtures.json");const manifest=await fetch("e2-fixtures.sha256");const raw=await response.text();const expected=(await manifest.text()).trim();const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))),v=>v.toString(16).padStart(2,"0")).join("");return {ok:response.ok&&manifest.ok&&hash===expected,records:JSON.parse(raw).records.length};});
if(!bundled.ok||bundled.records!==390)throw Error("E2: invalid published article fixtures");
await page.getByRole("combobox",{name:"Экспериментальная серия"}).selectOption("cost");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.locator(".progress-strip").getByText(/Завершено калибровок: [1-9]/).waitFor({timeout:90000});
await page.locator(".topbar").getByRole("button",{name:"Остановить",exact:true}).click();
await page.locator('[data-e2-phase="stopped"]').waitFor({timeout:15000});
const e2PartialCount=Number(await page.locator('[data-e2-phase="stopped"]').getAttribute("data-e2-completed"));
const preliminaryChart=page.locator(".e2a-chart-preliminary-pareto");
await preliminaryChart.waitFor();
const preliminaryScale=await preliminaryChart.evaluate(svg=>{
 const parent=svg.parentElement,style=getComputedStyle(parent);
 return svg.getBoundingClientRect().width/(parent.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));
});
if(Math.abs(preliminaryScale-2/3)>.02)throw Error("E2: preliminary Pareto chart scale is "+preliminaryScale);

if(!(e2PartialCount>0&&e2PartialCount<30))throw Error("E2 P2: stopping must retain a nonempty incomplete durable prefix");
const [e2PartialFile]=await Promise.all([page.waitForEvent("download",{timeout:15000}),page.getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
const e2Partial=JSON.parse(fs.readFileSync(await e2PartialFile.path(),"utf8"));
if(e2Partial.complete||e2Partial.resultStatus!=="stopped"||e2Partial.runEvidence.completed!==e2PartialCount||e2Partial.records.length!==e2PartialCount||e2Partial.tables.paired||e2Partial.scientificAcceptance!==false||e2Partial.scientificConclusions.findings.some(f=>f.status==="statistical"||f.status==="conditional"))throw Error("E2 P2: incomplete export must be explicitly preliminary");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.waitForFunction(n=>{const el=document.querySelector('[data-e2-phase="running"],[data-e2-phase="complete"]');return el&&Number(el.dataset.e2Completed)>=n;},e2PartialCount,{timeout:45000});
const resumed=await page.locator('[data-e2-phase]').getAttribute("data-e2-phase");
if(resumed==="running")await page.locator(".topbar").getByRole("button",{name:"Остановить",exact:true}).click();
await page.locator(".topbar").getByRole("button",{name:"Сбросить",exact:true}).click();
const firstSeed = await seedInput.inputValue();
await page.locator(".topbar").getByRole("button",{name:"Новый сид",exact:true}).click();
if((await seedInput.inputValue())===firstSeed)throw Error("Common toolbar seed action has no effect on research study");
await page.locator(".topbar").getByRole("button",{name:"Сбросить",exact:true}).click();
await page.getByRole("combobox",{name:"Режим исследования"}).selectOption("custom");
await page.getByRole("spinbutton",{name:"R — число калибровок"}).fill("2");
await page.getByRole("spinbutton",{name:"M — наблюдений на условный закон"}).fill("500");
await page.locator(".topbar").getByRole("button", { name: "Запустить", exact: true }).click();
await page.locator('[data-e2-phase="complete"]').waitFor({timeout:45000});
await page.locator(".r27-summary-panel .r27-table tbody tr").first().waitFor({timeout:45000});
await page.getByRole("combobox",{name:"Метод KPI"}).selectOption("3");
await page.getByRole("combobox",{name:"Калибровка KPI"}).selectOption("0");
if(!(await page.locator(".r27-replay").innerText()).includes("S3, M3, калибровка 1"))throw Error("E2 P0: topology is not scoped to selected method");
await page.locator(".e2a-observation-map").waitFor({timeout:45000});
await page.getByRole("combobox",{name:"Тип наблюдения"}).selectOption("index");
await page.getByRole("spinbutton",{name:"Индекс наблюдения"}).fill("12");
await page.getByRole("button",{name:"Показать",exact:true}).click();
await page.locator(".e2a-observation-map").getByText(/Наблюдение № 12/).waitFor({timeout:45000});
if(await page.locator(".e2a-observation-map tbody tr.e2a-selected").count()!==1)throw Error("E2 P1: selected policy not marked in replay comparison");
if(await page.locator(".e2a-observation-map rect[role=button]").count()===0)throw Error("E2 P1: map lacks weighted observation bins");
await page.getByRole("button", {name:"Воспроизвести"}).click();
await page.getByRole("button", {name:"Пауза"}).click();
await page.getByRole("slider", {name:"Выбор этапа"}).press("ArrowRight");
await page.getByRole("combobox",{name:"Калибровка KPI"}).selectOption("all");
await page.getByRole("combobox",{name:"Метод KPI"}).selectOption("6");
const researchComputed = await page.locator(".r27-summary-panel .r27-table tbody tr").count() === 8;
if(!researchComputed)throw Error("E2: expected eight methods");
const passportPanel=page.locator("section.panel").filter({hasText:"Паспорта ключевых показателей"});
const metricPassportRows=await passportPanel.locator("tbody tr").count();
if(metricPassportRows!==13)throw Error("E2: expected thirteen metric passports");
if(!(await passportPanel.innerText()).includes("пройден"))throw Error("E2: metric accounting audit failed");
const [e2Download]=await Promise.all([page.waitForEvent("download",{timeout:15000}),page.getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
const e2Result=JSON.parse(fs.readFileSync(await e2Download.path(),"utf8"));
if(e2Result.records.length!==2||e2Result.raw.fixed.length!==16||e2Result.tables.fixed.length!==8||e2Result.config.m!==500)throw Error("E2: raw result incomplete");
if(!e2Result.complete||e2Result.resultStatus!=="complete"||!e2Result.runEvidence.integrity||e2Result.runEvidence.completed!==2||e2Result.scientificAcceptance!==false||e2Result.operationalApproval!==false||!e2Result.scientificConclusions.findings.some(f=>f.id==="field"))throw Error("E2 P2: complete computation and field acceptance must remain distinct");
if(e2Result.selectedContext?.series!=="fixed"||e2Result.selectedContext.method!==6||!e2Result.raw.fixed.every(r=>Number.isFinite(r.escalation)&&Number.isFinite(r.correct_auto)))throw Error("E2 P0: selected scope or additional metrics absent from export");
const comparisonGrid=page.locator(".r27-study-topline");
const plotBox=await comparisonGrid.locator(":scope > .r27-topology-full").boundingBox();
const matrixBox=await comparisonGrid.locator(":scope > .r27-comparison-matrix").boundingBox();
if(!plotBox||!matrixBox||Math.abs(plotBox.width-matrixBox.width)>3||Math.abs(plotBox.y-matrixBox.y)>3||
   Math.abs(matrixBox.x-(plotBox.x+plotBox.width+12))>5)
 throw Error("UI-E2: chart and scenario matrix must be equal-width adjacent panels: "+JSON.stringify({plotBox,matrixBox}));
if((await page.locator(".r27-comparison-matrix").count())!==1)throw Error("UI-E2: duplicate comparison matrix");
const analyticalOrder=await page.locator("main[data-study='uncertainty'] .e2-result-layout").evaluate(el=>{
 const nodes=[...el.children],study=el.querySelector(":scope > .r27-study-summary"),kpis=el.querySelector(":scope > .r27-research-kpis"),analytics=el.querySelector(":scope > .e2a-grid"),summary=el.querySelector(":scope > .r27-summary-panel"),topline=el.querySelector(".r27-study-topline");
 return Boolean(study&&kpis&&analytics&&summary&&topline&&nodes.indexOf(study)<nodes.indexOf(kpis)&&nodes.indexOf(kpis)<nodes.indexOf(analytics)&&nodes.indexOf(analytics)<nodes.indexOf(summary)&&(study.compareDocumentPosition(topline)&Node.DOCUMENT_POSITION_FOLLOWING)&&(topline.compareDocumentPosition(kpis)&Node.DOCUMENT_POSITION_FOLLOWING));
});
if(!analyticalOrder)throw Error("E2: topology must follow context passport and precede KPI, analytical charts and summary");
if((await page.locator(".r27-research-kpis > .kpi").count())!==6||await page.locator(".e2a-metrics > div").count()!==10)throw Error("R4: KPI accounting mismatch");
for(const title of ["Структура решений","Декомпозиция ожидаемых потерь","Автоматизация — потери","Разброс по калибровкам"])await page.getByRole("heading",{name:title,exact:true}).waitFor();

await page.getByRole("combobox",{name:"Таблица результатов"}).selectOption("validity");
if((await page.getByRole("combobox",{name:"Метод KPI"}).locator("option").count())!==1)throw Error("E2 P0: validity offers unrelated methods");
if((await page.locator(".r27-comparison-matrix tbody tr").count())!==0)throw Error("E2 P0: unrelated fixed matrix leaked into validity");
if((await page.locator(".r27-analytics > section.panel.r27-panel").count())<2)throw Error("Research study diagrams must use the shared panel component");
await page.getByRole("combobox",{name:"Таблица результатов"}).selectOption("fixed");
const topologyVisibleOnResearch = await page.locator(".r27-playback-svg").count();
const researchScreenshot = path.join(here, "research2027.png");
await page.screenshot({ path: researchScreenshot, fullPage: false });
await assertNoE2Services(page);
await selectE2Mode(page,"Монте-Карло");
await page.getByRole("spinbutton",{name:"N — число имитаций"}).fill("3000");
await page.getByRole("spinbutton",{name:"M — объём калибровки"}).fill("500");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.getByRole("heading",{name:"Итоговая таблица Монте-Карло",exact:true}).waitFor({timeout:45000});
const [mcDownload]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
const mcResult=JSON.parse(fs.readFileSync(await mcDownload.path(),"utf8"));
if(mcResult.n!==3000||mcResult.checkpoints.length!==16||!mcResult.exact||mcResult.pairHist.flat(2).reduce((a,b)=>a+b,0)!==3000||mcResult.paired.length!==6)throw Error("E2.1 MC export incomplete");
await page.getByRole("heading",{name:"Аналитика Монте-Карло",exact:true}).waitFor();
await page.getByRole("combobox",{name:"Показатель аналитической панели MC",exact:true}).selectOption("fn");
await page.getByRole("img",{name:"Парные доверительные интервалы",exact:true}).waitFor();
await page.getByRole("combobox",{name:"Представление матрицы решений",exact:true}).selectOption("counts");
await page.getByRole("combobox",{name:"Величина тепловой карты MC",exact:true}).selectOption("radius");
await page.getByRole("combobox",{name:"Решающая политика Монте-Карло"}).selectOption("7");
await page.locator(".r27-summary-panel").getByRole("cell",{name:"Условная вероятность FN | X=1",exact:true}).waitFor();
const classicTable=page.locator(".r27-summary-panel tbody");
if(await classicTable.getByRole("cell",{name:"M6",exact:true}).count())throw Error("MC P0: mismatched classic context");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.getByRole("heading",{name:"Итоговая таблица Монте-Карло",exact:true}).waitFor({timeout:45000});
await page.getByRole("spinbutton",{name:"Повторов на сценарий MC",exact:true}).fill("1");
await page.getByRole("button",{name:"Запустить пакет S1–S8",exact:true}).click();
await page.getByText("Завершено 8 / 8. Серия завершена.",{exact:true}).waitFor({timeout:90000});
await page.getByRole("img",{name:"Межсценарная тепловая карта MC",exact:true}).waitFor();
const [batchMCDownload]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Протокол MC JSON",exact:true}).click()]);
const batchMC=JSON.parse(fs.readFileSync(await batchMCDownload.path(),"utf8"));
if(batchMC.records.length!==8||!batchMC.summary.complete||!batchMC.summary.structuralPass)throw Error("E2 MC P2 batch failed");
for(const [button,ext] of [["Карта SVG",".svg"],["Карта PNG",".png"],["Пакет MC CSV",".csv"]]){
 const [file]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:button,exact:true}).click()]);
 if(!file.suggestedFilename().endsWith(ext)||fs.statSync(await file.path()).size<50)throw Error("MC P2 export "+ext);
}
await page.getByRole("button",{name:"Сравнить M6/M7/M12 при равном N",exact:true}).click();
await page.getByRole("heading",{name:"Равное число запросов — общие наблюдения",exact:true}).waitFor({timeout:90000});

const extensionEvidence={};
// New deterministic Lyapunov mode: actual navigation, analytical result, export,
// invalid probability gain, and independent linear negative control.
await selectE2Mode(page,"Устойчивость");
await page.getByRole("heading",{name:"Устойчивость по Ляпунову — математическая постановка",exact:true}).waitFor();
await page.locator(".sidebar").getByRole("spinbutton",{name:"Коэффициент адаптации k"}).fill("1");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.getByRole("heading",{name:"Динамика отклонения и функция Ляпунова",exact:true}).waitFor();
await page.getByRole("heading",{name:"Связь динамики состояния с автоматическими решениями E2",exact:true}).waitFor();
const [lyapunovDownload]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Экспорт JSON",exact:true}).click()]);
const lyapunovResult=JSON.parse(fs.readFileSync(await lyapunovDownload.path(),"utf8"));
if(lyapunovResult.decisions.status!=="exact"||lyapunovResult.decisions.rows.length===0||lyapunovResult.analytics.trace.length!==41)throw Error("E2 P1 analytics export incomplete");
if(lyapunovResult.certificate.rho!==0||lyapunovResult.summary.settlingSteps!==1||lyapunovResult.summary.finalNorm!==0||!lyapunovResult.summary.simplexValidAll)throw Error("E2 Lyapunov exact reference failed");
if(await page.locator(".sidebar .run-button").count()!==1||await page.locator(".sidebar .run-button").innerText()!=="Запустить эксперимент")throw Error("E2 stability: shared run control missing");
if(await page.locator("main.content .recharts-wrapper:visible").count()>3)throw Error("E2 stability: too many default charts");
await page.locator(".sidebar").getByRole("combobox",{name:"Вид исследования устойчивости"}).selectOption("extended");
await page.getByRole("spinbutton",{name:"P2: горизонт",exact:true}).fill("4");
await page.getByRole("spinbutton",{name:"P2: парных повторов",exact:true}).fill("2");
await page.getByRole("spinbutton",{name:"P2: контрольных моментов",exact:true}).fill("2");
await page.locator(".sidebar .run-button").click();
await page.getByRole("combobox",{name:"Анализируемый результат"}).selectOption("stochastic");
await page.getByRole("heading",{name:"Стохастическая адаптация по наблюдаемым частотам",exact:true}).waitFor();
const [p2Download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Экспорт P2 JSON",exact:true}).click()]);
const p2Result=JSON.parse(fs.readFileSync(await p2Download.path(),"utf8"));
if(p2Result.stochastic.raw.length!==2||p2Result.stochastic.rows.length!==5||p2Result.acceptance.operationalStability!==false||p2Result.delay.rows.length!==5||p2Result.certificate.status!=="exact")throw Error("E2 P2 export incomplete");

if(await page.locator("main.content .recharts-wrapper:visible").count()>1)throw Error("E2 stability: extended view must display one graph");
await page.getByRole("combobox",{name:"Анализируемый результат"}).selectOption("delay");
await page.getByRole("combobox",{name:"Представление задержки"}).selectOption("boundary");
await page.getByRole("img",{name:"Область устойчивости по задержке и коэффициенту"}).waitFor();
await page.getByRole("combobox",{name:"Анализируемый результат"}).selectOption("certificate");
await page.getByRole("combobox",{name:"Вид зависимости"}).selectOption("gap");
await page.getByRole("spinbutton",{name:"Целевая достаточная автоматизация"}).fill("0.5");
await page.getByRole("combobox",{name:"Анализируемый результат"}).selectOption("tracking");
await page.getByRole("combobox",{name:"Задача слежения P2"}).selectOption("switch");
await page.getByRole("heading",{name:"Контрпример: две устойчивые матрицы, неустойчивое чередование",exact:true}).waitFor();
await page.getByRole("combobox",{name:"Задача слежения P2"}).selectOption("tracking");
await page.getByRole("spinbutton",{name:"Горизонт",exact:true}).fill("20");
await page.getByRole("spinbutton",{name:"Повторы",exact:true}).fill("2");
await page.getByRole("button",{name:"Рассчитать слежение P2",exact:true}).click();
await page.getByText("Лучший k на сетке",{exact:true}).waitFor();
await page.locator(".sidebar").getByRole("combobox",{name:"Вид исследования устойчивости"}).selectOption("basic");
await page.locator(".sidebar").getByRole("spinbutton",{name:"Коэффициент адаптации k"}).fill("2.2");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.getByRole("alert").filter({hasText:"Probability adaptation requires"}).waitFor();
await page.locator(".sidebar").getByRole("combobox",{name:"Пространство состояния"}).selectOption("linear");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.getByText("Неустойчива",{exact:true}).waitFor();
extensionEvidence["Устойчивость"]={mode:"stability",classification:lyapunovResult.certificate.classification,rows:lyapunovResult.rows.length,complete:true};
for(const name of ["Чувствительность","Робастность","Оптимизация","Динамика","СМО","Данные"]){
 await selectE2Mode(page,name);
 await page.getByRole("heading",{name:(name==="Данные"?"Неполные наблюдения":name)+" — методика исследования",exact:true}).waitFor();
 if(name!=="Данные"){
  if(name==="СМО"){
   await page.getByRole("combobox",{name:"Источник автоматизации"}).selectOption("manual");
   await page.getByRole("spinbutton",{name:"Число запросов к операторам"}).fill("200");
   await page.getByRole("spinbutton",{name:"Исключить первых запросов"}).fill("20");
   await page.getByRole("spinbutton",{name:"Повторностей"}).fill("1");
  }else{
   await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
   await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
   if(name==="Чувствительность"){
    await selectE2Analysis(page,"two");
    await page.getByRole("spinbutton",{name:"Уровней первого фактора"}).fill("2");
    await page.getByRole("spinbutton",{name:"Уровней второго фактора"}).fill("2");
    await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
   }
   if(name==="Робастность"){
    await page.getByRole("spinbutton",{name:"Уровней интенсивности (0–1)"}).fill("2");
    await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
   }
   if(name==="Оптимизация"){
    await page.getByRole("spinbutton",{name:"Независимых калибровок",exact:true}).fill("1");
    await page.getByRole("spinbutton",{name:"Независимый синтетический тест",exact:true}).fill("100");
    await page.getByRole("spinbutton",{name:"Максимум групп"}).fill("2");
    await page.getByRole("spinbutton",{name:"Максимум агентов в группе"}).fill("3");
   }
   if(name==="Динамика"){
    await page.getByRole("spinbutton",{name:"Количество запросов"}).fill("100");
    await page.getByRole("spinbutton",{name:"Размер окна каждого класса"}).fill("50");
   }
  }
 }else{
  await page.locator(".sidebar").getByText(/Синтетический демонстрационный набор/).waitFor();
 }
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 const payload=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
 if(!payload.complete||!payload.tables.rows.length)throw Error("E2 extension result missing: "+name);
 if(name==="Чувствительность"){
  if(payload.tables.rows.length!==4||payload.sensitivitySchema!=="sensitivity-p0-1"||payload.tables.comparison.length!==32)throw Error("E2 sensitivity comparison incomplete");
  if(payload.tables.comparison.some(v=>!Number.isFinite(v.fn)||!Number.isFinite(v.fp)||v.method!==6&&v.tight!==null))throw Error("E2 sensitivity metric or scope mismatch");
  if(!payload.tables.contrasts.some(v=>v.kind==="interaction"&&v.method===6&&v.metric==="loss"&&v.n===1&&v.low===null))throw Error("E2 sensitivity paired contrast missing");
  await page.getByRole("heading",{name:"Сравнение методов на общей калибровке",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Парные эффекты и интервалы",exact:true}).waitFor();
  if(payload.sensitivityAnalyticsSchema!=="sensitivity-p1-1"||!payload.tables.analytics.effects.length||payload.tables.analytics.switching.length!==4||!payload.tables.analytics.matched.length)throw Error("E2 sensitivity P1 export incomplete");
  await page.getByTestId("sensitivity-analytics").waitFor();
  await page.getByRole("heading",{name:"Абсолютная и относительная чувствительность",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Карта взаимодействия факторов",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Допустимость по всем запланированным повторам",exact:true}).waitFor();
  await page.getByTestId("sensitivity-local-p1").waitFor();
  await page.getByRole("heading",{name:"Запасы до ограничений и рациональный выбор",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Разложение ожидаемых потерь",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Знаки парных взаимодействий и контрпримеры",exact:true}).waitFor();
  await page.getByTestId("sensitivity-switching-summary").waitFor();
  await page.getByRole("heading",{name:"Переключение политики M6",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Сравнение при равной автоматизации",exact:true}).waitFor();
 }
 if(name==="Робастность"){
  if(payload.tables.rows.length!==2||payload.robustnessAnalyticsSchema!=="robustness-p1-1")throw Error("E2 stress grid or P1 schema incomplete");
  await page.getByRole("heading",{name:"Аналитическая панель робастности",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Карта допустимости по интенсивности",exact:true}).waitFor();
  await page.getByRole("button",{name:"Профили и сравнение",exact:true}).click();
  await page.getByRole("heading",{name:"Парные эффекты (forest plot)",exact:true}).waitFor();
  await page.getByRole("button",{name:"Диагностика",exact:true}).click();
  await page.getByRole("heading",{name:"Матрица смены решений",exact:true}).waitFor();
  await page.getByRole("button",{name:"Данные и экспорт",exact:true}).click();
  await page.getByRole("button",{name:"Скачать выбранный контекст JSON",exact:true}).waitFor();
 }
 if(name==="Оптимизация"){if(payload.tables.rows.length!==2*payload.config.optMethods.length||payload.optimizationAnalyticsSchema!=="optimization-p1-1")throw Error("E2 candidate grid or P1 schema incomplete");await page.getByRole("heading",{name:"Аналитическая панель оптимизации",exact:true}).waitFor();await page.getByRole("button",{name:"Параметры",exact:true}).click();await page.getByRole("heading",{name:"Карта параметров и допустимости",exact:true}).waitFor();await page.getByRole("combobox",{name:"Показатель карты",exact:true}).selectOption("status");await page.getByRole("button",{name:"Парето и методы",exact:true}).click();await page.getByRole("heading",{name:"Сравнение методов при общих требованиях",exact:true}).waitFor();const [view]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Экспорт аналитики JSON",exact:true}).click()]);const exported=JSON.parse(fs.readFileSync(await view.path(),"utf8"));if(exported.schema!=="optimization-p1-1"||exported.selection.tab!=="pareto"||exported.analytics.operationalApproval!==false)throw Error("E2 P1 export");}
 if (name === "Динамика") {
   const {experiment, reps} = payload.config;
   const policies = ["Фиксированная", "Скользящее окно", "Перекалибровка по сигналу"];
   const rows = payload.tables.rows;
   if (experiment !== "adaptive" || !Number.isInteger(reps) || reps < 1 || rows.length !== reps * policies.length)
     throw Error("E2 adaptive comparison incomplete: "+JSON.stringify({experiment,reps,rows:rows.length}));
   for (let rep = 0; rep < reps; rep++) {
     const sample = rows.filter(row => row.rep === rep);
     if (sample.length !== 3 || !policies.every(policy => sample.some(row => row.policy === policy)))
       throw Error("E2 adaptive comparison incomplete for repeat "+rep);
   }
 }
 if(name==="СМО"&&payload.tables.rows.length!==1)throw Error("E2 queue replicates incomplete");
 if(name==="Данные"&&(!payload.dataResult.synthetic||payload.dataResult.split.testN!==400||payload.dataResult.certified))throw Error("E2 data split or provenance missing");
 extensionEvidence[name]={rows:payload.tables.rows.length,mode:payload.mode,complete:payload.complete};
}

// E2.9–E2.12: exercise the actual new controls and inspect exported scientific records.
const downloadE2=async()=>{
 await page.getByRole("status").filter({hasText:"Экспериментальная серия завершена"}).waitFor({timeout:60000});
 const [d]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 return JSON.parse(fs.readFileSync(await d.path(),"utf8"));
};
const runE2=()=>page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await selectE2Route(page,"A5.3");
for(const name of ["Автоматически выявить группы","Предположение независимых одинаково распределённых тестовых запросов"]){
 const checkbox=page.getByRole("checkbox",{name,exact:true});
 const size=await checkbox.boundingBox();
 if(!size||Math.abs(size.width-14)>1||Math.abs(size.height-14)>1)throw Error("E2 compact data checkbox: "+name+" "+JSON.stringify(size));
 const inline=await checkbox.evaluate(el=>{const a=el.getBoundingClientRect(),b=el.nextElementSibling.getBoundingClientRect();return b.left>=a.right&&b.left-a.right<=12&&Math.abs(b.top-a.top)<=6;});
 if(!inline)throw Error("E2 checkbox and label alignment: "+name);
}
if(!await page.getByRole("checkbox",{name:"Автоматически выявить группы"}).isChecked())throw Error("R3 grouping preset not active");
await runE2();
const groupingE2=await downloadE2();
if(!groupingE2.dataResult.grouping||groupingE2.dataResult.grouping.discoveryN!==300||groupingE2.dataResult.split.trainN!==300||groupingE2.dataResult.summary.length!==2)throw Error("E2.11 independent discovery/calibration/test split failed");
await page.getByRole("img",{name:"Граф условных информационных зависимостей"}).waitFor();
extensionEvidence["Группировка"]={groups:groupingE2.dataResult.grouping.groups.length,discovery:300,calibration:300,test:400};

await selectE2Mode(page,"Оптимизация");
const pointwiseHelp=page.locator(".sidebar .field-term[data-e2-help]").filter({hasText:"Требовать поточечную гарантию предпочтения и риска"});
await pointwiseHelp.waitFor({state:"attached"});
if(await pointwiseHelp.evaluate(term=>getComputedStyle(term,"::after").display)!=="inline-block"){
 throw Error("E2 optimization: expected an inline tooltip icon on the term");
}
await page.getByRole("combobox",{name:"Вид оптимизации / расширения"}).selectOption("heterogeneous");
await page.getByRole("spinbutton",{name:"Независимых калибровок",exact:true}).fill("1");
await page.getByRole("spinbutton",{name:"Независимый синтетический тест",exact:true}).fill("100");
await page.getByRole("textbox",{name:"Неоднородные конфигурации JSON"}).fill(JSON.stringify([{name:"Малая",groups:[2,3]},{name:"Большая",groups:[20,20,20,20]}]));
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"Объём номинальной имитации"}).fill("1000");
await runE2();
const designE2=await downloadE2();
if(designE2.records.length!==2||designE2.records[0].algorithm!=="exact"||designE2.records[1].algorithm!=="mc_certificate"||designE2.records[1].loss!==null)throw Error("E2.12 heterogeneous design or MC semantics failed");
extensionEvidence["Неоднородные конфигурации"]={candidates:2,algorithm:designE2.records.map(r=>r.algorithm)};

await selectE2Mode(page,"Монте-Карло");
await page.getByRole("button",{name:"Расширенный Монте-Карло",exact:true}).click();
await page.getByRole("heading",{name:"Расширенный Монте-Карло — методика исследования",exact:true}).waitFor();
for(const [name,value] of [["Размеры групп (через запятую)","2,2,2,2"],["u при X=0 (через запятую)","0.2,0.2,0.2,0.2"],["u при X=1 (через запятую)","0.8,0.8,0.8,0.8"],["Корреляции ρ (через запятую)","0.3,0.3,0.3,0.3"]])await page.getByRole("textbox",{name,exact:true}).fill(value);
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"Максимум имитаций на калибровку"}).fill("2000");
await page.getByRole("spinbutton",{name:"Точность (0 — фиксированный объём)"}).fill("1");
await page.getByRole("checkbox",{name:"Выборка по значимости по классу угрозы"}).check();
await page.getByRole("checkbox",{name:"Точное сравнение M6 и M7",exact:true}).check();
await runE2();
const advancedE2=await downloadE2();
if(advancedE2.records.length!==2||advancedE2.config.groups.length!==4||advancedE2.records.some(r=>r.n!==1000||!r.achieved)||advancedE2.tables.rows.length!==4)throw Error("E2.10 adaptive importance sampling failed");
if(advancedE2.tables.rows.some(r=>!Number.isFinite(r.exactLoss)||!Number.isFinite(r.exactFn)||!Number.isFinite(r.exactFp)))throw Error("MC P0: missing exact reference");
if(advancedE2.records.some(r=>r.paired.length!==6||r.pairHist.flat(2).reduce((a,b)=>a+b,0)!==r.n))throw Error("MC P1: pair data incomplete");
await page.getByRole("combobox",{name:"Решающая политика / алгоритм MC"}).selectOption({label:"M7 / Выборка по значимости по классу"});
await page.getByRole("combobox",{name:"Повтор калибровки"}).selectOption("1");
await page.getByRole("combobox",{name:"Повтор калибровки"}).selectOption("all");
await page.getByText("Описательные средние; интервалы не агрегируются",{exact:true}).waitFor();
extensionEvidence["Расширенный Монте-Карло"]={groups:4,calibrations:2,adaptiveN:advancedE2.records.map(r=>r.n)};
await page.getByRole("button",{name:"Классический Монте-Карло S1–S8",exact:true}).click();

// E2.13–E2.16: four new calculations through the real browser controls.
await selectE2Mode(page,"Динамика");
await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("weighted");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"Количество запросов"}).fill("100");
await page.getByRole("spinbutton",{name:"Размер окна каждого класса"}).fill("50");
await page.getByRole("spinbutton",{name:"Короткое окно"}).fill("20");
await page.getByRole("spinbutton",{name:"Повторов на режим"}).fill("1");
await runE2();
const weightedE2=await downloadE2();
const dynPanel=page.getByTestId("dynamics-analytics");
await dynPanel.getByRole("heading",{name:"Динамика — аналитическая панель",exact:true}).waitFor();
if(weightedE2.dynamicsAnalyticsSchema!=="dynamics-p1-1"||weightedE2.dynamicsAnalytics.contexts.length!==2)throw Error("Dynamics P1 schema/context");
await dynPanel.getByRole("combobox",{name:"Сценарий динамики"}).selectOption({index:1});
await dynPanel.getByRole("combobox",{name:"Политика динамики"}).selectOption({index:1});
await dynPanel.getByRole("combobox",{name:"Повторность динамики"}).selectOption("0");
await dynPanel.getByRole("button",{name:"Временные траектории",exact:true}).click();
await dynPanel.getByRole("heading",{name:"Синхронизированные временные траектории",exact:true}).waitFor();
await dynPanel.getByRole("slider",{name:"Курсор по запросам"}).press("Home");
await dynPanel.getByRole("slider",{name:"Курсор по запросам"}).press("ArrowRight");
const [dynSVG]=await Promise.all([page.waitForEvent("download",{timeout:15000}),dynPanel.getByRole("button",{name:"SVG текущих графиков"}).click()]);
if(!fs.readFileSync(await dynSVG.path(),"utf8").includes("<svg"))throw Error("Dynamics SVG export");
await dynPanel.getByRole("button",{name:"Переходные процессы",exact:true}).click();
await dynPanel.getByRole("heading",{name:"Переходные процессы и восстановление",exact:true}).waitFor();
await dynPanel.getByText("Карта времени восстановления",{exact:true}).click();
await dynPanel.getByRole("table",{name:"Карта восстановления по эпизодам"}).waitFor();
await dynPanel.getByRole("button",{name:"Верификация и данные",exact:true}).click();
const [dynJSON]=await Promise.all([page.waitForEvent("download",{timeout:15000}),dynPanel.getByRole("button",{name:"JSON аналитики",exact:true}).click()]);
const dy=JSON.parse(fs.readFileSync(await dynJSON.path(),"utf8"));
if(dy.schema!=="dynamics-p1-1"||dy.selection.rep!==0||dy.selection.shift===0||dy.operationalApproval!==false)throw Error("Dynamics selection export");
if(dy.transitionAnalytics?.schema!=="e2-a4-transition-1"||dy.transitionAnalytics.operationalApproval!==false||dy.transitionAnalytics.bounds.n!==1)throw Error("A4 transition export incomplete");
const [transCSV]=await Promise.all([page.waitForEvent("download",{timeout:15000}),dynPanel.getByRole("button",{name:"CSV границ восстановления"}).click()]);
if(!fs.readFileSync(await transCSV.path(),"utf8").includes("lower"))throw Error("A4 recovery bounds CSV");
extensionEvidence["Динамика P1"]={schema:dy.schema,rep:dy.selection.rep,shift:dy.selection.shift,transitionSchema:dy.transitionAnalytics.schema};
if(weightedE2.records.length!==2||weightedE2.tables.rows.length!==8||weightedE2.records[0].stationaryGuarantee!==true)throw Error("E2.13 weighted adaptation missing");
extensionEvidence["Взвешенная калибровка"]={series:weightedE2.records.length,policies:4};
await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("optimal");
await page.getByRole("spinbutton",{name:"Бюджет запросов сообщений"}).fill("3");
await page.getByRole("spinbutton",{name:"R — калибровок на точку",exact:true}).fill("1");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("500");
await runE2();
const optimalE2=await downloadE2();
if(optimalE2.tables.rows.length!==3||optimalE2.tables.rows.some(r=>r.unsafe!==0)||optimalE2.tables.rows[2].nominalValue>optimalE2.tables.rows[1].nominalValue+1e-9)throw Error("E2.14 active DP missing");
extensionEvidence["Активный запрос"]={states:optimalE2.records[0].states,policies:3};
await selectE2Mode(page,"СМО");
await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption("closed");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"Горизонт потока (ч)"}).fill("1");
await page.getByRole("spinbutton",{name:"Разогрев (ч)"}).fill("0");
await page.getByRole("spinbutton",{name:"Повторностей"}).fill("1");
await runE2();
const closedE2=await downloadE2();
if(closedE2.tables.rows.length!==2||closedE2.tables.rows.some(r=>r.unsafe!==0||r.N<=0))throw Error("E2.15 feedback missing");
extensionEvidence["Замкнутая СМО"]={policies:2,N:closedE2.tables.rows[0].N};
await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption("joint");
await page.getByRole("spinbutton",{name:"Минимум операторов"}).fill("1");
await page.getByRole("spinbutton",{name:"Максимум операторов"}).fill("2");
await page.getByRole("spinbutton",{name:"Уровни базового порога"}).fill("1");
await page.getByRole("spinbutton",{name:"Уровни коэффициента связи"}).fill("1");
await runE2();
const jointE2=await downloadE2();
if(jointE2.tables.rows.length!==2||jointE2.records.length!==2||jointE2.tables.rows.some(r=>r.unsafe!==0))throw Error("E2.16 joint design missing");
extensionEvidence["Совместная оптимизация"]={candidates:2};

// E2.17–E2.18: evaluate Bayesian/CRC policies and incomplete observations in the real UI.
await selectE2Mode(page,"Чувствительность");
await selectE2Analysis(page,"alternatives");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"Объём отдельной калибровки риска"}).fill("100");
await page.getByRole("spinbutton",{name:"Объём независимого теста"}).fill("1000");
await runE2();
const alternativeE2=await downloadE2();
if(alternativeE2.tables.rows.length!==5||alternativeE2.records[0].riskRows.length!==100||new Set(alternativeE2.tables.rows.map(r=>r.guarantee)).size!==5)throw Error("E2.17 alternatives missing");
extensionEvidence["Байес и конформный риск"]={policies:5,calibration:100,test:1000};

// E2.37: the actual UI must not convert infeasibility to permission.
await selectE2Analysis(page,"safeDecision");
await page.getByRole("spinbutton",{name:"Валидация на каждый класс"}).fill("100");
await page.getByRole("spinbutton",{name:"Уровней каждого порога"}).fill("3");
await page.getByRole("spinbutton",{name:"Минимум гарантируемой автоматизации"}).fill("0.85");
await page.getByRole("combobox",{name:"Технический допуск a0"}).selectOption("false");
await page.getByRole("combobox",{name:"Технический допуск a1"}).selectOption("false");
await runE2();
const safeE2=await downloadE2();
if(safeE2.tables.rows.length!==5||safeE2.records[0].candidates.length!==10||safeE2.records[0].selected!==null||safeE2.tables.rows.at(-1).status!=="no_certified_candidate")throw Error("E2.37 unsafe feasibility result");
await page.getByRole("heading",{name:"Совместные ограничения безопасного допуска",exact:true}).waitFor();
extensionEvidence["Многокритериальный безопасный допуск"]={policies:5,candidates:10,failClosed:true};

// E2.38: synthetic prior shift, independent identification and explicit no-candidate output.
await selectE2Analysis(page,"priorShift");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"Тестовая доля угроз (синтетический генератор)"}).fill("0.0033");
await page.getByRole("spinbutton",{name:"Размеченные наблюдения источника на класс"}).fill("100");
await page.getByRole("spinbutton",{name:"Неразмеченные рабочие наблюдения"}).fill("100");
await page.getByRole("spinbutton",{name:"Случайный аудит рабочего окна (0 — нет)"}).fill("100");
await runE2();
const priorE2=await downloadE2();
if(priorE2.tables.rows.length!==7||priorE2.records[0].ranges.length!==3||priorE2.records[0].selected!==null||!priorE2.records[0].conditionsByDesign)throw Error("E2.38 prior identification missing");
await page.getByRole("heading",{name:"Идентификация рабочей частоты угроз",exact:true}).waitFor();
extensionEvidence["Сдвиг prior"]={policies:7,intervals:3,failClosed:true};

await selectE2Analysis(page,"hierarchy");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("500");
await runE2();
const hierE2=await downloadE2();
if(hierE2.tables.rows.length!==6||hierE2.records[0].trace.length!==4||!hierE2.records[0].scope||!hierE2.records[0].probes.length)throw Error("E2.39 hierarchy export missing");
await page.getByRole("heading",{name:"Иерархическая модель зависимости",exact:true}).waitFor();
extensionEvidence["Иерархическая зависимость"]={policies:6,regimes:2,scope:true};

await selectE2Analysis(page,"mnarTransport");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("500");
await runE2();
const mnarE2=await downloadE2();
if(mnarE2.tables.rows.length!==6||mnarE2.records[0].trace.length!==6||!mnarE2.records[0].scope||!mnarE2.records[0].inputs.length)throw Error("E2.40 MNAR export missing");
await page.getByRole("heading",{name:"Совместная частичная идентификация MNAR",exact:true}).waitFor();
extensionEvidence["Перенос MNAR"]={policies:6,scope:true};

await selectE2Analysis(page,"robustSources");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("500");
await runE2();
const sourceE2=await downloadE2();
if(sourceE2.tables.rows.length!==5||sourceE2.records[0].trace.length!==5||!sourceE2.records[0].scope||sourceE2.records[0].invalid!==1)throw Error("E2.41 source export missing");
await page.getByRole("heading",{name:"Робастная калибровка по источникам",exact:true}).waitFor();
extensionEvidence["Робастная калибровка"]={policies:5,sources:5,scope:true};

await selectE2Analysis(page,"eventCertificates");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("500");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"Валидация на каждый класс"}).fill("100");
await page.getByRole("spinbutton",{name:"Уровней каждого порога"}).fill("3");
await page.getByRole("combobox",{name:"Технический допуск a0"}).selectOption("false");
await page.getByRole("combobox",{name:"Технический допуск a1"}).selectOption("false");
await runE2();
const eventE2=await downloadE2();
if(eventE2.tables.rows.length!==4||eventE2.records[0].candidates.length!==10||eventE2.records[0].choices.some(v=>v!==null)||eventE2.records[0].feasibleCounts.some(v=>v!==0))throw Error("E2.42 event certificate fail-closed regression");
await page.getByRole("heading",{name:"Событийные сертификаты безопасного допуска",exact:true}).waitFor();
extensionEvidence["Событийные сертификаты"]={policies:4,candidates:10,failClosed:true};

await selectE2Analysis(page,"exactInteraction");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("500");
await runE2();
const exactE2=await downloadE2();
if(exactE2.tables.rows.length!==4||exactE2.records[0].coefficients.length!==20||!exactE2.records[0].regions.length)throw Error("E2.43 exact interaction export missing");
await page.getByRole("heading",{name:"Точные области знака по доле пропусков",exact:true}).waitFor();
extensionEvidence["Точное взаимодействие"]={policies:2,coefficients:20,exact:true};

await selectE2Analysis(page,"pairedInteraction");
await page.getByRole("spinbutton",{name:"Глубина точной классификации"}).fill("1");
await runE2();
const pairedE2=await downloadE2();
if(pairedE2.tables.rows.length!==20||pairedE2.records[0].results.map(v=>v.appliedModel.m).join(",")!=="500,2000,5000,20000,100000")throw Error("E2.43 paired calibration export missing");
await page.getByRole("heading",{name:"Парная серия объёмов калибровки",exact:true}).waitFor();
extensionEvidence["Парная калибровка"]={levels:5,policies:2,nested:true};

await selectE2Analysis(page,"tensorInteraction");
await page.getByRole("spinbutton",{name:"Глубина двумерной классификации"}).fill("1");
await runE2();
const tensorE2=await downloadE2();
if(tensorE2.tables.rows.length!==2||tensorE2.records[0].contrasts.length!==2||!tensorE2.records[0].regions.length)throw Error("E2.43 tensor export missing");
await page.getByRole("heading",{name:"Сертифицированные ячейки и области переключения",exact:true}).waitFor();
extensionEvidence["Точная двумерная поверхность"]={metrics:2,exact:true};






await selectE2Mode(page,"Данные");
await page.getByRole("combobox",{name:"Вид калибровочных наблюдений"}).selectOption("partial");
await page.locator(".sidebar").getByText(/Синтетический пример неполной калибровки/).waitFor();
await runE2();
const partialE2=await downloadE2();
if(partialE2.tables.rows.length!==2||!partialE2.dataResult.partial||partialE2.dataResult.certified||partialE2.dataResult.split.testN!==400)throw Error("E2.18 partial calibration missing");
await page.getByRole("heading",{name:"Оценки условных законов и границы завершения",exact:true}).waitFor();
extensionEvidence["Неполная калибровка"]={policies:2,test:400};

// E2.20: the finite differences use exactly four points per complete cell.
await selectE2Mode(page,"Чувствительность");
await selectE2Analysis(page,"interaction");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"Уровней по каждой оси"}).fill("3");
await runE2();
const interE2=await downloadE2();
if(interE2.records.length!==9||interE2.tables.rows.length!==9||interE2.tables.aux.length!==4||interE2.records.some(r=>r.lossOracle>r.lossM6+1e-9))throw Error("E2.20 interaction incomplete");
await page.getByRole("heading",{name:"Карта локального взаимодействия",exact:true}).waitFor();
extensionEvidence["Взаимодействие факторов"]={points:9,pairedCells:4};

await seedHistoricalBatch(page,{batchN:4,reps:2});
await selectE2Route(page,"A2.4");
await page.getByRole("combobox",{name:"Внутренняя завершённая серия"}).locator("option").filter({hasText:"8 ед."}).waitFor({state:"attached"});
await page.getByRole("button",{name:"Открыть внутреннюю серию",exact:true}).click();
await page.getByRole("heading",{name:"Выявление закономерностей и контрпримеров",exact:true}).waitFor();
await page.getByRole("spinbutton",{name:"Минимум конфигураций в правиле"}).fill("2");
await page.getByRole("spinbutton",{name:"Уровень метрики"}).fill("10");
await page.locator("main.content").getByRole("button",{name:"Выявить закономерности",exact:true}).click();
await page.getByText("Поиск: 2; проверка: 2;",{exact:false}).waitFor();
const patternDownload=page.waitForEvent("download");
await page.getByRole("button",{name:"Скачать анализ JSON",exact:true}).click();
const patternFile=await patternDownload;
if(patternFile.suggestedFilename()!=="imas_e2_patterns.json")throw Error("E2.32 analysis export absent");
extensionEvidence["Анализ закономерностей"]={discovery:2,confirmation:2,export:true};

// Retired batch launch is covered by native archive/backend tests.
await assertNoE2Services(page);

await selectE2Mode(page,"Робастность");
await page.getByRole("combobox",{name:"Тип нарушения"}).selectOption("dependenceRobust");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"Уровней интенсивности (0–1)"}).fill("3");
await runE2();
const depE2=await downloadE2();
if(depE2.records.length!==3||depE2.tables.rows.length!==6||!depE2.tables.rows[1].assumptionsValid||depE2.tables.rows[3].assumptionsValid)throw Error("E2.21 TV experiment incomplete");
await page.getByRole("heading",{name:"Робастность к остаточной зависимости",exact:true}).waitFor();
extensionEvidence["Межгрупповая TV"]={points:3,policies:2};
await page.getByRole("combobox",{name:"Тип нарушения"}).selectOption("compoundP2");
await page.getByRole("spinbutton",{name:"P2: уровней на фактор"}).fill("2");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await runE2();
const robustP2=await downloadE2();
if(robustP2.robustnessP2Schema!=="robustness-p2-1"||robustP2.records.length!==4||robustP2.tables.rp2.cells.length!==32)throw Error("E2 robustness P2 plan incomplete");
await page.getByRole("heading",{name:"P2 — расширение исследований робастности",exact:true}).waitFor();
await page.getByRole("heading",{name:"Наихудшие законы и уточнённые TV-радиусы",exact:true}).waitFor();
await page.getByRole("combobox",{name:"P2: метод результатов"}).selectOption("3");
await page.getByRole("combobox",{name:"P2: точка результатов"}).selectOption("3");
await page.getByRole("button",{name:"Скачать P2 JSON",exact:true}).waitFor();
extensionEvidence["Робастность P2"]={units:4,cells:32};

await selectE2Mode(page,"Данные");
await page.getByRole("combobox",{name:"Вид калибровочных наблюдений"}).selectOption("identified");
await runE2();
const identifiedE2=await downloadE2();
if(identifiedE2.tables.rows.length!==3||!identifiedE2.dataResult.partial.identified||identifiedE2.dataResult.certified||identifiedE2.dataResult.diagnostics.some(v=>v.widthAfter>v.widthBefore+1e-10))throw Error("E2.22 identification incomplete");
await page.getByRole("heading",{name:"Оценки условных законов и границы завершения",exact:true}).waitFor();
extensionEvidence["Частичная идентификация"]={policies:3,test:400};

await selectE2Mode(page,"Динамика");
await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("monitor");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"Количество запросов"}).fill("200");
await page.getByRole("spinbutton",{name:"Объём независимого эталона"}).fill("200");
await page.getByRole("spinbutton",{name:"Повторов на режим"}).fill("1");
await page.getByRole("spinbutton",{name:"Минимум аудитов каждого класса"}).fill("20");
await runE2();
const monitorE2=await downloadE2();
if(monitorE2.records.length!==2||monitorE2.tables.rows.length!==8||monitorE2.records.some(r=>r.events.length!==200))throw Error("E2.23/25 monitor incomplete");
{const legacy=page.locator("details").filter({has:page.locator("summary").filter({hasText:"Исходные специализированные графики и протоколы (диагностические данные)"})}).last();if(!await legacy.evaluate(e=>e.open))await legacy.locator(":scope > summary").click();}
await page.getByRole("heading",{name:"Сигналы контроля адекватности",exact:true}).waitFor();
extensionEvidence["Контроль адекватности"]={runs:2,policies:4,requests:200};

await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("admission");
await page.getByRole("spinbutton",{name:"Количество запросов"}).fill("200");
await page.getByRole("spinbutton",{name:"Обучение на каждый класс"}).fill("100");
await page.getByRole("spinbutton",{name:"Проверка на каждый класс"}).fill("100");
await page.getByRole("spinbutton",{name:"Максимум попыток допуска"}).fill("1");
await page.getByRole("spinbutton",{name:"Повторов на режим"}).fill("1");
await page.getByRole("combobox",{name:"Технический допуск a0"}).selectOption("false");
await page.getByRole("combobox",{name:"Технический допуск a1"}).selectOption("false");
await runE2();
const admissionE2=await downloadE2();
if(admissionE2.tables.rows.length<3||admissionE2.records.some(r=>r.attempts[0].selected!==null||r.events.some(v=>v.actions[2]!==2)))throw Error("E2.44 fail-closed regression");
{const legacy=page.locator("details").filter({has:page.locator("summary").filter({hasText:"Исходные специализированные графики и протоколы (диагностические данные)"})}).last();if(!await legacy.evaluate(e=>e.open))await legacy.locator(":scope > summary").click();}
await page.getByRole("heading",{name:"Независимые проверки кандидатов",exact:true}).waitFor();
extensionEvidence["Повторный допуск"]={policies:3,failClosed:true};

await page.getByRole("combobox",{name:"Политика отзыва"}).selectOption("staged");
await page.getByRole("spinbutton",{name:"Свежий блок частичного допуска на класс"}).fill("100");
await page.getByRole("spinbutton",{name:"Срок частичного допуска (запросы)"}).fill("50");
await runE2();
const stagedAdmissionE2=await downloadE2();
if(stagedAdmissionE2.records.some(r=>r.appliedModel.admissionResponse!=="staged"||r.events.some(v=>v.partialActive||v.actions[2]!==2)))throw Error("E2.44 staged fail closed");
extensionEvidence["Частичный подтверждённый допуск"]={configured:true,failClosed:true};
await page.getByRole("combobox",{name:"Политика отзыва"}).selectOption("legacy");
await page.getByRole("combobox",{name:"Технический допуск a0"}).selectOption("true");
await page.getByRole("combobox",{name:"Технический допуск a1"}).selectOption("true");

await selectE2Mode(page,"Чувствительность");
await selectE2Analysis(page,"riskBounds");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"Объём отдельной калибровки риска"}).fill("100");
await page.getByRole("spinbutton",{name:"Объём независимого теста"}).fill("1000");
await runE2();
const varianceE2=await downloadE2();
if(varianceE2.tables.rows.length!==7||varianceE2.records[0].control.curve.some(v=>!Number.isFinite(v.bernsteinBound)||!Number.isFinite(v.combinedBound)))throw Error("E2.30 PAC variance incomplete");
await page.getByRole("heading",{name:"Калибровка среднего автоматического риска (первый повтор)",exact:true}).waitFor();
await page.getByRole("heading",{name:"Сравнение альтернативных политик",exact:true}).waitFor();
extensionEvidence["PAC с дисперсией"]={policies:7,charts:true};

// P2: actual browser controls, worker, checkpoint and export on compact model.
for(const experiment of ["globalP2","dependentP2","factorialP2","scenarioP2"]){
 await selectE2Analysis(page,experiment);
 await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
 await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
 await page.getByRole("spinbutton",{name:"Независимых калибровок P2"}).fill("2");
 if(experiment==="scenarioP2"){
  // A route change restores a two-group draft. Use the three-group sensitivity fixture.
  const {BASE} = await import("../../gui/src/automaticDecisions/extendedModel.js");
  for (const [name, values] of [["u при X=0 (через запятую)", BASE.u[0]], ["u при X=1 (через запятую)", BASE.u[1]], ["Корреляции ρ (через запятую)", BASE.rho]]) {
    await page.getByRole("textbox", {name, exact:true}).fill(values.join(","));
  }
  await page.getByRole("textbox",{name:"Объёмы M для S1–S8"}).fill("100");
 }else{
  await page.getByRole("textbox",{name:"Факторы P2 (JSON)",exact:true}).fill(JSON.stringify([{id:"prior",min:.1,max:.6},{id:"drop",min:.1,max:.7}]));
  if(experiment!=="factorialP2"){await page.getByRole("spinbutton",{name:"Независимых блоков P2"}).fill("8");await page.getByRole("spinbutton",{name:"Повторов bootstrap"}).fill("99");}
 }
 await runE2();
 const p=await downloadE2();
 if(p.sensitivityP2Schema!=="sensitivity-p2-1"||!p.tables.p2?.complete||!p.tables.rows.length)throw Error("P2 browser result missing: "+experiment);
 await page.getByTestId("sensitivity-p2").waitFor();
 if(experiment==="globalP2"||experiment==="dependentP2"){
  await page.getByRole("heading",{name:"Диагностика точности глобальных оценок",exact:true}).waitFor();
  await page.getByTestId("sensitivity-research-rank").waitFor({state:"attached"});
  if(p.tables.p2.research?.schema!=="e2-a2-research-p2-1")throw Error("A2 P2 rank report missing");
  await page.getByRole("heading",{name:"Сходимость глобальных оценок",exact:true}).waitFor();
  if(p.tables.rows.some(v=>v.diagnostic==="diagnostic_pass"))throw Error("P2 insufficient sample must not pass diagnostics");
 }else{
  await page.getByRole("heading",{name:"Карта рационального выбора метода P2",exact:true}).waitFor();
  await page.getByTestId("sensitivity-research-domain").waitFor({state:"attached"});
  if(!p.tables.p2.research?.domain?.points.length)throw Error("A2 P2 domain report missing");
  if(p.tables.p2.domains.some(v=>v.methods.includes(10)))throw Error("P2 oracle used in rational selection");
 }
 extensionEvidence["Чувствительность P2 "+experiment]={blocks:p.records.length,rows:p.tables.rows.length,complete:true};
}

await selectE2Mode(page,"Монте-Карло");
await page.getByRole("button",{name:"Расширенный Монте-Карло",exact:true}).click();
await page.getByRole("combobox",{name:"Метод имитации"}).selectOption("rare");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2,2");
await page.getByRole("spinbutton",{name:"M — объём калибровки на закон"}).fill("100");
await page.getByRole("spinbutton",{name:"R — калибровок на точку"}).fill("1");
await page.getByRole("spinbutton",{name:"Имитаций на калибровку (фиксированное N)"}).fill("1000");
await page.getByRole("checkbox",{name:"Точное сравнение M6",exact:true}).check();
await runE2();
const rareE2=await downloadE2();
if(rareE2.tables.rows.length!==3||rareE2.tables.rows.some(v=>!Number.isFinite(v.exactMiss)||v.maxWeight>v.weightBound+1e-10))throw Error("E2.30 rare events incomplete");
await page.getByRole("heading",{name:"Редкие события и эффективность оценивания",exact:true}).waitFor();
if(rareE2.tables.rows.some(r=>r.matrix?.length!==2||Math.abs(r.matrix[1][0]-r.miss)>1e-10))throw Error("MC P1 rare matrix incomplete");
extensionEvidence["Редкие ошибки"]={policies:3,N:1000};

await selectE2Mode(page,"Оптимизация");
await page.getByRole("combobox",{name:"Вид оптимизации / расширения"}).selectOption("structure");
await page.getByRole("textbox",{name:"Размеры групп (через запятую)"}).fill("2,2");
await page.getByRole("textbox",{name:"u при X=0 (через запятую)"}).fill(".15,.15");
await page.getByRole("textbox",{name:"u при X=1 (через запятую)"}).fill(".85,.85");
await page.getByRole("textbox",{name:"Корреляции ρ (через запятую)"}).fill(".65,.65");
await page.getByRole("spinbutton",{name:"Размер каждого блока данных"}).fill("100");
await page.getByRole("spinbutton",{name:"Объём независимого теста структуры"}).fill("200");
for(const [name,value] of [["Требуемая автоматизация","0"],["Допустимые потери","1000"],["Максимальная условная FN","1"],["Максимальная условная FP","1"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
await runE2();
const structE2=await downloadE2();
if(structE2.tables.rows.length!==3||structE2.records[0].candidates.length!==15||structE2.tables.rows.some(v=>v.certified||v.N!==200))throw Error("E2.24 structure experiment incomplete");
await page.getByRole("button",{name:"Структура",exact:true}).click();
await page.getByRole("heading",{name:"Исходная и выбранная структуры",exact:true}).waitFor();
await page.getByRole("combobox",{name:"Контуры групп на матрице CMI",exact:true}).selectOption("original");
await page.getByRole("img",{name:"CMI: исходные группы",exact:true}).waitFor();
await page.getByRole("combobox",{name:"Контуры групп на матрице CMI",exact:true}).selectOption("selected");
await page.getByRole("img",{name:"CMI: выбранные группы",exact:true}).waitFor();
if(!structE2.records[0].cmiGraph||structE2.optimizationAnalyticsSchema!=="optimization-p1-1")throw Error("E2 P1 CMI evidence missing");
await page.getByRole("button",{name:"Верификация и данные",exact:true}).click();
await page.getByRole("heading",{name:"Связанные исследования E2.26 и E2.45–E2.48",exact:true}).waitFor();
extensionEvidence["Многокритериальная группировка"]={partitions:15,policies:3,test:200};
await page.getByRole("combobox",{name:"Вид оптимизации / расширения"}).selectOption("jointP2");
await page.getByRole("spinbutton",{name:"Повторов исследования",exact:true}).fill("1");
await page.getByRole("spinbutton",{name:"Размер каждого блока данных",exact:true}).fill("100");
await page.getByRole("spinbutton",{name:"Объём каждого тестового блока",exact:true}).fill("100");
for(const [name,value] of [["Требуемая автоматизация","0"],["Допустимые потери","1000"],["Максимальная условная FN","1"],["Максимальная условная FP","1"]])await page.getByRole("spinbutton",{name,exact:true}).fill(value);
await page.getByRole("checkbox",{name:"Совместная оптимизация с M/M/s (время ожидания)",exact:true}).check();
await runE2();const jointP2=await downloadE2();
if(jointP2.optimizationP2Schema!=="optimization-p2-1"||jointP2.records.length!==1||jointP2.records[0].rules.length!==154||jointP2.records[0].rows.length!==462||!jointP2.records[0].selected||jointP2.records[0].operationalApproval!==false)throw Error("E2 optimization P2 evidence missing");
await page.getByTestId("optimization-design-passport").waitFor();
await page.getByRole("button",{name:"Архитектуры и методы",exact:true}).click();
await page.getByRole("heading",{name:"Карта исследованных архитектур N × B",exact:true}).waitFor();
await page.getByRole("combobox",{name:"Показатель карты P2",exact:true}).selectOption("upperRisk");
await page.getByRole("button",{name:"Серия и повторяемость",exact:true}).click();
await page.getByRole("heading",{name:"Обобщение всех повторов",exact:true}).waitFor();
const [seriesDownload]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Экспорт серии JSON",exact:true}).click()]);
const seriesP1=JSON.parse(fs.readFileSync(await seriesDownload.path(),"utf8"));
if(seriesP1.completed!==1||seriesP1.admitted!==1||seriesP1.operationalApproval!==false)throw Error("OPT-P1 series evidence");
await page.getByRole("button",{name:"Цена робастности",exact:true}).click();await page.getByRole("heading",{name:"Цена робастности и достижимость требований",exact:true}).waitFor();
await page.getByRole("button",{name:"Предельная полезность",exact:true}).click();await page.getByRole("heading",{name:"Предельная полезность дополнительного агента",exact:true}).waitFor();
const [jointView]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Экспорт P2 JSON",exact:true}).click()]);
if(JSON.parse(fs.readFileSync(await jointView.path(),"utf8")).schema!=="optimization-p2-1")throw Error("E2 P2 view export");
extensionEvidence["Совместная оптимизация P2"]={rules:154,candidates:462};
await page.getByRole("checkbox",{name:"OPT-P2 — расширенный научный протокол",exact:true}).check();
await page.getByRole("spinbutton",{name:"Фактические оценивания M6 на поисковом блоке",exact:true}).fill("4");
await runE2();
await page.getByRole("button",{name:"Расширение исследований OPT-P2",exact:true}).click();
await page.getByTestId("optimization-research-p2").waitFor();
await page.getByRole("heading",{name:"Равный фактический бюджет поиска",exact:true}).waitFor();
const [researchDownload]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Экспорт протокола JSON",exact:true}).click()]);
const optResearch=JSON.parse(fs.readFileSync(await researchDownload.path(),"utf8"));
if(optResearch.schema!=="optimization-research-p2-1"||optResearch.records.length!==1||optResearch.records[0].status!=="complete"||optResearch.records[0].runs.filter(v=>v.work).some(v=>v.work.discoveryFits!==4)||optResearch.scientificAcceptance!==false)throw Error("OPT-P2 research protocol");
extensionEvidence["Расширенный OPT-P2"]={partitions:optResearch.records[0].partitions,work:4};

await selectE2Mode(page,"Динамика");
await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("regroup");
await page.getByRole("combobox",{name:"Поиск разбиения"}).selectOption("graph");
await page.getByRole("spinbutton",{name:"Размер каждого блока данных"}).fill("100");
await page.getByRole("spinbutton",{name:"Количество запросов"}).fill("300");
await page.getByRole("spinbutton",{name:"Минимальный интервал поиска (запросы)"}).fill("100");
await page.getByRole("spinbutton",{name:"Минимум запросов между изменениями"}).fill("100");
await runE2();
const regroupE2=await downloadE2();
if(regroupE2.records.length!==2||regroupE2.tables.rows.length!==6||regroupE2.records.some(r=>r.events.length!==300||r.events.some(v=>v.fitLast>=v.t)))throw Error("E2.26 regroup experiment incomplete");
{const legacy=page.locator("details").filter({has:page.locator("summary").filter({hasText:"Исходные специализированные графики и протоколы (диагностические данные)"})}).last();if(!await legacy.evaluate(e=>e.open))await legacy.locator(":scope > summary").click();}
await page.getByRole("heading",{name:"Протокол выбора структуры",exact:true}).waitFor();
extensionEvidence["Динамическая перегруппировка"]={runs:2,policies:3,requests:300};

await selectE2Mode(page,"Динамика");
await page.getByRole("combobox",{name:"Вид динамического исследования"}).selectOption("pomdp");
await page.getByRole("spinbutton",{name:"Горизонт в тактах"}).fill("2");
await runE2();
const pomdpE2=await downloadE2();
if(pomdpE2.tables.rows.length!==6||pomdpE2.records[0].lowerBound>pomdpE2.records[0].upperBound+1e-10||pomdpE2.tables.rows.some(v=>v.loss>v.upperRisk+1e-9||v.stressLoss>v.upperRisk+1e-9))throw Error("E2.27/28 POMDP incomplete");
{const legacy=page.locator("details").filter({has:page.locator("summary").filter({hasText:"Исходные специализированные графики и протоколы (диагностические данные)"})}).last();if(!await legacy.evaluate(e=>e.open))await legacy.locator(":scope > summary").click();}
await page.getByRole("heading",{name:"Сравнение индивидуальных политик POMDP",exact:true}).waitFor();
extensionEvidence["Робастная динамическая POMDP"]={policies:6,horizon:2,nodes:pomdpE2.records[0].states};

await selectE2Mode(page,"СМО");
await page.getByRole("combobox",{name:"Вид исследования СМО"}).selectOption("heterogeneous");
await page.getByRole("spinbutton",{name:"Горизонт потока (ч)"}).fill("2");
await page.getByRole("spinbutton",{name:"Разогрев (ч)"}).fill("0");
await page.getByRole("spinbutton",{name:"Поток запросов λ (1/ч)"}).fill("40");
await page.getByRole("spinbutton",{name:"Повторностей",exact:true}).fill("1");
await runE2();
const operatorsE2=await downloadE2();
if(operatorsE2.tables.rows.length!==4||operatorsE2.records[0].operatorStats.length!==12||operatorsE2.tables.rows.some(v=>v.unsafe||Math.abs(v.coverage+v.served+v.failed-1)>1e-9||Math.abs(v.loss-v.decisionLoss-v.taskCost-v.waitLoss-v.failureLoss-v.staffCost)>1e-9))throw Error("E2.29 operator experiment incomplete");
await page.getByRole("button", {name:"Динамика и ресурсы", exact:true}).click();
for (const title of ["2. Очередь и информационные запросы", "4. Штат и резерв"]) {
  const figure = page.locator("figure").filter({has:page.getByText(title, {exact:true})});
  await figure.locator("svg").first().waitFor({state:"visible"});
}
extensionEvidence["Неоднородные операторы"]={policies:4,operators:3,N:operatorsE2.tables.rows[0].N};

await selectE2Mode(page,"Данные");
await page.getByRole("combobox",{name:"Внутренний сценарий наблюдений"}).selectOption("selective");
await page.getByText("Синтетический контроль · 1000 строк",{exact:true}).waitFor();
await runE2();
const externalE2=await downloadE2(),ext=externalE2.dataResult;
if(!ext.external||!ext.synthetic||ext.certified||ext.summary.length!==4||ext.split.trainN!==600||ext.split.testN!==400||ext.trace.length!==1600||ext.summary.some(v=>v.knownN>=400||v.lossLow>v.lossHigh)||ext.contrasts.length!==3)throw Error("E2.34 external protocol incomplete");
await page.getByRole("heading",{name:"Синтетический контроль селективной разметки",exact:true}).waitFor();
await page.getByRole("heading",{name:"Границы потерь при неизвестных метках",exact:true}).waitFor();
extensionEvidence["Внешний протокол"]={synthetic:true,train:600,test:400,known:ext.summary[0].knownN,policies:4,contrasts:3,certified:false};
console.log("E2_EXTERNAL_EXAMPLE "+JSON.stringify({split:ext.split,summary:ext.summary,contrasts:ext.contrasts,synthetic:true}));











await selectE2Mode(page,"Общее");
await page.getByRole("combobox",{name:"Режим исследования"}).waitFor();

await page.getByRole("button", { name: "Справка", exact: true }).click();
await page.getByRole("heading", { name: "Справка IMAS" }).waitFor();
if((await page.locator(".r27-module-article").count())!==7)throw Error("Missing exactly seven experiment manual articles");
const manualAudit=await page.locator(".r27-manual-layout").evaluate(root=>{
  const chapters=[...root.querySelectorAll(".r27-manual-chapter")];
  const topics=[...root.querySelectorAll(".r27-help-tree a")];
  const formulas=[...root.querySelectorAll(".r27-manual-equation")];
  return {
    chapters:chapters.map(h=>h.querySelector("h2").textContent.split(" ")[0]),
    broken:topics.filter(a=>!root.querySelector(a.hash)).map(a=>a.hash),
    invalid:formulas.filter(e=>!e.querySelector("math")||e.querySelector(".katex-error")).length,
    formulas:formulas.length,
    routes:root.querySelectorAll(".manual-routes li").length,
    internal:/\b(?:gui|tests|research)\/|[\w-]+\.(?:jsx?|mjs|py|md)\b/i.test(root.innerText)
  };
});
if(manualAudit.chapters.join()!=="E1,E2,E3,E4,E5,E6,E7" || manualAudit.broken.length ||
   manualAudit.internal || manualAudit.invalid || manualAudit.routes!==26 || manualAudit.formulas<210)
 throw Error("Manual coverage or rendering error: "+JSON.stringify(manualAudit));
if((await page.locator(".r27-doc-simple").count())!==7)throw Error("UI-help: all seven plain-language guides must appear");
if((await page.locator(".r27-experiment-navigation .r27-manual-return").count())!==1 ||
   (await page.locator(".r27-manual-body .r27-manual-return").count())!==0)
 throw Error("UI-help: return button must be inside navigation, not help body");
await page.getByRole("button",{name:"Вернуться к экспериментам"}).click();
if((await page.getByRole("combobox",{name:"Выбор эксперимента"}).inputValue())!=="study-uncertainty")
 throw Error("UI-help: return did not restore the last experiment");
await page.getByRole("button", { name: "Справка",exact:true}).click();
await page.getByRole("heading",{name:"Справка IMAS"}).waitFor();


const report = {
  e1Presentation,
  title: await page.title(),
  researchComparisonEqualWidth:true,
  researchSummaryAfterStudySummary:true,
  helpReturnToExperiment:true,
  helpSimpleExplanations:6,
  url: page.url(),
  browser: usingSystemBrowser ? executablePath : "bundled @sparticuz/chromium",
  bodyLength: (await page.locator("body").innerText()).trim().length,
  buttons: await page.getByRole("button").count(),
  fields: await page.locator("input, select").count(),
  helpSections: legacyHelpSections,
  requiredControls: legacyControls,
  researchTabs,
  researchComputed,
  topology: topologyVisibleOnResearch,
  researchHelp: await page.locator(".r27-manual-layout").count(),
  mathematicalModules: await page.locator(".r27-module-article").count(),
  errors,
  warnings,
  apiCalls,
  screenshots: { dashboard: dashboardScreenshot, help: helpScreenshot, research: researchScreenshot },
};

// NZ-13: execute all remaining research kernels through the real React/Worker UI,
// not merely their module-level unit tests or the static presence of controls.
report.researchRuns={};
for(const [studyId,name] of [
 ["study-probgraph","probgraph"],["study-petri","petri"],
 ["study-cascade","cascade"],["study-misinformation","misinformation"]
]){
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption(studyId);
 if(name!=="petri")await page.getByRole("spinbutton",{name:"R — число прогонов"}).fill("10");
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 await page.locator(".r27-study-summary").waitFor({timeout:45000});
 const button=page.locator(".r27-result-tools").getByRole("button",{name:"Скачать JSON"});
 const [download]=await Promise.all([page.waitForEvent("download",{timeout:15000}),button.click()]);
 const result=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
 if(result.id!==name||!result.metricIntegrity?.valid||result.rows?.length<2)
  throw Error("NZ-13: invalid end-to-end result for "+name);
 if(name!=="petri"&&result.config.runs!==10)
  throw Error("NZ-13: requested sample size not reflected in "+name);
 if(name==="petri"&&!["reachable","unreachable_within_bound","inconclusive"].includes(result.verdict))
  throw Error("NZ-13: Petri failed to expose formal verdict");
 if((name==="probgraph"||name==="cascade")&&(!result.replay?.runId||!result.replaySample))
  throw Error("NZ-11: actual paired trace is not exported for "+name);
 if(name==="probgraph"&&result.replay.frames.at(-1).value!==result.pairedRuns[0].methods[0].finalFraction)
  throw Error("NZ-11: graph replay does not reproduce baseline paired outcome");
 if(name==="cascade"&&result.replay.frames.at(-1).value!==result.pairedRuns[0].methods[0].loss)
  throw Error("NZ-11: cascade replay does not reproduce baseline paired loss");
 if(name==="probgraph"){
  const valid=await page.locator(".study-pair").evaluate(grid=>{
   const left=grid.querySelector(".e3-overview-results");
   const summary=left?.querySelector(":scope > .r27-study-summary");
   const chart=summary?.nextElementSibling;
   const graph=grid.querySelector(".r27-replay");
   if(!chart?.matches(".study-focus")||!graph)return false;
   const a=summary.getBoundingClientRect(),b=chart.getBoundingClientRect(),g=graph.getBoundingClientRect();
   const gap=parseFloat(getComputedStyle(grid).columnGap);
   const stacked=getComputedStyle(grid).gridTemplateColumns.split(" ").length===1;
   const width=(grid.clientWidth-(stacked?0:gap))*(stacked ? .75 : .375);
   const headers=[summary,chart,graph].map(panel=>panel.querySelector("h2,h3"));
   const consistent=headers.every(h=>h?.querySelector(".block-info")&&getComputedStyle(h).font===getComputedStyle(headers[0]).font);
   const aligned=stacked||(Math.abs(a.top-g.top)<2&&Math.abs(b.bottom-g.bottom)<2);
   return consistent&&aligned&&chart.querySelectorAll(".spread-legend > div").length===4&&
    a.bottom<=b.top+1&&Math.abs(g.width-width)<2&&
    (stacked?b.bottom<=g.top+1:Math.max(a.right,b.right)<=g.left+1)&&
    chart.querySelector("h2")?.textContent==="Доля поражённых агентов";
  });
  if(!valid)throw Error("E3: expected results and affected share beside the reduced replay");
 }else if(name!=="petri"){
  const widths=await page.locator(".r27-study-topline").evaluate(grid=>[...grid.children].map(x=>x.getBoundingClientRect().width));
  if(widths.length!==2||Math.abs(widths[0]-widths[1])>3)
   throw Error("UI: unequal graph and matrix widths for "+name+": "+JSON.stringify(widths));
  if((await page.locator("main[data-study='"+name+"'] > section.r27-summary-panel").count())!==1)
   throw Error("UI: relocated summary absent for "+name);
  const positioned=await page.locator("main[data-study='"+name+"']").evaluate(el=>
   el.querySelector(":scope > .r27-study-summary")?.nextElementSibling===
   el.querySelector(":scope > .r27-summary-panel"));
  if(!positioned)throw Error("UI: summary must follow study summary for "+name);
 }else{
  const petriTopline=page.locator("main[data-study='petri'] > .r27-study-topline");
  const graphBox=await petriTopline.locator(":scope > .r27-topology-full").boundingBox();
  const tablePanel=petriTopline.locator(":scope > .r27-summary-panel");
  const tableBox=await tablePanel.boundingBox();
  const actualRows=await tablePanel.locator("tbody tr").count();
  if(!graphBox||!tableBox||actualRows!==result.rows.length||
     Math.abs(graphBox.y-tableBox.y)>3||
     Math.abs(graphBox.width-tableBox.width)>3||
     Math.abs(tableBox.x-graphBox.x-graphBox.width-12)>5)
    throw Error("E4: summary must remain beside the Petri graph and show all "+result.rows.length+" rows: "+JSON.stringify({graphBox,tableBox,actualRows}));
  if((await page.locator("main[data-study='petri'] > section.r27-summary-panel").count())!==0)
    throw Error("E4: duplicate results table left below Petri graph");
  if((await page.locator(".r27-study-topline .r27-comparison-matrix").count())!==0)
   throw Error("E4 must not invent a probabilistic comparison matrix");
  const widths=await page.locator(".r27-analytics").evaluate(root=>[...root.children].slice(0,2).map(x=>x.getBoundingClientRect().width));
  if(widths.length!==2||Math.abs(widths[0]-widths[1])>3)
   throw Error("E4: formal history and agent state matrix must have equal widths");
 }

 report.researchRuns[name]={rows:result.rows.length,modelVersion:result.modelVersion,
  verified:result.metricIntegrity.valid,runId:result.replay?.runId||null};
}

// NZ-14: prove real Chromium IndexedDB persistence across navigation AND reload,
// not merely an in-process mock, using the same validated E2 configuration.
await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");
await page.getByRole("combobox",{name:"Режим исследования"}).selectOption("custom");
await page.getByRole("spinbutton",{name:"R — число калибровок"}).fill("2");
await page.getByRole("spinbutton",{name:"M — наблюдений на условный закон"}).fill("500");

await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.locator(".progress-strip").getByText("Результат восстановлен из IndexedDB",{exact:false}).waitFor({timeout:30000});
report.researchCacheAfterNavigation=true;
await page.reload({waitUntil:"domcontentloaded"});
await page.getByRole("heading",{name:standardHeading,level:1,exact:true}).waitFor();
await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-uncertainty");
await page.getByRole("combobox",{name:"Режим исследования"}).selectOption("custom");
await page.getByRole("spinbutton",{name:"R — число калибровок"}).fill("2");
await page.getByRole("spinbutton",{name:"M — наблюдений на условный закон"}).fill("500");

await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
await page.locator(".progress-strip").getByText("Результат восстановлен из IndexedDB",{exact:false}).waitFor({timeout:30000});
report.researchCacheAfterReload=true;
if(!report.researchCacheAfterNavigation||!report.researchCacheAfterReload)
 throw Error("NZ-14: research IndexedDB cache was lost during navigation/reload");

// NZ-15: real Chromium UI and Worker must archive and export EVERY run,
// with observations and hidden ground truth strictly separated.
report.e2ExtendedModes=extensionEvidence;
report.researchSourceArchives={uncertainty:{runs:e2Result.records.length,agents:21,schema:"E2-calibration",modelVersion:e2Result.modelVersion}};
for(const [studyId,name,N] of [
 ["study-misinformation","misinformation",7]
]){
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption(studyId);
 await page.getByRole("spinbutton",{name:"R — число прогонов"}).fill("10");
 const advanced=page.locator("aside.r27-unified-settings details.advanced").first();
 await advanced.locator("summary").click();
 await page.getByRole("combobox",{name:"Архивировать исходные прогоны"}).selectOption("1");
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 const sourceButton=page.locator(".r27-result-tools").getByRole("button",{name:"Скачать исходные прогоны"});
 await sourceButton.waitFor({timeout:45000});
 const [download]=await Promise.all([page.waitForEvent("download",{timeout:20000}),sourceButton.click()]);
 const exported=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
 if(exported.config.record_source_runs!==1||exported.journal?.complete!==true||
    exported.journal.entries?.length!==40||exported.journal.studyId!==name)
  throw Error("NZ-15 incomplete raw journal: "+name);
 for(const entry of exported.journal.entries){
  const messages=name==="uncertainty"?entry.messages:entry.observations;
  if(messages?.length!==N||!entry.methodEstimates||![-1,1].includes(entry.truth))
   throw Error("NZ-15 malformed agent-level observations: "+name);
 }
 report.researchSourceArchives[name]={runs:exported.journal.entries.length,agents:N,
  schema:exported.journal.schemaVersion,modelVersion:exported.modelVersion};
}

// NZ-15: browser exports the complete paired source graph tapes for E3/E5
// and the bounded BFS marking journal for E4 (not a display-only mock).
report.graphSourceArchives={};
for(const [studyId,id,mult] of [
 ["study-probgraph","probgraph",4],["study-cascade","cascade",8]
]){
 await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption(studyId);
 await page.getByRole("spinbutton",{name:"R — число прогонов"}).fill("3");
 const advanced=page.locator("aside.r27-unified-settings details.advanced").first();
 await advanced.locator("summary").click();
 await page.getByRole("combobox",{name:"Архивировать исходные прогоны"}).selectOption("1");
 await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
 const button=page.locator(".r27-result-tools").getByRole("button",{name:"Скачать исходные прогоны"});
 await button.waitFor({timeout:45000});
 const [download]=await Promise.all([page.waitForEvent("download",{timeout:20000}),button.click()]);
 const exported=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
 if(exported.journal?.schemaVersion!==2||exported.journal?.complete!==true||
    exported.journal.entries?.length!==mult*3||exported.journal.studyId!==id)
  throw Error("NZ-15 incomplete E3/E5 graph event tape: "+id);
 if(!exported.journal.entries.every(e=>e.eventTape.length===(id==="probgraph"?exported.config.steps:8)&&
  e.eventTape.every(t=>t.length===e.edges.length)))
  throw Error("NZ-15 incomplete edge events in "+id);
 report.graphSourceArchives[id]={runs:exported.journal.entries.length,
  events:exported.journal.edgeEventCount};
}
await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("study-petri");
const petriAdvanced=page.locator("aside.r27-unified-settings details.advanced").first();
await petriAdvanced.locator("summary").click();
await page.getByRole("combobox",{name:"Полный журнал маркировок"}).selectOption("1");
await page.locator(".topbar").getByRole("button",{name:"Запустить",exact:true}).click();
const markingButton=page.locator(".r27-result-tools").getByRole("button",{name:"Скачать журнал маркировок"});
await markingButton.waitFor({timeout:45000});
const [markingsDownload]=await Promise.all([page.waitForEvent("download",{timeout:20000}),markingButton.click()]);
const markings=JSON.parse(fs.readFileSync(await markingsDownload.path(),"utf8"));
if(markings.journal?.studyId!=="petri"||!markings.journal?.complete||
   !markings.journal.records?.length||
   markings.journal.records.length!==markings.journal.processed)
 throw Error("NZ-15 invalid E4 bounded-search evidence");
report.markingSourceArchive={processed:markings.journal.processed,enqueued:markings.journal.enqueued,
 verdict:markings.journal.verdict};

// UP-35: the toolbar must export a real SVG generated by the active chart,
// not just display an SVG-labelled button.
const svgExport=page.locator('main[data-study="petri"] .r27-replay-compact button.r27-export-control');
if(await svgExport.isDisabled())throw Error("UP-35 SVG export unexpectedly disabled for E4");
const [svgDownload]=await Promise.all([page.waitForEvent("download",{timeout:20000}),svgExport.click()]);
const svgXml=fs.readFileSync(await svgDownload.path(),"utf8");
if(!svgDownload.suggestedFilename().endsWith(".svg")||
   !svgXml.includes("<svg")||!svgXml.includes("</svg>")||
   /\bNaN\b|undefined/.test(svgXml))
 throw Error("UP-35: invalid exported research SVG");
report.researchSvgExport={file:svgDownload.suggestedFilename(),bytes:svgXml.length,valid:true};

// UP-35: exercise the full Vite/React → Worker pool → four-arm ablation
// route, not merely the mode dropdown. Keep the run deliberately small.
await page.getByRole("combobox",{name:"Выбор эксперимента"}).selectOption("trace");
await page.locator("aside.sidebar summary").filter({hasText:"Дополнительно"}).click();
const field=async(label,value)=>{
 const control=page.getByRole("spinbutton",{name:label,exact:true});
 await control.fill(String(value));await control.press("Tab");
};
await field("Усечение с каждой стороны",2);
await field("f — число византийских агентов",2);
await field("N — число легитимных агентов",11);
await field("Число шагов (T)",20);
await field("Время начала атаки (шаг)",3);
await page.locator("aside.sidebar summary").filter({hasText:"Статистика и вычисления"}).click();
await field("Прогонов на точку чувствительности",2);
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Чувствительность"}).click();
await page.locator(".sensitivity-action select").selectOption("ablation");
await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить"}).click();
await page.getByText("Абляционный эксперимент: режим атаки × управляющая изоляция",{exact:true}).waitFor({timeout:45000});
report.ablationRows=await page.locator("section.panel").filter({hasText:"Абляционный эксперимент: режим атаки × управляющая изоляция"}).locator("tbody tr").count();
report.ablationWorkerSmoke=report.ablationRows===16;

if(!report.ablationWorkerSmoke)throw Error("UP-35: expected 4×4 ablation rows from Web Workers, got "+report.ablationRows);

// A repeated call must read the complete scientific result from the cache.
await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить"}).click();
await page.locator(".topbar .cache-badge").waitFor({timeout:15000});
report.ablationCacheHit=await page.locator(".topbar .cache-badge").count()===1;
if(!report.ablationCacheHit)throw Error("UP-35: repeated ablation was not cached");

// Reload discards the JS in-memory Map. A cache hit after reconstructing the
// identical configuration confirms that the result survived in IndexedDB.
await page.reload({waitUntil:"domcontentloaded"});
await page.getByRole("heading",{name:standardHeading,level:1,exact:true}).waitFor();
await page.locator("aside.sidebar summary").filter({hasText:"Дополнительно"}).click();
await field("Усечение с каждой стороны",2);
await field("f — число византийских агентов",2);
await field("N — число легитимных агентов",11);
await field("Число шагов (T)",20);
await field("Время начала атаки (шаг)",3);
await page.locator("aside.sidebar summary").filter({hasText:"Статистика и вычисления"}).click();
await field("Прогонов на точку чувствительности",2);
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Чувствительность"}).click();
await page.locator(".sensitivity-action select").selectOption("ablation");
await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить"}).click();
await page.locator(".topbar .cache-badge").waitFor({timeout:15000});
report.ablationReloadedCacheHit=await page.locator(".topbar .cache-badge").count()===1;
if(!report.ablationReloadedCacheHit)throw Error("UP-35: IndexedDB did not retain completed ablation across page reload");

// UP-35: verify real Web Worker scheduling with 4 and 1 streams, including
// numerical equivalence of exported scientific results across pool sizes.
const readAblationExport=async()=>{
 await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Данные",exact:true}).click();
 const row=page.locator(".data-row").filter({hasText:"Абляция: атака и управляющая изоляция"});
 const [file]=await Promise.all([page.waitForEvent("download",{timeout:15000}),row.getByRole("button",{name:"Скачать JSON"}).click()]);
 const result=JSON.parse(fs.readFileSync(await file.path(),"utf8"));
 await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Чувствительность"}).click();
 await page.locator(".sensitivity-action select").selectOption("ablation");
 return result;
};
const poolResults={};
for(const pool of [4,1]){
 await field("Браузерных потоков (0 — авто)",pool);
 await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить"}).click();
 await page.getByText("Абляционный эксперимент: режим атаки × управляющая изоляция",{exact:true}).waitFor({timeout:45000});
 // Wait until the job finishes, not merely until the stale table becomes visible.
 await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить"}).waitFor({state:"visible",timeout:45000});
 await page.waitForFunction(()=>!document.querySelector(".sensitivity-action button")?.disabled,{timeout:45000});
 poolResults[pool]=await readAblationExport();
 if(poolResults[pool].parallel_workers_used!==pool)
  throw Error("UP-35: requested "+pool+" workers, got "+poolResults[pool].parallel_workers_used);
 if(poolResults[pool].completed_tasks!==8||poolResults[pool].ablation_rows.length!==16)
  throw Error("UP-35: incomplete real browser calculation at pool size "+pool);
}
report.workerPool4=poolResults[4].parallel_workers_used;
report.workerPool1=poolResults[1].parallel_workers_used;
report.workerPoolsEquivalent=JSON.stringify(poolResults[4].ablation_rows)===JSON.stringify(poolResults[1].ablation_rows)
 &&JSON.stringify(poolResults[4].ablation_contrasts)===JSON.stringify(poolResults[1].ablation_contrasts);
if(!report.workerPoolsEquivalent)throw Error("UP-35: 1-worker and 4-worker scientific outputs differ");



// E1 sensitivity: two paired rows, equal widths on desktop and a narrow
// content-width fallback. Check actual element geometry, not only CSS classes.
await page.locator(".sensitivity-action select").selectOption("one_factor");
await page.getByLabel("Значения числа нарушителей",{exact:true}).fill("0; 1; 2");
await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить",exact:true}).click();
await page.getByTestId("e1-sensitivity-response-pair").waitFor({timeout:90000});
await page.getByLabel("Точка диагностики доверия и изоляции",{exact:true}).selectOption("1");
const sensitivityPairGeometry=async()=>page.evaluate(()=>{
 const ids=["e1-sensitivity-response-pair","e1-sensitivity-diagnostics-pair"];
 return ids.map(id=>{
  const grid=document.querySelector('[data-testid="'+id+'"]'),panels=[...grid.querySelectorAll(":scope > section.panel")];
  const boxes=panels.map(panel=>{const r=panel.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,title:panel.querySelector("h2")?.textContent};});
  const rect=grid.getBoundingClientRect();
  return {id,boxes,overflow:Math.max(0,grid.scrollWidth-grid.clientWidth),gridWidth:rect.width};
 });
});
const pairDesktop=await sensitivityPairGeometry();
const expectedSensitivityTitles=[["Однофакторная чувствительность","Парный выигрыш М4 относительно М3"],["Распределение оценок доверия","Диагностика ошибок изоляции"]];
for(const [i,row] of pairDesktop.entries()){
 const [a,b]=row.boxes;
 if(row.boxes.length!==2||a.title!==expectedSensitivityTitles[i][0]||b.title!==expectedSensitivityTitles[i][1]||Math.abs(a.w-b.w)>1||Math.abs(a.y-b.y)>1||b.x<=a.x||row.overflow>1)throw Error("E1 sensitivity: desktop pair layout "+JSON.stringify(row));
}
const sensitivityViewport=page.viewportSize();
try{
 await page.setViewportSize({width:1024,height:900});
 const pairNarrow=await sensitivityPairGeometry();
 for(const row of pairNarrow){
  const [a,b]=row.boxes;
  if(row.boxes.length!==2||Math.abs(a.x-b.x)>1||Math.abs(a.w-b.w)>1||b.y<a.y+a.h-1||row.overflow>1)throw Error("E1 sensitivity: narrow layout "+JSON.stringify(row));
 }
 report.e1SensitivityPairLayout={desktop:pairDesktop,narrow:pairNarrow};
}finally{await page.setViewportSize(sensitivityViewport);}

// E1 regression: run the actual factorial model through the React UI and
// Workers, not just the mathematical unit oracle. Six main factors and all
// six confidence intervals must be visible, with nonempty plotted bars.
await field("Прогонов на точку факторного плана",2);
await field("Точек факторного плана (32 или 64)",32);
await page.locator(".sensitivity-action select").selectOption("factorial");
await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить"}).click();
await page.locator('[data-factorial-ready="6"]').waitFor({timeout:90000});
const mainEffectsPanel=page.locator("section.panel").filter({hasText:"Главные эффекты факторов"}).first();
const intervalsPanel=page.locator("section.panel").filter({hasText:"Интервальные оценки главных эффектов"});
const effectBars=await mainEffectsPanel.locator('[data-effect-row="defined"]').count();
const intervalRows=await intervalsPanel.locator("details").first().locator("tbody tr").count();
if(effectBars!==6||intervalRows!==6)
 throw Error("E1 factorial: expected 6 graph effects and 6 effect rows, got "+effectBars+" / "+intervalRows);
const matrixCells=await page.locator("[data-interaction-cell]").count(),gainCells=await page.locator("[data-advantage-cell]").count();
if(matrixCells!==15||gainCells!==4)throw Error("E1 sensitivity P1: incomplete interaction or gain map");
await page.locator("[data-interaction-cell]").last().click();
const [panelFile]=await Promise.all([page.waitForEvent("download",{timeout:15000}),page.getByRole("button",{name:"Экспорт аналитики JSON",exact:true}).click()]);
const sensitivityPanelData=JSON.parse(fs.readFileSync(await panelFile.path(),"utf8"));
if(sensitivityPanelData.schema!=="e1-sensitivity-p1-1"||sensitivityPanelData.matrix.cells.length!==15||sensitivityPanelData.advantage.length!==4||sensitivityPanelData.interaction.length!==4||sensitivityPanelData.selection.a===sensitivityPanelData.selection.b)throw Error("E1 sensitivity P1: analytical export mismatch");
await page.getByRole("combobox",{name:"Область показателя чувствительности"}).selectOption("shared_controller");
await page.getByRole("combobox",{name:"Показатель чувствительности"}).selectOption("false_honest_rate");
await page.getByRole("combobox",{name:"Область показателя чувствительности"}).selectOption("proposed_robust");
await page.getByRole("combobox",{name:"Показатель чувствительности"}).selectOption("rmse_to_truth");
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Данные"}).click();
const factorRow=page.locator(".data-row").filter({hasText:"Многофакторная чувствительность"});
const [factorFile]=await Promise.all([page.waitForEvent("download",{timeout:15000}),factorRow.getByRole("button",{name:"Скачать JSON"}).click()]);
const factorData=JSON.parse(fs.readFileSync(await factorFile.path(),"utf8"));
const planned=factorData.main_effects?.filter(x=>x.metric==="rmse_to_truth"&&x.method==="proposed_robust")||[];
if(planned.length!==6||planned.some(x=>!x.estimable||!Number.isFinite(x.effect_high_minus_low)||(x.status==="estimated"&&(!Number.isFinite(x.ci95_low)||!Number.isFinite(x.ci95_high))))||factorData.controller_points?.length!==32||factorData.paired_points?.length!==32)
 throw Error("E1 factorial: incomplete numerical factors despite completed UI render");
report.factorialRendering={bars:effectBars,intervalRows,computed:planned.length,points:factorData.design_points?.length,matrixCells,gainCells,analyticalExport:true};
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Чувствительность"}).click();
await page.locator(".sensitivity-action select").selectOption("factorial");

// P2 end-to-end: actual worker plans, plot archive and control protocol.
const e1p2Factors=[{id:"n_byzantine",lo:0,hi:1},{id:"trim_each_side",lo:0,hi:1}];
const e1p2Protocol={factors:e1p2Factors,repeats:2,blocks:4,levels:3,bootstrap:99,scope:"proposed_robust",metric:"probability_correct",limits:{rmse:10,coverage:0,fpr:1,recall:0,halfwidth:.03}};
report.e1SensitivityP2={};
for(const mode of ["grid_p2","morris_p2","sobol_p2","confirm_p2"]){
 await page.locator(".sensitivity-action select").selectOption(mode);
 const protocol=mode==="confirm_p2"?{...e1p2Protocol,discoverySeed:factorData.configuration.seed,candidates:[{n_byzantine:1,trim_each_side:1}]}:e1p2Protocol;
 if(mode==="confirm_p2")await page.getByRole("button",{name:"Новый сид",exact:true}).click();
 await page.getByRole("textbox",{name:"Протокол P2 JSON"}).fill(JSON.stringify(protocol));
 await page.locator(".sensitivity-action").getByRole("button",{name:"Выполнить",exact:true}).click();
 await page.getByRole("heading",{name:"Научные результаты P2",exact:true}).waitFor({timeout:90000});
 const [file]=await Promise.all([page.waitForEvent("download",{timeout:15000}),page.getByRole("button",{name:"Экспорт полного P2 JSON",exact:true}).click()]);
 const out=JSON.parse(fs.readFileSync(await file.path(),"utf8"));
 if(out.mode!==mode||out.partial||out.p2?.schema!=="e1-sensitivity-p2-1"||out.completed_tasks!==out.requested_tasks)throw Error("E1 P2: incomplete worker output "+mode);
 if(mode==="grid_p2"){
  if(out.p2.grid.length!==4||await page.locator("[data-p2-grid-cell]").count()!==4)throw Error("E1 P2: wrong grid");
  const [csv]=await Promise.all([page.waitForEvent("download",{timeout:15000}),page.getByRole("button",{name:"Экспорт таблицы для публикации CSV",exact:true}).click()]);
  const csvText=fs.readFileSync(await csv.path(),"utf8");if(!csvText.includes("gain_status_unadjusted")||csvText.trim().split(/\r?\n/).length!==5)throw Error("E1 P2: publication CSV wrong rows");
 }
 if(mode==="morris_p2"||mode==="sobol_p2")if(out.p2.global.completedBlocks!==4||out.p2.global.indices.length!==2)throw Error("E1 P2: incomplete global design "+mode);
 if(mode==="confirm_p2"&&(out.p2.acceptance.status!=="evaluated"||out.configuration.seed===protocol.discoverySeed))throw Error("E1 P2: incorrect independent control");
 report.e1SensitivityP2[mode]={points:out.p2.grid.length,completed:out.completed_tasks};
}
await page.locator(".sensitivity-action select").selectOption("factorial");

// UP-35: real, same-origin, two-tab exclusion using the browser Web Locks
// implementation. Tab A acquires the exact application lease, and tab B must
// be rejected by the application UI, not merely by a hand-written lock probe.
const lockedInFirstTab=await page.evaluate(async()=>{
 if(!navigator.locks?.request)return false;
 let acquired;
 const promise=new Promise(resolve=>{acquired=resolve;});
 void navigator.locks.request("imas-lab-test-trust-storage-exclusive-v1",
  {mode:"exclusive"},async lock=>{
   if(!lock){acquired(false);return;}
   window.__imasReleaseTestOriginLock=null;
   const hold=new Promise(resolve=>{window.__imasReleaseTestOriginLock=resolve;});
   acquired(true);
   await hold;
  });
 return promise;
});
if(!lockedInFirstTab)throw Error("UP-35: real Chromium Web Locks API unavailable");
// Web Locks are shared within the same browser storage partition.
const secondTab=await context.newPage();
try{
 await secondTab.goto("http://127.0.0.1:4173/?workspace=1",{waitUntil:"domcontentloaded",timeout:30000});
 await secondTab.getByRole("button",{name:"Запустить эксперимент",exact:true}).click();
 await secondTab.locator(".error-banner").filter({hasText:"Другое вычисление или очистка данных выполняется в другой вкладке."}).waitFor({timeout:15000});
 report.crossTabExclusiveLock=true;
}finally{
 await page.evaluate(()=>{window.__imasReleaseTestOriginLock?.();});
 await secondTab.close();
}
// P2: actual T2 run through the UI and worker, plus trace export.
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Динамика доверия и выявление нарушителей"}).click();
await page.getByLabel("Профиль доверия E1",{exact:true}).selectOption("T2");
await page.getByRole("button",{name:"Запустить эксперимент",exact:true}).click();
await page.getByText("Накопительный критерий и пороговый допуск T2",{exact:true}).waitFor({timeout:60000});
await page.getByText("Научные критерии H1–H9",{exact:true}).waitFor();
await page.getByText("Абляция оператора M4",{exact:true}).waitFor();
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Данные"}).click();
const t2TraceRow=page.locator(".data-row").filter({hasText:"Трассировка одного прогона"});
const [t2File]=await Promise.all([page.waitForEvent("download",{timeout:15000}),t2TraceRow.getByRole("button",{name:"Скачать JSON"}).click()]);
const t2Trace=JSON.parse(fs.readFileSync(await t2File.path(),"utf8"));
if(t2Trace.configuration.trust_model!=="T2"||!t2Trace.experiment_passport.article_trust_core_implemented||
 t2Trace.scientific.hypotheses.length!==9||!t2Trace.trace_integrity.valid||
 !t2Trace.reputation.some(r=>Number.isFinite(r.cusum)))throw Error("E1 P2: wrong T2 trace export");
report.t2Trace={profile:t2Trace.configuration.trust_model,criteria:t2Trace.scientific.hypotheses.length,steps:t2Trace.series.length};
// E1 MC P1: actual worker, shared range, statistics and primary export.
await field("Число шагов (T)",20);
await field("Время начала атаки (шаг)",5);
await field("Число прогонов",3);
await page.getByRole("group",{name:"Режим эксперимента"}).getByRole("button",{name:"Монте-Карло",exact:true}).click();
await page.getByRole("button",{name:"Выполнить серию",exact:true}).click();
await page.getByRole("heading",{name:"Паспорт экспериментального исследования E1",exact:true}).waitFor({timeout:60000});
for(const label of ["Основной контраст RMSE M3−M4","RMSE на такте","Накопленные TPR и FPR","RMSE M3 против RMSE M4"])await page.getByRole("img",{name:label,exact:true}).waitFor();
await page.getByRole("combobox",{name:"Статистическая область Монте-Карло"}).selectOption("mean_ci");
await page.getByRole("spinbutton",{name:"Начальный такт Монте-Карло"}).fill("3");
await page.getByRole("combobox",{name:"Индекс доверия E1"}).selectOption("isolation");
await page.getByRole("img",{name:"Индекс управляющей изоляции",exact:true}).waitFor();
const [e1MCFile]=await Promise.all([page.waitForEvent("download",{timeout:15000}),page.getByRole("button",{name:"Полный JSON E1",exact:true}).click()]);
const e1MC=JSON.parse(fs.readFileSync(await e1MCFile.path(),"utf8"));
if(e1MC.completed_runs!==3||e1MC.analytical_panel.primary_archive.runs.length!==3||e1MC.analytical_panel.ticks.length!==20)throw Error("E1 MC P1: incomplete primary data");
const [e1MCcsv]=await Promise.all([page.waitForEvent("download",{timeout:15000}),page.getByRole("button",{name:"Траектория прогона CSV",exact:true}).click()]);
if(fs.readFileSync(await e1MCcsv.path(),"utf8").trim().split(/\r?\n/).length!==21)throw Error("E1 MC P1: invalid per-run export");
// Actual browser geometry: equal columns and 10px section spacing.
const verifyE1MCLayout=()=>page.locator(".e1mc-workspace").evaluate(root=>{
 const near=(a,b)=>Math.abs(a-b)<.75;
 const require=(ok,label)=>{if(!ok)throw Error("E1 MC layout: "+label);};
 const rect=e=>e.getBoundingClientRect();
 const title=e=>e.querySelector(".panel-header h2")?.textContent;
 const pairs=[["passport-hypothesis","Паспорт экспериментального исследования E1","Основная научная гипотеза: M3 против M4"],["trust-forest","Ансамблевая динамика доверия","Forest plot парных эффектов"],["convergence-phases","Сходимость статистических оценок Монте-Карло","Сравнение фактических фаз воздействия"]];
 for(const [id,left,right] of pairs){
  const grid=root.querySelector('[data-layout="'+id+'"]');
  require(grid&&grid.children.length===2,id+" children");
  const [a,b]=grid.children,ar=rect(a),br=rect(b);
  require(title(a)===left&&title(b)===right,id+" titles/order");
  require(near(ar.width,br.width)&&near(ar.top,br.top),id+" equal columns");
  require(near(br.left-ar.right,10),id+" horizontal spacing");
  if(id==="passport-hypothesis"){
   const first=rect(a.querySelector(".e1mc-svg")),second=rect(b.querySelector(".e1mc-svg"));
   require(near(first.top,second.top)&&near(first.height,second.height),"passport/hypothesis chart alignment");
  }
 }
 const groups=[root,...root.querySelectorAll(".e1mc-dashboard,.e1mc-grid,.kpi-grid")];
 for(const group of groups){
  const style=getComputedStyle(group);
  require(near(parseFloat(style.rowGap),10)&&near(parseFloat(style.columnGap),10),"computed gap "+group.className);
  const items=[...group.children].filter(e=>e.getBoundingClientRect().height>0).map(rect);
  const rows=[];
  for(const item of items){let row=rows.find(r=>near(r.top,item.top));if(!row){row={top:item.top,bottom:item.bottom,items:[]};rows.push(row);}row.bottom=Math.max(row.bottom,item.bottom);row.items.push(item);}
  rows.sort((a,b)=>a.top-b.top);
  for(const row of rows){row.items.sort((a,b)=>a.left-b.left);for(let i=1;i<row.items.length;i++)require(near(row.items[i].left-row.items[i-1].right,10),"actual horizontal gap "+group.className);}
  for(let i=1;i<rows.length;i++)require(near(rows[i].top-rows[i-1].bottom,10),"actual vertical gap "+group.className);
 }
 const content=getComputedStyle(root.closest("main"));
 require(near(parseFloat(content.paddingLeft),10)&&near(parseFloat(content.paddingRight),10)&&near(parseFloat(content.paddingBottom),10),"outer padding");
 return {pairs:pairs.length,groups:groups.length,gap:10};
});
const e1MCLayout=await verifyE1MCLayout();
report.e1MCPanel={runs:e1MC.completed_runs,ticks:e1MC.analytical_panel.ticks.length,primaryArchive:true,sharedRange:true,layout:e1MCLayout};
for(const name of ["Научные выводы и ограничения","Научная кампания E1 — расширение и приёмка"]){
 if(await page.getByRole("heading",{name,exact:true}).count())throw Error("E1 MC: removed panel is still rendered: "+name);
}

report.unifiedFourMethods={oneRun:trustNames.length,stability:lyapunovVerification.methods,
 ablation:report.ablationRows,dataRegistry:true,monteCarloVerifiedByNodeTests:true};
report.lyapunovStudy=lyapunovVerification;
fs.writeFileSync(path.join(here, "verification.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();

const controlsPresent = Object.values(report.requiredControls).every((count) => count > 0);
if (
  report.title !== "IMAS" ||
  report.bodyLength < 2000 ||
  report.helpSections < 18 ||
  !controlsPresent ||
  !report.researchComputed ||
  report.topology===0 ||
  report.researchHelp === 0 ||
  errors.length ||
  apiCalls.length
) process.exit(1);

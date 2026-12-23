import vm from "node:vm";
import {EXPERIMENT_CATALOG} from "../../gui/src/experimentCatalog.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync,readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname,resolve} from "node:path";

const here=dirname(fileURLToPath(new URL("../../gui/src/cloudflareHosting.test.mjs",import.meta.url).href));
const gui=resolve(here,"..");
const file=path=>readFileSync(resolve(gui,path),"utf8");

test("Cloudflare serves SPA assets and isolates the disabled AI API",()=>{
 const config=file("wrangler.toml");
 assert.ok(config.includes('command = "npm run build:public"'));
 assert.match(config,/^name\s*=\s*"imas-lab"\s*$/m);
 assert.match(config,/^\[assets\]\s*$/m);
 assert.match(config,/^directory\s*=\s*"\.\/dist-public"\s*$/m);
 assert.match(config,/^not_found_handling\s*=\s*"single-page-application"\s*$/m);
 assert.match(config,/^main\s*=\s*"\.\/server\/worker\.mjs"\s*$/m);
 assert.match(config,/^binding\s*=\s*"ASSETS"\s*$/m);
 assert.match(config,/^run_worker_first\s*=\s*\["\/api\/ai", "\/api\/ai\/\*"\]\s*$/m);
 assert.match(config,/^AI_GATEWAY_ENABLED\s*=\s*"false"\s*$/m);
 assert.doesNotMatch(config,/^\[site\]/m);
});
test("Vite build contains the actual application and compiled client workers",()=>{
 const output=resolve(gui,"dist");
 if(!existsSync(resolve(output,"index.html"))){
  assert.match(file("workspace.html"),/<div id="root"><\/div>/);
  assert.match(file("experiments.html"),/\/intro\.html/);
  assert.match(file("index.html"),/\/intro\.html/);
  return; // Build assets are checked on the post-build test invocation.
 }
 const html=file("dist/workspace.html");
 const catalog=file("dist/experiments.html");
 assert.match(catalog,/\/intro\.html/);
 assert.match(file("dist/intro.html"),/id="hoPreview"/);
 assert.match(file("dist/experiment-picker.js"),/IMASPicker/);
 assert.match(file("dist/experiment-carousel.js"),/IMASCarousel/);
 const picker={};
 vm.runInNewContext(file("dist/experiment-picker-data.js"),picker);
 assert.deepEqual(JSON.parse(JSON.stringify(picker.IMAS_EXPERIMENT_CATALOG)),EXPERIMENT_CATALOG);
 assert.match(file("dist/index.html"),/\/intro\.html/);
 assert.match(file("dist/intro.html"),/id="entryBtn"/);
 assert.match(html,/<div id="root"><\/div>/);
 assert.match(html,/assets\/.+\.js/);
 const assets=resolve(output,"assets");
 const entries=readdirSync(assets);
 assert.ok(entries.some(name=>name.endsWith(".js")&&!name.includes("trustWorker")&&!name.includes("research2027.worker")),"Main JavaScript bundle missing");
 assert.ok(entries.some(name=>name.includes("trustWorker")&&name.endsWith(".js")),"Browser trust worker not bundled");
 assert.ok(entries.some(name=>name.includes("research2027.worker")&&name.endsWith(".js")),"Other research worker not bundled");
});

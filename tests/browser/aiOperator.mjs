// Actual React + IndexedDB + loopback HTTP; provider is a deterministic contract
// fixture, never a live external/local model. Run after verify.mjs (Chromium prepared).
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
import {join} from "node:path";
import {existsSync,readFileSync} from "node:fs";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
const gui=fileURLToPath(new URL("../../gui/",import.meta.url)),requireGui=createRequire(new URL("../../gui/package.json",import.meta.url));
const {chromium:playwright}=requireGui("playwright-core");
const {default:chromiumPackage}=await import(pathToFileURL(requireGui.resolve("@sparticuz/chromium")).href);
const runtime=join(gui,".verify-runtime"),explicit=process.env.IMAS_CHROMIUM_PATH||process.env.CHROME_PATH,system=explicit&&existsSync(explicit);
const executablePath=system?explicit:join(runtime,"chromium");
const token="browser-fixture-only-operator-token-123456";
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_OPERATOR_TOKEN:token,AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true"};
const model={providerId:"ollama",connectionId:"ollama-local",modelId:"fixture:local",executionLocation:"local",verifiedLocal:true,freeVerified:true,eligible:true,capabilities:[]};
let calls=0;
const server=createLocalServer({env,dist:join(gui,"dist"),discoverLocal:async()=>({providers:[{providerId:"ollama",configured:true,status:"reachable"}],models:[model,{providerId:"openrouter",connectionId:"openrouter-default",modelId:"fixture:free",executionLocation:"cloud",verifiedLocal:false,eligible:true}]}),openAnalysisGateway:async()=>{
 const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{providerId:"ollama",connectionId:"ollama-local",models:[model],adapter:{generate:async({messages})=>{
  calls++;const c=JSON.parse(messages[1].content);return {text:JSON.stringify({contextSha256:await hashJSON(c),highlights:[{evidenceId:c.facts[0].id,interpretation:c.facts[0].allowedInterpretation}]})};
 }}}]});return {gateway,close(){}};
}});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 browser=await playwright.launch({executablePath,args:system?["--no-sandbox","--disable-dev-shm-usage"]:chromiumPackage.args.filter(arg=>!["--disable-web-security","--allow-running-insecure-content"].includes(arg)),headless:true,env:system?process.env:{...process.env,FONTCONFIG_PATH:join(runtime,"fonts"),LD_LIBRARY_PATH:[join(runtime,"lib"),process.env.LD_LIBRARY_PATH].filter(Boolean).join(":")}});
 const context=await browser.newContext({viewport:{width:1491,height:1023},acceptDownloads:true}),page=await context.newPage(),errors=[],requests=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/"))requests.push(r.url());});
 await page.goto("http://127.0.0.1:"+server.address().port,{waitUntil:"domcontentloaded"});
 await page.getByTestId("ai-analysis-panel").waitFor();
 assert.equal(requests.length,0,"AI requests must be explicitly initiated");
 await page.getByTestId("ai-settings-button").click();
 const dialog=page.getByRole("dialog",{name:"AI Gateway"});
 const catalogResponse=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/ai/local/catalog");
 await dialog.getByRole("button",{name:"Обновить каталог моделей"}).click();
 const cr=await catalogResponse;const headers=await cr.request().allHeaders();
 assert.equal(headers.origin,"http://127.0.0.1:"+server.address().port,"real browser same-origin POST must include Origin");
 assert.equal(cr.status(),200,await cr.text());
 const select=dialog.getByLabel("Модель AI");
 await select.locator('option[value="ollama-local|fixture:local"]').waitFor({state:"attached"});
 assert.equal(await select.locator('option[value="openrouter-default|fixture:free"]').getAttribute("disabled"),"");
 await dialog.getByLabel("Токен оператора AI").fill(token);
 // Token change clears the catalog in existing UI; preserve read-only metadata instead.
 await select.selectOption("ollama-local|fixture:local");
 await dialog.getByRole("button",{name:"Закрыть",exact:true}).click();
 const panel=page.getByTestId("ai-analysis-panel");
 await panel.getByRole("button",{name:"Открыть AI-анализ"}).click();
 await panel.getByText("Доступен текущий результат поддерживаемого режима.",{exact:true}).waitFor({timeout:60000});
 await panel.getByLabel("Ревизия источника AI").fill("a".repeat(40));
 const prepare=panel.getByRole("button",{name:"Подготовить доказательный пакет"});
 await prepare.click();
 await panel.getByRole("alert").getByText("Размер источника превышает 16 МиБ.",{exact:true}).waitFor();
 assert.ok(!requests.some(url=>new URL(url).pathname==="/api/ai/local/prepare"));
 await page.getByLabel("Время начала атаки (шаг)",{exact:true}).fill("5");
 await page.getByLabel("Число шагов (T)",{exact:true}).fill("20");
 await page.getByRole("button",{name:"Запустить эксперимент",exact:true}).click();
 await panel.getByText("Доступен текущий результат поддерживаемого режима.",{exact:true}).waitFor({timeout:60000});
 const prepareResponse=Promise.race([
  page.waitForResponse(r=>new URL(r.url()).pathname==="/api/ai/local/prepare"),
  panel.getByRole("alert").waitFor({state:"visible"}).then(async()=>{
   assert.fail("Evidence preparation failed before a response: "+await panel.getByRole("alert").innerText());
  }),
 ]);
 await prepare.click();
 const pr=await prepareResponse;assert.equal(pr.status(),200,await pr.text());
 await panel.getByTestId("ai-prepared").waitFor({timeout:30000});
 assert.equal(calls,0);
 await panel.locator(".ai-group-list input").first().check();
 await panel.getByLabel("Разрешаю анализ выбранных данных указанной локальной моделью в рамках LOCAL_ONLY.").check();
 const analyze=panel.getByRole("button",{name:"Выполнить научный анализ"});
 await analyze.click();await panel.getByTestId("ai-report").waitFor({timeout:30000});
 assert.equal(calls,1);
 await panel.getByRole("button",{name:"Сохранить в архив",exact:true}).click();
 await panel.getByRole("button",{name:"Сохранено в архиве",exact:true}).waitFor();
 const [docx]=await Promise.all([page.waitForEvent("download"),panel.getByRole("button",{name:"Экспорт DOCX",exact:true}).click()]);
 assert.equal(readFileSync(await docx.path()).readUInt32LE(0),0x04034b50);
 await analyze.click();await panel.getByRole("button",{name:"Сохранить в архив",exact:true}).waitFor({timeout:30000});
 await panel.getByRole("button",{name:"Сохранить в архив",exact:true}).click();await panel.getByRole("button",{name:"Сохранено в архиве",exact:true}).waitFor();
 assert.equal(calls,2);
 await page.reload({waitUntil:"domcontentloaded"});await page.getByTestId("ai-settings-button").click();
 assert.equal(await dialog.getByLabel("Токен оператора AI").inputValue(),"");
 await dialog.getByRole("button",{name:"Архив заключений",exact:true}).click();
 await dialog.getByRole("button",{name:"Загрузить локальный архив"}).click();
 await dialog.getByText("Проверенных записей: 2; повреждённых: 0",{exact:true}).waitFor();
 const records=dialog.getByLabel("Запись архива AI");
 await records.selectOption({index:1});
 await dialog.getByLabel("Повторный анализ того же пакета и контекста").selectOption({index:1});
 await dialog.getByText("Совпадение выделенных фактов: 100.0%",{exact:true}).waitFor();
 assert.deepEqual(errors,[]);
 console.log("AI operator browser acceptance: settings, local source, group selection, checked report, DOCX, two persisted reports, comparison, no token persistence; fixture calls="+calls);
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}

// Actual React + IndexedDB + loopback HTTP; provider is a deterministic contract
// fixture, never a live external/local model. Run after verify.mjs (Chromium prepared).
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
import {join} from "node:path";
import {existsSync,mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {verifyPacketHash} from "../../ai-gateway/analysis/packet.mjs";
const gui=fileURLToPath(new URL("../../gui/",import.meta.url)),requireGui=createRequire(new URL("../../gui/package.json",import.meta.url));
const {chromium:playwright}=requireGui("playwright-core");
const {default:chromiumPackage}=await import(pathToFileURL(requireGui.resolve("@sparticuz/chromium")).href);
const runtime=join(gui,".verify-runtime"),explicit=process.env.IMAS_CHROMIUM_PATH||process.env.CHROME_PATH,system=explicit&&existsSync(explicit);
const executablePath=system?explicit:join(runtime,"chromium");
const token="browser-fixture-only-operator-token-123456";
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_OPERATOR_TOKEN:token,AI_GATEWAY_TRUSTED_LOCAL_SESSION:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true"};
const model={providerId:"ollama",connectionId:"ollama-local",modelId:"fixture:local",executionLocation:"local",verifiedLocal:true,freeVerified:true,eligible:true,capabilities:[]};
const contexts=[];
const jobsRoot=mkdtempSync(join(tmpdir(),"imas-browser-jobs-"));
let isapCalls=0;
const server=createLocalServer({env,jobsRoot,executeJob:async({source})=>{
 isapCalls++;
 const report={identity:{experiment:source.experiment},status:"reference_checked_unreviewed_draft",
  scientificAcceptance:false,text:"Проверочный черновик ISAP"};
 return {...report,reportSha256:await hashJSON(report)};
},dist:join(gui,"dist"),discoverLocal:async()=>({providers:[{providerId:"ollama",configured:true,status:"reachable"}],models:[model,{providerId:"openrouter",connectionId:"openrouter-default",modelId:"fixture:free",executionLocation:"cloud",verifiedLocal:false,eligible:true}]}),openAnalysisGateway:async()=>{
 const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{providerId:"ollama",connectionId:"ollama-local",models:[model],adapter:{generate:async({messages})=>{
  const c=JSON.parse(messages[1].content);contexts.push(c);
  return {text:JSON.stringify({contextSha256:await hashJSON(c),highlights:[{evidenceId:c.facts[0].id,interpretation:c.facts[0].allowedInterpretation}]})};
 }}}]});return {gateway,close(){}};
}});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 browser=await playwright.launch({executablePath,args:system?["--no-sandbox","--disable-dev-shm-usage"]:chromiumPackage.args.filter(arg=>!["--disable-web-security","--allow-running-insecure-content"].includes(arg)),headless:true,env:system?process.env:{...process.env,FONTCONFIG_PATH:join(runtime,"fonts"),LD_LIBRARY_PATH:[join(runtime,"lib"),process.env.LD_LIBRARY_PATH].filter(Boolean).join(":")}});
 const context=await browser.newContext({viewport:{width:1491,height:1023},acceptDownloads:true,colorScheme:"light"}),page=await context.newPage(),errors=[],requests=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/"))requests.push(r.url());});
 await page.goto("http://127.0.0.1:"+server.address().port,{waitUntil:"domcontentloaded"});
 await page.getByTestId("ai-analysis-panel").waitFor();
 assert.equal(requests.length,0,"AI requests must be explicitly initiated");
 const panel=page.getByTestId("ai-analysis-panel");
 assert.equal(await page.locator(".topbar .toolbar > :last-child").getAttribute("data-testid"),"ai-settings-button");
 assert.equal(await page.locator("main > :last-child").getAttribute("data-testid"),"ai-analysis-panel");
 await panel.getByRole("button",{name:"Открыть AI-анализ"}).click();
 await panel.getByText("Доступен текущий результат поддерживаемого режима.",{exact:true}).waitFor({timeout:60000});
 assert.equal(await page.getByRole("heading",{name:"Паспорт эксперимента E1",exact:true}).count(),0);
 const conditions=page.locator("section.e1-trim-assumptions");
 assert.equal(await conditions.locator(".panel-body > p").first().evaluate(el=>getComputedStyle(el).fontSize),"13px");
 const toolbarStyle=button=>button.evaluate(el=>{
  const css=getComputedStyle(el);
  return [css.backgroundColor,css.color,css.borderTopColor,css.borderRadius,css.fontSize,css.height,css.paddingInline];
 });
 assert.deepEqual(await toolbarStyle(page.getByRole("button",{name:"Сохранить отдельный график, таблицу или схему",exact:true})),
  await toolbarStyle(page.getByRole("button",{name:"Новый сид",exact:true})));
 assert.equal(await panel.getByLabel("Ревизия источника AI").count(),0);
 assert.equal(await page.locator("main").getByRole("button",{name:"Настройки AI Gateway"}).count(),0);
 assert.equal(await page.locator("main").getByLabel("Исходный JSON AI").count(),0);
 assert.equal(await page.getByRole("button",{name:/^AI анализ:/}).count(),0);
 assert.equal(await page.getByTestId("ai-analysis-panel").count(),1);
 assert.equal(requests.length,0);
 await page.getByTestId("ai-settings-button").click();
 const dialog=page.getByRole("dialog",{name:"AI Gateway"});
 const refresh=dialog.getByRole("button",{name:"Проверить сервер и обновить модели"});
 for(const provider of ["OpenRouter","Ollama Cloud","Open WebUI","Ollama"]){
  await dialog.getByRole("radio",{name:provider,exact:true}).check();
  const port=dialog.getByLabel("Порт сервера");
  if(provider==="Open WebUI"||provider==="Ollama")assert.equal(await port.inputValue(),provider==="Ollama"?"11434":"3000");
  else assert.equal(await port.count(),0);
  assert.equal(await dialog.getByLabel(/API-токен/).count(),provider==="Ollama"?0:1);
 }
 await refresh.click();
 await dialog.getByText("Доверенная локальная сессия активна. Токен оператора не требуется.",{exact:true}).waitFor();
 const select=dialog.getByLabel("Модель AI");
 await select.locator('option[value="ollama-local|fixture:local"]').waitFor({state:"attached"});
 assert.equal(await select.locator('option[value="openrouter-default|fixture:free"]').count(),0);
 assert.equal(await dialog.getByLabel("Токен оператора AI").count(),0);
 const surface=element=>element.evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.equal(await surface(dialog),await surface(page.locator(".topbar")));
 await select.selectOption("ollama-local|fixture:local");
 await dialog.getByRole("button",{name:"Закрыть",exact:true}).click();
 const theme=page.getByRole("button",{name:"Тёмная тема",exact:true});
 await theme.click();
 await page.getByTestId("ai-settings-button").click();
 assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
 assert.equal(await surface(dialog),await surface(page.locator(".topbar")));
 assert.equal(await surface(dialog.getByLabel("Модель AI")),await surface(dialog));
 await dialog.getByRole("button",{name:"Закрыть",exact:true}).click();
 await theme.click();
 const prepare=panel.getByRole("button",{name:"Подготовить доказательный пакет"});
 const prepareResponse=Promise.race([
  page.waitForResponse(r=>new URL(r.url()).pathname==="/api/ai/local/prepare"),
  panel.getByRole("alert").waitFor({state:"visible"}).then(async()=>{
   assert.fail("Evidence preparation failed before a response: "+await panel.getByRole("alert").innerText());
  }),
 ]);
 await prepare.click();
 const pr=await prepareResponse;assert.equal(pr.status(),200,await pr.text());
 await panel.getByTestId("ai-prepared").waitFor({timeout:30000});
 assert.equal(contexts.length,0);
 await panel.getByLabel("Разрешаю анализ выбранных данных указанной локальной моделью в рамках LOCAL_ONLY.").check();
 const analyze=panel.getByRole("button",{name:"Выполнить научный анализ"});
 await analyze.click();await panel.getByTestId("ai-report").waitFor({timeout:30000});
 await panel.getByRole("heading",{name:"7. Выводы",exact:true}).waitFor();
 const reportDocument=panel.locator(".ai-report-document");
 assert.equal(await reportDocument.getByRole("table").count(),4);
 assert.equal(contexts.length,1);
 assert.equal(contexts.at(-1).section,undefined);
 await panel.getByRole("button",{name:"Сохранить в архив",exact:true}).click();
 await panel.getByRole("button",{name:"Сохранено в архиве",exact:true}).waitFor();
 const [docx]=await Promise.all([page.waitForEvent("download"),panel.getByRole("button",{name:"Экспорт DOCX",exact:true}).click()]);
 const docxBytes=readFileSync(await docx.path());
 assert.equal(docxBytes.readUInt32LE(0),0x04034b50);
 assert.ok(docxBytes.includes(Buffer.from("<w:tbl>")));
 await analyze.click();await panel.getByRole("button",{name:"Сохранить в архив",exact:true}).waitFor({timeout:30000});
 await panel.getByRole("button",{name:"Сохранить в архив",exact:true}).click();await panel.getByRole("button",{name:"Сохранено в архиве",exact:true}).waitFor();
 assert.equal(contexts.length,2);
 await page.reload({waitUntil:"domcontentloaded"});await page.getByTestId("ai-settings-button").click();
 assert.equal(await dialog.getByLabel("Токен оператора AI").inputValue(),"");
 await dialog.getByRole("button",{name:"Архив заключений",exact:true}).click();
 await dialog.getByRole("button",{name:"Загрузить локальный архив"}).click();
 await dialog.getByText("Проверенных записей: 2; повреждённых: 0",{exact:true}).waitFor();
 const records=dialog.getByLabel("Запись архива AI");
 await records.selectOption({index:1});
 await dialog.getByLabel("Повторный анализ того же пакета и контекста").selectOption({index:1});
 await dialog.getByText("Совпадение выделенных фактов: 100.0%",{exact:true}).waitFor();
 await dialog.getByRole("button",{name:"Настройки",exact:true}).click();
 await refresh.click();
 await select.selectOption("ollama-local|fixture:local");
 assert.equal(await dialog.getByLabel("Бюджет контекста AI").inputValue(),"48000");
 await dialog.getByRole("radio",{name:/Долговременный/}).check();
 assert.equal(await dialog.getByLabel("Бюджет контекста AI").inputValue(),"24000");
 assert.equal(await select.inputValue(),"ollama-local|fixture:local");
 await dialog.getByRole("button",{name:"Закрыть",exact:true}).click();
 await panel.getByRole("button",{name:"Открыть AI-анализ"}).click();
 await panel.getByRole("button",{name:"Запустить общий ISAP-анализ"}).click();
 await panel.getByText("Проверочный черновик ISAP",{exact:true}).waitFor();
 const [draft]=await Promise.all([page.waitForEvent("download"),panel.getByRole("button",{name:"Скачать JSON",exact:true}).click()]);
 assert.equal(JSON.parse(readFileSync(await draft.path(),"utf8")).scientificAcceptance,false);
 assert.equal(isapCalls,1);
 assert.deepEqual(errors,[]);
 const published=await context.newPage(),publishedApi=[];
 published.on("request",request=>{if(new URL(request.url()).pathname.startsWith("/api/"))publishedApi.push(request.url());});
 // A secure-context hostname exercises the published UI without the 127.0.0.1 operator API.
 await published.goto("http://localhost:"+server.address().port,{waitUntil:"domcontentloaded"});
 const publishedPanel=published.getByTestId("ai-analysis-panel");
 await publishedPanel.getByRole("button",{name:"Открыть AI-анализ"}).click();
 await publishedPanel.getByText("Доступен текущий результат поддерживаемого режима.",{exact:true}).waitFor({timeout:60000});
 assert.equal(await published.getByRole("button",{name:/^Подготовить пакет:/}).count(),0);
 assert.equal(await published.getByTestId("ai-analysis-panel").count(),1);
 await publishedPanel.getByRole("button",{name:"Подготовить доказательный пакет"}).click();
 const [packetDownload]=await Promise.all([published.waitForEvent("download"),publishedPanel.getByRole("button",{name:"Скачать доказательный пакет JSON"}).click()]);
 const packet=JSON.parse(readFileSync(await packetDownload.path(),"utf8"));
 assert.equal(packet.sourceCommit,null);
 assert.ok(packet.facts.length>0);
 assert.equal(await verifyPacketHash(packet),true);
 assert.deepEqual(publishedApi,[]);
 assert.equal(await publishedPanel.getByRole("button",{name:"Выполнить научный анализ"}).count(),0);
 await published.close();
 console.log("AI operator browser acceptance: header settings, single experiment summary, DOCX, archive comparison, ISAP report and browser-only export");
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));rmSync(jobsRoot,{recursive:true,force:true});}

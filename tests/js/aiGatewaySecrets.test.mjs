import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,readFile,rm,mkdir} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {request} from "node:http";
import {loadLocalSecrets,initializeLocalSecrets,localSecretsSummary,SECRET_FILE} from "../../gui/server/aiSecrets.mjs";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {ollamaTransport} from "../../ai-gateway/security/networkPolicy.mjs";
const template=JSON.parse(await readFile(new URL("../../ai-secrets.example.json",import.meta.url),"utf8"));
async function fixture(t){
 const rootDir=await mkdtemp(join(tmpdir(),"imas-private-config-"));t.after(()=>rm(rootDir,{recursive:true,force:true}));
 await writeFile(join(rootDir,"ai-secrets.example.json"),JSON.stringify(template));
 return {rootDir,path:join(rootDir,SECRET_FILE)};
}
test("initialization creates a private config once with random token and never overwrites edits",async t=>{
 const {rootDir,path}=await fixture(t);
 assert.equal(initializeLocalSecrets({rootDir}),true);
 const original=JSON.parse(await readFile(path,"utf8"));
 assert.match(original.AI_GATEWAY_OPERATOR_TOKEN,/^[a-f0-9]{64}$/);
 assert.equal(original.OPENWEBUI_API_KEY,"");assert.equal(original.AI_GATEWAY_TRUSTED_LOCAL_SESSION,"false");
 original.OPENWEBUI_API_KEY="fixture-key";await writeFile(path,JSON.stringify(original));
 assert.equal(initializeLocalSecrets({rootDir}),false);
 const loaded=loadLocalSecrets({rootDir,env:{OPENWEBUI_API_KEY:"old-value",OTHER:"preserved"}});
 assert.equal(loaded.OPENWEBUI_API_KEY,"fixture-key");assert.equal(loaded.OTHER,"preserved");
 assert.equal(loaded.AI_GATEWAY_QUOTA_DB,join(rootDir,".ai-operator-quota.sqlite"));
});
test("invalid private configuration fails closed without disclosing values; absent file retains environment",async t=>{
 const {rootDir,path}=await fixture(t);
 assert.deepEqual(loadLocalSecrets({rootDir,env:{X:"test"}}),{X:"test"});
 for(const data of ['{"OPENWEBUI_API_KEY":"fixture-secret"',JSON.stringify({VITE_SECRET:"fixture-secret"}),JSON.stringify({AI_GATEWAY_ENABLED:true}),JSON.stringify({AI_GATEWAY_TRUSTED_LOCAL_SESSION:"maybe"}),JSON.stringify({OPENWEBUI_API_KEY:"line\nbreak"})]){
  await writeFile(path,data);
  assert.throws(()=>loadLocalSecrets({rootDir,env:{}}),e=>/^LOCAL_CONFIG_/.test(e.code)&&!String(e).includes("fixture-secret"));
 }
});
test("Ollama private IPv4 and port does not allow arbitrary destinations or auth",async()=>{
 const fetchImpl=async(url,o)=>{assert.equal(url,"http://127.0.0.1:11435/api/tags");assert.equal(o.headers.Authorization,undefined);return Response.json({models:[]});};
 const call=ollamaTransport({mode:"local",localOrigin:"http://127.0.0.1:11435",fetchImpl});assert.deepEqual(await call("models"),{models:[]});
 assert.doesNotThrow(()=>ollamaTransport({mode:"local",localOrigin:"http://192.168.1.1:11434",fetchImpl}));
 for(const origin of ["http://8.8.8.8:11434","http://169.254.169.254:11434","http://localhost:11434","http://127.0.0.1:65536","http://127.0.0.1:11434/a","http://127.0.0.1:11434@evil.test"])assert.throws(()=>ollamaTransport({mode:"local",localOrigin:origin,fetchImpl}),{code:"NETWORK_POLICY_DENIED"});
});
test("trusted local session is explicit, HttpOnly, same-origin and does not expose stored token",async t=>{
 const {rootDir}=await fixture(t),dist=join(rootDir,"dist");await mkdir(dist);await writeFile(join(dist,"index.html"),"fixture");await writeFile(join(dist,SECRET_FILE),"fixture-secret");
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_TRUSTED_LOCAL_SESSION:"true",AI_GATEWAY_OPERATOR_TOKEN:"fixture-operator-token-012345678901"};
 const server=createLocalServer({env,dist});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const base="http://127.0.0.1:"+server.address().port;
 const call=(path,{method="GET",headers={},body}={})=>new Promise((resolve,reject)=>{
  const req=request(base+path,{method,headers:{...(body?{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}:{}),...headers}},res=>{let text="";res.on("data",c=>text+=c);res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,text}));});req.on("error",reject);req.end(body);
 });
 const sessionHeaders={"Sec-Fetch-Site":"same-origin","X-IMAS-Local-Session":"1"};
 const status=await call("/api/ai/local/status",{headers:sessionHeaders});
 assert.equal(JSON.parse(status.text).trustedLocalSession,true);
 assert.ok(!status.text.includes(env.AI_GATEWAY_OPERATOR_TOKEN));
 const set=status.headers["set-cookie"][0];assert.match(set,/HttpOnly; SameSite=Strict/);
 const cookie=set.split(";")[0];
 const post=headers=>call("/api/ai/local/prepare",{method:"POST",headers:{Origin:base,...headers},body:"{}"});
 assert.equal((await post(sessionHeaders)).status,401);
 assert.equal((await post({...sessionHeaders,Cookie:cookie})).status,400); // authorized, invalid source
 assert.equal((await post({...sessionHeaders,Cookie:cookie,Origin:"https://evil.example"})).status,403);
 assert.equal((await post({Cookie:cookie})).status,401);
 assert.equal((await call("/api/ai/local/status")).headers["set-cookie"],undefined);
 const secret=await call("/"+SECRET_FILE);assert.equal(secret.status,404);assert.ok(!secret.text.includes("fixture-secret"));
});

test("configuration diagnostics report only presence and known provider identifiers",async t=>{
 const {rootDir,path}=await fixture(t);
 assert.equal(localSecretsSummary({}, {rootDir}).filePresent,false);
 await writeFile(path,JSON.stringify({AI_GATEWAY_ENABLED:"true",AI_GATEWAY_GEMINI_ENABLED:"true",AI_UI_PROVIDER:"gemini",GEMINI_API_KEY:"fixture-private-secret",AI_GATEWAY_OPERATOR_TOKEN:"fixture-private-token"}));
 const result=localSecretsSummary(loadLocalSecrets({rootDir,env:{}}),{rootDir});
 assert.equal(result.filePresent,true);assert.equal(result.selectedProvider,"gemini");
 assert.deepEqual(result.providers.gemini,{enabled:true,hasKey:true});
 assert.equal(result.operatorTokenPresent,true);
 assert.ok(!JSON.stringify(result).includes("fixture-private"));
});

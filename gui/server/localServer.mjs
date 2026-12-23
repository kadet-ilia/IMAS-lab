import {createServer} from "node:http";
import {loadLocalSecrets} from "./aiSecrets.mjs";
import {localTimeoutConfig} from "./aiLocalRuntime.mjs";
import {readFile,realpath,stat} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {handleAiRequest,isAiPath} from "../../ai-gateway/core/http.mjs";
import {createOperatorAnalysisHandler,isOperatorAnalysisPath} from "./aiOperatorAnalysis.mjs";
import {createAiCompanion,isCompanionPath} from "./aiCompanion.mjs";
const defaultDist=fileURLToPath(new URL("../dist/",import.meta.url));
const defaultJobs=fileURLToPath(new URL("../../results/ai-jobs/",import.meta.url));
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".woff2":"font/woff2",".ico":"image/x-icon",".webp":"image/webp",".txt":"text/plain; charset=utf-8"};
const safeHeaders={"X-Content-Type-Options":"nosniff","Cache-Control":"no-store"};
export function createLocalAiHandler({env=process.env,dist=defaultDist,openAnalysisGateway,discoverCatalog,discoverLocal,settingsRoot,jobsRoot=defaultJobs,executeJob}={}){
  // Per-server, in-memory operator overrides. Only the explicit settings Save action persists changes.
  env={...env};
  const operatorAnalysis=createOperatorAnalysisHandler({env,dist,settingsRoot,openGateway:openAnalysisGateway,discover:discoverLocal});
  const companion=createAiCompanion({env,root:jobsRoot,execute:executeJob,discover:discoverLocal});
  async function handle(req,res,url){
    if(isCompanionPath(url.pathname))return companion(req,res,url.pathname);
    if(isOperatorAnalysisPath(url.pathname))return operatorAnalysis(req,res,url.pathname);
    const headers=new Headers();
    if(typeof req.headers.authorization==="string")headers.set("authorization",req.headers.authorization);
    const response=await handleAiRequest(new Request(url,{method:req.method,headers}),{runtime:"local",env,discover:async()=>{
      if(discoverCatalog)return discoverCatalog();
      const {localGateway}=await import("./aiLocalRuntime.mjs");
      const session=await localGateway({env,subject:"operator",dist});
      try{return session.catalog;}finally{session.close();}
    }});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }
  return {handle,close:()=>companion.close()};
}
export function createLocalServer(options={}){
  const {dist=defaultDist}=options;
  const ai=createLocalAiHandler(options);
  const server=createServer({requestTimeout:30000,headersTimeout:10000},async(req,res)=>{
    const send=(status,body,headers={})=>{res.writeHead(status,{...safeHeaders,...headers});res.end(req.method==="HEAD"?undefined:body);};
    try{
      // Do not trust Host or forwarded headers. The CLI binds to loopback only.
      const raw=req.url||"/";
      if(!raw.startsWith("/")||raw.startsWith("//"))return send(400,"Bad request");
      const url=new URL(raw,"http://127.0.0.1");
      if(isAiPath(url.pathname))return await ai.handle(req,res,url);
      if(!["GET","HEAD"].includes(req.method))return send(405,"Method not allowed",{Allow:"GET, HEAD"});
      const decoded=decodeURIComponent(url.pathname);
      if(decoded.split("/").some(part=>/^ai-secrets\.local(?:\.|$)/i.test(part)))return send(404,"Not found");
      if(decoded.includes("\\")||decoded.includes("\0")||decoded.split("/").some(part=>part===".."||part.startsWith(".")))return send(400,"Bad path");
      const root=await realpath(dist);
      const inside=path=>path.startsWith(root+sep);
      const existing=async path=>{
        try{
          const actual=await realpath(path);
          return inside(actual)&&(await stat(actual)).isFile()?actual:null;
        }catch(e){if(e.code==="ENOENT"||e.code==="ENOTDIR")return null;throw e;}
      };
      let file=await existing(resolve(root,"."+decoded));
      if(!file && !extname(decoded))file=await existing(resolve(root,"index.html"));
      if(!file)return send(404,"Not found");
      return send(200,await readFile(file),{"Content-Type":types[extname(file)]||"application/octet-stream"});
    }catch{return send(500,"Internal server error");}
  });
  server.once("close",ai.close);
  return server;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const env=loadLocalSecrets();
    localTimeoutConfig(env);
    const port=Number(env.AI_GATEWAY_PORT||4174);
    if(!Number.isInteger(port)||port<1||port>65535)throw Error("BAD_LOCAL_PORT");
    createLocalServer({env,settingsRoot:fileURLToPath(new URL("../../",import.meta.url))}).listen(port,"127.0.0.1",()=>console.log("IMAS-lab local gateway: http://127.0.0.1:"+port));
  }catch(e){console.error("Local gateway configuration:",typeof e.code==="string"&&/^[A-Z_]+$/.test(e.code)?e.code:"LOCAL_CONFIG_FAILED");process.exitCode=1;}
}

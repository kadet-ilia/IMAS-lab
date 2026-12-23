import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import {fileURLToPath} from "node:url";
import {isAiPath} from "../ai-gateway/core/http.mjs";
import {EXPERIMENT_CATALOG} from "./src/experimentCatalog.js";

// The static intro loads a classic script before the carousel is initialized.
function pickerData(catalog) {
  const fileName = "experiment-picker-data.js";
  const source = `globalThis.IMAS_EXPERIMENT_CATALOG = ${JSON.stringify(catalog)};\n`;
  return {
    name: "imas-experiment-catalog",
    configureServer(server) {
      server.middlewares.use("/" + fileName, (_req, res) => {
        res.writeHead(200, {"Content-Type":"text/javascript; charset=utf-8", "Cache-Control":"no-store"});
        res.end(source);
      });
    },
    generateBundle() {
      this.emitFile({type:"asset", fileName, source});
    },
  };
}

function localAiGateway(){
  return {
    name:"imas-local-ai-gateway",
    async configureServer(server){
      if(server.config.server.host!=="127.0.0.1"||server.config.server.https)return;
      const [{createLocalAiHandler},{loadLocalSecrets,localSecretsSummary},{resolve}]=await Promise.all([
        import("./server/localServer.mjs"),import("./server/aiSecrets.mjs"),import("node:path")
      ]);
      // Vite serves source assets. The development server has no static dist root.
      const env=loadLocalSecrets();
      console.info("[AI Gateway startup] "+JSON.stringify(localSecretsSummary(env)));
      const ai=createLocalAiHandler({env,settingsRoot:resolve(server.config.root,".."),dist:resolve(server.config.root)});
      server.httpServer?.once("close",ai.close);
      server.middlewares.use((req,res,next)=>{
        const path=req.url||"/";
        if(!path.startsWith("/")||path.startsWith("//"))return next();
        const url=new URL("http://127.0.0.1"+path);
        if(!isAiPath(url.pathname))return next();
        if(req.socket.remoteAddress!=="127.0.0.1"||req.headers.host!=="127.0.0.1:"+req.socket.localPort){
          res.writeHead(403,{"Content-Type":"application/json","Cache-Control":"no-store"});
          return res.end('{"error":"LOCAL_ORIGIN_REQUIRED"}');
        }
        void ai.handle(req,res,url).catch(()=>next(new Error("Local AI Gateway request failed")));
      });
    }
  };
}
// Fail closed if an unpublished research module becomes reachable in the UI or a Worker.
const restrictedFiles = /(?:^|\/)(?:Research2027\.jsx|ResearchSettings\.jsx|ResearchManual\.js|SimpleGuides\.js|research2027\.js|research2027\.worker\.js|researchBrowserClient\.js|metricPassport\.js)(?:\?|$)/;
const publicationBoundary = () => ({
  name: "imas-public-research-boundary",
  enforce: "pre",
  load(id) {
    if (restrictedFiles.test(id.replace(/\\/g,"/"))) this.error("Unpublished research module cannot enter the public application: "+id);
  },
  generateBundle(_,bundle) {
    for (const chunk of Object.values(bundle)) if (chunk.type === "chunk") {
      for (const id of Object.keys(chunk.modules)) if (restrictedFiles.test(id.replace(/\\/g,"/"))) this.error("Unpublished research module in public bundle: "+id);
    }
  },
});
const src = file => fileURLToPath(new URL("./src/"+file,import.meta.url));
export default defineConfig(({mode})=>{
 const published=mode==="public";
 const catalog=published?EXPERIMENT_CATALOG.filter(item=>["E1","E2"].includes(item.id)):EXPERIMENT_CATALOG;
 return {
  plugins:[react(),pickerData(catalog),!published&&localAiGateway(),published&&publicationBoundary()],
  worker:{plugins:()=>published?[publicationBoundary()]:[]},
  resolve:{alias:published?[
    {find:/^(?:.*\/)?research2027\.js$/,replacement:src("publicResearch.js")},
    {find:/^(?:.*\/)?metricPassport\.js$/,replacement:src("publicMetricPassport.js")},
    {find:/^(?:.*\/)?Research2027\.jsx$/,replacement:src("PublicStudy.jsx")},
    {find:/^(?:.*\/)?experimentCatalog\.js$/,replacement:src("publicCatalog.js")},
    {find:/^(?:.*\/)?experimentRoutes\.js$/,replacement:src("publicCatalog.js")},
  ]:[]},
  define:published?{__PUBLISHED_CATALOG__:JSON.stringify(catalog)}:{},
  base:"/",
  build:{outDir:published?"dist-public":"dist",rollupOptions:{
    input:{
      index:fileURLToPath(new URL("./index.html",import.meta.url)),
      workspace:fileURLToPath(new URL("./workspace.html",import.meta.url)),
      experiments:fileURLToPath(new URL("./experiments.html",import.meta.url))
    },
    output:{manualChunks:{charts:["recharts"]}}
  }},
  server:{host:"127.0.0.1",port:5173,fs:{deny:[".env",".env.*","*.{crt,pem}","**/.git/**","**/ai-secrets.local*","**/*.sqlite*","**/results/**"]}}
 };
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import {fileURLToPath} from "node:url";
import {isAiPath} from "../ai-gateway/core/http.mjs";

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
export default defineConfig({
  plugins:[react(),localAiGateway()],
  base:"/",
  build:{outDir:"dist",rollupOptions:{
    input:{
      index:fileURLToPath(new URL("./index.html",import.meta.url)),
      workspace:fileURLToPath(new URL("./workspace.html",import.meta.url)),
      experiments:fileURLToPath(new URL("./experiments.html",import.meta.url))
    },
    output:{manualChunks:{charts:["recharts"]}}
  }},
  server:{host:"127.0.0.1",port:5173,fs:{deny:[".env",".env.*","*.{crt,pem}","**/.git/**","**/ai-secrets.local*","**/*.sqlite*","**/results/**"]}}
});

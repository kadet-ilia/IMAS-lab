import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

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
export default defineConfig({
  plugins:[publicationBoundary(),react()],
  worker:{plugins:()=>[publicationBoundary()]},
  resolve:{alias:[{find:/^(?:.*\/)?metricPassport\.js$/,replacement:fileURLToPath(new URL("./src/publicMetricPassport.js",import.meta.url))}]},
  base:"/",
  build:{outDir:"dist",rollupOptions:{output:{manualChunks:{charts:["recharts"]}}}},
  server:{host:"127.0.0.1",port:5173}
});

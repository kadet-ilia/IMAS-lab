import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins:[react()],
  base:"/",
  build:{outDir:"dist",rollupOptions:{output:{manualChunks:{charts:["recharts"]}}}},
  server:{host:"127.0.0.1",port:5173,fs:{deny:[".env",".env.*","*.{crt,pem}","**/.git/**","**/ai-secrets.local*","**/*.sqlite*"]}}
});

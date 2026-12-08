import { defineConfig } from "vite";

// 生产 Node 适配层：把 server/production/node-server.ts 及其依赖（含 Zod）
// 打包为单文件 ESM，供 Serverless 平台的 Node.js 20 运行时直接执行。
export default defineConfig({
  ssr: {
    noExternal: true,
  },
  build: {
    ssr: "server/production/node-server.ts",
    outDir: "dist-server",
    emptyOutDir: true,
    target: "node20",
    minify: false,
    sourcemap: false,
    rollupOptions: {
      output: {
        entryFileNames: "server.mjs",
        format: "esm",
      },
    },
  },
});

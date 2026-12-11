import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: process.env.NO_PUBLIC ? false : "public",
  server: { host: true, port: 5173 },
  build: { target: "es2022", chunkSizeWarningLimit: 2000 },
});

import { defineConfig } from "vite";

// Para onde o dev server manda /v1 e /health. No compose, aponta para o serviço do motor.
const target = process.env.TTS_URL || "http://127.0.0.1:8080";
// API do estúdio (SQLite + arquivos). No compose, aponta para o serviço api.
const apiTarget = process.env.API_URL || "http://127.0.0.1:8787";

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // bind mount em container às vezes não propaga inotify; ligue com VITE_USE_POLLING=1
    watch: { usePolling: process.env.VITE_USE_POLLING === "1" },
    proxy: {
      "/v1": { target, changeOrigin: true },
      "/health": { target, changeOrigin: true },
      "/api": { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    target: "es2022",
  },
});

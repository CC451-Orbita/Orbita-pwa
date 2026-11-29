import { defineConfig } from "vite";

// En desarrollo, Vite sirve la interfaz en :5173 y reenvía la API y el
// WebSocket al servidor FastAPI en :8000. `npm run build` deja la versión
// final en dist/, que FastAPI sirve directamente.
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/ws": { target: "ws://127.0.0.1:8000", ws: true }
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true
  }
});

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const paginaSinConexion = "sin-conexion.html";
const recursosPublicos = [
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

function compilarPwa() {
  return {
    name: "orbita-pwa",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const plantilla = bundle["index.html"].source;
        // La copia local marca el modo sin conexión aun si el dispositivo tiene
        // red pero el servidor no está accesible.
        const pagina = plantilla.replace("<head>", '<head>\n  <meta name="orbita-sin-conexion" content="">');
        this.emitFile({ type: "asset", fileName: paginaSinConexion, source: pagina });

        const codigo = readFileSync(new URL("./src/sw.js", import.meta.url), "utf8");
        const version = createHash("sha256").update(codigo).update(pagina);
        const recursos = [paginaSinConexion, ...recursosPublicos];

        for (const nombre of recursosPublicos) {
          version.update(readFileSync(new URL(`./public/${nombre}`, import.meta.url)));
        }
        for (const nombre of Object.keys(bundle).filter(nombre => nombre.startsWith("assets/")).sort()) {
          const salida = bundle[nombre];
          version.update(nombre).update(salida.type === "chunk" ? salida.code : salida.source);
          recursos.push(nombre);
        }

        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `const VERSION = ${JSON.stringify(version.digest("hex").slice(0, 16))};\n`
            + `const RECURSOS = new Set(${JSON.stringify(recursos.map(nombre => `/${nombre}`))});\n`
            + codigo
        });
      }
    }
  };
}

// En desarrollo, Vite sirve la interfaz en :5173 y reenvía la API y el
// WebSocket al servidor FastAPI en :8000. `npm run build` deja la versión
// final en dist/, que FastAPI sirve directamente.
export default defineConfig({
  plugins: [compilarPwa()],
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

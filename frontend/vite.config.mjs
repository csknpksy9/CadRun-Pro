import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Shown on the start screen and in Hakkında; index.html holds it too, desktop/main.py reads it there.
process.env.REACT_APP_VERSION = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8")).version;
const given = (name) => [`process.env.${name}`, JSON.stringify(process.env[name] || "")];

export default defineConfig({
  plugins: [react({ jsxImportSource: "@/i18n" })],
  resolve: { alias: { "@": fileURLToPath(new URL("src", import.meta.url)) } },
  envPrefix: "REACT_APP_",
  define: Object.fromEntries(["PUBLIC_URL", "REACT_APP_BACKEND_URL", "REACT_APP_VERSION", "REACT_APP_DEVICE"].map(given)),
  server: { port: 3000, proxy: { "/api": "http://localhost:8001" } },
  build: {
    outDir: process.env.REACT_APP_DEVICE ? "build-device" : "build", // "device": the page for phones and tablets, see mobile/README.md
    assetsDir: "static", // backend/server.py lets the browser keep what is in here: every content has a name of its own
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 5000,
    rolldownOptions: { checks: { ineffectiveDynamicImport: false } }, // import() also breaks circles here, not only splits the page
    license: { fileName: "licenses.md" }, // of the packages in the page
  },
  worker: { format: "es" },
  test: { environment: "jsdom", globals: true, include: ["src/**/*.test.js"], testTimeout: 20000 },
});

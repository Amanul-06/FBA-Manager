import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

// Uses the same port as the server.
const { PORT = "4000" } = loadEnv("development", fileURLToPath(new URL("../server", import.meta.url)), "PORT");

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 5173, proxy: { "/api": `http://localhost:${PORT}` } },
  build: { chunkSizeWarningLimit: 900 },
});

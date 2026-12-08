import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Сборка кладётся прямо в бэкенд: FastAPI отдаёт её как статику (/, /app, /demo, /admin).
// В режиме разработки (npm run dev) запросы к API проксируются на uvicorn :8060.
const backend = process.env.SLOTBOOK_API ?? "http://127.0.0.1:8060";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../backend/app/web",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  server: {
    host: "0.0.0.0",
    port: 5174,
    allowedHosts: true,
    proxy: { "/api": backend, "/media": backend, "/docs": backend, "/openapi.json": backend },
  },
  test: { include: ["src/**/*.test.ts"] },
} as any);

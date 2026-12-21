import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  // pdf-lib faqat tugma bosilganda yuklanadi: oldindan tayyorlanmasa dev server sahifani qayta yuklaydi
  optimizeDeps: { include: ["pdf-lib", "qrcode"] },
  server: {
    // Dev: /api -> lokal backend (telefondan cloudflared tunnel orqali bitta HTTPS manzil yetadi)
    proxy: { "/api": { target: process.env.API_PROXY ?? "http://localhost:8000", changeOrigin: true } },
    allowedHosts: [".trycloudflare.com"],
    // TUNNEL=1: sahifa https://…trycloudflare.com dan ochilganda HMR websocket 443-port orqali ulanadi
    hmr: process.env.TUNNEL ? { clientPort: 443, protocol: "wss" } : undefined,
  },
  preview: {
    proxy: { "/api": { target: process.env.API_PROXY ?? "http://localhost:8000", changeOrigin: true } },
    allowedHosts: [".trycloudflare.com"],
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "SmartCheck — AI yordamchi",
        short_name: "SmartCheck",
        description: "Oʻqituvchilar uchun AI yordamchi: daftar tekshirish, tahlil va individual vazifalar.",
        lang: "uz",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "any",
        background_color: "#FFF8EE",
        theme_color: "#F2600C",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "/index.html",
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes("node_modules")) {
            // Faqat React yadrosi alohida (uzoq keshlanadi). Radix, motion, recharts, katex ataylab
            // ajratilmaydi: bundler ularni ishlatadigan sahifa bilan birga boʻladi va birinchi
            // ekranga keraksiz kod tushmaydi (Lighthouse "unused JS" ~100 KiB edi).
            if (id.includes("react-dom") || id.includes("react-router") || id.match(/node_modules\/react\//)) return "react";
          }
          return undefined;
        },
      },
    },
  },
});

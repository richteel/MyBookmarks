/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { VitePWA } from "vite-plugin-pwa";

// The production build goes into the server's wwwroot so ASP.NET Core serves it.
export default defineConfig({
  plugins: [
    preact(),
    // The service worker keeps a copy of the app itself, so it opens even when the server can't be reached.
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script",
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "MyBookmarks",
        short_name: "Bookmarks",
        description: "Encrypted bookmarks that sync across your devices.",
        start_url: "/",
        display: "standalone",
        background_color: "#121316",
        theme_color: "#3d5afe",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,wasm,webmanifest}"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/signin-/, /^\/healthz/, /^\/metrics/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    outDir: "../src/MyBookmarks.Server/wwwroot",
    // The notes editor (TipTap + CodeMirror) is one large chunk, loaded only when a note is edited.
    chunkSizeWarningLimit: 1100,
    emptyOutDir: true,
  },
  server: {
    // During development, API calls go to the ASP.NET Core server.
    // changeOrigin: false keeps the browser's Host (localhost:5173), so the server builds sign-in
    // return addresses such as http://localhost:5173/signin-google, the ones registered with each provider.
    proxy: {
      "/api": { target: "http://localhost:5120", changeOrigin: false },
      "/healthz": { target: "http://localhost:5120", changeOrigin: false },
      // Sign-in providers send the browser back to /signin-google, /signin-github and so on.
      "^/signin-": { target: "http://localhost:5120", changeOrigin: false },
    },
  },
  test: {
    environment: "jsdom",
  },
});

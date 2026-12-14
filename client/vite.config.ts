/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// The production build goes into the server's wwwroot so ASP.NET Core serves it.
export default defineConfig({
  plugins: [preact()],
  build: {
    outDir: "../src/MyBookmarks.Server/wwwroot",
    // The notes editor (TipTap + CodeMirror) is one large chunk, loaded only when a note is edited.
    chunkSizeWarningLimit: 1100,
    emptyOutDir: true,
  },
  server: {
    // During development, API calls go to the ASP.NET Core server.
    proxy: {
      "/api": "http://localhost:5120",
      "/healthz": "http://localhost:5120",
      // Sign-in providers send the browser back to /signin-google, /signin-github and so on.
      "^/signin-": "http://localhost:5120",
    },
  },
  test: {
    environment: "jsdom",
  },
});

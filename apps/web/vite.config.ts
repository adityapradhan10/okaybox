import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Loaded from file:// in production builds.
  base: "./",
  server: { port: 5733, strictPort: true },
  // ES modules, so the diff's workers load one language at a time instead of an 11 MB bundle.
  worker: { format: "es" },
  build: { outDir: "dist", target: "chrome140" },
});

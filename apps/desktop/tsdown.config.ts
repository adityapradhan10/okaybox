import { defineConfig, type UserConfig } from "tsdown";

// Main and preload are bundled to CommonJS: sandboxed preloads must be CJS,
// and keeping main the same avoids two module systems in one process.
// They are separate builds so no chunk is shared: a sandboxed preload cannot
// require other files. Workspace packages are bundled in; electron stays external.
const base: UserConfig = {
  format: "cjs",
  platform: "node",
  target: "node22",
  outDir: "dist",
  dts: false,
  deps: {
    neverBundle: ["electron"],
    alwaysBundle: [/^@okaybox\//],
  },
};

export default defineConfig([
  { ...base, entry: { main: "src/main.ts" }, clean: true },
  { ...base, entry: { preload: "src/preload.ts" }, clean: false },
]);

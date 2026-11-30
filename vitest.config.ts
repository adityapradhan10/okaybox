import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/*/src/**/*.test.ts", "packages/*/src/**/*.test.ts", "scripts/**/*.test.ts"],
    passWithNoTests: true,
    // `pnpm crap` runs with --coverage; the CRAP check reads coverage/coverage-final.json.
    coverage: {
      provider: "v8",
      reporter: ["json"],
      include: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}", "scripts/**/*.ts"],
    },
  },
});

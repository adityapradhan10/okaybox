// Copies the built renderer (apps/web/dist) next to the main process bundle so
// the packaged app can load it from file://.
import { cpSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const from = fileURLToPath(new URL("../../web/dist", import.meta.url));
const to = fileURLToPath(new URL("../dist/renderer", import.meta.url));

if (!existsSync(from)) {
  console.error("apps/web/dist not found. Run `pnpm --filter @okaybox/web build` first.");
  process.exit(1);
}
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });

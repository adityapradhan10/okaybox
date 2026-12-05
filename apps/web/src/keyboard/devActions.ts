// Palette entries that exist only in dev runs. A production build has none.
import type { Action } from "./dispatch.ts";

const gallery: Action = {
  id: "dev.gallery",
  title: "Open the UI gallery (dev)",
  scope: "global",
  run: () => location.assign("?gallery"),
};

export const devActions: readonly Action[] = import.meta.env.DEV ? [gallery] : [];

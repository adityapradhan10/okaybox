// Before any reviewer has run, the Overview shows where a PR changes code: its files grouped by
// folder. Only paths and line counts, so it's instant and never wrong.
import type { ChangedFile } from "@okaybox/contracts";

export interface Area {
  /** A folder such as `apps/web` or `docs`, or "" for files at the top. */
  name: string;
  files: number;
  additions: number;
  deletions: number;
}

/** Folders that hold one project or feature per subfolder, so the subfolder is the area. */
const CONTAINERS = new Set([
  "src",
  "apps",
  "packages",
  "libs",
  "crates",
  "services",
  "modules",
  "cmd",
]);

/** `apps/web/src/a.ts` is in `apps/web`, `docs/x.md` in `docs`, `README.md` at the top. */
export function areaOf(path: string): string {
  const parts = path.split("/");
  if (parts.length === 1) return "";
  const [first = "", second = ""] = parts;
  return CONTAINERS.has(first) && parts.length > 2 ? `${first}/${second}` : first;
}

/** The PR's areas, or other groups `nameOf` puts its files in, the most changed lines first. */
export function changedAreas(
  files: readonly ChangedFile[],
  nameOf: (path: string) => string = areaOf,
): Area[] {
  const byName = new Map<string, Area>();
  for (const file of files) {
    const name = nameOf(file.path);
    const area = byName.get(name) ?? { name, files: 0, additions: 0, deletions: 0 };
    area.files += 1;
    area.additions += file.additions;
    area.deletions += file.deletions;
    byName.set(name, area);
  }
  const size = (area: Area) => area.additions + area.deletions;
  return [...byName.values()].toSorted((a, b) => size(b) - size(a) || a.name.localeCompare(b.name));
}

// The Summary's diagram before any reviewer has drawn one: the PR's changed areas, each with its
// most changed folders, as a Mermaid flowchart with their line counts. From file paths alone, so it
// shows the moment the PR does. Capped, so a big PR still reads at a glance.
import type { ChangedFile } from "@okaybox/contracts";

import { areaOf, changedAreas, type Area } from "./areas.ts";

const AREAS = 5;
const FOLDERS = 3;

/** A label as Mermaid reads it inside quotes. */
const quoted = (text: string) => `"${text.replaceAll('"', "#quot;")}"`;

const counts = ({ additions, deletions }: Pick<Area, "additions" | "deletions">) =>
  `+${additions} −${deletions}`;

/** `apps/web/src/pr/a.ts` in `apps/web` is in `src/pr`; a file right in its area is in "". */
function folderOf(path: string, area: string): string {
  const rest = area ? path.slice(area.length + 1) : path;
  const parts = rest.split("/").slice(0, -1);
  return parts.length === 0 ? "" : parts.slice(0, 2).join("/");
}

/** Mermaid source for the PR's changed areas and folders; null for a PR without files. */
export function areaDiagram(files: readonly ChangedFile[]): string | null {
  const areas = changedAreas(files);
  if (areas.length === 0) return null;
  // The whole PR on the left, so the areas fan out from it rather than stand apart.
  const total = { additions: 0, deletions: 0 };
  for (const area of areas) {
    total.additions += area.additions;
    total.deletions += area.deletions;
  }
  const changed = files.length === 1 ? "1 file" : `${files.length} files`;
  const lines = ["flowchart LR", `  pr[${quoted(`${changed}<br>${counts(total)}`)}]`];
  const shown = areas.slice(0, AREAS);
  shown.forEach((area, a) => {
    lines.push(`  pr --> a${a}[${quoted(`${area.name || "Top level"}<br>${counts(area)}`)}]`);
    const inArea = files.filter((file) => areaOf(file.path) === area.name);
    const folders = changedAreas(inArea, (path) => folderOf(path, area.name));
    // An area that is one folder deep says it all on its own.
    if (folders.length === 1 && folders[0]?.name === "") return;
    folders.slice(0, FOLDERS).forEach((folder, f) => {
      const label = `${folder.name || "files"}<br>${counts(folder)}`;
      lines.push(`  a${a} --> a${a}f${f}[${quoted(label)}]`);
    });
    const more = folders.length - FOLDERS;
    if (more > 0) lines.push(`  a${a} --> a${a}more[${quoted(`${more} more`)}]`);
  });
  const rest = areas.length - AREAS;
  if (rest > 0) {
    lines.push(`  pr --> more[${quoted(rest === 1 ? "1 more area" : `${rest} more areas`)}]`);
  }
  return lines.join("\n");
}

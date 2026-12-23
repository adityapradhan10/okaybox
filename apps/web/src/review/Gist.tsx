// The Overview's Summary: what the PR changes. From the diff alone, at once: its lines by kind of
// file, its changed areas and a diagram of them. When a reviewer wrote a gist, its points come first
// and its diagram takes the place of the drawn one. Never posted.
import type { ChangedFile, Gist as GistData, GistPoint, PullRequest } from "@okaybox/contracts";

import { useMemo } from "react";

import { diffPanel } from "../diff/session.ts";
import { waited } from "../inbox/format.ts";
import { Diagram } from "../markdown/Diagram.tsx";
import { areaDiagram } from "../pr/areaDiagram.ts";
import { changedAreas } from "../pr/areas.ts";
import { LineTable } from "../pr/LineBreakdown.tsx";
import pr from "../pr/PullRequest.module.css";
import { Segmented } from "../ui/Segmented.tsx";
import { tip } from "../ui/tip.ts";
import { Prose } from "./Prose.tsx";
import { shownGist, type GistView } from "./gistModel.ts";
import styles from "./Gist.module.css";
import { gists, useGistView } from "./session.ts";

const SHOWN_AREAS = 8;

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

function Point({ point }: { point: GistPoint }) {
  return (
    <li>
      <Prose text={point.text} />
      {point.files.map((path) => (
        <button
          key={path}
          type="button"
          className={styles.file}
          {...tip(`Open ${path} in the diff`)}
          onClick={() => diffPanel.open(path)}
        >
          {baseName(path)}
        </button>
      ))}
    </li>
  );
}

function Points({ gist }: { gist: GistData }) {
  return (
    <ul className={styles.points}>
      {gist.points.map((point, i) => (
        <Point key={i} point={point} />
      ))}
    </ul>
  );
}

/** The PR's areas, the most changed first. */
function Areas({ files }: { files: ChangedFile[] }) {
  const areas = useMemo(() => changedAreas(files), [files]);
  const more = areas.length - SHOWN_AREAS;
  return (
    <div>
      <ul className={styles.areas} aria-label="Changed areas">
        {areas.slice(0, SHOWN_AREAS).map((area) => (
          <li key={area.name}>
            <span className={styles.area}>{area.name || "Top level"}</span>
            <span className={pr.subtle}>{area.files === 1 ? "1 file" : `${area.files} files`}</span>
            <span className={pr.mono}>
              <span className={pr.add}>+{area.additions}</span>{" "}
              <span className={pr.del}>−{area.deletions}</span>
            </span>
          </li>
        ))}
      </ul>
      {more > 0 ? <p className={styles.note}>And {more} more.</p> : null}
    </div>
  );
}

/** The reviewer's diagram, else one drawn from the changed areas. */
function Drawing({ gist, files }: { gist: GistData | null; files: ChangedFile[] }) {
  const drawn = useMemo(() => areaDiagram(files), [files]);
  const shown = gist?.diagram ?? drawn;
  if (!shown) return null;
  return (
    <div className={styles.diagram}>
      <Diagram source={shown} />
    </div>
  );
}

/** Who wrote it and when, and whether it read an older commit. */
function source(gist: GistData, headSha: string, now: number): string {
  const older = gist.headSha === headSha ? "" : " · on an earlier commit";
  return `From ${gist.label}, ${waited(new Date(gist.createdAt).toISOString(), now)} ago${older}`;
}

function Switch({ view, gist }: { view: GistView; gist: GistData }) {
  if (view.gists.length < 2) return null;
  return (
    <Segmented
      label="Whose summary"
      value={gist.reviewer}
      options={view.gists.map((one) => ({
        value: one.reviewer,
        label: one.label,
        tip: tip("Show the other reviewer's summary", "gist.switch"),
      }))}
      onChange={gists.choose}
    />
  );
}

export function Gist({ pullRequest, now }: { pullRequest: PullRequest; now: number }) {
  const view = useGistView();
  const gist = shownGist(view);
  const { files } = pullRequest;
  return (
    <section className={pr.section} aria-label="Summary">
      <div className={styles.top}>
        <h2 className={pr.heading}>
          Summary
          {gist ? <span>{source(gist, pullRequest.headSha, now)}</span> : null}
        </h2>
        {gist ? <Switch view={view} gist={gist} /> : null}
      </div>
      <div className={`${pr.card} ${styles.body}`}>
        {gist ? <Points gist={gist} /> : null}
        <div className={styles.facts} data-after-points={gist !== null}>
          <LineTable files={files} changedFiles={pullRequest.changedFiles} />
          <Areas files={files} />
        </div>
        <Drawing gist={gist} files={files} />
      </div>
    </section>
  );
}

// The Overview's properties: who reviews the PR and where each stands, and its labels. Shown only:
// they change on GitHub.
import type { PrReviewer, PullRequest, ReviewerState } from "@okaybox/contracts";

import type { ReactNode } from "react";

import { Avatar, type AvatarMark } from "../ui/Avatar.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Label } from "../ui/Label.tsx";
import styles from "./Properties.module.css";

const STATES: Record<ReviewerState, { mark: AvatarMark; note: string }> = {
  pending: { mark: "waiting", note: "review requested" },
  approved: { mark: "success", note: "approved" },
  changes_requested: { mark: "danger", note: "requested changes" },
  commented: { mark: "muted", note: "commented" },
  dismissed: { mark: "muted", note: "review dismissed" },
};

interface RowProps {
  icon: IconName;
  name: string;
  children: ReactNode;
}

function Row({ icon, name, children }: RowProps) {
  return (
    <>
      <dt className={styles.name}>
        <Icon name={icon} size={16} />
        {name}
      </dt>
      <dd className={styles.value}>{children}</dd>
    </>
  );
}

const None = () => <span className={styles.none}>None</span>;

function Reviewer({ reviewer }: { reviewer: PrReviewer }) {
  const { mark, note } = STATES[reviewer.state];
  return (
    <Avatar login={reviewer.login} src={reviewer.avatarUrl} size={20} mark={mark} note={note} />
  );
}

export function Properties({ pr }: { pr: PullRequest }) {
  return (
    <dl className={styles.properties} aria-label="Properties">
      <Row icon="users" name="Reviewers">
        {pr.reviewers.length > 0 ? (
          <span className={styles.list}>
            {pr.reviewers.map((reviewer) => (
              <Reviewer key={reviewer.login} reviewer={reviewer} />
            ))}
          </span>
        ) : (
          <None />
        )}
      </Row>
      <Row icon="tag" name="Labels">
        {pr.labels.length > 0 ? (
          <span className={styles.list}>
            {pr.labels.map((label) => (
              <Label key={label.name} {...label} />
            ))}
          </span>
        ) : (
          <None />
        )}
      </Row>
    </dl>
  );
}

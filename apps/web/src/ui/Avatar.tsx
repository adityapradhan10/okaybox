// A person's GitHub avatar, round, loaded through main's image protocol. Without an avatar, or
// until it loads, the circle shows their initial.
import { proxiedImage } from "@okaybox/shared";

import styles from "./Avatar.module.css";
import { tip } from "./tip.ts";

/** 16 in a line of text, 20 in a row, 24 beside a title. */
type AvatarSize = 16 | 20 | 24;

/** A dot on the avatar's corner for where a reviewer stands; its words go in `note`. */
export type AvatarMark = "success" | "danger" | "muted" | "waiting";

interface Props {
  login: string;
  /** GitHub's address for it; "" when there's none. */
  src: string;
  size?: AvatarSize | undefined;
  /** Says the login to assistive tech, where the name isn't written beside it. */
  labelled?: boolean | undefined;
  mark?: AvatarMark | undefined;
  /** Said after the login, e.g. "approved". Implies `labelled`. */
  note?: string | undefined;
}

/** Named for assistive tech and the tooltip, or hidden as decoration beside the written name. */
const naming = (name: string, labelled: boolean) =>
  labelled ? { role: "img", "aria-label": name, ...tip(name) } : { "aria-hidden": true };

export function Avatar({ login, src, size = 20, labelled, mark, note }: Props) {
  const name = note ? `${login}, ${note}` : login;
  const named = naming(name, Boolean(labelled || note));
  if (!mark) return <Face login={login} src={src} size={size} {...named} />;
  return (
    <span className={styles.marked} {...named}>
      <Face login={login} src={src} size={size} aria-hidden />
      <span className={styles.mark} data-mark={mark} />
    </span>
  );
}

type FaceProps = Pick<Props, "login" | "src"> & { size: AvatarSize } & Record<string, unknown>;

function Face({ login, src, size, ...named }: FaceProps) {
  const proxied = proxiedImage(src);
  return (
    <span className={styles.avatar} data-size={size} {...named}>
      <span className={styles.initial}>{login.charAt(0).toUpperCase()}</span>
      {proxied ? (
        <img
          className={styles.image}
          src={proxied}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
        />
      ) : null}
    </span>
  );
}

/** A few avatars side by side, as on a merge box's approvals. */
export function AvatarStack({ people }: { people: { login: string; avatarUrl: string }[] }) {
  return (
    <span className={styles.stack}>
      {people.map((person) => (
        <Avatar key={person.login} login={person.login} src={person.avatarUrl} size={20} labelled />
      ))}
    </span>
  );
}

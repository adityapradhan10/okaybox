// The signed-in account in the sidebar's bottom row: an avatar that opens a small menu with the
// login, how the viewer signed in, the command palette and key sheet with their keys, Account
// settings and Sign out.
import type { AuthState } from "@okaybox/contracts";
import { proxiedImage } from "@okaybox/shared";
import { flushSync } from "react-dom";

import { session, useAuthView } from "../auth/session.ts";
import { bindingOf } from "../keyboard/registry.ts";
import { overlay } from "../keyboard/overlay.ts";
import { settings } from "../settings/session.ts";
import { Kbd } from "../ui/Kbd.tsx";
import styles from "./Shell.module.css";
import { tip } from "../ui/tip.ts";

type Account = Extract<AuthState, { status: "signed-in" }>;

const NO_KEYRING = "No OS keyring was found, so okaybox didn't save your sign-in.";

/** How the viewer signed in. */
export function via(account: Account): { label: string; warning?: string } {
  if (account.sessionOnly) return { label: "Signed in for this session", warning: NO_KEYRING };
  return { label: account.source === "gh-cli" ? "Signed in with gh" : "Signed in with GitHub" };
}

export function AccountButton({ account }: { account: Account }) {
  const warn = account.sessionOnly === true;
  return (
    <button
      type="button"
      className={styles.avatarButton}
      {...tip(`${account.login}: account`, "account.menu")}
      aria-label={`Account: ${account.login}`}
      aria-haspopup="dialog"
      data-warn={warn}
      onClick={() => overlay.toggle("account")}
    >
      <img
        className={styles.avatar}
        src={proxiedImage(account.avatarUrl) ?? undefined}
        alt=""
        width={26}
        height={26}
      />
    </button>
  );
}

/** Closes the menu, so focus is back where it was, then does what was picked. */
const pick = (run: () => void) => () => {
  flushSync(overlay.close);
  run();
};

/** A menu line with its action's key at the far end. */
function KeyedItem({ label, action, run }: { label: string; action: string; run(): void }) {
  return (
    <button type="button" className={styles.menuItem} onClick={pick(run)}>
      <span className={styles.menuLabel}>{label}</span>
      <Kbd binding={bindingOf(action)} />
    </button>
  );
}

/** The menu's contents, inside the overlay's dialog. */
export function AccountMenu() {
  const { auth, busy } = useAuthView();
  if (auth?.status !== "signed-in") return null;
  const how = via(auth);
  return (
    <div className={styles.menu}>
      <div className={styles.menuWho}>
        <img
          className={styles.avatar}
          src={proxiedImage(auth.avatarUrl) ?? undefined}
          alt=""
          width={32}
          height={32}
        />
        <div className={styles.who}>
          <span className={styles.login}>{auth.login}</span>
          <span className={styles.via} data-warn={how.warning !== undefined}>
            {how.label}
          </span>
        </div>
      </div>
      {how.warning ? <p className={styles.menuNote}>{how.warning}</p> : null}
      <div className={styles.menuItems}>
        <KeyedItem
          label="Command palette"
          action="palette.toggle"
          run={() => overlay.open("palette")}
        />
        <KeyedItem
          label="Keyboard shortcuts"
          action="keys.toggle"
          run={() => overlay.open("keys")}
        />
      </div>
      <div className={styles.menuItems}>
        <button
          type="button"
          className={styles.menuItem}
          onClick={pick(() => settings.open("github"))}
        >
          Account settings
        </button>
        <button
          type="button"
          className={styles.menuItem}
          disabled={busy}
          onClick={pick(() => void session.signOut())}
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

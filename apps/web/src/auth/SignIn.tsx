// The first screen: one "Continue as @login" button per github.com account the
// gh CLI is signed in to, its active account first, and "Sign in with GitHub".
import type { ReactNode } from "react";

import { Mark } from "../Mark.tsx";
import { Button } from "../ui/Button.tsx";
import styles from "./SignIn.module.css";
import { session } from "./session.ts";

interface Props {
  ghLogins: string[];
  ghOutdated: string | undefined;
  reason: string | undefined;
  busy: boolean;
  error: string | null;
}

/** The centred card both sign-in screens share. */
export function SignInFrame({ error, children }: { error: string | null; children: ReactNode }) {
  return (
    <main className={styles.screen}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <Mark size={28} />
          okaybox
        </div>
        {children}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}

function GhAccounts({ logins, busy }: { logins: string[]; busy: boolean }) {
  return logins.map((login, i) => (
    <Button
      key={login}
      variant={i === 0 ? "primary" : "secondary"}
      disabled={busy}
      autoFocus={i === 0}
      onClick={() => void session.continueAs(login)}
    >
      Continue as @{login}
    </Button>
  ));
}

function GhHint({ busy, outdated }: { busy: boolean; outdated: string | undefined }) {
  return (
    <p className={styles.hint}>
      {outdated ? (
        <>
          Use the GitHub CLI? okaybox needs <code>gh</code> 2.81 or later; this machine has{" "}
          {outdated}. Update <code>gh</code>, then{" "}
        </>
      ) : (
        <>
          Use the GitHub CLI? Run <code>gh auth login</code> in a terminal, then{" "}
        </>
      )}
      <button
        type="button"
        className={styles.link}
        disabled={busy}
        onClick={() => void session.checkAgain()}
      >
        check again
      </button>
      .
    </p>
  );
}

export function SignIn({ ghLogins, ghOutdated, reason, busy, error }: Props) {
  const hasGh = ghLogins.length > 0;
  return (
    <SignInFrame error={error}>
      <p className={styles.text}>Every pull request waiting on your review, in one place.</p>
      {reason ? <p className={styles.reason}>{reason}</p> : null}
      <div className={styles.actions}>
        <GhAccounts logins={ghLogins} busy={busy} />
        <Button
          variant={hasGh ? "secondary" : "primary"}
          disabled={busy}
          autoFocus={!hasGh}
          onClick={() => void session.startDeviceFlow()}
        >
          Sign in with GitHub
        </Button>
      </div>
      {hasGh ? null : <GhHint busy={busy} outdated={ghOutdated} />}
    </SignInFrame>
  );
}

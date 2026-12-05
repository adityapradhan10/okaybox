// "Sign in with GitHub", waiting for approval: the code to enter on GitHub.
// Main has already copied it and opened the page; approval arrives as an event.
import { useEffect } from "react";

import { Button } from "../ui/Button.tsx";
import { LinkButton } from "../ui/LinkButton.tsx";
import styles from "./SignIn.module.css";
import { SignInFrame } from "./SignIn.tsx";
import { session } from "./session.ts";

interface Props {
  userCode: string;
  verificationUri: string;
  expiresAt: number;
  error: string | null;
}

const cancel = () => void session.signOut();

export function DeviceCode({ userCode, verificationUri, expiresAt, error }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && cancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const expires = new Date(expiresAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <SignInFrame error={error}>
      <p className={styles.text}>Enter this code on GitHub to sign in.</p>
      <output className={styles.code} aria-label="Sign-in code">
        {userCode}
      </output>
      <p className={styles.hint}>
        It's on your clipboard, and GitHub is open in your browser. Waiting for you to approve
        okaybox there. The code works until {expires}.
      </p>
      <div className={styles.actions}>
        <LinkButton href={verificationUri} autoFocus>
          Open GitHub again
        </LinkButton>
        <Button variant="ghost" shortcut="Escape" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </SignInFrame>
  );
}

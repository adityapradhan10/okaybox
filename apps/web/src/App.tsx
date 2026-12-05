// Signed out: the sign-in screen. Waiting on GitHub: the device code. Signed in:
// the one-screen layout, whose header is the title bar. The other screens get a bare one to drag.
// Tooltips cover every screen.
import type { AuthState } from "@okaybox/contracts";

import { DeviceCode } from "./auth/DeviceCode.tsx";
import { SignIn } from "./auth/SignIn.tsx";
import { useAuthView } from "./auth/session.ts";
import { Shell } from "./shell/Shell.tsx";
import { Tooltips } from "./Tooltips.tsx";

export function App() {
  const { auth, busy, error } = useAuthView();
  // Nothing until main answers, so a signed-in viewer never sees the sign-in screen flash.
  if (!auth) return null;
  return (
    <>
      <Tooltips />
      <Screen auth={auth} busy={busy} error={error} />
    </>
  );
}

function Screen({ auth, busy, error }: { auth: AuthState; busy: boolean; error: string | null }) {
  if (auth.status === "signed-in") return <Shell account={auth} busy={busy} />;
  return (
    <>
      <div className="title-bar" />
      {auth.status === "pending" ? (
        <DeviceCode {...auth} error={error} />
      ) : (
        <SignIn
          ghLogins={auth.ghLogins}
          ghOutdated={auth.ghOutdated}
          reason={auth.reason}
          busy={busy}
          error={error}
        />
      )}
    </>
  );
}

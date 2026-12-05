// Settings → Privacy and data: what okaybox keeps, and "Clear local data",
// which asks once before it deletes anything.
import { Button } from "../ui/Button.tsx";
import { SectionHeader } from "../ui/SectionHeader.tsx";
import styles from "./Settings.module.css";
import { settings, useSettingsView } from "./session.ts";

function Confirm({ busy, error }: { busy: boolean; error: string | null }) {
  return (
    <div className={styles.confirm} role="alertdialog" aria-label="Clear local data?">
      <p className={styles.note}>
        This signs you out and deletes your settings, cache and saved sign-in on this machine. Your
        gh login and everything on GitHub stay as they are.
      </p>
      <div className={styles.actions}>
        <Button variant="danger" disabled={busy} onClick={() => void settings.clear()}>
          {busy ? "Clearing" : "Clear local data"}
        </Button>
        <Button autoFocus disabled={busy} onClick={settings.cancelClear}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p className={styles.note} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function PrivacySection() {
  const { clear } = useSettingsView();
  return (
    <>
      <SectionHeader flush title="What okaybox keeps" />
      <p className={styles.note}>
        okaybox talks only to GitHub and the reviewer CLIs you run. It sends no telemetry. On this
        machine it keeps how you signed in, your settings, your last inbox so it opens at once, and
        a device sign-in's token, encrypted with your system keyring.
      </p>
      <SectionHeader flush title="Local data" />
      {clear ? (
        <Confirm {...clear} />
      ) : (
        <ul className={styles.list}>
          <li className={styles.row}>
            <div className={styles.rowText}>
              <span className={styles.rowTitle}>Clear local data</span>
              <span className={styles.rowDetail}>
                Signs you out and deletes what okaybox keeps on this machine.
              </span>
            </div>
            <Button onClick={settings.askToClear}>Clear local data</Button>
          </li>
        </ul>
      )}
    </>
  );
}

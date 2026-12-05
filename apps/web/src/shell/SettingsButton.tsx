// The cog that opens Settings, at the end of the sidebar's bottom row.
import { settings } from "../settings/session.ts";
import { IconButton } from "../ui/IconButton.tsx";
import styles from "./Shell.module.css";

export function SettingsButton() {
  return (
    <IconButton
      className={styles.iconButton}
      icon="settings"
      label="Settings"
      action="settings.open"
      onClick={() => settings.open()}
    />
  );
}

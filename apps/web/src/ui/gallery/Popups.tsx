// The gallery's menu, popover and dialog. `show` opens one at load, for a screenshot.
import { useState } from "react";

import { Button } from "../Button.tsx";
import { Dialog } from "../Dialog.tsx";
import { Menu, SEPARATOR } from "../Menu.tsx";
import { Popover } from "../Popover.tsx";
import styles from "./Gallery.module.css";

const ignore = () => undefined;

const ITEMS = [
  { label: "Open on GitHub", icon: "external", binding: "o", onSelect: ignore },
  { label: "Copy link", icon: "copy", onSelect: ignore },
  { label: "Settings", icon: "settings", binding: "$mod+,", onSelect: ignore },
  SEPARATOR,
  { label: "Unavailable", icon: "eyeOff", disabled: true, onSelect: ignore },
  { label: "Sign out", icon: "logOut", danger: true, onSelect: ignore },
] as const;

export function Popups({ show }: { show: string | null }) {
  const [dialog, setDialog] = useState(show === "dialog");
  return (
    <div className={styles.line}>
      <Menu
        trigger={<Button iconEnd="chevronDown">Menu</Button>}
        items={ITEMS}
        defaultOpen={show === "menu"}
      />
      <Popover
        trigger={<Button icon="info">Popover</Button>}
        title="Reviewer"
        defaultOpen={show === "popover"}
      >
        Runs read-only, in its own checkout of the PR.
      </Popover>
      <Button onClick={() => setDialog(true)}>Dialog</Button>
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Discard 3 drafts?"
        description="They stay hidden after a re-run. You can restore them from the review."
        footer={
          <>
            <Button onClick={() => setDialog(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => setDialog(false)}>
              Discard
            </Button>
          </>
        }
      />
    </div>
  );
}

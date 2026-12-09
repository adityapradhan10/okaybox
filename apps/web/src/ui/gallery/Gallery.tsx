// Every shared component in every state, for checking the design system and taking screenshots.
// Dev runs only: main.tsx loads it for `?gallery`, and production builds leave it out.
//   ?gallery            dark and light side by side
//   ?gallery=dark       one theme, full width (also =light)
//   &show=menu          a popup open: menu, popover or dialog
// The palette's "Open the UI gallery (dev)" opens it from the app.
import { useState, type ReactNode } from "react";

import { Tooltips } from "../../Tooltips.tsx";
import { Avatar, AvatarStack } from "../Avatar.tsx";
import { Badge } from "../Badge.tsx";
import { Button } from "../Button.tsx";
import { EmptyState } from "../EmptyState.tsx";
import { IconButton } from "../IconButton.tsx";
import { Kbd } from "../Kbd.tsx";
import { Row } from "../Row.tsx";
import { SectionHeader } from "../SectionHeader.tsx";
import { LinkButton } from "../LinkButton.tsx";
import { Segmented } from "../Segmented.tsx";
import { Switch } from "../Switch.tsx";
import { TextArea } from "../TextArea.tsx";
import { Tabs } from "../Tabs.tsx";
import { Tag } from "../Tag.tsx";
import { TextInput } from "../TextInput.tsx";
import styles from "./Gallery.module.css";
import { Popups } from "./Popups.tsx";
import { Swatches, Type } from "./Tokens.tsx";

type Theme = "dark" | "light";

interface Options {
  themes: readonly Theme[];
  show: string | null;
}

/** What the page's address asks for. */
export function galleryOptions(search: string): Options {
  const params = new URLSearchParams(search);
  const theme = params.get("gallery");
  const themes: Theme[] = theme === "dark" || theme === "light" ? [theme] : ["dark", "light"];
  return { themes, show: params.get("show") };
}

const backToApp = () => location.assign(location.pathname);

export function Gallery({ themes, show }: Options) {
  // One theme: the popups, which render at the end of <body>, follow it too.
  if (themes.length === 1) document.documentElement.dataset.theme = themes[0];
  return (
    <div className={styles.page}>
      <Tooltips />
      {themes.map((theme) => (
        <section key={theme} className={styles.theme} data-theme={theme}>
          <div className={styles.top}>
            <h1 className={styles.heading}>okaybox UI · {theme}</h1>
            <Button variant="ghost" size="sm" icon="arrowLeft" onClick={backToApp}>
              Back to the app
            </Button>
          </div>
          <Components show={themes[0] === theme ? show : null} />
        </section>
      ))}
    </div>
  );
}

function Components({ show }: { show: string | null }) {
  return (
    <>
      <Group name="Buttons">
        <Buttons />
      </Group>
      <Group name="Icon buttons, keys, badges, tags">
        <Small />
      </Group>
      <Group name="Inputs">
        <Inputs />
      </Group>
      <Group name="Rows">
        <Rows />
      </Group>
      <Group name="Tabs, avatars">
        <TabsAndAvatars />
      </Group>
      <Group name="Menu, popover, dialog">
        <Popups show={show} />
      </Group>
      <Group name="Empty state">
        <EmptyState icon="inbox" title="Nothing waiting on you" action={<Button>Refresh</Button>}>
          PRs that ask for your review show up here.
        </EmptyState>
      </Group>
      <Group name="Colours">
        <Swatches />
      </Group>
      <Group name="Type">
        <Type />
      </Group>
    </>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className={styles.group}>
      <h2 className={styles.groupName}>{name}</h2>
      <div className={styles.items}>{children}</div>
    </div>
  );
}

const VARIANTS = ["primary", "secondary", "ghost", "danger"] as const;

function Buttons() {
  return (
    <div className={styles.stack}>
      {VARIANTS.map((variant) => (
        <div key={variant} className={styles.line}>
          <Button variant={variant}>{variant}</Button>
          <Button variant={variant} icon="check">
            With icon
          </Button>
          <Button variant={variant} size="sm">
            Small
          </Button>
          <Button variant={variant} loading>
            Loading
          </Button>
          <Button variant={variant} disabled>
            Disabled
          </Button>
          <Button variant={variant} shortcut="Enter">
            Shortcut
          </Button>
          <Button variant={variant} size="sm" shortcut="Escape">
            Small
          </Button>
        </div>
      ))}
    </div>
  );
}

function Small() {
  return (
    <div className={styles.stack}>
      <div className={styles.line}>
        <IconButton icon="refresh" label="Refresh" action="inbox.refresh" />
        <IconButton icon="sidebar" label="Fold the sidebar" />
        <IconButton icon="settings" label="Settings" variant="secondary" />
        <IconButton icon="x" label="Close" size="sm" />
        <Kbd binding="$mod+k" />
        <Kbd binding="g i" />
        <Kbd binding="Escape" />
      </div>
      <div className={styles.line}>
        <Badge>Draft</Badge>
        <Badge tone="success" icon="check">
          Approved
        </Badge>
        <Badge tone="warning">Changes requested</Badge>
        <Badge tone="danger">Failed</Badge>
        <Badge tone="info">3 new</Badge>
      </div>
      <div className={styles.line}>
        <Tag name="okaybox/web" />
        <Tag name="okaybox/desktop" />
        <Tag name="acme/api" />
        <Tag name="acme/docs" />
      </div>
    </div>
  );
}

const THEMES = [
  { value: "system", label: "System", icon: "monitor" },
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
] as const;

function Inputs() {
  const [theme, setTheme] = useState<string>("system");
  const [on, setOn] = useState(true);
  return (
    <div className={styles.stack}>
      <div className={styles.line}>
        <TextInput icon="search" placeholder="Filter PRs" aria-label="Filter PRs" />
        <TextInput placeholder="Disabled" aria-label="Disabled" disabled />
        <Segmented label="Theme" options={THEMES} value={theme} onChange={setTheme} />
        <Switch checked={on} label="On" onChange={setOn} />
        <Switch checked={!on} label="Off" onChange={(next) => setOn(!next)} />
        <LinkButton href="https://github.com" external>
          Open on GitHub
        </LinkButton>
      </div>
      <TextArea size="sm" aria-label="Summary" placeholder="Optional" />
    </div>
  );
}

function Rows() {
  return (
    <div className={styles.list}>
      <SectionHeader
        title="Waiting on you"
        count={3}
        actions={<IconButton icon="more" label="More" size="sm" />}
      />
      <Row leading={<Tag name="okaybox/web" />} trailing="2h">
        Keep discarded drafts hidden after a re-run
      </Row>
      <Row selected leading={<Tag name="acme/api" />} trailing={<Badge tone="info">new</Badge>}>
        Retry webhooks with backoff
      </Row>
      <Row leading={<Tag name="acme/docs" />} trailing="3d">
        Document the release checklist
      </Row>
    </div>
  );
}

const PR_TABS = [
  { value: "overview", label: "Overview" },
  { value: "commits", label: "Commits", count: 5 },
  { value: "checks", label: "Checks", count: 12 },
  { value: "files", label: "Files", count: 50 },
] as const;

const PEOPLE = [
  { login: "ana", avatarUrl: "" },
  { login: "bo", avatarUrl: "" },
];

function TabsAndAvatars() {
  const [tab, setTab] = useState<string>("overview");
  return (
    <div className={styles.stack}>
      <Tabs
        label="Pull request"
        id="gallery-tabs"
        options={PR_TABS}
        value={tab}
        onChange={setTab}
      />
      <div className={styles.line}>
        <Avatar login="ana" src="" size={16} />
        <Avatar login="bo" src="" size={20} />
        <Avatar login="cy" src="" size={24} />
        <AvatarStack people={PEOPLE} />
      </div>
    </div>
  );
}

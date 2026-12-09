// A dropdown of actions under a button: arrows move, Enter picks, letters jump, Esc closes. The menu
// owns those keys while it's open (`data-own-keys`), so they don't also run app actions behind it.
// An item shows its action's key on the right, like the palette does. An item with `items` opens a
// submenu beside it; a `checked` item shows a check, for a menu of choices such as a filter.
import { Menu as Base } from "@base-ui/react/menu";
import type { ReactElement } from "react";

import { Icon, IconSlot, type IconName } from "./Icon.tsx";
import { Kbd } from "./Kbd.tsx";
import styles from "./Menu.module.css";

interface MenuItem {
  label: string;
  icon?: IconName | undefined;
  /** The action's binding, e.g. "$mod+," (see registry.bindingOf). */
  binding?: string | undefined;
  danger?: boolean | undefined;
  disabled?: boolean | undefined;
  /** A choice that is on. */
  checked?: boolean | undefined;
  onSelect(): void;
}

interface Submenu {
  label: string;
  icon?: IconName | undefined;
  /** What is chosen inside, shown muted beside the label. */
  detail?: string | undefined;
  items: readonly Entry[];
}

/** A line between groups of items. */
export const SEPARATOR = "separator";

export type Entry = MenuItem | Submenu | typeof SEPARATOR;

interface Props {
  /** The button that opens it, usually a Button or IconButton. */
  trigger: ReactElement;
  items: readonly Entry[];
  align?: "start" | "center" | "end" | undefined;
  defaultOpen?: boolean | undefined;
}

function Entries({ items }: { items: readonly Entry[] }) {
  return items.map((item, i) => {
    if (item === SEPARATOR) return <Base.Separator key={i} className={styles.separator} />;
    return "items" in item ? <Sub key={i} sub={item} /> : <Item key={i} item={item} />;
  });
}

function Popup({ items, align }: { items: readonly Entry[]; align: Props["align"] }) {
  return (
    <Base.Portal>
      <Base.Positioner className={styles.positioner} sideOffset={4} align={align}>
        <Base.Popup className={styles.popup} data-own-keys="">
          <Entries items={items} />
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  );
}

export function Menu({ trigger, items, align = "start", defaultOpen }: Props) {
  return (
    <Base.Root defaultOpen={defaultOpen}>
      <Base.Trigger render={trigger} />
      <Popup items={items} align={align} />
    </Base.Root>
  );
}

function Sub({ sub }: { sub: Submenu }) {
  return (
    <Base.SubmenuRoot>
      <Base.SubmenuTrigger className={styles.item}>
        <IconSlot name={sub.icon} size={16} />
        <span className={styles.label}>{sub.label}</span>
        {sub.detail ? <span className={styles.detail}>{sub.detail}</span> : null}
        <Icon name="chevronRight" size={14} />
      </Base.SubmenuTrigger>
      <Popup items={sub.items} align="start" />
    </Base.SubmenuRoot>
  );
}

function Item({ item }: { item: MenuItem }) {
  return (
    <Base.Item
      className={styles.item}
      data-danger={item.danger === true}
      data-checked={item.checked === true}
      disabled={item.disabled}
      onClick={item.onSelect}
    >
      <IconSlot name={item.icon} size={16} />
      <span className={styles.label}>{item.label}</span>
      {item.checked ? <Icon name="check" size={14} /> : null}
      <Kbd binding={item.binding} />
    </Base.Item>
  );
}

// The `?` sheet: every key binding in the registry, grouped by scope.
import type { Action } from "./dispatch.ts";
import styles from "./Keyboard.module.css";
import { Kbd } from "../ui/Kbd.tsx";
import { byScope } from "./registry.ts";

function Group({ name, actions }: { name: string; actions: readonly Action[] }) {
  return (
    <section>
      <h3 className={styles.group}>{name}</h3>
      <dl className={styles.bindings}>
        {actions.map((action) => (
          <div key={action.id} className={styles.binding}>
            <dt>{action.title}</dt>
            <dd>
              {(action.keys ?? []).map((binding) => (
                <Kbd key={binding} binding={binding} />
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function KeySheet({ actions }: { actions: readonly Action[] }) {
  const groups = byScope(actions.filter((action) => action.keys?.length));
  return (
    <div className={styles.sheet}>
      <h2 className={styles.heading}>Key bindings</h2>
      {groups.map((group) => (
        <Group key={group.name} name={group.name} actions={group.actions} />
      ))}
    </div>
  );
}

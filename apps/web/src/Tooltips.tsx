// Every tooltip in the app, from an element's `tip()` attributes (ui/tip.ts): the label, the
// action's current key as caps, and a note on a line of its own. It shows when the pointer rests on
// the element, and at once when the viewer tabs to it, so the keyboard sees it too.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { bindingOf } from "./keyboard/registry.ts";
import { place } from "./tooltip.ts";
import { Kbd } from "./ui/Kbd.tsx";

const HOVER_DELAY = 500;
/** Moving straight on to the next control shows its tooltip at once. */
const WARM = 300;
const ID = "tooltip";

interface Shown {
  el: HTMLElement;
  label: string;
  action: string | null;
  note: string | null;
}

const TIP_ATTRS = ["data-tip", "data-tip-action", "data-tip-note"];

const tipped = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null;

/** What the control's tooltip says now, and that the tooltip describes the control. */
function read(el: HTMLElement): Shown {
  if (!el.hasAttribute("aria-describedby")) el.setAttribute("aria-describedby", ID);
  const { tip = "", tipAction, tipNote } = el.dataset;
  return { el, label: tip, action: tipAction ?? null, note: tipNote ?? null };
}

function release(el: HTMLElement) {
  if (el.getAttribute("aria-describedby") === ID) el.removeAttribute("aria-describedby");
}

/** Shows, moves and hides the one tooltip as the pointer and the keyboard move. */
function useTooltip(): Shown | null {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    let current: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let visible = false;
    let hiddenAt = 0;
    let tabbed = false;
    const show = (el: HTMLElement, delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        visible = true;
        setShown(read(el));
      }, delay);
    };
    // A tooltip the page changes while it shows, e.g. "Hide" to "Show" on a click.
    const watch = new MutationObserver(() => {
      if (current && visible) show(current, 0);
    });
    const start = (el: HTMLElement, delay: number) => {
      hide();
      current = el;
      show(el, Date.now() - hiddenAt < WARM ? 0 : delay);
      watch.observe(el, { attributeFilter: TIP_ATTRS });
    };
    const hide = () => {
      clearTimeout(timer);
      watch.disconnect();
      if (current) release(current);
      current = null;
      if (visible) hiddenAt = Date.now();
      visible = false;
      setShown(null);
    };
    // Over a control without a tooltip, nothing shows: not even the tooltip of a control the page
    // took away from under the pointer.
    const onOver = (event: PointerEvent) => {
      const el = tipped(event.target);
      if (el === current) return;
      if (el) start(el, HOVER_DELAY);
      else hide();
    };
    const onOut = (event: PointerEvent) => {
      if (current && !current.contains(event.relatedTarget as Node | null)) hide();
    };
    const onFocus = (event: FocusEvent) => {
      const el = tipped(event.target);
      if (el && tabbed) start(el, 0);
    };
    const onKey = (event: KeyboardEvent) => {
      tabbed = event.key === "Tab";
      hide();
    };
    // A click focuses what it pressed; only tabbing there shows the tooltip at once.
    const onPress = () => {
      tabbed = false;
      hide();
    };
    const listeners: [string, EventListener][] = [
      ["pointerover", onOver as EventListener],
      ["pointerout", onOut as EventListener],
      ["focusin", onFocus as EventListener],
      ["keydown", onKey as EventListener],
      ["pointerdown", onPress],
      ["wheel", hide],
    ];
    for (const [name, listener] of listeners) document.addEventListener(name, listener, true);
    window.addEventListener("blur", hide);
    return () => {
      for (const [name, listener] of listeners) document.removeEventListener(name, listener, true);
      window.removeEventListener("blur", hide);
      hide();
    };
  }, []);
  return shown;
}

export function Tooltips() {
  const shown = useTooltip();
  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = tip.current;
    if (!shown || !box) return;
    // A popover, so it shows over a modal dialog too.
    if (!box.matches(":popover-open")) box.showPopover();
    const at = place(shown.el.getBoundingClientRect(), box.getBoundingClientRect(), {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    box.style.transform = `translate(${at.left}px, ${at.top}px)`;
  }, [shown]);
  if (!shown?.label) return null;
  const { label, action, note } = shown;
  return (
    <div ref={tip} id={ID} role="tooltip" className="tooltip" popover="manual">
      <span className="tooltip-line">
        {label}
        <Kbd binding={action ? bindingOf(action) : undefined} className="tooltip-keys" />
      </span>
      {note ? <span className="tooltip-note">{note}</span> : null}
    </div>
  );
}

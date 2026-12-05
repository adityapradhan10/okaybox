import { describe, expect, it, vi } from "vitest";

import { createDispatcher, isLive, scopesAt, type Action, type KeyEvent } from "./dispatch.ts";

const press = (key: string, extra: Partial<KeyEvent> = {}): KeyEvent => ({
  key,
  code: "",
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  repeat: false,
  isComposing: false,
  target: { tagName: "BODY" },
  preventDefault: vi.fn(),
  ...extra,
});

function setup() {
  const run = { refresh: vi.fn(), inbox: vi.fn(), palette: vi.fn(), close: vi.fn(), diff: vi.fn() };
  let open = false;
  let time = 0;
  const actions: Action[] = [
    { id: "refresh", title: "Refresh", scope: "global", keys: ["R"], run: run.refresh },
    { id: "inbox", title: "Inbox", scope: "global", keys: ["g i"], run: run.inbox },
    { id: "palette", title: "Palette", scope: "global", keys: ["$mod+k"], run: run.palette },
    {
      id: "close",
      title: "Close",
      scope: "global",
      keys: ["Escape"],
      when: () => open,
      run: run.close,
    },
    { id: "next", title: "Next hunk", scope: "diff", keys: ["j"], run: run.diff },
  ];
  const dispatch = createDispatcher(
    () => actions,
    false,
    () => time,
  );
  return {
    run,
    dispatch,
    setOpen: (value: boolean) => (open = value),
    wait: (ms: number) => (time += ms),
  };
}

describe("createDispatcher", () => {
  it("leaves keys inside a menu or popover to it, except ⌘/Ctrl chords", () => {
    const { run, dispatch, setOpen } = setup();
    setOpen(true);
    const item = { tagName: "DIV", dataset: {}, parentElement: { dataset: { ownKeys: "" } } };
    const letter = press("R", { shiftKey: true, target: item });
    dispatch(letter);
    dispatch(press("Escape", { target: item }));
    expect(run.refresh).not.toHaveBeenCalled();
    expect(run.close).not.toHaveBeenCalled();
    expect(letter.preventDefault).not.toHaveBeenCalled();
    dispatch(press("k", { ctrlKey: true, target: item }));
    expect(run.palette).toHaveBeenCalledOnce();
  });

  it("runs the bound action and claims the key", () => {
    const { run, dispatch } = setup();
    const event = press("R", { shiftKey: true });
    dispatch(event);
    expect(run.refresh).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("claims a held bound key without running it again", () => {
    const { run, dispatch } = setup();
    const held = press("k", { ctrlKey: true, repeat: true });
    dispatch(held);
    expect(run.palette).not.toHaveBeenCalled();
    expect(held.preventDefault).toHaveBeenCalled();
    const unbound = press("x", { repeat: true });
    dispatch(unbound);
    expect(unbound.preventDefault).not.toHaveBeenCalled();
  });

  it("leaves unbound keys alone", () => {
    const { dispatch } = setup();
    const event = press("x");
    dispatch(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("runs a two-key sequence", () => {
    const { run, dispatch } = setup();
    const first = press("g");
    dispatch(first);
    expect(first.preventDefault).toHaveBeenCalled();
    expect(run.inbox).not.toHaveBeenCalled();
    dispatch(press("i"));
    expect(run.inbox).toHaveBeenCalledOnce();
  });

  it("drops a sequence the second key took too long for", () => {
    const { run, dispatch, wait } = setup();
    dispatch(press("g"));
    wait(1500);
    dispatch(press("i"));
    expect(run.inbox).not.toHaveBeenCalled();
  });

  it.each([
    ["repeats", { repeat: true }],
    ["IME composition", { isComposing: true }],
    ["typing in an input", { target: { tagName: "INPUT" } }],
    ["typing in a textarea", { target: { tagName: "TEXTAREA" } }],
    ["typing in a contenteditable", { target: { isContentEditable: true } }],
    ["typing in a textbox role", { target: { getAttribute: () => "textbox" } }],
  ])("ignores bare keys during %s", (_, extra) => {
    const { run, dispatch } = setup();
    dispatch(press("R", { shiftKey: true, ...extra }));
    expect(run.refresh).not.toHaveBeenCalled();
  });

  it("still takes ⌘/Ctrl chords and Esc in a text field", () => {
    const { run, dispatch, setOpen } = setup();
    const input = { tagName: "INPUT" };
    dispatch(press("k", { ctrlKey: true, target: input }));
    expect(run.palette).toHaveBeenCalledOnce();
    setOpen(true);
    dispatch(press("Escape", { target: input }));
    expect(run.close).toHaveBeenCalledOnce();
  });

  it("skips actions whose `when` is false", () => {
    const { run, dispatch } = setup();
    const event = press("Escape");
    dispatch(event);
    expect(run.close).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("runs scoped actions only inside their scope", () => {
    const { run, dispatch } = setup();
    dispatch(press("j"));
    expect(run.diff).not.toHaveBeenCalled();
    const diff = { dataset: { scope: "diff" } };
    dispatch(press("j", { target: { tagName: "DIV", dataset: {}, parentElement: diff } }));
    expect(run.diff).toHaveBeenCalledOnce();
  });

  it("ignores a lone modifier without dropping the pending sequence", () => {
    const { run, dispatch } = setup();
    dispatch(press("g"));
    dispatch(press("Shift", { shiftKey: true }));
    dispatch(press("i"));
    expect(run.inbox).toHaveBeenCalledOnce();
  });
});

describe("scopesAt", () => {
  it("is global with no target", () => {
    expect(scopesAt(null)).toEqual(["global"]);
  });

  it("collects data-scope up the ancestors", () => {
    const pr = { dataset: { scope: "pr" } };
    const diff = { dataset: { scope: "diff" }, parentElement: pr };
    expect(scopesAt({ dataset: {}, parentElement: diff })).toEqual(["global", "diff", "pr"]);
  });
});

describe("isLive", () => {
  const action: Action = { id: "a", title: "A", scope: "pr", run: () => {} };

  it("needs the action's scope", () => {
    expect(isLive(action, ["global"])).toBe(false);
    expect(isLive(action, ["global", "pr"])).toBe(true);
  });

  it("asks `when`", () => {
    expect(isLive({ ...action, when: () => false }, ["global", "pr"])).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { findHookSkip } from "./hook-skips.ts";

describe("findHookSkip", () => {
  it.each([
    ["git commit --no-verify -m x", "--no-verify"],
    ['git commit "--no-verify" -m "Update files"', "--no-verify"],
    ["git commit '--no-verify' -m x", "--no-verify"],
    ["git commit -nm x", "--no-verify"],
    ["git commit -an -m x", "--no-verify"],
    ["git push --no-verify", "--no-verify"],
    ["git commit -m x --no-verif", "--no-verify"],
    ["git push --no-veri", "--no-verify"],
    ["lefthook uninstall", "lefthook uninstall"],
    ["pnpm exec lefthook uninstall", "lefthook uninstall"],
    ["lefthook -v uninstall", "lefthook uninstall"],
    ["git status && git commit --no-verify -m x", "--no-verify"],
    ["LEFTHOOK=0 git commit -m x", "LEFTHOOK"],
    ["env LEFTHOOK=false git commit -m x", "LEFTHOOK"],
    ["export LEFTHOOK=0; git commit -m x", "LEFTHOOK"],
    ["LEFTHOOK_EXCLUDE=check git commit -m x", "LEFTHOOK"],
    ["git -c core.hooksPath=/dev/null commit -m x", "core.hooksPath"],
    ["git --config-env=core.hooksPath=HOOKS commit -m x", "core.hooksPath"],
    ["git --config-env CORE.HOOKSPATH=HOOKS commit -m x", "core.hooksPath"],
    [
      "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/x git commit -m x",
      "core.hooksPath",
    ],
    ["git config core.hooksPath /tmp/none", "core.hooksPath"],
    ['bash -c "git commit --no-verify -m x"', "--no-verify"],
    ['eval "git commit --no-verify -m x"', "--no-verify"],
    ["echo $(git commit --no-verify -m x)", "--no-verify"],
    ["bash <<'EOF'\ngit commit --no-verify -m x\nEOF", "--no-verify"],
    ["command -- git commit --no-verify -m x", "--no-verify"],
    ["if git commit --no-verify -m x; then :; fi", "--no-verify"],
    ["! git commit -n -m x", "--no-verify"],
    ["sudo -u me git commit --no-verify -m x", "--no-verify"],
    ["git config --global core.hooksPath /tmp/none", "core.hooksPath"],
    ["git config set core.hooksPath /tmp/none", "core.hooksPath"],
    ["git config -- core.hooksPath -disabled-hooks", "core.hooksPath"],
  ])("blocks %s", (command, reason) => {
    expect(findHookSkip(command)).toBe(reason);
  });

  it.each([
    'git commit -m "Add x"',
    'git commit -m "Explain --no-verify in the docs"',
    "git commit -m '-n is the short flag'",
    'git commit -am "Update"',
    "git log -n 5",
    "git commit --no-verbose -m x",
    "git --config-env=user.name=X commit -m x",
    "lefthook install",
    "git push --force-with-lease origin agent/x",
    "git config --get core.hooksPath",
    "git config core.hooksPath",
    "git config --unset core.hooksPath",
    "cat > notes.md <<'EOF'\ngit commit --no-verify is blocked here\nEOF",
    "python3 - <<'EOF'\nprint(\"--no-verify\")\nEOF",
  ])("allows %s", (command) => {
    expect(findHookSkip(command)).toBeNull();
  });
});

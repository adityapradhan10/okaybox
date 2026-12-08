import { describe, expect, it } from "vitest";

import { serverNames, repoSkills, withoutServers, withoutSkills } from "./servers.ts";

describe("serverNames", () => {
  it("reads only the names, and nothing from an answer without a server table", () => {
    const servers = { docs: { command: "x", env: { KEY: "secret" } }, "a.b/c": { url: "y" } };
    expect(serverNames({ result: { config: { mcp_servers: servers } } })).toEqual([
      "docs",
      "a.b/c",
    ]);
    expect(serverNames({ result: { config: { mcp_servers: {} } } })).toEqual([]);
    expect(serverNames({ result: { config: {} } })).toBeNull();
    expect(serverNames({ result: { config: { mcp_servers: ["docs"] } } })).toBeNull();
    expect(serverNames({ error: { message: "unknown method" } })).toBeNull();
  });
});

describe("withoutServers", () => {
  it("turns off plugins, apps, skill installs and each server, quoting its name", () => {
    const off = ["plugins", "apps", "skill_mcp_dependency_install"].flatMap((f) => [
      "--disable",
      f,
    ]);
    expect(withoutServers([])).toEqual(off);
    expect(withoutServers(["docs", 'a."b'])).toEqual([
      ...off,
      "-c",
      String.raw`mcp_servers={"docs"={enabled=false},"a.\"b"={enabled=false}}`,
    ]);
  });
});

/** A `skills/list` answer for the checkout. */
const listed = (...skills: unknown[]) => ({ result: { data: [{ cwd: "/c", skills }] } });

describe("repoSkills", () => {
  it("finds only the repo's own skills, each path once", () => {
    const repo = { path: "/c/.agents/skills/review/SKILL.md", scope: "repo", enabled: true };
    const mine = { path: "/h/skills/mine/SKILL.md", scope: "user", enabled: true };
    expect(repoSkills(listed(repo, mine, repo))).toEqual([repo.path]);
    expect(repoSkills(listed(mine))).toEqual([]);
  });

  it("reads nothing from an answer it can't trust", () => {
    expect(repoSkills({ error: { message: "unknown method" } })).toBeNull();
    expect(repoSkills({ result: null })).toBeNull();
    expect(repoSkills({ result: { data: {} } })).toBeNull();
    expect(repoSkills({ result: { data: [null, { skills: null }] } })).toEqual([]);
    expect(repoSkills(listed({ scope: "repo", enabled: true }))).toBeNull();
    expect(repoSkills(listed(null))).toBeNull();
  });
});

describe("withoutSkills", () => {
  it("turns off each skill by its quoted path, and adds nothing without one", () => {
    expect(withoutSkills([])).toEqual([]);
    expect(withoutSkills(["/c/a/SKILL.md", '/c/"b"/SKILL.md'])).toEqual([
      "-c",
      String.raw`skills.config=[{path="/c/a/SKILL.md",enabled=false},{path="/c/\"b\"/SKILL.md",enabled=false}]`,
    ]);
  });
});

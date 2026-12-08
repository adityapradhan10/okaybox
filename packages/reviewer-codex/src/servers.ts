// Keeps the viewer's own MCP servers and the PR's own skills out of a review. MCP servers run
// outside Codex's sandbox, so a PR that talks the model into a tool call could act through them.
// The PR's skills are its instructions: a `$name` in the PR's text loads one even when skills aren't
// listed. Codex merges `-c` settings into the viewer's config instead of replacing them, so each
// server and skill is turned off by name or path. See docs/internals/03_reviewers.md#codex.
import {
  crashed,
  interrupted,
  jsonLine,
  runCli,
  type Cli,
  type CliExit,
  type FailedRun,
} from "@okaybox/reviewer-core";

export function disable(...features: string[]): string[] {
  return features.flatMap((feature) => ["--disable", feature]);
}

/** Plugins and ChatGPT apps bring servers of their own, and a skill can install one. */
const NO_EXTRA_SERVERS = disable("plugins", "apps", "skill_mcp_dependency_install");

const LIST_TIMEOUT_MS = 15_000;
const READ_ID = 2;
const SKILLS_ID = 3;

const requests = (checkout: string) =>
  [
    {
      id: 1,
      method: "initialize",
      params: { clientInfo: { name: "okaybox", title: "okaybox", version: "0" } },
    },
    { method: "initialized" },
    { id: READ_ID, method: "config/read", params: { includeLayers: false, cwd: checkout } },
    { id: SKILLS_ID, method: "skills/list", params: { cwds: [checkout] } },
  ]
    .map((request) => `${JSON.stringify(request)}\n`)
    .join("");

/** The server names in Codex's answer. Only the names: the rest can hold the viewer's secrets. */
export function serverNames(answer: Record<string, unknown>): string[] | null {
  const result = answer.result as { config?: { mcp_servers?: unknown } } | undefined;
  const servers = result?.config?.mcp_servers;
  if (typeof servers !== "object" || servers === null || Array.isArray(servers)) return null;
  return Object.keys(servers);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The paths of the checkout's own skills (`scope: "repo"`) in Codex's answer, each once. */
export function repoSkills(answer: Record<string, unknown>): string[] | null {
  const data = isObject(answer.result) ? answer.result.data : undefined;
  if (!Array.isArray(data)) return null;
  const skills: unknown[] = data.flatMap((entry: unknown) =>
    isObject(entry) && Array.isArray(entry.skills) ? (entry.skills as unknown[]) : [],
  );
  const repo = skills.filter((skill) => !isObject(skill) || skill.scope === "repo");
  const paths = repo.map((skill) => (isObject(skill) ? skill.path : undefined));
  if (!paths.every((path) => typeof path === "string")) return null;
  return [...new Set(paths)];
}

/** A JSON string is a valid TOML string, so it's safe for any server name or path. */
const quote = (value: string) => JSON.stringify(value);

/** Flags for a run without MCP servers. */
export function withoutServers(names: string[]): string[] {
  const off = names.map((name) => `${quote(name)}={enabled=false}`);
  return [...NO_EXTRA_SERVERS, ...(off.length > 0 ? ["-c", `mcp_servers={${off.join(",")}}`] : [])];
}

/** Flags for a run without the given skills. */
export function withoutSkills(paths: string[]): string[] {
  const off = paths.map((path) => `{path=${quote(path)},enabled=false}`);
  return off.length > 0 ? ["-c", `skills.config=[${off.join(",")}]`] : [];
}

/** Why the config couldn't be read. The review doesn't start then. */
function listFailure(exit: CliExit): FailedRun {
  const early = exit.stopped === "timed_out" ? undefined : interrupted(exit, "Codex", 0);
  return (
    early ??
    crashed(exit, "Codex", "couldn't list its MCP servers and skills, so the review didn't start.")
  );
}

export type ConfigFlags = { ok: true; flags: string[] } | FailedRun;

/**
 * Asks Codex for its effective config and skills through `codex app-server`, which starts and
 * contacts no MCP server. `codex mcp list` sends requests to the viewer's HTTP servers.
 */
export async function configFlags(
  cli: Cli,
  checkout: string,
  signal: AbortSignal,
): Promise<ConfigFlags> {
  let names: string[] | null = null;
  let skills: string[] | null = null;
  const answered = new Set<unknown>();
  const exit = await runCli({
    file: cli.file,
    args: ["app-server", ...NO_EXTRA_SERVERS],
    env: cli.env,
    cwd: checkout,
    input: requests(checkout),
    signal,
    timeoutMs: LIST_TIMEOUT_MS,
    // It quits when stdin closes, even with a request unanswered.
    endInputOn: (line) => {
      const event = jsonLine(line);
      if (event?.id === READ_ID) names = serverNames(event);
      else if (event?.id === SKILLS_ID) skills = repoSkills(event);
      else return false;
      answered.add(event.id);
      return answered.size === 2;
    },
  });
  if (names === null || skills === null || exit.stopped === "stopped") return listFailure(exit);
  return { ok: true, flags: [...withoutServers(names), ...withoutSkills(skills)] };
}

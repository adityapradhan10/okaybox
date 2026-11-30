// Finds Bash commands that would skip the git hooks in lefthook.yml. Used by the Claude Code
// PreToolUse hook (.claude/hooks/block-hook-skips.ts). It reads the command the way Bash does:
// quotes are removed from words rather than dropped, so `git commit "--no-verify"` is caught,
// while a commit message that merely mentions the flag is not.

const SHELLS = new Set(["bash", "sh", "zsh", "dash"]);
// Commit options whose value is the next word (or the rest of a short-option bundle).
const COMMIT_VALUE_SHORT = new Set(["m", "F", "C", "c", "t"]);
const COMMIT_VALUE_LONG = new Set([
  "--message",
  "--file",
  "--author",
  "--date",
  "--template",
  "--reuse-message",
  "--reedit-message",
  "--fixup",
  "--squash",
  "--cleanup",
  "--trailer",
]);
// Global git options whose value is the next word.
const GIT_VALUE_OPTIONS = new Set([
  "-c",
  "--config-env",
  "-C",
  "--git-dir",
  "--work-tree",
  "--namespace",
]);

/** Reads one quoted section starting at `i` (on the quote); returns its text and the next index. */
function readQuoted(text: string, i: number): { value: string; next: number } {
  const quote = text[i];
  let value = "";
  let j = i + 1;
  while (j < text.length && text[j] !== quote) {
    if (quote === '"' && text[j] === "\\" && j + 1 < text.length) j++;
    value += text[j];
    j++;
  }
  return { value, next: j + 1 };
}

function baseName(path: string): string {
  return path.split("/").at(-1) ?? "";
}

/** Where `shellCommands` is in the text, and what it has read so far. */
type Lexer = {
  text: string;
  i: number;
  word: string | null;
  commands: string[][];
  heredocs: { delimiter: string; owner: string }[];
};

function currentCommand(lx: Lexer): string[] {
  return lx.commands.at(-1) ?? [];
}

function endWord(lx: Lexer): void {
  if (lx.word !== null) currentCommand(lx).push(lx.word);
  lx.word = null;
}

function endCommand(lx: Lexer): void {
  endWord(lx);
  if (currentCommand(lx).length > 0) lx.commands.push([]);
}

/** How many characters of command separator start at `i`: `;`, `&`, `|`, `(`, `)`, `` ` ``, `$(`. */
function separatorLength(text: string, i: number): number {
  const c = text[i] ?? "";
  if (c !== "" && ";&|()`".includes(c)) return 1;
  return c === "$" && text[i + 1] === "(" ? 2 : 0;
}

/** Reads `<<DELIM` or `<<-'DELIM'` and remembers it; the body starts after this line. */
function readHeredocStart(lx: Lexer): void {
  endWord(lx);
  lx.i += lx.text[lx.i + 2] === "-" ? 3 : 2;
  while (lx.text[lx.i] === " ") lx.i++;
  let delimiter = "";
  while (lx.i < lx.text.length && !/[\s;&|()]/.test(lx.text[lx.i] ?? "")) {
    const c = lx.text[lx.i] ?? "";
    if (c !== "'" && c !== '"') delimiter += c;
    lx.i++;
  }
  lx.heredocs.push({ delimiter, owner: currentCommand(lx)[0] ?? "" });
}

/** Reads the line at `lx.i` and moves past it. */
function readLine(lx: Lexer): string {
  const newline = lx.text.indexOf("\n", lx.i);
  const end = newline === -1 ? lx.text.length : newline;
  const line = lx.text.slice(lx.i, end);
  lx.i = end + 1;
  return line;
}

/** Reads the bodies of heredocs opened on the line just ended; a shell's body becomes commands. */
function readHeredocBodies(lx: Lexer): void {
  for (const { delimiter, owner } of lx.heredocs.splice(0)) {
    const lines: string[] = [];
    while (lx.i < lx.text.length) {
      const line = readLine(lx);
      if (line.trim() === delimiter) break;
      lines.push(line);
    }
    if (SHELLS.has(baseName(owner))) lx.commands.push(...shellCommands(lines.join("\n")));
  }
}

/** Reads one piece of a word at `lx.i`: a quoted section, an escaped character or a plain one. */
function readWordPart(lx: Lexer): void {
  const { text, i } = lx;
  const c = text[i] ?? "";
  let part = { value: c, next: i + 1 };
  if (c === "'" || c === '"') part = readQuoted(text, i);
  else if (c === "\\" && i + 1 < text.length) part = { value: text[i + 1] ?? "", next: i + 2 };
  lx.word = (lx.word ?? "") + part.value;
  lx.i = part.next;
}

/** Reads one token at `lx.i`: part of a word, whitespace, a separator or the start of a heredoc. */
function step(lx: Lexer): void {
  const { text, i } = lx;
  const c = text[i] ?? "";
  const separator = separatorLength(text, i);
  if (text.startsWith("<<", i) && text[i + 2] !== "<") {
    readHeredocStart(lx);
  } else if (c === "\n") {
    endCommand(lx);
    lx.i++;
    readHeredocBodies(lx);
  } else if (separator > 0) {
    endCommand(lx);
    lx.i += separator;
  } else if (/\s/.test(c)) {
    endWord(lx);
    lx.i++;
  } else {
    readWordPart(lx);
  }
}

/**
 * Splits Bash source into simple commands, each a list of words with quotes removed. Separators
 * (`;`, `&`, `|`, newlines, parentheses, backticks, `$(`) start a new command. A heredoc's body is
 * data, except when it feeds a shell, in which case it is parsed as more commands.
 */
function shellCommands(text: string): string[][] {
  const lx: Lexer = { text, i: 0, word: null, commands: [[]], heredocs: [] };
  while (lx.i < text.length) step(lx);
  endCommand(lx);
  return lx.commands.filter((command) => command.length > 0);
}

/** Whether an environment assignment turns lefthook off. */
function disablesLefthook(assignment: string): boolean {
  const [name, value = ""] = assignment.split("=");
  if (name === "LEFTHOOK") return value === "0" || value === "false";
  return name === "LEFTHOOK_EXCLUDE";
}

/** Whether an environment assignment such as `GIT_CONFIG_KEY_0=core.hooksPath` sets the key. */
function setsHooksPathKey(assignment: string): boolean {
  const [name = "", value = ""] = assignment.split("=");
  return /^GIT_CONFIG_KEY_\d+$/.test(name) && /^core\.hookspath$/i.test(value);
}

/**
 * Whether `arg` is `--no-verify`. Git accepts any unique prefix of a long option, so `--no-verif`
 * counts too. Git rejects `--no-ve` and `--no-ver` as ambiguous with `--no-verbose`, so its
 * shortest form is `--no-veri`. The check starts at `--no-ve` on purpose: a little stricter than
 * git, and harmless.
 */
function isNoVerify(arg: string): boolean {
  return arg.length >= "--no-ve".length && "--no-verify".startsWith(arg);
}

/**
 * Whether a short-option bundle such as `-an` or `-nm` holds `-n`. Returns the answer and whether
 * the bundle ends in an option that takes the next word as its value.
 */
function shortBundle(arg: string): { skips: boolean; takesNext: boolean } {
  for (let j = 1; j < arg.length; j++) {
    const flag = arg[j] ?? "";
    if (flag === "n") return { skips: true, takesNext: false };
    if (COMMIT_VALUE_SHORT.has(flag)) return { skips: false, takesNext: j === arg.length - 1 };
  }
  return { skips: false, takesNext: false };
}

/** What one `git commit` argument means for the check: end of options, a skip, an option that
 * takes the next word as its value, or nothing of note. */
function readCommitArg(arg: string): "end" | "skips" | "takesNext" | "plain" {
  if (arg === "--") return "end";
  if (isNoVerify(arg)) return "skips";
  if (COMMIT_VALUE_LONG.has(arg)) return "takesNext";
  if (!arg.startsWith("-") || arg.startsWith("--") || arg.length < 2) return "plain";
  const { skips, takesNext } = shortBundle(arg);
  return skips ? "skips" : takesNext ? "takesNext" : "plain";
}

/** Whether `git commit` arguments skip hooks: `--no-verify`, or `-n` alone or in a bundle. */
function commitSkipsHooks(args: string[]): boolean {
  for (let i = 0; i < args.length; i++) {
    const kind = readCommitArg(args[i] ?? "");
    if (kind === "end") return false;
    if (kind === "skips") return true;
    if (kind === "takesNext") i++;
  }
  return false;
}

/**
 * Whether `git config` arguments set `core.hooksPath`. Any word after the key counts as a value,
 * even one starting with `-` (legal after `--`). Reading or unsetting the key leaves nothing after it.
 */
function setsHooksPath(args: string[]): boolean {
  const key = args.findIndex((arg) => /^core\.hookspath$/i.test(arg));
  return key !== -1 && key < args.length - 1;
}

/** The `-c` or `--config-env` setting a global git option carries, or "". */
function globalConfig(arg: string, next: string): string {
  if (arg.startsWith("--config-env=")) return arg.slice("--config-env=".length);
  return arg === "-c" || arg === "--config-env" ? next : "";
}

/**
 * Reads the global options before the git subcommand. `-c core.hooksPath=…` or
 * `--config-env[=]core.hooksPath=…` points hooks elsewhere, which is the reason returned.
 */
function readGlobalOptions(args: string[]): { reason: string | null; rest: string[] } {
  let i = 0;
  while (i < args.length && (args[i] ?? "").startsWith("-")) {
    const arg = args[i] ?? "";
    if (/^core\.hookspath=/i.test(globalConfig(arg, args[i + 1] ?? ""))) {
      return { reason: "core.hooksPath", rest: [] };
    }
    i += GIT_VALUE_OPTIONS.has(arg) ? 2 : 1;
  }
  return { reason: null, rest: args.slice(i) };
}

/** Why a `git` invocation skips hooks, or null. `args` are the words after `git`. */
function gitSkipReason(args: string[]): string | null {
  const { reason, rest: words } = readGlobalOptions(args);
  if (reason) return reason;
  const [subcommand = "", ...rest] = words;
  if (subcommand === "config" && setsHooksPath(rest)) return "core.hooksPath";
  if (subcommand === "commit") return commitSkipsHooks(rest) ? "--no-verify" : null;
  return rest.some(isNoVerify) ? "--no-verify" : null;
}

/** Why the program `name` run with `args` skips hooks, or null. */
function programSkipReason(name: string, args: string[]): string | null {
  if (name === "git") return gitSkipReason(args);
  if (name === "lefthook" && args.includes("uninstall")) return "lefthook uninstall";
  if (name === "eval") return findHookSkip(args.join(" "));
  if (SHELLS.has(name) && args.includes("-c")) {
    return findHookSkip(args[args.indexOf("-c") + 1] ?? "");
  }
  return null;
}

/**
 * Why one simple command skips git hooks, or null. Every `git` word is checked wherever it
 * appears, so prefixes such as `if`, `!`, `command --` or `sudo -u x` can't hide it. The price is
 * an occasional false positive, such as an unquoted `echo git commit --no-verify`.
 */
function commandSkipReason(words: string[]): string | null {
  const firstGit = words.findIndex((word) => baseName(word) === "git");
  const beforeGit = firstGit === -1 ? words : words.slice(0, firstGit);
  // Environment assignments, alone or after `env` or `export`, that turn lefthook off or point
  // hooks elsewhere.
  if (beforeGit.some(disablesLefthook)) return "LEFTHOOK";
  if (beforeGit.some(setsHooksPathKey)) return "core.hooksPath";

  for (let i = 0; i < words.length; i++) {
    const reason = programSkipReason(baseName(words[i] ?? ""), words.slice(i + 1));
    if (reason) return reason;
  }
  return null;
}

/** Why a Bash command would skip the git hooks, or null when it doesn't. */
export function findHookSkip(command: string): string | null {
  for (const words of shellCommands(command)) {
    const reason = commandSkipReason(words);
    if (reason) return reason;
  }
  return null;
}

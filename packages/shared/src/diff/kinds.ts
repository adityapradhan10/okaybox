// What kind of file a changed path is, from the path alone, and a PR's changed lines added up by
// kind: the header's line breakdown. Mocks and fixtures count as tests.

export type FileKind = "code" | "tests" | "docs" | "config" | "generated";

/** The breakdown's rows, in the order they show. */
const FILE_KINDS: readonly FileKind[] = ["code", "tests", "docs", "config", "generated"];

/** Lockfiles whose names don't end in `.lock`, which every other one does. */
const LOCKFILES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "bun.lockb",
  "go.sum",
  "package.resolved",
]);

/** Lockfiles, snapshots and generated or minified code. */
const GENERATED: readonly RegExp[] = [
  /(^|\/)__snapshots__\//,
  /\.snap$/,
  /(^|\/)(generated|__generated__)\//,
  /\.(generated|gen)\.[^/]+$/,
  /\.pb\.go$/,
  /_pb2(_grpc)?\.pyi?$/,
  /\.min\.(js|css)$/,
  /\.lock$/,
];

/** Tests, and the mocks and fixtures they read. */
const TESTS: readonly RegExp[] = [
  /\.(test|spec)\.[^/]+$/,
  /\.test-support\.[^/]+$/,
  /_test\.[^/]+$/,
  /(^|\/)test_[^/]+\.py$/,
  /(^|\/)(__tests__|__mocks__|tests?|spec|e2e|fixtures?|__fixtures__|mocks?)\//,
];

const DOCS: readonly RegExp[] = [
  /\.(md|mdx|markdown|rst|adoc)$/,
  /(^|\/)docs?\//,
  /(^|\/)(license|licence|copying|notice)[^/]*$/,
];

/** Settings, manifests, CI and tooling. */
const CONFIG: readonly RegExp[] = [
  /\.(json|jsonc|json5|ya?ml|toml|ini|cfg|conf|properties|xml|plist)$/,
  /(^|\/)(requirements[^/]*\.txt|cmakelists\.txt)$/,
  /(^|\/)\.[^/]+$/,
  /(^|\/)\.(github|gitlab|circleci|husky|vscode|devcontainer|cargo)\//,
  /\.config\.[^/]+$/,
  /(^|\/)(dockerfile|containerfile|makefile|justfile|procfile|vagrantfile|gemfile|brewfile)$/,
  /\.(dockerfile|mk|nix|cmake|gradle|bazel|bzl)$/,
];

const matches = (patterns: readonly RegExp[], path: string) =>
  patterns.some((pattern) => pattern.test(path));

/** The kind of file at `path`, a path inside the repository. */
export function kindOf(path: string): FileKind {
  const lower = path.toLowerCase();
  const name = lower.slice(lower.lastIndexOf("/") + 1);
  if (LOCKFILES.has(name) || matches(GENERATED, lower)) return "generated";
  if (matches(TESTS, lower)) return "tests";
  if (matches(DOCS, lower)) return "docs";
  if (matches(CONFIG, lower)) return "config";
  return "code";
}

export interface LineCount {
  additions: number;
  deletions: number;
}

export interface LineBreakdown {
  /** Each kind with a changed line, in `FILE_KINDS` order. */
  rows: Array<LineCount & { kind: FileKind; files: number }>;
  total: LineCount;
}

/** The changed lines of `files`, added up by kind. */
export function lineBreakdown(files: ReadonlyArray<LineCount & { path: string }>): LineBreakdown {
  const sums = new Map<FileKind, LineCount & { files: number }>();
  const total = { additions: 0, deletions: 0 };
  for (const { path, additions, deletions } of files) {
    const kind = kindOf(path);
    const sum = sums.get(kind) ?? { additions: 0, deletions: 0, files: 0 };
    sums.set(kind, {
      additions: sum.additions + additions,
      deletions: sum.deletions + deletions,
      files: sum.files + 1,
    });
    total.additions += additions;
    total.deletions += deletions;
  }
  const rows = FILE_KINDS.flatMap((kind) => {
    const sum = sums.get(kind);
    return sum && sum.additions + sum.deletions > 0 ? [{ kind, ...sum }] : [];
  });
  return { rows, total };
}

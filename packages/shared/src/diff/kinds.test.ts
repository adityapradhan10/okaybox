import { describe, expect, it } from "vitest";

import { kindOf, lineBreakdown } from "./kinds.ts";

describe("kindOf", () => {
  it.each([
    ["src/auth/session.ts", "code"],
    ["apps/web/src/pr/Header.tsx", "code"],
    ["lib/arc.py", "code"],
    ["src/auth/session.test.ts", "tests"],
    ["src/auth/session.spec.tsx", "tests"],
    ["src/__tests__/session.ts", "tests"],
    ["test/helpers.js", "tests"],
    ["pkg/tests/conftest.py", "tests"],
    ["pkg/server_test.go", "tests"],
    ["tests/test_api.py", "tests"],
    ["src/__mocks__/fs.ts", "tests"],
    ["src/fixtures/inbox.json", "tests"],
    ["apps/desktop/src/reviews/fixtures.test-support.ts", "tests"],
    ["README.md", "docs"],
    ["docs/internals/04_github.md", "docs"],
    ["docs/diagram.png", "docs"],
    ["LICENSE", "docs"],
    ["package.json", "config"],
    ["tsconfig.base.json", "config"],
    [".github/workflows/ci.yml", "config"],
    [".gitignore", "config"],
    [".oxlintrc.json", "config"],
    ["vite.config.ts", "config"],
    ["Dockerfile", "config"],
    ["requirements-dev.txt", "config"],
    ["pnpm-lock.yaml", "generated"],
    ["Cargo.lock", "generated"],
    ["go.sum", "generated"],
    ["src/__snapshots__/view.test.ts.snap", "generated"],
    ["api/user.pb.go", "generated"],
    ["src/schema.generated.ts", "generated"],
    ["public/vendor.min.js", "generated"],
  ])("%s is %s", (path, kind) => {
    expect(kindOf(path)).toBe(kind);
  });
});

describe("lineBreakdown", () => {
  it("adds up each kind in a fixed order and leaves out kinds without a changed line", () => {
    const breakdown = lineBreakdown([
      { path: "pnpm-lock.yaml", additions: 300, deletions: 120 },
      { path: "src/a.ts", additions: 10, deletions: 2 },
      { path: "src/a.test.ts", additions: 5, deletions: 0 },
      { path: "src/b.ts", additions: 1, deletions: 1 },
      { path: "README.md", additions: 0, deletions: 0 },
    ]);
    expect(breakdown.rows).toEqual([
      { kind: "code", additions: 11, deletions: 3, files: 2 },
      { kind: "tests", additions: 5, deletions: 0, files: 1 },
      { kind: "generated", additions: 300, deletions: 120, files: 1 },
    ]);
    expect(breakdown.total).toEqual({ additions: 316, deletions: 123 });
  });

  it("has no rows without files", () => {
    expect(lineBreakdown([])).toEqual({ rows: [], total: { additions: 0, deletions: 0 } });
  });
});

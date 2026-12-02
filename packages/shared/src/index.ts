/**
 * Pure, platform-free logic used by both the main process and the renderer.
 * No Node, Electron or DOM APIs here, so everything can be unit tested and
 * benchmarked in plain Node.
 *
 * Modules (week in docs/product/01_prd.md):
 * - keyboard: chords, key sequences and palette scoring (week 4)
 * - diff:     a patch as hunks of numbered lines (week 5); word-level highlights (week 4, planned)
 * - findings: matching findings across reviewers and runs, discard fingerprints, moving drafts to
 *             a new diff, and draft order (weeks 5–7)
 * - images:   which GitHub images main fetches for the renderer, and their proxied address
 */
export * from "./findings/index.ts";
export * from "./keyboard/index.ts";
export * from "./diff/index.ts";
export * from "./images.ts";

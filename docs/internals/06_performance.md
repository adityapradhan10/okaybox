# Performance

[Principle 1](../product/02_principles.md#1-speed-you-can-feel): opening a PR or switching files
feels instant. We publish the numbers in the README.

## Budgets

| Metric                           | Budget                           | Measured from → to                                                                                                                  |
| -------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Cold start                       | < 500 ms                         | App process spawned → cached inbox painted **and** window shown (a second launch, warm caches)                                      |
| Open a cached PR                 | < 100 ms                         | Keypress → file tree and first screen of the first file painted (plain text allowed)                                                |
| Render a 5,000-line diff         | < 150 ms                         | Patch text in hand → first screen painted, plain text allowed                                                                       |
| Colour the visible screen        | < 500 ms                         | First screen painted → visible rows syntax-coloured, for files up to 1,000 lines. Bigger files stay plain until the worker finishes |
| Parse + enrich a 5,000-line diff | < 50 ms                          | `packages/shared` only, in Node. CI also fails a regression of 10% or more                                                          |
| Switch file                      | median ≤ 1 frame, p90 ≤ 2 frames | Keypress → next file painted, presses separated by idle time. 1 frame = 16.7 ms at 60 Hz                                            |
| Next / previous hunk             | median ≤ 1 frame, p90 ≤ 2 frames | Keypress → scrolled and focused, as above                                                                                           |

Budgets are for a mid-range laptop (Apple M1 or a recent 4-core x86 machine) and are signed off on
an M1 before the alpha. No Shiki-based renderer can colour 5,000 lines within a frame (about 0.5 ms a
line), so the diff budgets allow plain text first and colour has its own budget. Frame budgets are
a median and a p90 over at least 30 presses, because where a press lands in the frame varies.

## How we measure

Two scripts in [`scripts/bench/`](../../scripts/bench), both with our own `performance.mark`s and no
benchmark library. Commands: [development](../operations/00_development.md#benchmarks).

### Marks

- **Renderer** ([`perf.ts`](../../apps/web/src/pr/perf.ts)): `pr-open` runs from opening a PR the
  renderer has cached to the frame after its detail renders. `diff-file` runs from picking a file (a
  click, `n` or `p`), with the diff loaded, to the frame that shows it; `diff-hunk` does the same
  for `j` and `k`. `inbox-painted` marks the frame that first shows the inbox's rows. "The frame"
  is `requestAnimationFrame` then `setTimeout(0)`, because the diff library's hooks fire before
  paint.
- **Start points** are the handler, not the keydown's `event.timeStamp`, so input queueing isn't
  counted.
- **Main** prints `okaybox-perf ready-to-show <epoch ms>` on stdout when `OKAYBOX_PERF=1`. The
  renderer's `performance.timeOrigin + startTime` is epoch time too, so the two line up.

### The CI gate

`node scripts/bench/shared.ts --base <checkout>` times [`cases.ts`](../../scripts/bench/cases.ts) on
base's and head's copy of `packages/shared`: hunk parsing from 200 to 50,000 lines, minified lines,
moving drafts after every block moved, and grouping 400 findings. Fixtures are seeded and synthetic
([`fixtures.ts`](../../scripts/bench/fixtures.ts)), never recorded code.

- **One sample** is a fresh `node` process: per case, 20 warm-up runs, then the median of 30. Cases
  under about 2 ms repeat inside each run, since process noise swamps anything shorter.
- **Base and head alternate** for 15 rounds on the same runner. The verdict compares
  median(head) / median(base) with a seeded bootstrap 95% interval
  ([`stats.ts`](../../scripts/bench/stats.ts)).
- **Fails** when head is 10% slower or more and the interval excludes 1, or when even the interval's
  low end is 10% slower. An interval wider than ±10% is **inconclusive**: a warning, not a failure;
  rerun the job. A case base can't run is reported as new.
- **Why same-runner A/B:** a stored baseline compared later turned identical code into 3× "regressions"
  when a neighbour started on the machine. Alternating base and head on one runner cancels that out.
  Same code twice stayed within ±2.4%; a planted slowdown failed every affected case.

### The app run

`node scripts/bench/app.ts [--base <checkout>]` launches each checkout's built app (`pnpm build`) on
fixture data, alternating base and head, and reports cold start, open a cached PR, render a
5,000-line diff and switch file, with head/base ratios. **Reported, never gated**: app timings
vary by 6–7% between batches even on a quiet machine. The README numbers come from this run.

- **Data:** a fresh copy of a fixture `userData` per launch, written with the app's own cache code
  ([`appData.ts`](../../scripts/bench/appData.ts)): 30 inbox rows, two with their PR, a 50-file,
  5,000-line diff and a pending draft on each file cached, so the diff draws 50 drafts inline. One untimed launch first warms Chromium's caches in it, so cold start is
  a second launch. The viewer is signed in through a stub `gh` with a dummy token.
- **Offline:** `OKAYBOX_OFFLINE=1` makes every GitHub call in main wait forever, so the app shows
  what it kept on disk, as at launch before GitHub answers. Nothing leaves the machine.
- **Driving it:** `--remote-debugging-port=0` and a small CDP client on Node's built-in WebSocket.
  Clicks and keys are sent from the page, with 250 ms of idle time between presses.
- **One window per run:** each launch passes `--user-data-dir`, so it never touches an installed
  okaybox or a dev run.

### Traps

- **Trusted keys read a frame late.** A key sent through DevTools (`Input.dispatchKeyEvent`) is
  trusted input, and after it Chromium runs the diff library's follow-up frame before the measure's
  `setTimeout`. The measure then ends a frame after the one that showed the result. Send keys from
  the page (`dispatchEvent`, as a click is sent) to compare runs, and check the frame in a trace.
- **Offline, the diff isn't prefetched.** Prefetching waits for GitHub's head check, so the app run
  opens the diff once to load it, closes it, and times the second open, with the patch in hand.
- **Ubuntu 24.04 and later block Chromium's sandbox** for unpackaged Electron ("SUID sandbox helper
  … not configured correctly"). CI sets `kernel.apparmor_restrict_unprivileged_userns=0` on its
  throwaway runner and keeps the sandbox; without root, pass `--no-sandbox` to the app run.
- **Wayland:** since Electron 38 the app picks Wayland when it's available, so `xvfb-run` alone
  still opens a real window on a Wayland desktop. The app run clears `WAYLAND_DISPLAY` and passes
  `--ozone-platform=x11`.
- **Not measured by script yet:** colouring the visible screen and next / previous hunk. The
  `diff-hunk` measure exists; check them by hand on hot-path changes.

## Habits that keep it fast

- Render from cache, refresh behind it. No network call on the render path.
- Draw only the diff rows on screen.
- Read layout before changing the diff, not after: a late `scrollIntoView` or `focus` lays it out twice.
- Keep the diff's scroller `contain: strict`. The diff library forces several layouts per switch, and
  without size containment each one lays out the whole window (8 to 12 ms more per switch).
- Parse and enrich large diffs in a worker.
- Don't send big payloads over IPC that the UI won't show.
- No CSS animations on large lists; they cause GPU spikes.
- Defer anything not needed for the first paint (reviewer detection, background refresh) until after
  the window is interactive.

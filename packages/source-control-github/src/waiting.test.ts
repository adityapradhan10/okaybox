import { describe, expect, it } from "vitest";

import { waitingSince, type RequestEvent } from "./waiting.ts";

const mine = new Set(["user:octo", "team:acme/web"]);
const opened = "2026-11-01T00:00:00Z";
const ev = (kind: RequestEvent["kind"], at: string, reviewer: string | null): RequestEvent => ({
  kind,
  at: `2026-11-${at}T00:00:00Z`,
  reviewer,
});

describe("waitingSince", () => {
  it("uses the request for the viewer", () => {
    expect(waitingSince([ev("requested", "03", "user:octo")], mine, opened)).toEqual({
      since: "2026-11-03T00:00:00Z",
      approximate: false,
    });
  });

  it("uses the latest request after one was removed and made again", () => {
    const events = [
      ev("requested", "02", "user:octo"),
      ev("removed", "04", "user:octo"),
      ev("requested", "06", "user:octo"),
    ];
    expect(waitingSince(events, mine, opened).since).toBe("2026-11-06T00:00:00Z");
  });

  it("replays events in time order, whatever order they arrive in", () => {
    const events = [ev("removed", "04", "user:octo"), ev("requested", "02", "user:octo")];
    expect(waitingSince(events, mine, opened)).toEqual({ since: opened, approximate: true });
  });

  it("counts a request to one of the viewer's teams", () => {
    const events = [ev("requested", "05", "team:acme/web"), ev("requested", "03", "user:someone")];
    expect(waitingSince(events, mine, opened)).toEqual({
      since: "2026-11-05T00:00:00Z",
      approximate: false,
    });
  });

  it("falls back to the newest other team request, marked approximate", () => {
    const events = [
      ev("requested", "03", "team:acme/nested"),
      ev("requested", "05", "team:acme/other"),
    ];
    expect(waitingSince(events, mine, opened)).toEqual({
      since: "2026-11-05T00:00:00Z",
      approximate: true,
    });
  });

  it("falls back to when the PR was opened, ignoring hidden reviewers", () => {
    expect(waitingSince([ev("requested", "03", null)], mine, opened)).toEqual({
      since: opened,
      approximate: true,
    });
  });
});

// Wires the inbox service to GitHub, settings.json and the cache under userData,
// the renderer, and the window and system events that pace background refresh.
import { EventChannel } from "@okaybox/contracts";
import { fetchInbox, fetchViewerOrgs, orgFixUrl } from "@okaybox/source-control-github";
import { app, net, powerMonitor, type BrowserWindow } from "electron";
import path from "node:path";

import type { AuthService } from "../auth/authService.ts";
import type { CheckoutService } from "../checkouts/checkouts.ts";
import type { WriteQueue } from "../data/writeQueue.ts";
import type { PullRequestCache } from "../pullRequest/prCache.ts";
import type { SettingsStore } from "../settings/settingsFile.ts";
import { broadcast } from "../window/broadcast.ts";
import { inboxCache } from "./inboxCache.ts";
import { createInboxPacer } from "./inboxPacer.ts";
import { createInboxService, type InboxService } from "./inboxService.ts";

export function createAppInbox(
  auth: AuthService,
  settings: SettingsStore,
  {
    inOrder,
    prs,
    checkouts,
  }: { inOrder: WriteQueue; prs: PullRequestCache; checkouts: CheckoutService },
): InboxService {
  // Not "cache": Chromium keeps its own "Cache" here, the same folder on macOS.
  const cache = inboxCache(path.join(app.getPath("userData"), "cached"));
  return createInboxService({
    auth,
    settings,
    inOrder,
    fetchOrgs: (token, login) => fetchViewerOrgs(token, login),
    fetchInbox: (token, viewer) => fetchInbox(token, viewer),
    fixUrl: orgFixUrl,
    cache: {
      read: cache.read,
      // Inside the write queue: a PR that left the inbox leaves the PR cache too.
      async write(login, inbox) {
        const refs = inbox.items.map((item) => item.ref);
        await cache.write(login, inbox);
        await prs.keepOnly(login, refs);
        // Not awaited: git work waits in its own per-repo queue, never this one.
        void checkouts.keepOnly(refs);
      },
    },
    now: Date.now,
    emit: (inbox) => broadcast(EventChannel.inboxChanged, inbox),
  });
}

/**
 * Starts background refresh, paced by the system's sleep. Returns a function that lets each
 * new window's focus pace it too.
 */
export function paceInbox(inbox: InboxService): (win: BrowserWindow) => void {
  const pacer = createInboxPacer({
    inbox,
    now: Date.now,
    online: () => net.isOnline(),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (timer) => clearTimeout(timer as NodeJS.Timeout | undefined),
  });
  powerMonitor.on("suspend", pacer.suspend);
  powerMonitor.on("resume", pacer.resume);
  return (win) => {
    win.on("focus", pacer.focus);
    win.on("blur", pacer.blur);
    win.on("closed", pacer.blur);
  };
}

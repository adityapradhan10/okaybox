// Electron main process. Owns windows, IPC handlers and every side effect:
// GitHub calls, local checkouts, reviewer processes and on-disk state.
// The renderer never touches Node; see docs/internals/01_architecture.md.
import { app, BrowserWindow, session } from "electron";
import path from "node:path";

import { createAppAuth } from "./auth/appAuth.ts";
import { offlineForBench } from "./bench.ts";
import { createAppCheckouts } from "./checkouts/appCheckouts.ts";
import { devUserData } from "./data/devData.ts";
import { clearLocalData } from "./data/localData.ts";
import { createWriteQueue } from "./data/writeQueue.ts";
import { registerImageScheme, serveImages } from "./images/appImages.ts";
import { createAppInbox, paceInbox } from "./inbox/appInbox.ts";
import { registerIpcHandlers } from "./ipc/handlers.ts";
import { createAppPullRequest } from "./pullRequest/appPullRequest.ts";
import { prCache } from "./pullRequest/prCache.ts";
import { createAppReviews } from "./reviews/appReviews.ts";
import { createAppearance } from "./settings/appearance.ts";
import { createKeyBindings } from "./settings/keyBindings.ts";
import { settingsFile } from "./settings/settingsFile.ts";
import { applyTheme, createMainWindow } from "./window/mainWindow.ts";

const devServerUrl = process.env.OKAYBOX_DEV_SERVER_URL;

offlineForBench();
registerImageScheme();

// Dev runs keep their state apart from an installed okaybox.
if (devServerUrl) {
  app.setPath("userData", devUserData(app.getPath("userData"), process.env.OKAYBOX_DEV_INSTANCE));
}

if (!app.requestSingleInstanceLock()) app.quit();

app.on("second-instance", () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  const userData = app.getPath("userData");
  const auth = createAppAuth(() => reviews.followViewer());
  const settings = settingsFile(path.join(userData, "settings.json"));
  const inOrder = createWriteQueue();
  const prs = prCache(path.join(userData, "cached", "prs"), inOrder);
  const checkouts = createAppCheckouts(auth);
  const inbox = createAppInbox(auth, settings, { inOrder, prs, checkouts });
  const pullRequest = createAppPullRequest(auth, inOrder, prs);
  const images = serveImages(auth, inOrder);
  const appearance = createAppearance({
    settings,
    inOrder,
    login: () => auth.login(),
    apply: applyTheme,
  });
  const { reviews, drafts, reviewers, posting } = createAppReviews({
    auth,
    inOrder,
    pullRequest,
    checkouts,
    settings,
  });
  registerIpcHandlers({
    auth,
    inbox,
    pullRequest,
    reviews,
    reviewers,
    drafts,
    posting,
    keyBindings: createKeyBindings({ settings, inOrder, login: () => auth.login() }),
    appearance,
    // With settings.json gone, the window goes back to the OS's theme.
    clearLocalData: async () => {
      await clearLocalData({
        userData,
        signOut: () => auth.signOut(),
        withoutWrites: (remove) => {
          pullRequest.forget();
          images.forget();
          reviews.forget();
          drafts.forget();
          return checkouts.clear(() => inbox.clear(remove));
        },
        clearBrowserData: async () => {
          await session.defaultSession.clearStorageData();
          await session.defaultSession.clearCache();
        },
      });
      await appearance.restore();
    },
  });
  // A reviewer CLI isn't killed when main exits, and would keep spending the viewer's usage.
  app.on("will-quit", () => reviews.forget());
  const paceWith = paceInbox(inbox);
  // The saved theme before the window opens, so it never shows in the wrong colours.
  void appearance.restore().then(() => paceWith(createMainWindow(devServerUrl)));
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) paceWith(createMainWindow(devServerUrl));
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

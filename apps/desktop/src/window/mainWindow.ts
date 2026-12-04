// The single app window. Sandboxed renderer, no Node, external links open in
// the user's browser. The app's header is the title bar: on macOS the traffic lights sit in it and
// the menu stays in the system menu bar; on Linux there is no system title bar or menu bar, and the
// window controls are drawn over the header's right end. The hidden menu still answers its keys.
import {
  app,
  BrowserWindow,
  nativeTheme,
  shell,
  type BrowserWindowConstructorOptions,
} from "electron";
import type { Theme } from "@okaybox/contracts";
import path from "node:path";

import { benchMark } from "../bench.ts";

/** The renderer's header height, in px. Keep in step with `--header` in the renderer's styles. */
const HEADER = 44;

/**
 * The chrome's colour in the current theme (`--bg-chrome` in the renderer's tokens.css), so the
 * window never flashes the other one.
 */
const chromeColour = () => (nativeTheme.shouldUseDarkColors ? "#101012" : "#f6f6f7");

/** The header's background and the window controls' colour (`--bg-chrome` and `--fg`). */
const overlay = () => ({
  color: chromeColour(),
  symbolColor: nativeTheme.shouldUseDarkColors ? "#f4f4f5" : "#17171a",
  height: HEADER,
});

const titleBar = (): BrowserWindowConstructorOptions =>
  process.platform === "darwin"
    ? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 16, y: (HEADER - 12) / 2 } }
    : { titleBarStyle: "hidden", titleBarOverlay: overlay() };

/** On Linux the overlay's colours follow the OS's light or dark change while the theme is System. */
function followTheme(win: BrowserWindow): void {
  if (process.platform === "darwin") return;
  win.setMenuBarVisibility(false);
  const update = () => win.setTitleBarOverlay(overlay());
  nativeTheme.on("updated", update);
  win.once("closed", () => nativeTheme.off("updated", update));
}

/**
 * Applies the theme picked in Settings → Appearance. The renderer follows `themeSource` on its own; the
 * overlay is told, because moving to System fires no `updated` even when the colours change.
 */
export function applyTheme(theme: Theme): void {
  nativeTheme.themeSource = theme;
  if (process.platform === "darwin") return;
  for (const win of BrowserWindow.getAllWindows()) win.setTitleBarOverlay(overlay());
}

export function createMainWindow(devServerUrl: string | undefined): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: chromeColour(),
    ...titleBar(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      additionalArguments: [`--okaybox-version=${app.getVersion()}`],
    },
  });

  followTheme(win);

  win.once("ready-to-show", () => {
    benchMark("ready-to-show");
    win.show();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });

  // Never navigate the app window away from the renderer.
  win.webContents.on("will-navigate", (event) => event.preventDefault());

  if (devServerUrl) void win.loadURL(devServerUrl);
  else void win.loadFile(path.join(__dirname, "renderer", "index.html"));

  return win;
}

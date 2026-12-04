// Pushes an event to every window's renderer.
import type { EventChannel } from "@okaybox/contracts";
import { BrowserWindow } from "electron";

export function broadcast(channel: EventChannel, value: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(channel, value);
}

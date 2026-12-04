// Preload: maps the bridge in @okaybox/contracts onto IPC channels and exposes
// it on window.okaybox. Nothing else belongs here; logic lives in main.
import {
  EventChannel,
  InvokeChannel,
  type DesktopBridge,
  type Result,
  type Unsubscribe,
} from "@okaybox/contracts";
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

const invoke = <T>(channel: InvokeChannel, ...args: unknown[]): Promise<Result<T>> =>
  ipcRenderer.invoke(channel, ...args) as Promise<Result<T>>;

const subscribe = <T>(channel: EventChannel, listener: (value: T) => void): Unsubscribe => {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

const versionArg = process.argv.find((a) => a.startsWith("--okaybox-version="));

const bridge: DesktopBridge = {
  platform: process.platform === "darwin" ? "darwin" : "linux",
  version: versionArg?.split("=")[1] ?? "0.0.0",

  auth: {
    getState: () => invoke(InvokeChannel.authGetState),
    startDeviceFlow: () => invoke(InvokeChannel.authStartDeviceFlow),
    useGhCli: (login) => invoke(InvokeChannel.authUseGhCli, login),
    signOut: () => invoke(InvokeChannel.authSignOut),
    onChange: (listener) => subscribe(EventChannel.authChanged, listener),
  },

  inbox: {
    get: () => invoke(InvokeChannel.inboxGet),
    refresh: () => invoke(InvokeChannel.inboxRefresh),
    setOrgHidden: (org, hidden) => invoke(InvokeChannel.inboxSetOrgHidden, org, hidden),
    setLayout: (change) => invoke(InvokeChannel.inboxSetLayout, change),
    onChange: (listener) => subscribe(EventChannel.inboxChanged, listener),
  },

  keyBindings: {
    get: () => invoke(InvokeChannel.keyBindingsGet),
    set: (changed) => invoke(InvokeChannel.keyBindingsSet, changed),
  },

  appearance: {
    getTheme: () => invoke(InvokeChannel.appearanceGetTheme),
    setTheme: (theme) => invoke(InvokeChannel.appearanceSetTheme, theme),
  },

  localData: {
    clear: () => invoke(InvokeChannel.localDataClear),
  },

  pullRequest: {
    get: (ref) => invoke(InvokeChannel.pullRequestGet, ref),
    refresh: (ref) => invoke(InvokeChannel.pullRequestRefresh, ref),
    check: (ref) => invoke(InvokeChannel.pullRequestCheck, ref),
    diff: (ref) => invoke(InvokeChannel.pullRequestDiff, ref),
    setViewed: (ref, path, viewed) => invoke(InvokeChannel.pullRequestSetViewed, ref, path, viewed),
    timeline: (ref) => invoke(InvokeChannel.pullRequestTimeline, ref),
  },

  reviewers: {
    status: () => invoke(InvokeChannel.reviewersStatus),
    setEnabled: (id, enabled) => invoke(InvokeChannel.reviewersSetEnabled, id, enabled),
    list: (ref) => invoke(InvokeChannel.reviewersList, ref),
    run: (ref, reviewers) => invoke(InvokeChannel.reviewersRun, ref, reviewers),
    stop: (runId) => invoke(InvokeChannel.reviewersStop, runId),
    stopAll: (ref) => invoke(InvokeChannel.reviewersStopAll, ref),
    runs: (ref) => invoke(InvokeChannel.reviewersRuns, ref),
    gists: (ref) => invoke(InvokeChannel.reviewersGists, ref),
    onProgress: (listener) => subscribe(EventChannel.reviewProgress, listener),
  },

  drafts: {
    list: (ref) => invoke(InvokeChannel.draftsList, ref),
    update: (ref, id, change) => invoke(InvokeChannel.draftsUpdate, ref, id, change),
    comment: (ref, comment) => invoke(InvokeChannel.draftsComment, ref, comment),
    post: (input) => invoke(InvokeChannel.draftsPost, input),
    markPosted: (ref) => invoke(InvokeChannel.draftsMarkPosted, ref),
    onChange: (listener) => subscribe(EventChannel.draftsChanged, listener),
  },
};

contextBridge.exposeInMainWorld("okaybox", bridge);

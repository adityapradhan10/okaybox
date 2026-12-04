import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { devInstance, freePort, parseDevArgs, sandboxBlocked, stopGroup } from "./devSetup.ts";

describe("parseDevArgs", () => {
  it("keeps the sandbox unless asked", () => {
    expect(parseDevArgs([])).toEqual({ noSandbox: false });
    expect(parseDevArgs(["--no-sandbox"])).toEqual({ noSandbox: true });
  });

  it("refuses a flag it doesn't know", () => {
    expect(() => parseDevArgs(["--no-sandbx"])).toThrow();
  });
});

const servers: Server[] = [];

async function hold(port: number): Promise<void> {
  const server = createServer();
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(port, "localhost", resolve));
}

describe("freePort", () => {
  afterEach(async () => {
    const closing = servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve)));
    await Promise.all(closing);
  });

  it("skips a port another process holds", async () => {
    const start = await freePort(41_000, 100);
    await hold(start);
    expect(await freePort(start, 100)).toBeGreaterThan(start);
  });

  it("gives up after its tries", async () => {
    const start = await freePort(42_000, 100);
    await hold(start);
    await expect(freePort(start, 1)).rejects.toThrow(/No free port/);
  });
});

describe("devInstance", () => {
  it("numbers runs from the usual port", () => {
    expect(devInstance(5733)).toBe(1);
    expect(devInstance(5734)).toBe(2);
  });
});

const reads = (text: string) => () => text;
const missing = () => {
  throw new Error("ENOENT");
};

describe("sandboxBlocked", () => {
  it("is blocked only on Linux with user namespaces restricted", () => {
    expect(sandboxBlocked("linux", reads("1\n"))).toBe(true);
    expect(sandboxBlocked("linux", reads("0\n"))).toBe(false);
    expect(sandboxBlocked("darwin", reads("1\n"))).toBe(false);
  });

  it("isn't blocked when the setting doesn't exist", () => {
    expect(sandboxBlocked("linux", missing)).toBe(false);
  });
});

describe("stopGroup", () => {
  it("signals the whole process group", () => {
    const sent: [number, string][] = [];
    stopGroup(42, (pid, signal) => {
      sent.push([pid, signal]);
    });
    expect(sent).toEqual([[-42, "SIGTERM"]]);
  });

  it("does nothing for a child that never started or a group that's gone", () => {
    expect(() => stopGroup(undefined, missing)).not.toThrow();
    expect(() => stopGroup(42, missing)).not.toThrow();
  });
});

import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { tokenStore, type Encryption } from "./tokenStore.ts";

let dir = "";
let file = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "okaybox-token-"));
  file = path.join(dir, "auth");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

// Reverses the text: enough to prove the file never holds the token as written.
function fakeEncryption(
  options: { available?: boolean; backend?: string; reEncrypt?: boolean } = {},
) {
  const encryption: Encryption & { encrypted: number } = {
    encrypted: 0,
    isAsyncEncryptionAvailable: async () => options.available ?? true,
    getSelectedStorageBackend: () => options.backend ?? "gnome_libsecret",
    encryptStringAsync: async (text) => {
      encryption.encrypted += 1;
      return Buffer.from([...text].toReversed().join(""));
    },
    decryptStringAsync: async (data) => ({
      result: [...data.toString()].toReversed().join(""),
      shouldReEncrypt: options.reEncrypt ?? false,
    }),
  };
  return encryption;
}

describe("tokenStore", () => {
  it("writes the token encrypted, readable only by the user, and reads it back", async () => {
    const store = tokenStore(file, fakeEncryption(), "linux");
    await store.write("gho_secret");
    expect(await readFile(file, "utf8")).not.toContain("gho_secret");
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await store.read()).toEqual({ status: "found", token: "gho_secret" });
  });

  it("deletes the file when the token is cleared", async () => {
    const store = tokenStore(file, fakeEncryption(), "darwin");
    await store.write("gho_secret");
    await store.write(null);
    await expect(readFile(file)).rejects.toThrow();
    expect(await store.read()).toEqual({ status: "missing" });
  });

  it("refuses to store anything on Linux without a keyring", async () => {
    const store = tokenStore(file, fakeEncryption({ backend: "basic_text" }), "linux");
    expect(await store.canStore()).toBe(false);
    await store.write("gho_secret");
    await expect(readFile(file)).rejects.toThrow();
  });

  it("ignores the Linux backend on macOS", async () => {
    const store = tokenStore(file, fakeEncryption({ backend: "basic_text" }), "darwin");
    expect(await store.canStore()).toBe(true);
  });

  it("reports a stored token as locked, and keeps it, when encryption is unavailable", async () => {
    await writeFile(file, "terces_ohg");
    const store = tokenStore(file, fakeEncryption({ available: false }), "darwin");
    expect(await store.canStore()).toBe(false);
    expect(await store.read()).toEqual({ status: "locked" });
    expect(await readFile(file, "utf8")).toBe("terces_ohg");
  });

  it("reports a stored token as locked when the keyring is gone on Linux", async () => {
    await writeFile(file, "terces_ohg");
    const store = tokenStore(file, fakeEncryption({ backend: "basic_text" }), "linux");
    expect(await store.read()).toEqual({ status: "locked" });
  });

  it("reports a token it can't decrypt as locked", async () => {
    await writeFile(file, "terces_ohg");
    const encryption = fakeEncryption();
    encryption.decryptStringAsync = async () => {
      throw new Error("keyring is locked");
    };
    expect(await tokenStore(file, encryption, "darwin").read()).toEqual({ status: "locked" });
  });

  it("re-encrypts when the key rotated", async () => {
    const encryption = fakeEncryption({ reEncrypt: true });
    const store = tokenStore(file, encryption, "darwin");
    await store.write("gho_secret");
    expect(await store.read()).toEqual({ status: "found", token: "gho_secret" });
    expect(encryption.encrypted).toBe(2);
  });
});

// The device-flow token on disk, encrypted with Electron's safeStorage (async
// API): Keychain on macOS, the Secret Service keyring on Linux. With no keyring
// (`basic_text` on Linux) encryption would use a hard-coded key, so nothing is
// written and the token lives only for the session.
// See docs/internals/05_storage-and-privacy.md.
import { readFile, rm, writeFile } from "node:fs/promises";

/** The parts of Electron's safeStorage this uses, so tests can fake it. */
export interface Encryption {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  getSelectedStorageBackend?(): string;
  encryptStringAsync(text: string): Promise<Buffer>;
  decryptStringAsync(data: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

/**
 * What reading the stored token found. `locked`: a token is stored but can't be
 * decrypted now (keyring locked or unavailable), so it is kept for a later launch.
 */
export type StoredToken =
  { status: "found"; token: string } | { status: "missing" } | { status: "locked" };

const MISSING: StoredToken = { status: "missing" };
const LOCKED: StoredToken = { status: "locked" };

const isMissingFile = (error: unknown) =>
  (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

export interface TokenStore {
  /** False when there is no OS keyring to encrypt with. */
  canStore(): Promise<boolean>;
  read(): Promise<StoredToken>;
  /** Writes the token, or deletes it when null. */
  write(token: string | null): Promise<void>;
}

export function tokenStore(file: string, encryption: Encryption, platform: string): TokenStore {
  const canStore = async () => {
    if (platform === "linux" && encryption.getSelectedStorageBackend?.() === "basic_text")
      return false;
    return encryption.isAsyncEncryptionAvailable();
  };

  const write = async (token: string | null) => {
    if (token === null) return rm(file, { force: true });
    if (!(await canStore())) return;
    await writeFile(file, await encryption.encryptStringAsync(token), { mode: 0o600 });
  };

  return {
    canStore,
    write,
    async read() {
      let data: Buffer;
      try {
        data = await readFile(file);
      } catch (error) {
        return isMissingFile(error) ? MISSING : LOCKED;
      }
      try {
        if (!(await canStore())) return LOCKED;
        const { result, shouldReEncrypt } = await encryption.decryptStringAsync(data);
        if (result === "") return MISSING;
        // A failed re-encrypt keeps the old file, which still decrypts.
        if (shouldReEncrypt) await write(result).catch(() => undefined);
        return { status: "found", token: result };
      } catch {
        return LOCKED;
      }
    },
  };
}

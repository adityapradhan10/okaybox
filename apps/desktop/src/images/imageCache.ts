// Images fetched for the renderer, on disk under userData/cached/images, so an avatar or a picture
// in a description shows without a network call after a restart. One file per viewer and address:
// the content type on the first line, then the bytes. The newest 500 stay. Safe to delete.
// See docs/internals/05_storage-and-privacy.md.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { keepNewest } from "../data/prune.ts";
import type { WriteQueue } from "../data/writeQueue.ts";
import { IMAGE_TYPES, type Image } from "./fetchImage.ts";

export interface ImageCache {
  read(login: string, address: string): Promise<Image | null>;
  write(login: string, address: string, image: Image): Promise<void>;
}

const KEEP = 500;
/** Pruning lists the folder, so it runs once per this many writes. */
const PRUNE_EVERY = 25;

/** A hash, so no address can point outside the folder, and one viewer's file is never another's. */
const nameOf = (login: string, address: string) =>
  createHash("sha256").update(`${login.toLowerCase()} ${address}`).digest("hex");

function parse(data: Buffer): Image | null {
  const end = data.indexOf(10);
  const type = end > 0 ? data.subarray(0, end).toString("utf8") : "";
  return IMAGE_TYPES.has(type) ? { type, bytes: data.subarray(end + 1) } : null;
}

export function imageCache(dir: string, inOrder: WriteQueue): ImageCache {
  let writes = 0;
  return {
    async read(login, address) {
      try {
        return parse(await readFile(path.join(dir, nameOf(login, address))));
      } catch {
        return null;
      }
    },
    write: (login, address, image) =>
      inOrder(async () => {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        // Write then rename, so a crash mid-write never leaves half a file.
        const file = path.join(dir, nameOf(login, address));
        const data = Buffer.concat([Buffer.from(`${image.type}\n`), image.bytes]);
        await writeFile(`${file}.tmp`, data, { mode: 0o600 });
        await rename(`${file}.tmp`, file);
        writes += 1;
        if (writes % PRUNE_EVERY === 0) await keepNewest(dir, KEEP);
      }),
  };
}

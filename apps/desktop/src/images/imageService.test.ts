import { proxiedImage } from "@okaybox/shared";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import type { ImageResult } from "./fetchImage.ts";
import { imageCache } from "./imageCache.ts";
import { createImageService, type ImageDeps } from "./imageService.ts";

const AVATAR = "https://avatars.githubusercontent.com/u/1";
const PNG: ImageResult = { ok: true, image: { type: "image/png", bytes: new Uint8Array([1, 2]) } };

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "okaybox-images-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

function setup(login: string | null = "dev") {
  const inOrder = createWriteQueue();
  const viewer = { login };
  const fetchImage = vi.fn<ImageDeps["fetchImage"]>(async () => PNG);
  const cache = imageCache(dir, inOrder);
  const service = createImageService({
    auth: { login: () => viewer.login, token: () => "t" },
    cache,
    fetchImage,
  });
  /** Lets queued writes land. */
  const settled = () => inOrder(async () => undefined);
  return { service, fetchImage, viewer, cache, settled };
}

const typeOf = (res: Response) => res.headers.get("content-type");

describe("the image service", () => {
  it("serves an allowed image, then from disk without asking GitHub again", async () => {
    const { service, fetchImage, settled } = setup();
    const first = await service.serve(proxiedImage(AVATAR) ?? "");
    expect(typeOf(first)).toBe("image/png");
    expect(first.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
    await settled();
    const again = setup();
    const second = await again.service.serve(proxiedImage(AVATAR) ?? "");
    expect(typeOf(second)).toBe("image/png");
    expect(fetchImage).toHaveBeenCalledWith(AVATAR, "t");
    expect(again.fetchImage).not.toHaveBeenCalled();
  });

  it("writes the cache owner-only", async () => {
    const { service, settled } = setup();
    await service.serve(proxiedImage(AVATAR) ?? "");
    await settled();
    const [name] = await readdir(dir);
    expect(((await stat(path.join(dir, name ?? ""))).mode & 0o777).toString(8)).toBe("600");
    expect(((await stat(dir)).mode & 0o777).toString(8)).toBe("700");
  });

  it.each([
    ["a refused address", "okaybox-image://github/?url=https%3A%2F%2Fexample.com%2Fa.png"],
    ["not the protocol", AVATAR],
  ])("answers %s with a placeholder and asks nobody", async (_name, url) => {
    const { service, fetchImage } = setup();
    const res = await service.serve(url);
    expect(typeOf(res)).toBe("image/svg+xml");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it("answers with a placeholder when signed out, or when GitHub refuses", async () => {
    const signedOut = setup(null);
    expect(typeOf(await signedOut.service.serve(proxiedImage(AVATAR) ?? ""))).toBe("image/svg+xml");
    expect(signedOut.fetchImage).not.toHaveBeenCalled();
    const refused = setup();
    refused.fetchImage.mockResolvedValue({ ok: false, reason: "Not an image" });
    expect(typeOf(await refused.service.serve(proxiedImage(AVATAR) ?? ""))).toBe("image/svg+xml");
  });

  it("fetches an image asked for twice at once only once", async () => {
    const { service, fetchImage, settled } = setup();
    await Promise.all([1, 2].map(() => service.serve(proxiedImage(AVATAR) ?? "")));
    expect(fetchImage).toHaveBeenCalledTimes(1);
    await settled();
  });

  it("never writes an image fetched before local data was cleared, or for another viewer", async () => {
    const { service, fetchImage, settled, viewer } = setup();
    const pending: { finish?: (result: ImageResult) => void } = {};
    const finish = (result: ImageResult) => pending.finish?.(result);
    fetchImage.mockImplementation(() => new Promise((resolve) => (pending.finish = resolve)));
    const served = service.serve(proxiedImage(AVATAR) ?? "");
    await vi.waitFor(() => expect(fetchImage).toHaveBeenCalled());
    service.forget();
    finish(PNG);
    expect(typeOf(await served)).toBe("image/png");
    const other = service.serve(proxiedImage(`${AVATAR}?2`) ?? "");
    await vi.waitFor(() => expect(fetchImage).toHaveBeenCalledTimes(2));
    viewer.login = "someone-else";
    finish(PNG);
    await other;
    await settled();
    expect(await readdir(dir).catch(() => [])).toEqual([]);
  });

  it("keeps each viewer's images apart", async () => {
    const { service, cache, settled } = setup();
    await service.serve(proxiedImage(AVATAR) ?? "");
    await settled();
    expect(await cache.read("dev", AVATAR)).not.toBeNull();
    expect(await cache.read("other", AVATAR)).toBeNull();
  });
});

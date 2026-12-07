// Serves `okaybox-image://` for the renderer: the GitHub image an address stands for, from the
// disk cache or GitHub, or a blank placeholder when it isn't allowed, can't be fetched, or no
// viewer is signed in. An image fetched before "Clear local data" is never written after it.
// See docs/internals/04_github.md#images.
import { imageTarget } from "@okaybox/shared";

import type { Image, ImageResult } from "./fetchImage.ts";
import type { ImageCache } from "./imageCache.ts";

export interface ImageDeps {
  auth: { login(): string | null; token(): string | null };
  cache: ImageCache;
  fetchImage(address: string, token: string | null): Promise<ImageResult>;
}

export interface ImageService {
  /** The answer to one request on the image protocol. Never rejects. */
  serve(requestUrl: string): Promise<Response>;
  /** For "Clear local data": an image being fetched is never written. */
  forget(): void;
}

/** What the window shows in place of an image it can't have: nothing, at no size. */
const PLACEHOLDER = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

/** An image's own type, and nothing in it may load or run anything. */
const HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
};

const placeholder = () =>
  new Response(PLACEHOLDER, {
    headers: { ...HEADERS, "Content-Type": "image/svg+xml", "Cache-Control": "no-store" },
  });

const answer = ({ type, bytes }: Image) =>
  new Response(Buffer.from(bytes), {
    headers: { ...HEADERS, "Content-Type": type, "Cache-Control": "private, max-age=3600" },
  });

export function createImageService(deps: ImageDeps): ImageService {
  let cleared = 0;
  // Requests running now, so a page of one person's avatars fetches it once.
  const inFlight = new Map<string, Promise<Image | null>>();

  const load = async (login: string, address: string): Promise<Image | null> => {
    const cached = await deps.cache.read(login, address);
    if (cached) return cached;
    const run = cleared;
    const result = await deps.fetchImage(address, deps.auth.token());
    if (!result.ok) return null;
    if (run === cleared && deps.auth.login() === login) {
      // The cache is only for speed, so a failed write (a full disk) doesn't matter.
      void deps.cache.write(login, address, result.image).catch(() => undefined);
    }
    return result.image;
  };

  const once = (login: string, address: string) => {
    const key = `${login} ${address}`;
    const running = inFlight.get(key);
    if (running) return running;
    const next = load(login, address).finally(() => inFlight.delete(key));
    inFlight.set(key, next);
    return next;
  };

  return {
    async serve(requestUrl) {
      const target = imageTarget(requestUrl);
      const login = deps.auth.login();
      if (!target || !login) return placeholder();
      try {
        const image = await once(login, target.href);
        return image ? answer(image) : placeholder();
      } catch {
        return placeholder();
      }
    },
    forget() {
      cleared += 1;
      inFlight.clear();
    },
  };
}

// Wires the image protocol to GitHub, the signed-in viewer and the cache under userData.
import { IMAGE_SCHEME } from "@okaybox/shared";
import { app, protocol } from "electron";
import path from "node:path";

import type { AuthService } from "../auth/authService.ts";
import type { WriteQueue } from "../data/writeQueue.ts";
import { fetchImage } from "./fetchImage.ts";
import { imageCache } from "./imageCache.ts";
import { createImageService, type ImageService } from "./imageService.ts";

/** Before the app is ready: a standard, secure scheme, so the window may load images from it. */
export function registerImageScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

/** Once the app is ready. */
export function serveImages(auth: AuthService, inOrder: WriteQueue): ImageService {
  const images = createImageService({
    auth,
    cache: imageCache(path.join(app.getPath("userData"), "cached", "images"), inOrder),
    // `fetch` read at each call, so the benchmark's offline stub applies.
    fetchImage: (address, token) => fetchImage(address, { token, fetchFn: globalThis.fetch }),
  });
  protocol.handle(IMAGE_SCHEME, (request) => images.serve(request.url));
  return images;
}

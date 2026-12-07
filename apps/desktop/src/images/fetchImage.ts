// Fetches one GitHub image for the renderer: avatars, and pictures in descriptions and comments.
// Only from the hosts in `IMAGE_HOSTS`, following redirects only between them, only image types,
// at most 10 MB. The token goes only to hosts that need it for a private repository's images.
// Never throws. See docs/internals/04_github.md#images.
import { allowedImage, TOKEN_HOSTS } from "@okaybox/shared";

/** Types the window shows. An SVG in an <img> runs no script. */
export const IMAGE_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/svg+xml",
]);

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20_000;

export interface Image {
  type: string;
  bytes: Uint8Array;
}

export type ImageResult = { ok: true; image: Image } | { ok: false; reason: string };

const refuse = (reason: string): ImageResult => ({ ok: false, reason });

/** The body, or null once it passes the size cap. */
async function readCapped(res: Response): Promise<Uint8Array | null> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_IMAGE_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** The content type without its parameters, in lower case. */
const typeOf = (res: Response) =>
  (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";

async function imageFrom(res: Response): Promise<ImageResult> {
  if (res.status !== 200) return refuse(`GitHub answered ${res.status}.`);
  const type = typeOf(res);
  if (!IMAGE_TYPES.has(type)) return refuse(`Not an image: ${type || "no type"}.`);
  if (Number(res.headers.get("content-length")) > MAX_IMAGE_BYTES) return refuse("Too large.");
  const bytes = await readCapped(res);
  return bytes ? { ok: true, image: { type, bytes } } : refuse("Too large.");
}

/** One request, with the token only for a host that takes it. Redirects come back unfollowed. */
function request(url: URL, token: string | null, fetchFn: typeof fetch) {
  const headers: Record<string, string> = { "User-Agent": "okaybox", Accept: "image/*" };
  if (token && TOKEN_HOSTS.has(url.hostname)) headers.Authorization = `Bearer ${token}`;
  return fetchFn(url, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

const isRedirect = (status: number) => status >= 300 && status < 400;

export async function fetchImage(
  address: string,
  { token, fetchFn = fetch }: { token: string | null; fetchFn?: typeof fetch },
): Promise<ImageResult> {
  let url = allowedImage(address);
  try {
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
      const res = await request(url, token, fetchFn);
      if (!isRedirect(res.status)) return await imageFrom(res);
      const location = res.headers.get("location");
      url = location === null ? null : allowedImage(new URL(location, url).href);
    }
  } catch (error) {
    return refuse(`Couldn't fetch it: ${error instanceof Error ? error.message : String(error)}`);
  }
  return refuse(url ? "Too many redirects." : "Not from an allowed GitHub host.");
}

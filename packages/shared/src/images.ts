// Images from GitHub: avatars, and pictures in PR descriptions and comments. The renderer never
// loads one itself. It asks for `okaybox-image://github/?url=<address>`, and main fetches the
// address, only from these hosts, and serves it. Both sides read the same list from here.
// See docs/internals/04_github.md#images.

/** The custom protocol main serves images on. */
export const IMAGE_SCHEME = "okaybox-image";

/** Where images may come from. Anything else shows a placeholder. */
export const IMAGE_HOSTS: ReadonlySet<string> = new Set([
  "avatars.githubusercontent.com",
  "github.com",
  "private-user-images.githubusercontent.com",
  "user-images.githubusercontent.com",
  "raw.githubusercontent.com",
  "camo.githubusercontent.com",
]);

/**
 * Hosts that need the viewer's token for a private repository's images. The others are public, or
 * carry their own signed address, and never see it.
 */
export const TOKEN_HOSTS: ReadonlySet<string> = new Set([
  "github.com",
  "raw.githubusercontent.com",
]);

const PROXY_BASE = `${IMAGE_SCHEME}://github/`;

/** The address as a URL main may fetch: https on an allowed host, no login or port. Else null. */
export function allowedImage(address: string): URL | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const plain = url.username === "" && url.password === "" && url.port === "";
  return url.protocol === "https:" && plain && IMAGE_HOSTS.has(url.hostname) ? url : null;
}

/** The address the renderer loads an image from, or null for one main would refuse. */
export function proxiedImage(address: string): string | null {
  const url = allowedImage(address.trim());
  return url ? `${PROXY_BASE}?url=${encodeURIComponent(url.href)}` : null;
}

/** The GitHub address a proxied image stands for, when it's one main may fetch. */
export function imageTarget(proxied: string): URL | null {
  let url: URL;
  try {
    url = new URL(proxied);
  } catch {
    return null;
  }
  if (url.protocol !== `${IMAGE_SCHEME}:` || url.hostname !== "github") return null;
  const address = url.searchParams.get("url");
  return address === null ? null : allowedImage(address);
}

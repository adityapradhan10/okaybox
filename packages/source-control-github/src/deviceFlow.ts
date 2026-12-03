// GitHub's OAuth device flow for the okaybox OAuth app. Needs only the public
// client ID: no secret ships in the app. See docs/internals/04_github.md.
// https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow

/** The okaybox OAuth app. Public by design; it is not a secret. */
export const OAUTH_CLIENT_ID = "Ov23liLEvgPnWf8TxB7m";

const SCOPES = "repo read:org";
const GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  /** Seconds until the codes expire. */
  expiresIn: number;
  /** Minimum seconds between polls. */
  interval: number;
}

export type DeviceCodeResult = { ok: true; code: DeviceCode } | { ok: false; message: string };

export type PollResult =
  | { ok: true; token: string }
  | { ok: false; reason: "expired" | "denied" | "cancelled" | "failed"; message: string };

export interface PollOptions {
  code: DeviceCode;
  fetchFn?: typeof fetch;
  /** Waits this many milliseconds. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Checked before every poll; true stops polling. */
  isCancelled?: () => boolean;
}

const postForm = async (fetchFn: typeof fetch, url: string, form: Record<string, string>) => {
  const res = await fetchFn(url, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
  });
  return (await res.json()) as Record<string, unknown>;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const toDeviceCode = (body: Record<string, unknown>): DeviceCode | null => {
  const { device_code, user_code, verification_uri, expires_in, interval } = body;
  if (typeof device_code !== "string" || typeof user_code !== "string") return null;
  if (typeof verification_uri !== "string" || typeof expires_in !== "number") return null;
  return {
    deviceCode: device_code,
    userCode: user_code,
    verificationUri: verification_uri,
    expiresIn: expires_in,
    interval: typeof interval === "number" ? interval : 5,
  };
};

/** Asks GitHub for a device code and the user code to show. Never throws. */
export async function requestDeviceCode(fetchFn: typeof fetch = fetch): Promise<DeviceCodeResult> {
  try {
    const body = await postForm(fetchFn, "https://github.com/login/device/code", {
      client_id: OAUTH_CLIENT_ID,
      scope: SCOPES,
    });
    const code = toDeviceCode(body);
    if (code) return { ok: true, code };
    const detail =
      typeof body.error_description === "string" ? body.error_description : "an unexpected answer";
    return { ok: false, message: `GitHub couldn't start sign-in: ${detail}` };
  } catch (error) {
    return { ok: false, message: `Couldn't reach GitHub: ${messageOf(error)}` };
  }
}

type PollFailure = Exclude<PollResult, { ok: true }>;

const EXPIRED: PollFailure = {
  ok: false,
  reason: "expired",
  message: "The sign-in code expired. Try again.",
};

/** One poll's outcome: a token, wait (with the next interval), or stop. */
type Step = { token: string } | { wait: number } | { stop: PollFailure };

const step = (body: Record<string, unknown>, interval: number): Step => {
  if (typeof body.access_token === "string") return { token: body.access_token };
  switch (body.error) {
    case "authorization_pending":
      return { wait: interval };
    case "slow_down":
      return { wait: typeof body.interval === "number" ? body.interval : interval + 5 };
    case "expired_token":
      return { stop: EXPIRED };
    case "access_denied":
      return { stop: { ok: false, reason: "denied", message: "Sign-in was cancelled on GitHub." } };
    default: {
      const detail =
        typeof body.error_description === "string" ? body.error_description : String(body.error);
      return {
        stop: { ok: false, reason: "failed", message: `GitHub refused sign-in: ${detail}` },
      };
    }
  }
};

const pollOnce = async (
  fetchFn: typeof fetch,
  code: DeviceCode,
  interval: number,
): Promise<Step> => {
  try {
    const body = await postForm(fetchFn, "https://github.com/login/oauth/access_token", {
      client_id: OAUTH_CLIENT_ID,
      device_code: code.deviceCode,
      grant_type: GRANT_TYPE,
    });
    return step(body, interval);
  } catch {
    return { wait: interval }; // a network blip: try again at the next interval
  }
};

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Polls until the user approves in the browser, the code expires, or polling is
 * cancelled. Waits `interval` seconds between polls and slows down when GitHub
 * asks. A network failure is retried at the next interval. Never throws.
 */
export async function pollForToken(options: PollOptions): Promise<PollResult> {
  const {
    code,
    fetchFn = fetch,
    sleep = realSleep,
    now = Date.now,
    isCancelled = () => false,
  } = options;
  const expiresAt = now() + code.expiresIn * 1000;
  let interval = code.interval;
  for (;;) {
    await sleep(interval * 1000);
    if (isCancelled()) return { ok: false, reason: "cancelled", message: "Sign-in was cancelled." };
    if (now() >= expiresAt) return EXPIRED;
    const next = await pollOnce(fetchFn, code, interval);
    if ("token" in next) return { ok: true, token: next.token };
    if ("stop" in next) return next.stop;
    interval = next.wait;
  }
}

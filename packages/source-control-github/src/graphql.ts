// GitHub GraphQL transport: one POST, mapped to a result that says what went
// wrong in the terms main acts on. Never throws.

/** One partial error GitHub returned beside the data, such as an org it wouldn't show. */
export interface GraphqlError {
  message: string;
  /** Where in the answer the error sits, like `["viewer", "organizations", "nodes", 2, "teams"]`. */
  path: Array<string | number>;
  /** GitHub marks errors from an org's SAML SSO enforcement this way. */
  samlFailure: boolean;
}

/** A GitHub call that failed, in the terms main acts on. */
export type GithubFailure =
  | { ok: false; kind: "unauthorized" | "offline" | "failed"; message: string }
  /** `retryAt`: when GitHub says to try again (reset time, `retry-after`), if it said. */
  | { ok: false; kind: "rate_limited"; message: string; retryAt: number | null };

export type GraphqlResult<T> =
  /** `errors` is there only when GitHub answered with partial data. */
  { ok: true; data: T; errors?: GraphqlError[] } | GithubFailure;

const GRAPHQL_URL = "https://api.github.com/graphql";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** When a rate-limited request may be retried, from GitHub's headers; null if they don't say. */
const retryTime = (headers: Headers, now: number): number | null => {
  const reset = Number(headers.get("x-ratelimit-reset"));
  if (headers.get("x-ratelimit-remaining") === "0" && reset > 0) return reset * 1000;
  const retryAfter = Number(headers.get("retry-after"));
  return retryAfter > 0 ? now + retryAfter * 1000 : null;
};

const rateLimited = (headers: Headers): GithubFailure => {
  const retryAt = retryTime(headers, Date.now());
  const when = retryAt
    ? ` Try again after ${new Date(retryAt).toLocaleTimeString([], { timeStyle: "short" })}.`
    : "";
  return {
    ok: false,
    kind: "rate_limited",
    message: `GitHub's rate limit was reached.${when}`,
    retryAt,
  };
};

/** Maps a failed HTTP answer from any GitHub API call. */
export const httpFailure = (res: Response): GithubFailure => {
  if (res.status === 401) {
    return { ok: false, kind: "unauthorized", message: "GitHub rejected the token." };
  }
  if (res.status === 429 || (res.status === 403 && res.headers.has("x-ratelimit-remaining"))) {
    return rateLimited(res.headers);
  }
  return { ok: false, kind: "failed", message: `GitHub answered ${res.status}.` };
};

interface RawError {
  message?: string;
  type?: string;
  path?: Array<string | number>;
  extensions?: { saml_failure?: boolean };
}

interface GraphqlBody<T> {
  data?: T | null;
  errors?: RawError[];
}

const toError = (error: RawError): GraphqlError => ({
  message: error.message ?? "",
  path: Array.isArray(error.path) ? error.path : [],
  samlFailure: error.extensions?.saml_failure === true,
});

/** Partial data (say, one org behind SSO) still shows what GitHub could return. */
const withErrors = <T>(data: T, errors: RawError[] = []): GraphqlResult<T> =>
  errors.length > 0 ? { ok: true, data, errors: errors.map(toError) } : { ok: true, data };

const bodyResult = <T>(body: GraphqlBody<T>, headers: Headers): GraphqlResult<T> => {
  // GitHub reports a spent GraphQL budget as a 200 with a RATE_LIMITED error.
  if (body.errors?.some((error) => error.type === "RATE_LIMITED")) return rateLimited(headers);
  if (body.data) return withErrors(body.data, body.errors);
  const detail = body.errors?.[0]?.message ?? "no data";
  return { ok: false, kind: "failed", message: `GitHub couldn't answer: ${detail}` };
};

export async function graphql<T>(
  token: string,
  request: { query: string; variables?: Record<string, unknown> },
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<T>> {
  let res: Response;
  try {
    res = await fetchFn(GRAPHQL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "okaybox",
      },
      body: JSON.stringify(request),
    });
  } catch (error) {
    return { ok: false, kind: "offline", message: `Couldn't reach GitHub: ${messageOf(error)}` };
  }
  if (!res.ok) return httpFailure(res);
  try {
    return bodyResult((await res.json()) as GraphqlBody<T>, res.headers);
  } catch (error) {
    return {
      ok: false,
      kind: "failed",
      message: `GitHub sent an unreadable answer: ${messageOf(error)}`,
    };
  }
}

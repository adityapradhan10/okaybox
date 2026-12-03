import { describe, expect, it } from "vitest";

import { OAUTH_CLIENT_ID, pollForToken, requestDeviceCode, type DeviceCode } from "./deviceFlow.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const code: DeviceCode = {
  deviceCode: "dev-1",
  userCode: "ABCD-1234",
  verificationUri: "https://github.com/login/device",
  expiresIn: 900,
  interval: 5,
};

describe("requestDeviceCode", () => {
  it("asks for repo and read:org with the public client ID", async () => {
    let sent: { url: string; body: string } | null = null;
    const fetchFn: typeof fetch = async (url, init) => {
      sent = { url: String(url), body: String(init?.body) };
      return json({
        device_code: "dev-1",
        user_code: "ABCD-1234",
        verification_uri: "https://github.com/login/device",
        expires_in: 900,
        interval: 5,
      });
    };
    expect(await requestDeviceCode(fetchFn)).toEqual({ ok: true, code });
    expect(sent).toEqual({
      url: "https://github.com/login/device/code",
      body: `client_id=${OAUTH_CLIENT_ID}&scope=repo+read%3Aorg`,
    });
  });

  it("defaults the interval to 5 seconds", async () => {
    const answer = json({
      device_code: "d",
      user_code: "u",
      verification_uri: "v",
      expires_in: 900,
    });
    const result = await requestDeviceCode(async () => answer);
    expect(result).toMatchObject({ ok: true, code: { interval: 5 } });
  });

  it.each([
    [
      "GitHub refuses",
      json({ error: "device_flow_disabled", error_description: "Device flow is off" }),
      "Device flow is off",
    ],
    ["the answer is unexpected", json({}), "an unexpected answer"],
  ])("explains when %s", async (_case, response, says) => {
    const result = await requestDeviceCode(async () => response);
    expect(result.ok ? "" : result.message).toContain(says);
  });

  it("explains when GitHub can't be reached", async () => {
    const result = await requestDeviceCode(async () => {
      throw new TypeError("fetch failed");
    });
    expect(result).toEqual({ ok: false, message: "Couldn't reach GitHub: fetch failed" });
  });
});

/** Answers each poll in turn and records how long the poller slept. */
function script(answers: Array<Response | Error>) {
  const sleeps: number[] = [];
  let clock = 0;
  return {
    sleeps,
    options: {
      code,
      now: () => clock,
      sleep: async (ms: number) => {
        sleeps.push(ms);
        clock += ms;
      },
      fetchFn: (async () => {
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return next ?? json({ error: "authorization_pending" });
      }) as typeof fetch,
    },
  };
}

describe("pollForToken", () => {
  it("waits the interval between polls until approved", async () => {
    const { sleeps, options } = script([
      json({ error: "authorization_pending" }),
      json({ access_token: "gho_new", token_type: "bearer" }),
    ]);
    expect(await pollForToken(options)).toEqual({ ok: true, token: "gho_new" });
    expect(sleeps).toEqual([5000, 5000]);
  });

  it("slows down when GitHub asks, using its interval or adding 5 seconds", async () => {
    const { sleeps, options } = script([
      json({ error: "slow_down", interval: 10 }),
      json({ error: "slow_down" }),
      json({ access_token: "gho_new" }),
    ]);
    await pollForToken(options);
    expect(sleeps).toEqual([5000, 10000, 15000]);
  });

  it("retries after a network failure", async () => {
    const { options } = script([new TypeError("offline"), json({ access_token: "gho_new" })]);
    expect(await pollForToken(options)).toEqual({ ok: true, token: "gho_new" });
  });

  it.each([
    ["expired_token", "expired"],
    ["access_denied", "denied"],
    ["incorrect_device_code", "failed"],
  ])("stops on %s", async (error, reason) => {
    const { options } = script([json({ error })]);
    expect(await pollForToken(options)).toMatchObject({ ok: false, reason });
  });

  it("stops when the code expires without an answer", async () => {
    const { sleeps, options } = script([]);
    expect(await pollForToken(options)).toMatchObject({ ok: false, reason: "expired" });
    expect(sleeps.length).toBe(180);
  });

  it("stops when cancelled", async () => {
    const { options } = script([]);
    let polls = 0;
    const result = await pollForToken({ ...options, isCancelled: () => ++polls > 2 });
    expect(result).toMatchObject({ ok: false, reason: "cancelled" });
  });
});

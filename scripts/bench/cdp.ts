// A minimal Chrome DevTools Protocol client over Node's built-in WebSocket, for the app benchmark.

interface Reply {
  id?: number;
  result?: unknown;
  error?: { message: string };
}

type Waiting = Map<number, { resolve(value: unknown): void; reject(error: Error): void }>;

/** Settles the command a reply answers. Events have no id and are ignored. */
export function settle(waiting: Waiting, reply: Reply): void {
  const command = reply.id === undefined ? undefined : waiting.get(reply.id);
  if (!command || reply.id === undefined) return;
  waiting.delete(reply.id);
  if (reply.error) command.reject(new Error(reply.error.message));
  else command.resolve(reply.result);
}

export interface Cdp {
  send(method: string, params?: object): Promise<unknown>;
  close(): void;
}

export async function connect(url: string): Promise<Cdp> {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error(`Can't connect to ${url}`)), {
      once: true,
    });
  });
  const waiting: Waiting = new Map();
  socket.addEventListener("message", (event) =>
    settle(waiting, JSON.parse(String(event.data)) as Reply),
  );
  let next = 0;
  return {
    send(method, params = {}) {
      next += 1;
      const id = next;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
    },
    close: () => socket.close(),
  };
}

/** Runs `expression` in the page and returns its value. */
export async function evaluate<T>(page: Cdp, expression: string): Promise<T> {
  const { result, exceptionDetails } = (await page.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })) as { result: { value: T }; exceptionDetails?: { text: string } };
  if (exceptionDetails) throw new Error(`In the page: ${exceptionDetails.text}`);
  return result.value;
}

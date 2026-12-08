// The post sheet's state for the open PR: the kind of review, the summary and how the last post
// went. Each PR keeps its own, so closing the sheet or leaving the PR loses no writing. Only `send`
// and `sendAgain` reach GitHub, and main sends exactly what the sheet shows or nothing. When a try
// that lost its connection may have landed, `send` stops and the viewer answers with `markPosted` or
// `sendAgain`.
import type {
  DesktopBridge,
  NewReview,
  PostReviewInput,
  PullRequestRef,
  ReviewEvent,
} from "@okaybox/contracts";
import { draftText } from "@okaybox/shared";

import { keyOf } from "../pr/prModel.ts";
import type { ReviewView } from "../review/view.ts";
import { createStore, type Store } from "../store.ts";
import { missingIn, sendableIn } from "./format.ts";

export interface PostView {
  event: ReviewEvent;
  /** The commit on screen when the sheet opened: the only one it posts on. */
  headSha: string | null;
  /** Written only by the viewer. */
  summary: string;
  sending: boolean;
  /** Why the last post failed. */
  error: string | null;
  /**
   * A try lost its connection and may have landed: the viewer's reviews on the PR since. Nothing is
   * sent until they say whether it's on GitHub.
   */
  unsure: NewReview[] | null;
  /** The review that was just posted, until the notice goes. */
  posted: Posted | null;
}

export interface Posted {
  /** The review on GitHub; null when the viewer marked one okaybox couldn't find. */
  url: string | null;
  /** Sent now, an earlier try that turned out to have landed, or one the viewer said had. */
  how: "sent" | "earlier" | "marked";
}

/** There's something to say about a post: it's on its way, it failed, it worked, or it may have. */
export const hasNews = ({ sending, error, unsure, posted }: PostView) =>
  sending || error !== null || unsure !== null || posted !== null;

const EMPTY: PostView = {
  event: "COMMENT",
  headSha: null,
  summary: "",
  sending: false,
  error: null,
  unsure: null,
  posted: null,
};

export interface PostModel {
  store: Store<PostView>;
  /** Tells the sheet which PR is open. */
  follow(ref: PullRequestRef | null): void;
  /** The sheet opened: it posts on the commit on screen now, and on no other. */
  opened(): void;
  /** Comment, approve or request changes. Nothing is sent. */
  choose(event: ReviewEvent): void;
  write(summary: string): void;
  /** Posts what the sheet shows, unless something is missing or the last try may have landed. */
  send(): Promise<void>;
  /** The last try may have landed, and the viewer says it didn't: posts what the sheet shows. */
  sendAgain(): Promise<void>;
  /** The last try may have landed, and the viewer says it did. Nothing is sent. */
  markPosted(): Promise<void>;
  /** The viewer has seen how the last post went. Closing the question decides nothing. */
  dismiss(): void;
  /** Forgets every PR's sheet, for a new viewer. */
  reset(): void;
}

export function createPostModel(deps: {
  post: DesktopBridge["drafts"]["post"];
  markPosted: DesktopBridge["drafts"]["markPosted"];
  /** The open PR's AI review section, whose approved drafts are sent. */
  review(): ReviewView;
  /** A review is on GitHub now. */
  done(ref: PullRequestRef): void;
}): PostModel {
  const store = createStore<PostView>(EMPTY);
  const views = new Map<string, PostView>();
  /** The summary last sent, per PR, to know it went out when an earlier try turns out to have landed. */
  const tried = new Map<string, string>();
  let open: PullRequestRef | null = null;

  const patchAt = (ref: PullRequestRef, change: Partial<PostView>) => {
    const key = keyOf(ref);
    const view = views.get(key);
    if (!view) return;
    const next = { ...view, ...change };
    views.set(key, next);
    if (open && keyOf(open) === key) store.set(next);
  };
  const patch = (change: Partial<PostView>) => {
    if (open) patchAt(open, change);
  };

  /** What the sheet shows, as main takes it; null when it can't be sent now. */
  const shown = (ref: PullRequestRef): PostReviewInput | null => {
    const { event, summary, sending, headSha } = store.get();
    const review = deps.review();
    if (sending || headSha === null || missingIn(store.get(), review)) return null;
    const drafts = sendableIn(review).map((draft) => ({ id: draft.id, text: draftText(draft) }));
    return { ref, event, summary, headSha, drafts };
  };

  const landed = (ref: PullRequestRef, posted: Posted, lastTried: string | undefined) => {
    const now = views.get(keyOf(ref))?.summary ?? "";
    // What the viewer wrote since isn't on GitHub, so it stays.
    const summary = now === lastTried ? "" : now;
    patchAt(ref, { sending: false, posted, summary });
    deps.done(ref);
  };

  /** Sends `input`, and says how it went. */
  async function sendNow(ref: PullRequestRef, input: PostReviewInput) {
    const before = tried.get(keyOf(ref));
    patch({ sending: true, error: null, unsure: null, posted: null });
    const result = await deps.post(input);
    if (!result.ok) {
      tried.set(keyOf(ref), input.summary);
      return patchAt(ref, { sending: false, error: result.error.message });
    }
    const { value } = result;
    if (value.kind === "unsure") return patchAt(ref, { sending: false, unsure: value.reviews });
    // An earlier try landed instead of this one, with the summary it had.
    const how = value.earlier ? "earlier" : "sent";
    landed(ref, { url: value.url, how }, value.earlier ? before : input.summary);
  }

  /** The question is open on the PR on screen, and nothing is on its way. */
  const asking = () => {
    const { unsure, sending } = store.get();
    return open !== null && unsure !== null && !sending ? { ref: open, unsure } : null;
  };

  return {
    store,
    follow(ref) {
      if (ref && open && keyOf(ref) === keyOf(open)) return;
      open = ref;
      if (!ref) return store.set(EMPTY);
      const view = views.get(keyOf(ref)) ?? EMPTY;
      views.set(keyOf(ref), view);
      store.set(view);
    },
    opened: () => patch({ headSha: deps.review().headSha }),
    choose: (event) => {
      if (!store.get().sending) patch({ event, posted: null });
    },
    write: (summary) => patch({ summary }),
    async send() {
      const ref = open;
      const input = ref && shown(ref);
      // A repeated Enter must not send again while the viewer is being asked.
      if (!ref || !input || store.get().unsure) return;
      await sendNow(ref, input);
    },
    async sendAgain() {
      const now = asking();
      const input = now && shown(now.ref);
      if (now && input) await sendNow(now.ref, { ...input, sendAgain: true });
    },
    async markPosted() {
      const now = asking();
      if (!now) return;
      patch({ sending: true, error: null });
      const result = await deps.markPosted(now.ref);
      if (!result.ok) return patchAt(now.ref, { sending: false, error: result.error.message });
      // Only one new review can be the lost one for sure; with none or several, no link.
      const url = now.unsure.length === 1 ? (now.unsure[0]?.url ?? null) : null;
      patchAt(now.ref, { unsure: null });
      landed(now.ref, { url, how: "marked" }, tried.get(keyOf(now.ref)));
    },
    dismiss: () => patch({ error: null, unsure: null, posted: null }),
    reset() {
      views.clear();
      tried.clear();
      open = null;
      store.set(EMPTY);
    },
  };
}

import type { PostReviewInput, PostReviewResult, Result } from "@okaybox/contracts";
import { describe, expect, it, vi } from "vitest";

import { draft, ref } from "../review/fixtures.test-support.ts";
import { EMPTY } from "../review/view.ts";
import { createPostModel, hasNews } from "./postModel.ts";

const posted = (earlier = false): Result<PostReviewResult> => ({
  ok: true,
  value: { kind: "posted", url: "u", earlier },
});
const unsure = (urls: string[] = []): Result<PostReviewResult> => ({
  ok: true,
  value: {
    kind: "unsure",
    reviews: urls.map((url) => ({ url, state: "COMMENTED", submittedAt: null, comments: 1 })),
  },
});
const failed: Result<never> = { ok: false, error: { code: "github_error", message: "Lost" } };

function setup() {
  const post = vi.fn<(input: PostReviewInput) => Promise<Result<PostReviewResult>>>();
  post.mockResolvedValue(posted());
  const done = vi.fn();
  const markPosted = vi.fn<() => Promise<Result<void>>>(async () => ({
    ok: true,
    value: undefined,
  }));
  const drafts = [draft("a", { status: "approved", suggestion: "x" }), draft("b")];
  const model = createPostModel({
    post,
    markPosted,
    review: () => ({ ...EMPTY, headSha: "h1", drafts }),
    done,
  });
  model.follow(ref());
  model.opened();
  return { model, post, markPosted, done, view: model.store.get };
}

describe("the post sheet", () => {
  it("sends what it shows: approved drafts with their text, and the summary", async () => {
    const { model, post, done, view } = setup();
    model.write("Hi");
    await model.send();
    expect(post).toHaveBeenCalledExactlyOnceWith({
      ref: ref(),
      event: "COMMENT",
      summary: "Hi",
      headSha: "h1",
      drafts: [{ id: "a", text: "a body\n\n```suggestion\nx\n```" }],
    });
    expect(view()).toMatchObject({
      summary: "",
      sending: false,
      posted: { url: "u", how: "sent" },
    });
    expect(done).toHaveBeenCalledExactlyOnceWith(ref());
    model.dismiss();
    expect(view().posted).toBeNull();
  });

  it("sends nothing while something is missing, or twice at once", async () => {
    const { model, post } = setup();
    model.choose("REQUEST_CHANGES");
    await model.send();
    expect(post).not.toHaveBeenCalled();
    model.choose("APPROVE");
    const first = model.send();
    model.choose("COMMENT");
    expect(model.store.get().event).toBe("APPROVE");
    await Promise.all([first, model.send()]);
    expect(post).toHaveBeenCalledOnce();
  });

  it("keeps everything after a failure, per PR", async () => {
    const { model, post, done, view } = setup();
    post.mockResolvedValue(failed);
    model.write("Hi");
    const sending = model.send();
    model.follow(ref(2));
    await sending;
    expect(view()).toMatchObject({ summary: "", error: null });
    model.follow(ref());
    expect(view()).toMatchObject({ summary: "Hi", error: "Lost", sending: false });
    expect(done).not.toHaveBeenCalled();
    model.reset();
    model.follow(ref());
    expect(view().summary).toBe("");
  });

  it("when a lost try had landed, drops the summary it had and keeps one written since", async () => {
    const { model, post, view } = setup();
    const lose = async (then: string) => {
      post.mockResolvedValueOnce(failed).mockResolvedValueOnce(posted(true));
      model.write("Hi");
      await model.send();
      model.write(then);
      await model.send();
      return view().summary;
    };
    expect(await lose("Hi")).toBe("");
    expect(await lose("Hi, and more")).toBe("Hi, and more");
  });

  it("asks when the last try may have landed, and a second send asks nothing of GitHub", async () => {
    const { model, post, markPosted, done, view } = setup();
    post.mockResolvedValueOnce(unsure(["r1"]));
    await model.send();
    expect(view()).toMatchObject({ sending: false, unsure: [{ url: "r1" }], posted: null });
    expect(hasNews(view())).toBe(true);
    await model.send();
    expect(post).toHaveBeenCalledOnce();
    expect(done).not.toHaveBeenCalled();
    model.dismiss();
    expect(view().unsure).toBeNull();
    expect(hasNews(view())).toBe(false);
    await model.markPosted();
    await model.sendAgain();
    expect(markPosted).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledOnce();
  });

  it("sends again only when told, with sendAgain", async () => {
    const { model, post, view } = setup();
    post.mockResolvedValueOnce(unsure());
    await model.send();
    await model.sendAgain();
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ sendAgain: true }));
    expect(view()).toMatchObject({ unsure: null, posted: { url: "u", how: "sent" } });
  });

  it("marks it posted when told, linking the review only when there's one to link", async () => {
    const { model, post, markPosted, done, view } = setup();
    post.mockResolvedValueOnce(failed).mockResolvedValueOnce(unsure(["r1"]));
    model.write("Hi");
    await model.send();
    await model.send();
    await model.markPosted();
    expect(markPosted).toHaveBeenCalledExactlyOnceWith(ref());
    expect(view()).toMatchObject({
      unsure: null,
      summary: "",
      posted: { url: "r1", how: "marked" },
    });
    expect(done).toHaveBeenCalledOnce();
    post.mockResolvedValueOnce(unsure(["r1", "r2"]));
    await model.send();
    await model.markPosted();
    expect(view().posted).toEqual({ url: null, how: "marked" });
    post.mockResolvedValueOnce(unsure());
    markPosted.mockResolvedValueOnce(failed);
    await model.send();
    await model.markPosted();
    expect(view()).toMatchObject({ error: "Lost", unsure: [], sending: false });
  });
});

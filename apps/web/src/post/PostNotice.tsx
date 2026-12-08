// The bar over the PR that says how a post went once the sheet is closed: posting, posted with a
// link to the review, why it failed, or that the last try may have landed.

import { useEffect } from "react";

import { overlay } from "../keyboard/overlay.ts";
import pr from "../pr/PullRequest.module.css";
import { useStoreValue } from "../store.ts";
import { Button } from "../ui/Button.tsx";
import { LinkButton } from "../ui/LinkButton.tsx";
import { hasNews, type Posted, type PostView } from "./postModel.ts";
import { post, usePostView } from "./session.ts";
import { tip } from "../ui/tip.ts";

/** How long "Review posted" stays. */
const SHOWN = 10_000;

const SAID: Record<Posted["how"], string> = {
  sent: "Review posted.",
  earlier: "Your last try had reached GitHub after all, so nothing was sent now.",
  marked: "Its drafts are marked posted. Nothing was sent.",
};

function Done({ posted }: { posted: Posted }) {
  useEffect(() => {
    const timer = setTimeout(post.dismiss, SHOWN);
    return () => clearTimeout(timer);
  }, [posted]);
  return (
    <>
      {SAID[posted.how]}
      {posted.url ? (
        <LinkButton variant="ghost" href={posted.url} {...tip("View on GitHub", "pr.openOnGitHub")}>
          View on GitHub
        </LinkButton>
      ) : null}
    </>
  );
}

const OpenSheet = () => <Button onClick={() => overlay.open("post")}>Open the review</Button>;

function Failed({ error }: { error: string }) {
  return (
    <>
      {error}
      <OpenSheet />
    </>
  );
}

function Unsure() {
  return (
    <>
      Your last try may have reached GitHub. Nothing is sent until you say whether it did.
      <OpenSheet />
    </>
  );
}

function Said({ view }: { view: PostView }) {
  if (view.sending) return "Posting your review…";
  if (view.error) return <Failed error={view.error} />;
  if (view.unsure) return <Unsure />;
  return view.posted ? <Done posted={view.posted} /> : null;
}

/** The live region is always there, so what appears in it is announced. */
export function PostNotice() {
  const view = usePostView();
  const sheet = useStoreValue(overlay.store, (open) => open?.kind === "post");
  return (
    <div role="status">
      {sheet || !hasNews(view) ? null : (
        <div className={pr.newCommits}>
          <Said view={view} />
        </div>
      )}
    </div>
  );
}

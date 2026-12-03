// Review threads as the PR detail query returns them, mapped for the renderer.
import type { ReviewThread } from "@okaybox/contracts";

export interface Login {
  login: string;
  /** Asked for where the PR screen shows the person. */
  avatarUrl?: string;
}

export interface ThreadNode {
  isResolved: boolean;
  isOutdated: boolean;
  path: string;
  line: number | null;
  diffSide: "LEFT" | "RIGHT";
  comments: {
    totalCount: number;
    nodes: Array<{ author: Login | null; body: string; createdAt: string; url: string } | null>;
  };
}

export const present = <T>(nodes: Array<T | null>): T[] => nodes.filter((node) => node !== null);

/** A comment's markdown, with GitHub's CRLF line ends made plain. */
const markdown = (body: string) => body.replace(/\r\n/g, "\n");

export function toThread(node: ThreadNode): ReviewThread | null {
  const [first, ...later] = present(node.comments.nodes);
  if (!first) return null;
  return {
    author: first.author?.login ?? "ghost",
    ...(first.author?.avatarUrl ? { avatarUrl: first.author.avatarUrl } : {}),
    path: node.path,
    line: node.line,
    side: node.diffSide,
    resolved: node.isResolved,
    outdated: node.isOutdated,
    body: markdown(first.body),
    createdAt: first.createdAt,
    replies: Math.max(0, node.comments.totalCount - 1),
    firstReplies: later.map((reply) => ({
      author: reply.author?.login ?? "ghost",
      body: markdown(reply.body),
      createdAt: reply.createdAt,
    })),
    url: first.url,
  };
}

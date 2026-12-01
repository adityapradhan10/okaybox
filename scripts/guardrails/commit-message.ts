// commit-msg hook: a plain sentence as the subject, as "Git" in AGENTS.md asks. Run by lefthook
// with the path of the message file; exits non-zero with the reasons when a rule is broken.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** What is wrong with a commit message, as it sits in git's message file. Empty when it's fine. */
export function commitMessageProblems(raw: string): string[] {
  // `git commit -v` appends the diff below a scissors line; git drops everything from there on.
  const lines = (raw.split(/^# -+ >8 -+$/m)[0] ?? "")
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .map((line) => line.trimEnd());
  while (lines[0] === "") lines.shift();
  const [subject = "", second = ""] = lines;

  return [
    subject === "" && "The message is empty.",
    subject.length > 72 && `The first line is ${subject.length} characters; keep it to 72.`,
    /^[a-z]+(\(.+\))?!?:/.test(subject) &&
      "Drop the prefix (feat:, fix:, ...); write a plain sentence.",
    second !== "" && "Leave a blank line between the first line and the body.",
  ].filter((problem) => typeof problem === "string");
}

function main(): void {
  const problems = commitMessageProblems(readFileSync(process.argv[2] ?? "", "utf8"));
  if (problems.length > 0) {
    console.error(`Commit message rejected:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

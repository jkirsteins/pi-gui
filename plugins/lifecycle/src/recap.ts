import { codeSpan, oneLine } from "./ask.ts";
import type { TaskState } from "./state.ts";

export const RECAP_LIMIT = 800;

export interface PullRequest {
  number: number;
  title?: string;
  url?: string;
}

const SAFE_LINK = /^https:\/\/[^\s()<>\\]+$/;

/** The pull request fields of a parsed `gh pr view` reply; undefined without a positive integer number. */
export function toPullRequest(value: unknown): PullRequest | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as { number?: unknown; title?: unknown; url?: unknown };
  const number = raw.number;
  if (typeof number !== "number" || !Number.isInteger(number) || number <= 0) return undefined;
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const url = typeof raw.url === "string" && SAFE_LINK.test(raw.url) ? raw.url : "";
  return { number, ...(title ? { title } : {}), ...(url ? { url } : {}) };
}

/** Reads `gh pr view --json number,title,url,...` output; undefined without a positive integer number. */
export function readPullRequest(json: string): PullRequest | undefined {
  try {
    return toPullRequest(JSON.parse(json));
  } catch {
    return undefined;
  }
}

/** Shows `value` as literal text in markdown: one line, every ASCII punctuation mark but "-" escaped. */
function markdownText(value: string): string {
  return oneLine(value).replace(/[!-,./:-@[-`{-~]/g, "\\$&");
}

/** The facts the plugin knows about the task, then the lead's summary. Markdown. */
export function recapBody(state: TaskState, pr: PullRequest | undefined): string {
  const facts: string[] = [];
  if (state.taskName) facts.push(`- **Task:** ${markdownText(state.taskName)}`);
  if (pr) {
    // Only text inside the link label is safe from autolinks, so a title needs a link.
    const title = pr.title ? ` ${markdownText(pr.title)}` : "";
    facts.push(
      pr.url
        ? `- **Pull request:** [#${pr.number}${title}](${pr.url})`
        : `- **Pull request:** #${pr.number}`,
    );
  }
  if (state.backlogTask) facts.push(`- **Backlog task:** ${markdownText(state.backlogTask)}`);
  if (state.kind === "plan") facts.push("- **Contract:** Plan");
  else if (state.change)
    facts.push(`- **Contract:** OpenSpec change ${codeSpan(oneLine(state.change))}`);
  if (state.stage === "done") {
    const ended =
      state.outcome === "closed"
        ? "Closed"
        : state.outcome === "completed"
          ? "Completed"
          : "Merged";
    facts.push(`- **Ended as:** ${ended}`);
  }
  const lines = facts.join("\n");
  if (!state.summary) return lines;
  return lines ? `${lines}\n\n${state.summary}` : state.summary;
}

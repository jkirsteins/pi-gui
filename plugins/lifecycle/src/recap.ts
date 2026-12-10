import type { TaskState } from "./state.ts";

export const RECAP_LIMIT = 800;

export interface PullRequest {
  number: number;
  title?: string;
  url?: string;
}

/** Reads `gh pr view --json number,title,url,...` output; undefined without a positive integer number. */
export function readPullRequest(json: string): PullRequest | undefined {
  let raw: { number?: unknown; title?: unknown; url?: unknown } | null;
  try {
    raw = JSON.parse(json) as typeof raw;
  } catch {
    return undefined;
  }
  const number = raw?.number;
  if (typeof number !== "number" || !Number.isInteger(number) || number <= 0) return undefined;
  const title = typeof raw?.title === "string" ? raw.title.trim() : "";
  const url = typeof raw?.url === "string" && raw.url.startsWith("https://") ? raw.url : "";
  return { number, ...(title ? { title } : {}), ...(url ? { url } : {}) };
}

/** The facts the plugin knows about the task, then the lead's summary. Markdown. */
export function recapBody(state: TaskState, pr: PullRequest | undefined): string {
  const facts: string[] = [];
  if (state.taskName) facts.push(`- **Task:** ${state.taskName}`);
  if (pr) {
    const link = pr.url ? `[#${pr.number}](${pr.url})` : `#${pr.number}`;
    facts.push(`- **Pull request:** ${link}${pr.title ? ` ${pr.title}` : ""}`);
  }
  if (state.backlogTask) facts.push(`- **Backlog task:** ${state.backlogTask}`);
  if (state.kind === "plan") facts.push("- **Contract:** Plan");
  else if (state.change) facts.push(`- **Contract:** OpenSpec change \`${state.change}\``);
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

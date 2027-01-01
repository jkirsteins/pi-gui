/** The app pushes each thread's pull requests on this event; see `task-pull-requests`. */
export const PULL_REQUESTS_EVENT = "pi-gui:pull-requests";

export interface PullRequestLink {
  readonly number: number;
  readonly url: string;
}

const GITHUB_URL = /^https:\/\/github\.com\/[^\s()<>\\]+$/;

/** The pull requests in an app push for `sessionId`; undefined for another thread or no list. */
export function pushedPullRequests(
  data: unknown,
  sessionId: string,
): PullRequestLink[] | undefined {
  if (!data || typeof data !== "object") return undefined;
  const push = data as { sessionId?: unknown; pullRequests?: unknown };
  if (push.sessionId !== sessionId || !Array.isArray(push.pullRequests)) return undefined;
  const links: PullRequestLink[] = [];
  for (const item of push.pullRequests as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const { number, url } = item as { number?: unknown; url?: unknown };
    if (typeof number !== "number" || !Number.isInteger(number) || number <= 0) continue;
    if (typeof url !== "string" || !GITHUB_URL.test(url)) continue;
    links.push({ number, url });
  }
  return links;
}

/** The task's pull request as the app pushed it: the one with the highest number. */
export function latestPullRequest(links: readonly PullRequestLink[]): PullRequestLink | undefined {
  return links.reduce<PullRequestLink | undefined>(
    (best, item) => (!best || item.number > best.number ? item : best),
    undefined,
  );
}

/** A card's body: the task's pull request as a link, then the summary. Empty when both are missing. */
export function cardBody(
  pullRequests: readonly PullRequestLink[],
  summary: string | undefined,
  number?: number,
  waivedStage?: string,
  leftQueue?: boolean,
  leaves?: number,
  conflictPending?: boolean,
): string {
  const pr =
    number === undefined
      ? latestPullRequest(pullRequests)
      : pullRequests.find((item) => item.number === number);
  return [
    pr ? `[#${pr.number}](${pr.url})` : "",
    conflictPending
      ? "This pull request conflicts with its base branch, and its required checks have not passed on this commit."
      : "",
    summary?.trim() ?? "",
    leftQueue
      ? [
          "This pull request left the merge queue before it merged: it was removed, or the queue was off. A Merge option puts it in the queue again.",
          leaves ? `Times this task left the queue: ${leaves}.` : "",
        ]
          .filter(Boolean)
          .join(" ")
      : "",
    waivedStage ? `Local scenario checks were waived by the user in stage ${waivedStage}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

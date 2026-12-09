const GH_PR_CREATE = /(?:^|[\s;&|(])gh\s+(?:(?:-R|--repo)(?:\s+|=)\S+\s+)?pr\s+create(?=\s|$)/;

export const PULL_REQUEST_URL =
  /https:\/\/[A-Za-z0-9.-]+\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?!\d)/g;

export function runsGhPrCreate(command: string): boolean {
  return GH_PR_CREATE.test(command);
}

/** Pull request URLs printed by a `gh pr create` command, in order and without duplicates. */
export function createdPullRequestUrls(command: string, output: string): string[] {
  if (!runsGhPrCreate(command)) return [];
  return [...new Set(output.match(PULL_REQUEST_URL) ?? [])];
}

export function parsePullRequestUrl(
  url: string,
): { readonly repository: string; readonly number: number } | undefined {
  const match = new RegExp(PULL_REQUEST_URL.source).exec(url);
  if (!match || match[0] !== url) return undefined;
  return { repository: `${match[1]}/${match[2]}`, number: Number(match[3]) };
}

import { writeFileSync } from "node:fs";
import { join } from "node:path";

/** Turns `gh pr view` JSON with a `statusCheckRollup` into the `gh api graphql` answer for it. */
export function graphqlAnswer(prViewJson: string, required?: readonly string[]): string {
  const pr = JSON.parse(prViewJson) as {
    state?: string;
    isDraft?: boolean;
    mergeable?: string;
    baseRefName?: string;
    headRefOid?: string;
    statusCheckRollup?: Record<string, unknown>[];
  };
  const checks = (pr.statusCheckRollup ?? []).map((check) => ({
    __typename: typeof check.state === "string" ? "StatusContext" : "CheckRun",
    ...(typeof check.state === "string" ? { context: "status" } : { name: "check" }),
    isRequired: true,
    ...check,
  }));
  const names =
    required ??
    checks
      .filter((check) => check.isRequired)
      .map((check) => {
        const named = check as Record<string, unknown>;
        return String(named.name ?? named.context);
      });
  return JSON.stringify([
    {
      data: {
        repository: {
          pullRequest: {
            state: pr.state,
            isDraft: pr.isDraft,
            mergeable: pr.mergeable,
            baseRefName: pr.baseRefName ?? "main",
            headRefOid: pr.headRefOid ?? "head",
            baseRef: {
              branchProtectionRule: null,
              refUpdateRule: { requiredStatusCheckContexts: [...new Set(names)] },
              rules: { nodes: [] },
            },
            statusCheckRollup: { contexts: { pageInfo: { hasNextPage: false }, nodes: checks } },
          },
        },
      },
    },
  ]);
}

/** Writes what a fake `gh` in `dir` answers: `gh pr view` and `gh api graphql`. */
export function writeReplies(dir: string, prViewJson: string, required?: readonly string[]): void {
  const pr = JSON.parse(prViewJson) as { number?: number };
  const number = pr.number ?? 1;
  const url = `https://github.com/acme/widgets/pull/${number}`;
  writeFileSync(join(dir, "reply.json"), JSON.stringify({ url, ...pr, number }));
  writeFileSync(join(dir, "graphql.json"), graphqlAnswer(prViewJson, required));
}

/** The body of that fake `gh`. */
export const answerScript = (dir: string): string =>
  `if [ "$1" = api ]; then cat "${join(dir, "graphql.json")}"; else cat "${join(dir, "reply.json")}"; fi\n`;

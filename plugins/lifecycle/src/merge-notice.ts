const MAX_SUMMARY = 160;
// The phone's body limit, NOTICE_BODY_CHARS in crates/pi-remote-protocol/src/notice.rs.
export const NOTICE_BODY_CHARS = 240;

export function mergeLine(input: {
  pr: number;
  base: string;
  workflow: boolean;
  summary: string | undefined;
  question?: string;
}): string {
  const who = input.workflow ? "on the workflow's standing approval" : "by the lead's decision";
  const line = `PR #${input.pr} merged into ${input.base} ${who}.`;
  const tail = input.question ? ` ${input.question}` : "";
  const first = input.summary?.split("\n")[0]?.trim();
  if (!first) return `${line}${tail}`;
  const budget = Math.min(MAX_SUMMARY, NOTICE_BODY_CHARS - line.length - 1 - tail.length);
  if (first.length <= budget) return `${line} ${first}${tail}`;
  if (budget < 4) return `${line}${tail}`;
  return `${line} ${first.slice(0, budget - 3)}...${tail}`;
}

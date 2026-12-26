const MAX_SUMMARY = 160;

export function mergeLine(input: {
  pr: number;
  base: string;
  workflow: boolean;
  summary: string | undefined;
}): string {
  const who = input.workflow ? "on the workflow's standing approval" : "by the lead's decision";
  const line = `PR #${input.pr} merged into ${input.base} ${who}.`;
  const first = input.summary?.split("\n")[0]?.trim();
  if (!first) return line;
  const cut = first.length > MAX_SUMMARY ? `${first.slice(0, MAX_SUMMARY - 3)}...` : first;
  return `${line} ${cut}`;
}

const MAX_SUMMARY = 160;
// The phone's body limit, NOTICE_BODY_CHARS in crates/pi-remote-protocol/src/notice.rs.
export const NOTICE_BODY_CHARS = 240;

const cut = (text: string, limit: number) =>
  text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - 3))}...`;

export function mergeLine(input: {
  pr: number;
  base: string;
  workflow: boolean;
  summary: string | undefined;
  doneTask?: string;
}): string {
  const who = input.workflow ? "on the workflow's standing approval" : "by the lead's decision";
  const line = `PR #${input.pr} merged into ${input.base} ${who}.`;
  let tail = "";
  if (input.doneTask !== undefined) {
    const room = NOTICE_BODY_CHARS - line.length - " Mark  done?".length;
    tail = ` Mark ${cut(input.doneTask, room >= 4 ? room : 4)} done?`;
  }
  const first = input.summary?.split("\n")[0]?.trim();
  let result = `${line}${tail}`;
  if (first) {
    const budget = Math.min(MAX_SUMMARY, NOTICE_BODY_CHARS - line.length - 1 - tail.length);
    if (budget >= 4) result = `${line} ${cut(first, budget)}${tail}`;
  }
  return cut(result, NOTICE_BODY_CHARS);
}

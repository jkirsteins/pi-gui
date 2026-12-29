export const FAILURE_SUMMARY_MAX_CHARS = 200;

const DISK_FULL = /no space left on device|ENOSPC/i;

/** A short plain line for a failed setup step's raw error. */
export function summarizeFailure(raw: string): string {
  if (DISK_FULL.test(raw)) return "Disk full: free up space on your Mac.";
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const rest = lines.filter((line) => !line.startsWith("Command failed:"));
  const pick = rest.find((line) => /^(fatal|error):/i.test(line)) ?? rest[0] ?? lines[0] ?? "";
  const chars = Array.from(pick);
  return chars.length > FAILURE_SUMMARY_MAX_CHARS
    ? `${chars.slice(0, FAILURE_SUMMARY_MAX_CHARS - 3).join("")}...`
    : pick;
}

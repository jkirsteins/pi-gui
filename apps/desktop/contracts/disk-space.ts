import type { DesktopAppState } from "./desktop-state";
import { LimitTone } from "../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { LimitStatusLine } from "./limit-status";

export type DiskSpace = NonNullable<DesktopAppState["diskSpace"]>;

/** Under 10 GB one decimal ("8.0 GB"), else whole GB ("40 GB"), both rounded down. */
export function formatFreeSpace(bytes: number): string {
  const gb = Math.max(0, bytes) / 1_000_000_000;
  if (gb < 10) {
    return `${(Math.floor(gb * 10) / 10).toFixed(1)} GB`;
  }
  return `${Math.floor(gb)} GB`;
}

export function diskSpaceLine(space: DiskSpace): LimitStatusLine {
  const free = formatFreeSpace(space.freeBytes);
  if (space.level === "low") {
    return {
      tone: LimitTone.Warning,
      title: `Low disk space: ${free} free`,
      detail: `Scheduled runs, reviewers and babysitters wait until ${space.resumeAtGb} GB is free.`,
    };
  }
  return {
    tone: LimitTone.Error,
    title: `Disk almost full: ${free} free`,
    detail: `Running threads were stopped. Nothing new starts until ${space.resumeAtGb} GB is free. Free up space on your Mac.`,
  };
}

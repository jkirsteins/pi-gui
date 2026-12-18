import type { Timestamp } from "@pi-gui/session-driver";
import {
  LimitTone,
  type LimitLine,
} from "../../../crates/pi-remote-protocol/generated/pi-remote-protocol";

export interface ProviderLimitStatus {
  readonly provider: string;
  readonly kind: "refused" | "extraUsage";
  readonly resetsAt?: Timestamp;
  readonly model?: string;
  readonly stoppedThreads: number;
}

/** One line of the limit status, as the sidebar and the phone show it. */
export type LimitStatusLine = LimitLine;

/** Coarse "1 d 16 h" / "2 hr 57 min" for plan-limit resets, like Claude's hover. */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} hr ${minutes} min`;
  return `${minutes} min`;
}

export function providerLimitLabel(provider: string): string {
  switch (provider) {
    case "anthropic":
    case "claude-bridge":
      return "Claude";
    case "openai-codex":
      return "ChatGPT";
    case "openai":
      return "OpenAI";
    default:
      return provider;
  }
}

export function limitStatusLines(
  statuses: readonly ProviderLimitStatus[],
  nowMs: number,
  locale?: string,
  timeZone?: string,
): LimitStatusLine[] {
  const entries = statuses.map((status) => ({
    status,
    label: providerLimitLabel(status.provider),
  }));
  const ordered = [
    ...entries.filter((entry) => entry.status.kind === "refused"),
    ...entries.filter((entry) => entry.status.kind === "extraUsage"),
  ];
  const byKind = (kind: ProviderLimitStatus["kind"]) =>
    ordered
      .filter((entry) => entry.status.kind === kind)
      .sort((a, b) => a.label.localeCompare(b.label));
  return [...byKind("refused"), ...byKind("extraUsage")].map(({ status, label }) =>
    status.kind === "refused"
      ? {
          tone: LimitTone.Error,
          title: `${label} limit reached`,
          detail: refusedDetail(status, nowMs, locale, timeZone),
        }
      : {
          tone: LimitTone.Warning,
          title: `${label} extra usage is billed`,
          detail: `${status.model ? `Model: ${status.model}. ` : ""}Responses cost money beyond your plan.`,
        },
  );
}

function refusedDetail(
  status: ProviderLimitStatus,
  nowMs: number,
  locale: string | undefined,
  timeZone: string | undefined,
): string {
  const stopped =
    status.stoppedThreads > 0
      ? ` ${status.stoppedThreads} ${status.stoppedThreads === 1 ? "thread" : "threads"} stopped.`
      : "";
  const resetMs = status.resetsAt ? Date.parse(status.resetsAt) : Number.NaN;
  if (!Number.isFinite(resetMs)) return `Back time unknown.${stopped}`;
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  }).format(resetMs);
  const day = (ms: number) =>
    new Intl.DateTimeFormat("en-CA", {
      dateStyle: "short",
      ...(timeZone ? { timeZone } : {}),
    }).format(ms);
  const when =
    day(resetMs) === day(nowMs)
      ? `at ${time}`
      : `on ${new Intl.DateTimeFormat(locale, {
          weekday: "long",
          ...(timeZone ? { timeZone } : {}),
        }).format(resetMs)} at ${time}`;
  return `Back ${when} (in ${formatDuration(resetMs - nowMs)}).${stopped}`;
}

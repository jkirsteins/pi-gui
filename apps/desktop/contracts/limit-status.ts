import type { LimitBilling, Timestamp } from "@pi-gui/session-driver";
import {
  LimitTone,
  type LimitLine,
} from "../../../crates/pi-remote-protocol/generated/pi-remote-protocol";

export interface ProviderLimitStatus {
  readonly provider: string;
  readonly kind: "refused" | "extraUsage" | "approaching";
  readonly billing?: LimitBilling;
  readonly resetsAt?: Timestamp;
  readonly modelName?: string;
  readonly stoppedThreads: number;
  /** Approaching only. */
  readonly windowMinutes?: number;
  readonly usedPercent?: number;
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

export function planWindowLabel(windowMinutes: number): string {
  if (windowMinutes === 7 * 24 * 60) return "weekly";
  if (windowMinutes === 24 * 60) return "daily";
  if (windowMinutes % 60 === 0) return `${windowMinutes / 60}-hour`;
  return `${windowMinutes}-minute`;
}

export function providerMaker(provider: string): string {
  switch (provider) {
    case "anthropic":
    case "claude-bridge":
      return "Anthropic";
    case "openai":
    case "openai-codex":
      return "OpenAI";
    default:
      return provider;
  }
}

export function providerLimitLabel(provider: string, billing?: LimitBilling): string {
  const maker = providerMaker(provider);
  if (billing === "plan") return `${maker} plan`;
  if (billing === "apiKey") return `${maker} API key`;
  return maker;
}

export function limitStatusLines(
  statuses: readonly ProviderLimitStatus[],
  nowMs: number,
  locale?: string,
  timeZone?: string,
): LimitStatusLine[] {
  const byKind = (kind: ProviderLimitStatus["kind"]) =>
    statuses
      .filter((status) => status.kind === kind)
      .map((status) => ({
        status,
        title:
          kind === "refused"
            ? `${providerLimitLabel(status.provider, status.billing)} limit reached`
            : `${providerMaker(status.provider)} extra usage is billed`,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  const approaching = statuses
    .filter((status) => status.kind === "approaching")
    .sort(
      (a, b) =>
        providerMaker(a.provider).localeCompare(providerMaker(b.provider)) ||
        (a.windowMinutes ?? 0) - (b.windowMinutes ?? 0),
    )
    .map((status) => ({
      tone: LimitTone.Warning,
      title: `${providerMaker(status.provider)} plan: ${Math.round(status.usedPercent ?? 0)}% of ${planWindowLabel(status.windowMinutes ?? 0)} limit used`,
      detail: `Resets ${resetText(Date.parse(status.resetsAt ?? ""), nowMs, locale, timeZone)}.`,
    }));
  return [
    ...[...byKind("refused"), ...byKind("extraUsage")].map(({ status, title }) =>
      status.kind === "refused"
        ? {
            tone: LimitTone.Error,
            title,
            detail: refusedDetail(status, nowMs, locale, timeZone),
          }
        : {
            tone: LimitTone.Warning,
            title,
            detail: `${status.modelName ? `Model: ${status.modelName}. ` : ""}Responses cost money beyond your plan.`,
          },
    ),
    ...approaching,
  ];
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
  return `Back ${resetText(resetMs, nowMs, locale, timeZone)}.${stopped}`;
}

/** "at 17:00 (in 2 hr 15 min)", with the weekday when the reset is on another day. */
function resetText(
  resetMs: number,
  nowMs: number,
  locale: string | undefined,
  timeZone: string | undefined,
): string {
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
  return `${when} (in ${formatDuration(resetMs - nowMs)})`;
}

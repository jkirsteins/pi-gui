import type { SessionPlanLimit } from "@pi-gui/session-driver";

export type PlanLimitEstimate =
  | { readonly kind: "reached" }
  | { readonly kind: "lasts" }
  | { readonly kind: "runs-out"; readonly runsOutAt: number; readonly resetsAt: number };

/** Below this share of the window elapsed, the average pace is too noisy to project. */
const MIN_ELAPSED_SHARE = 0.08;

/** Projects when a limit runs out at its average pace since the window started, measured at the reading. */
export function estimatePlanLimit(
  limit: SessionPlanLimit,
  reportedAt: string | number,
  now: number,
): PlanLimitEstimate | undefined {
  if (!limit.resetsAt) return undefined;
  const resetsAt = Date.parse(limit.resetsAt);
  const reportedAtMs = typeof reportedAt === "number" ? reportedAt : Date.parse(reportedAt);
  const windowMs = limit.windowMinutes * 60_000;
  const windowStart = resetsAt - windowMs;
  if (Number.isNaN(resetsAt) || Number.isNaN(reportedAtMs)) return undefined;
  if (resetsAt <= now || reportedAtMs < windowStart) return undefined;
  if (limit.usedPercent >= 100) return { kind: "reached" };
  const elapsed = reportedAtMs - windowStart;
  if (elapsed < windowMs * MIN_ELAPSED_SHARE) return undefined;
  if (limit.usedPercent <= 0) return { kind: "lasts" };
  const pace = limit.usedPercent / elapsed;
  const runsOutAt = reportedAtMs + (100 - limit.usedPercent) / pace;
  return runsOutAt >= resetsAt ? { kind: "lasts" } : { kind: "runs-out", runsOutAt, resetsAt };
}

import { compareByRecency as coreCompareByRecency, recencyBucket } from "./client-core";
import { localDayStarts } from "./thread-list-facts";

export type RecencyBucketId = "today" | "last-7-days" | "last-30-days" | "older";

export const RECENCY_BUCKET_ORDER = [
  "today",
  "last-7-days",
  "last-30-days",
  "older",
] as const satisfies readonly RecencyBucketId[];

export const RECENCY_BUCKET_LABELS: Readonly<Record<RecencyBucketId, string>> = {
  today: "Today",
  "last-7-days": "Last 7 Days",
  "last-30-days": "Last 30 Days",
  older: "Older",
};

export function sessionLastInteractedAt(session: {
  readonly lastInteractedAt?: string;
  readonly updatedAt: string;
}): string {
  return session.lastInteractedAt ?? session.updatedAt;
}

export function compareByRecency(
  left: {
    readonly lastInteractedAt?: string;
    readonly updatedAt: string;
    readonly title: string;
  },
  right: {
    readonly lastInteractedAt?: string;
    readonly updatedAt: string;
    readonly title: string;
  },
): number {
  const leftAt = sessionLastInteractedAt(left);
  const rightAt = sessionLastInteractedAt(right);
  return coreCompareByRecency(
    leftAt === rightAt ? 0 : Math.sign(rightAt.localeCompare(leftAt)),
    Math.sign(left.title.localeCompare(right.title)),
  );
}

export function recencyBucketId(isoTimestamp: string, nowMs: number = Date.now()): RecencyBucketId {
  const [today, week, month] = localDayStarts(nowMs);
  return RECENCY_BUCKET_ORDER[recencyBucket(today, week, month, Date.parse(isoTimestamp))]!;
}

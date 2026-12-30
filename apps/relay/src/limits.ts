export const MAX_FRAME_BYTES = 65535;
export const RATE_BURST = 100;
export const RATE_PER_SECOND = 50;
export const PING_INTERVAL_MS = 5000;
export const HEARTBEAT_TIMEOUT_MS = 15000;
export const HEARTBEAT_CHECK_MS = 10000;
export const ADMIT_MAX_MS = 300000;
export const PUSH_BURST = 10;
export const PUSH_REFILL_MS = 60000;
export const BADGE_BURST = 30;
export const BADGE_REFILL_MS = 10000;
export const PHONE_IDLE_MS = 2592000000;

export function admitExpiry(now: number, ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return now + Math.min(ms, ADMIT_MAX_MS);
}

export const CLOSE = {
  authFailed: { code: 4401, reason: "auth failed" },
  anotherPhone: { code: 4403, reason: "another phone connected" },
  heartbeatTimeout: { code: 4408, reason: "heartbeat timeout" },
  replaced: { code: 4409, reason: "replaced" },
  dropped: { code: 4410, reason: "dropped" },
  frameTooLarge: { code: 4413, reason: "frame too large" },
  rateLimited: { code: 4429, reason: "rate limited" },
  proofMissing: { code: 4441, reason: "proof missing" },
  attestationInvalid: { code: 4442, reason: "attestation invalid" },
  assertionInvalid: { code: 4443, reason: "assertion invalid" },
  assertionReplayed: { code: 4444, reason: "assertion replayed" },
  bypassRefused: { code: 4445, reason: "bypass refused" },
  notAdmitted: { code: 4446, reason: "not admitted" },
  notPaired: { code: 4447, reason: "not paired" },
} as const;

/**
 * Spends one push of a bucket at clock time `now` (ms). Refills one push per `refillMs`,
 * up to `burst`; a full bucket keeps no elapsed time.
 */
export function spendToken(
  bucket: { tokens: number; at: number },
  now: number,
  burst: number,
  refillMs: number,
): boolean {
  const refill = Math.floor((now - bucket.at) / refillMs);
  if (refill > 0) {
    bucket.tokens = Math.min(burst, bucket.tokens + refill);
    bucket.at += refill * refillMs;
  }
  if (bucket.tokens >= burst) bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

export function spendPushToken(bucket: { tokens: number; at: number }, now: number): boolean {
  return spendToken(bucket, now, PUSH_BURST, PUSH_REFILL_MS);
}

export function spendBadgeToken(bucket: { tokens: number; at: number }, now: number): boolean {
  return spendToken(bucket, now, BADGE_BURST, BADGE_REFILL_MS);
}

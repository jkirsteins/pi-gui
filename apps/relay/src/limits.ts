export const MAX_FRAME_BYTES = 65535;
export const RATE_BURST = 100;
export const RATE_PER_SECOND = 50;
export const PING_INTERVAL_MS = 5000;
export const HEARTBEAT_TIMEOUT_MS = 15000;
export const HEARTBEAT_CHECK_MS = 10000;
export const ADMIT_MAX_MS = 300000;
export const PUSH_BURST = 10;
export const PUSH_REFILL_MS = 60000;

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
 * Spends one push of a room's bucket at clock time `now` (ms). Refills one push per
 * `PUSH_REFILL_MS`, up to `PUSH_BURST`; a full bucket keeps no elapsed time.
 */
export function spendPushToken(bucket: { tokens: number; at: number }, now: number): boolean {
  const refill = Math.floor((now - bucket.at) / PUSH_REFILL_MS);
  if (refill > 0) {
    bucket.tokens = Math.min(PUSH_BURST, bucket.tokens + refill);
    bucket.at += refill * PUSH_REFILL_MS;
  }
  if (bucket.tokens >= PUSH_BURST) bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

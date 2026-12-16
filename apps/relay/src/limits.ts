export const MAX_FRAME_BYTES = 65535;
export const RATE_BURST = 100;
export const RATE_PER_SECOND = 50;
export const PING_INTERVAL_MS = 5000;
export const HEARTBEAT_TIMEOUT_MS = 15000;
export const HEARTBEAT_CHECK_MS = 10000;
export const ADMIT_MAX_MS = 300000;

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
} as const;

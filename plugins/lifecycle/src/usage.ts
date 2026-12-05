const PREFIX = "anthropic-ratelimit-unified-";

export interface Usage {
  /** This response was paid from extra usage (usage credits), not from the plan. */
  extraUsage: boolean;
  /** Extra usage is switched on and funded, so a request the plan refuses would be billed. */
  extraUsageAvailable: boolean;
  /** The usage window the response was counted against, for example `seven_day` or `overage`. */
  claim?: string;
  reason?: string;
}

/**
 * Reads Anthropic's plan-usage headers from a provider response. The built-in `anthropic`
 * provider gets them from the API; pi-claude-bridge rebuilds them from Claude Code's
 * rate-limit events. Returns undefined when the response carries none.
 */
export function readUsage(headers: Record<string, unknown> | undefined): Usage | undefined {
  const found = new Map<string, string>();
  for (const [name, value] of Object.entries(headers ?? {})) {
    const key = name.toLowerCase();
    if (key.startsWith(PREFIX)) found.set(key.slice(PREFIX.length), String(value).toLowerCase());
  }
  if (found.size === 0) return undefined;
  const claim = found.get("representative-claim");
  const status = found.get("status");
  const overage = found.get("overage-status");
  const available = overage === "allowed" || overage === "allowed_warning";
  let reason: string | undefined;
  if (claim?.startsWith("overage")) {
    reason = "This response was billed to extra usage (usage credits), not to the plan.";
  } else if (status === "rejected" && available) {
    reason = `The plan limit (${claim ?? "unknown window"}) is reached and requests are now billed to extra usage.`;
  }
  return {
    extraUsage: reason !== undefined,
    extraUsageAvailable: available,
    ...(claim ? { claim } : {}),
    ...(reason ? { reason } : {}),
  };
}

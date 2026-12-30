const BRIDGE_LIMIT_NOTICES = [
  ["limit", /^Claude rate limit warning: \d+% used \(/],
  ["limit", /^Claude subscription rate limit reached \(/],
  ["extraUsage", /^Claude Code request billed to Extra Usage: /],
] as const;

/**
 * pi-claude-bridge's plan-limit warnings, told apart by their text so that any installed version
 * matches. A changed text stays a normal warning.
 */
export function parseBridgeLimitNotice(message: string): "limit" | "extraUsage" | undefined {
  return BRIDGE_LIMIT_NOTICES.find(([, pattern]) => pattern.test(message))?.[0];
}

import type { HostUiTab } from "@pi-gui/session-driver";

const MAX_TABS = 8;

/**
 * The tabs an extension attached to a confirmation's options, which pi passes through untouched.
 * All or nothing: a malformed list is dropped so the card falls back to the message.
 */
export function confirmTabs(opts: unknown): readonly HostUiTab[] | undefined {
  const tabs = (opts as { readonly tabs?: unknown } | undefined)?.tabs;
  if (!Array.isArray(tabs) || tabs.length === 0 || tabs.length > MAX_TABS) return undefined;
  const valid: HostUiTab[] = [];
  for (const tab of tabs as unknown[]) {
    const { label, markdown } = (tab ?? {}) as { label?: unknown; markdown?: unknown };
    if (typeof label !== "string" || !label.trim() || typeof markdown !== "string") {
      return undefined;
    }
    valid.push({ label, markdown });
  }
  return valid;
}

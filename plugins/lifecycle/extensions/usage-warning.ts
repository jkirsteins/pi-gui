import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { DOCK_STATUS_KEY, dockText, setDockWarning } from "../src/dock.ts";
import { readUsage } from "../src/usage.ts";

const WARNING_TEXT = "WARNING: extra usage is being billed";

/**
 * Shows a status line warning whenever a response was billed to extra usage (usage credits) instead
 * of the Claude plan. The app-wide limit status raises the notification. Works for the built-in `anthropic` provider and for pi-claude-bridge, which both
 * report Anthropic's plan-usage headers.
 *
 * Setting PI_LIFECYCLE_FAKE_EXTRA_USAGE=1 treats every response as extra usage, to see the
 * warning without spending credits.
 */
export default function usageWarning(pi: ExtensionAPI) {
  let warning = false;

  pi.on("after_provider_response", (event, ctx) => {
    const fake = process.env.PI_LIFECYCLE_FAKE_EXTRA_USAGE === "1";
    const usage = fake
      ? {
          extraUsage: true,
          extraUsageAvailable: true,
          reason: "Simulated: this response was billed to extra usage.",
        }
      : readUsage(event.headers as Record<string, unknown> | undefined);
    if (!usage || !ctx.hasUI) return;
    const sessionId = ctx.sessionManager.getSessionId();
    if (usage.extraUsage) {
      // The warning leads the thread's status line for as long as extra usage is billed.
      setDockWarning(sessionId, WARNING_TEXT);
      ctx.ui.setStatus(DOCK_STATUS_KEY, dockText(sessionId));
      warning = true;
    } else if (warning) {
      warning = false;
      setDockWarning(sessionId, undefined);
      ctx.ui.setStatus(DOCK_STATUS_KEY, dockText(sessionId));
    }
  });
}

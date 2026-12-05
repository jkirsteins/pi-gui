import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { DOCK_STATUS_KEY, dockText, setDockWarning } from "../src/dock.ts";
import { readUsage } from "../src/usage.ts";

const WARNING_TEXT = "WARNING: extra usage is being billed";

/**
 * Warns in the UI whenever a response was billed to extra usage (usage credits) instead of the
 * Claude plan. Works for the built-in `anthropic` provider and for pi-claude-bridge, which both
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
      if (!warning) {
        warning = true;
        const model = ctx.model ? ` Model: ${ctx.model.provider}/${ctx.model.id}.` : "";
        // pi-gui keeps only error-level notices in the transcript, so this one stays visible.
        ctx.ui.notify(`WARNING: ${usage.reason}${model} Check claude.ai/settings/usage.`, "error");
      }
    } else if (warning) {
      warning = false;
      setDockWarning(sessionId, undefined);
      ctx.ui.setStatus(DOCK_STATUS_KEY, dockText(sessionId));
      ctx.ui.notify(
        "Responses are counted against the Claude plan again, not extra usage.",
        "info",
      );
    }
  });
}

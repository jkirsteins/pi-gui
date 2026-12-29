import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { DOCK_STATUS_KEY, dockText, setDockWarning } from "../src/dock.ts";
import { readUsage } from "../src/usage.ts";

function makerOf(provider: string): string {
  if (provider === "anthropic" || provider === "claude-bridge") return "Anthropic";
  if (provider === "openai" || provider === "openai-codex") return "OpenAI";
  return provider;
}

function warningText(model: { provider: string; id: string; name?: string } | undefined): string {
  if (!model) return "WARNING: extra usage is being billed";
  return `WARNING: ${makerOf(model.provider)} extra usage is being billed (${model.name || model.id})`;
}

/**
 * Shows a status line warning whenever a response was billed to extra usage (usage credits) instead
 * of the plan. The app-wide limit status raises the notification. The warning names the maker and
 * the model. Works for the built-in `anthropic` provider and for pi-claude-bridge, which both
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
      setDockWarning(sessionId, warningText(ctx.model));
      ctx.ui.setStatus(DOCK_STATUS_KEY, dockText(sessionId));
      warning = true;
    } else if (warning) {
      warning = false;
      setDockWarning(sessionId, undefined);
      ctx.ui.setStatus(DOCK_STATUS_KEY, dockText(sessionId));
    }
  });
}

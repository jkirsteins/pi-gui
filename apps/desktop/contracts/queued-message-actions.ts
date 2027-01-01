import { parseShellCommand } from "@pi-gui/session-driver";
import { parseAnnotatedPrompt } from "./annotation-prompt";
import type { QueuedComposerMessage } from "./desktop-state";

/** Which actions the desktop composer offers on a queued message; every one can be deleted. */
export function queuedMessageActions(message: QueuedComposerMessage): {
  readonly canSteer: boolean;
  readonly canEdit: boolean;
} {
  return {
    // A shell command runs after the turn; it cannot steer it.
    canSteer: message.mode !== "steer" && !parseShellCommand(message.text),
    // Annotations cannot be reattached.
    canEdit: !parseAnnotatedPrompt(message.text),
  };
}

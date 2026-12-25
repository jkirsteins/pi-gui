import { parseShellCommand } from "@pi-gui/session-driver";
import { parseAnnotatedPrompt } from "../../contracts/annotation-prompt";
import type { QueuedComposerMessage } from "../../contracts/desktop-state";

export const QUEUE_TEXT_MAX_BYTES = 2048;

/** Whether the text, as JSON, stays within the phone's cap for one queue item. */
export function queueTextFits(text: string): boolean {
  return Buffer.byteLength(JSON.stringify(text), "utf8") - 2 <= QUEUE_TEXT_MAX_BYTES;
}

/** What the phone may do with a queued message, by the desktop composer's rules. */
export function phoneQueueFlags(message: QueuedComposerMessage): {
  readonly canSteer: boolean;
  readonly canEdit: boolean;
} {
  const text = message.text;
  return {
    canSteer: message.mode !== "steer" && !parseShellCommand(text),
    canEdit:
      message.mode === "followUp" &&
      !parseAnnotatedPrompt(text) &&
      !/^[/!]/.test(text.trimStart()) &&
      queueTextFits(text),
  };
}

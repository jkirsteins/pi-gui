import type { QueuedComposerMessage } from "../../contracts/desktop-state";
import { queuedMessageActions } from "../../contracts/queued-message-actions";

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
  const { canSteer, canEdit } = queuedMessageActions(message);
  return {
    canSteer,
    canEdit:
      canEdit &&
      message.mode === "followUp" &&
      !/^[/!]/.test(text.trimStart()) &&
      queueTextFits(text),
  };
}

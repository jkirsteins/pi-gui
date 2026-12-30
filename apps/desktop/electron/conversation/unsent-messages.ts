import type { ComposerAttachment, FailedComposerMessage } from "../../contracts/desktop-state";
import type { SavedUnsentMessage } from "../persistence/app-store-persistence";

/** A message of the window that pi has not taken. Without a reason it is on its way. */
export interface UnsentMessage {
  readonly id: string;
  readonly text: string;
  readonly attachments: readonly ComposerAttachment[];
  readonly reason?: string;
}

export type UnsentMessages = Map<string, readonly UnsentMessage[]>;

export const CLOSED_BEFORE_SENT_REASON = "The app closed before the message was sent.";

export function findUnsent(
  unsent: UnsentMessages,
  key: string,
  messageId: string,
): UnsentMessage | undefined {
  return unsent.get(key)?.find((message) => message.id === messageId);
}

/** Keeps the message, in the place of an older one with its id. */
export function putUnsent(unsent: UnsentMessages, key: string, message: UnsentMessage): void {
  const current = unsent.get(key) ?? [];
  unsent.set(
    key,
    current.some((entry) => entry.id === message.id)
      ? current.map((entry) => (entry.id === message.id ? message : entry))
      : [...current, message],
  );
}

export function dropUnsent(unsent: UnsentMessages, key: string, messageId: string): boolean {
  if (!findUnsent(unsent, key, messageId)) return false;
  const rest = unsent.get(key)!.filter((message) => message.id !== messageId);
  if (rest.length > 0) unsent.set(key, rest);
  else unsent.delete(key);
  return true;
}

export function failedMessagesOf(unsent: UnsentMessages, key: string): FailedComposerMessage[] {
  return (unsent.get(key) ?? []).flatMap(({ id, text, reason, attachments }) =>
    reason === undefined ? [] : [{ id, text, reason, attachments }],
  );
}

/** What a thread's attachment file holds: the composer's and those of its unsent messages. */
export function attachmentsToSave(
  composer: readonly ComposerAttachment[],
  unsent: readonly UnsentMessage[] = [],
): ComposerAttachment[] {
  const all = [...composer, ...unsent.flatMap((message) => message.attachments)];
  return [...new Map(all.map((attachment) => [attachment.id, attachment])).values()];
}

/** The saved form names the attachments; their data stays in the attachment store. */
export function toSavedUnsent(
  unsent: UnsentMessages,
): Record<string, SavedUnsentMessage[]> | undefined {
  if (unsent.size === 0) return undefined;
  return Object.fromEntries(
    [...unsent].map(([key, messages]) => [
      key,
      messages.map(({ attachments, ...message }) => ({
        ...message,
        attachmentIds: attachments.map((attachment) => attachment.id),
      })),
    ]),
  );
}

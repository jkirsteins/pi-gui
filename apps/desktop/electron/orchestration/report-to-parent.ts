import type { SessionRef } from "@pi-gui/session-driver";

export interface ReportToParentHost {
  /** The recorded parent of a thread, or undefined when it has none. */
  readonly parentOf: (childRef: SessionRef) => SessionRef | undefined;
  /** Delivers a message like `send_message_to_thread`; a failed delivery may come back as `details.error`. */
  readonly send: (
    childRef: SessionRef,
    input: { readonly threadId: string; readonly message: string },
  ) => Promise<{ readonly details?: { readonly error?: string } }>;
  /** Shows a note in a thread's transcript without starting a turn. */
  readonly note: (ref: SessionRef, text: string) => Promise<void>;
}

/**
 * Sends a worker's report to its lead. When the lead cannot be reached, the report stays visible
 * in the worker's own thread, so the user can still see it.
 */
export async function reportToParent(
  host: ReportToParentHost,
  childRef: SessionRef,
  message: string,
): Promise<void> {
  const parent = host.parentOf(childRef);
  const fallback = async (why: string) => {
    await host.note(
      childRef,
      `Your lead could not be told: ${why}\nThe report is kept here so it is not lost. Retry, merge and discard nothing; the user can read this thread.\n${message}`,
    );
  };
  if (!parent) {
    await fallback("this thread has no recorded parent.");
    return;
  }
  try {
    const result = await host.send(childRef, {
      threadId: `${parent.workspaceId}:${parent.sessionId}`,
      message,
    });
    const error = result.details?.error;
    if (error) await fallback(error);
  } catch (error) {
    await fallback(error instanceof Error ? error.message : String(error));
  }
}

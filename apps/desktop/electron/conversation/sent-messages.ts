import { sessionKey, type SessionRef } from "@pi-gui/session-driver";

const MAX_ACCEPTED = 100;

export interface SendAttempt {
  /** The message was not taken, so a repeat of its id sends it again. */
  failed(): void;
  /** The driver has the message, so a rejection after this does not free its id. */
  taken(): void;
}

/** The message ids being sent or already accepted, so a repeated id is sent once. */
export class SentMessages {
  private readonly inProgress = new Map<string, Promise<unknown>>();
  private readonly accepted = new Set<string>();

  has(sessionRef: SessionRef, messageId: string): boolean {
    const key = keyOf(sessionRef, messageId);
    return this.inProgress.has(key) || this.accepted.has(key);
  }

  /**
   * Runs `send` unless the id is in progress, which gives the first send's answer, or accepted,
   * which gives `current()`.
   */
  once<T>(
    sessionRef: SessionRef,
    messageId: string,
    send: (attempt: SendAttempt) => Promise<T>,
    current: () => T,
  ): Promise<T> {
    const key = keyOf(sessionRef, messageId);
    const running = this.inProgress.get(key) as Promise<T> | undefined;
    if (running) return running;
    if (this.accepted.has(key)) return Promise.resolve(current());

    let failed = false;
    let taken = false;
    const result = send({
      failed: () => {
        failed = true;
      },
      taken: () => {
        taken = true;
      },
    }).then(
      (value) => {
        this.inProgress.delete(key);
        if (!failed) this.accept(key);
        return value;
      },
      (error: unknown) => {
        this.inProgress.delete(key);
        if (taken && !failed) this.accept(key);
        throw error;
      },
    );
    this.inProgress.set(key, result);
    return result;
  }

  private accept(key: string): void {
    this.accepted.add(key);
    if (this.accepted.size > MAX_ACCEPTED) {
      this.accepted.delete(this.accepted.values().next().value!);
    }
  }
}

function keyOf(sessionRef: SessionRef, messageId: string): string {
  return `${sessionKey(sessionRef)}\n${messageId}`;
}

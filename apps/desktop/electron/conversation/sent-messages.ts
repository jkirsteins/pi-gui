import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import { describeStoreError } from "../application/describe-store-error";

export const MAX_ACCEPTED = 100;

export interface SendAttempt {
  /** The message was not taken, so a repeat of its id sends it again. */
  failed(reason?: string): void;
  /** The driver has the message, so a rejection after this does not free its id. */
  taken(): void;
}

/** Told once: nothing when the message was taken, otherwise why it was not. */
export type SendOutcomeListener = (error?: string) => void;

const NOT_SENT = "The message was not sent.";

class SendOutcome {
  private listeners: SendOutcomeListener[] = [];
  private reported: { readonly error: string | undefined } | undefined;

  listen(listener: SendOutcomeListener | undefined): void {
    if (!listener) return;
    if (this.reported) listener(this.reported.error);
    else this.listeners.push(listener);
  }

  report(error?: string): void {
    if (this.reported) return;
    this.reported = { error };
    for (const listener of this.listeners.splice(0)) listener(error);
  }
}

interface RunningSend {
  readonly result: Promise<unknown>;
  readonly outcome: SendOutcome;
}

/** The message ids being sent or already accepted, so a repeated id is sent once. */
export class SentMessages {
  private readonly inProgress = new Map<string, RunningSend>();
  private readonly accepted = new Set<string>();

  has(sessionRef: SessionRef, messageId: string): boolean {
    const key = keyOf(sessionRef, messageId);
    return this.inProgress.has(key) || this.accepted.has(key);
  }

  /**
   * Runs `send` unless the id is in progress, which gives the first send's answer, or accepted,
   * which gives `current()`. A send without an id always runs. `onOutcome` hears the outcome as
   * soon as it is known, which can be long before the returned promise settles.
   */
  once<T>(
    sessionRef: SessionRef,
    messageId: string | undefined,
    send: (attempt: SendAttempt) => Promise<T>,
    current: () => T,
    onOutcome?: SendOutcomeListener,
  ): Promise<T> {
    const key = messageId === undefined ? undefined : keyOf(sessionRef, messageId);
    if (key !== undefined) {
      const running = this.inProgress.get(key);
      if (running) {
        running.outcome.listen(onOutcome);
        return running.result as Promise<T>;
      }
      if (this.accepted.has(key)) {
        onOutcome?.();
        return Promise.resolve(current());
      }
    }

    const outcome = new SendOutcome();
    outcome.listen(onOutcome);
    let failure: string | undefined;
    let taken = false;
    const finish = (keep: boolean, error: string | undefined) => {
      if (key !== undefined) {
        this.inProgress.delete(key);
        if (keep) this.accept(key);
      }
      // A send that ends without saying either was taken.
      outcome.report(error);
    };
    const result = send({
      failed: (reason = NOT_SENT) => {
        failure ??= reason;
      },
      taken: () => {
        taken = true;
        outcome.report();
      },
    }).then(
      (value) => {
        finish(failure === undefined, failure);
        return value;
      },
      (error: unknown) => {
        finish(taken && failure === undefined, failure ?? describeStoreError(error));
        throw error;
      },
    );
    if (key !== undefined) this.inProgress.set(key, { result, outcome });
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

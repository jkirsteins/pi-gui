import { questionOf } from "@pi-gui/session-driver";
import type {
  HostUiRequest,
  HostUiResponse,
  QuestionRecordOutcome,
  QuestionRecordQuestion,
} from "@pi-gui/session-driver";
import { questionOutcome } from "./session-supervisor-utils.js";

export interface DialogRecorder {
  asked(requestId: string, question: QuestionRecordQuestion): void;
  closed(requestId: string, question: QuestionRecordQuestion, outcome: QuestionRecordOutcome): void;
}

/** The only place a host UI request waits for the user's answer. */
export class PendingDialogs {
  readonly #pending = new Map<string, (response: HostUiResponse) => void>();

  ask<T>(input: {
    request: HostUiRequest;
    defaultValue: T;
    parse: (response: HostUiResponse) => T;
    signal?: AbortSignal | undefined;
    timeoutMs?: number | undefined;
    emit: (request: HostUiRequest) => void;
    recorder: DialogRecorder;
  }): Promise<T> {
    const { request, recorder, signal } = input;
    const { requestId } = request;
    const question = questionOf(request);
    let recorded = false;
    const closed = (outcome: QuestionRecordOutcome) => {
      if (question && recorded) {
        this.#record(() => recorder.closed(requestId, question, outcome));
      }
    };

    return new Promise<T>((resolve) => {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      const cleanup = () => {
        if (timeoutId) clearTimeout(timeoutId);
        signal?.removeEventListener("abort", onAbort);
        this.#pending.delete(requestId);
      };

      const onAbort = () => {
        cleanup();
        resolve(input.defaultValue);
        // pi closed the dialog itself (MCP sign-in aborts its "paste the URL" input once the
        // browser callback arrives), so the host has to take it down too.
        input.emit({ kind: "dismiss", requestId });
        closed({ type: "closed" });
      };

      signal?.addEventListener("abort", onAbort, { once: true });

      if (input.timeoutMs !== undefined) {
        timeoutId = setTimeout(() => {
          cleanup();
          resolve(input.defaultValue);
          closed({ type: "closed" });
        }, input.timeoutMs);
      }

      this.#pending.set(requestId, (response) => {
        cleanup();
        resolve(input.parse(response));
        if (question) closed(questionOutcome(question.kind, response));
      });

      input.emit(request);
      if (question) {
        recorded = this.#record(() => recorder.asked(requestId, question));
      }
    });
  }

  respond(response: HostUiResponse): void {
    const resolver = this.#pending.get(response.requestId);
    if (!resolver) return;
    resolver(response);
  }

  cancelAll(): void {
    for (const requestId of [...this.#pending.keys()]) {
      this.respond({ requestId, cancelled: true });
    }
  }

  ids(): string[] {
    return [...this.#pending.keys()];
  }

  get size(): number {
    return this.#pending.size;
  }

  #record(call: () => void): boolean {
    try {
      call();
      return true;
    } catch (error) {
      console.warn("[pi-sdk-driver] question record failed:", error);
      return false;
    }
  }
}

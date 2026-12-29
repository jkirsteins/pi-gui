import type { DesktopAppState, SessionExtensionUiUpdate } from "../../contracts/desktop-state";
import type { PiDesktopStatePush } from "../../contracts/ipc";
import { PushScheduler, STATE_PUSH_INTERVAL_MS } from "./push-scheduler";
import { diffDesktopState } from "./state-delta";

export { STATE_PUSH_INTERVAL_MS };

export interface StatePushSchedulerOptions {
  readonly send: (push: PiDesktopStatePush) => void;
  readonly intervalMs?: number;
  readonly now?: () => number;
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

type DesktopDelta = NonNullable<ReturnType<typeof diffDesktopState>>;

export class StatePushScheduler extends PushScheduler<DesktopAppState, DesktopDelta> {
  private uiRevision = Number.NEGATIVE_INFINITY;

  constructor(options: StatePushSchedulerOptions) {
    super({
      ...options,
      diff: diffDesktopState,
      send: (push) =>
        options.send(
          push.kind === "full"
            ? { kind: "full", seq: push.seq, state: push.state }
            : { kind: "delta", seq: push.seq, baseSeq: push.baseSeq, delta: push.delta },
        ),
    });
  }

  override update(state: DesktopAppState): void {
    const newest = Math.max(
      this.pending?.revision ?? Number.NEGATIVE_INFINITY,
      this.lastSent?.revision ?? Number.NEGATIVE_INFINITY,
      this.uiRevision,
    );
    // A late action completion can carry an older state; the window would drop it.
    if (state.revision < newest) {
      return;
    }
    const pending = this.pending;
    // The window acts once on a new nonce, reading the source of the first push that carries it.
    if (
      pending &&
      state.composerDraftSyncNonce === pending.composerDraftSyncNonce &&
      state.composerDraftSyncNonce !== this.lastSent?.composerDraftSyncNonce &&
      state.composerDraftSyncSource !== pending.composerDraftSyncSource
    ) {
      super.update({ ...state, composerDraftSyncSource: pending.composerDraftSyncSource });
    } else {
      super.update(state);
    }
  }

  foldExtensionUi(update: SessionExtensionUiUpdate): void {
    this.uiRevision = Math.max(this.uiRevision, update.revision);
    const pending = this.pending;
    if (!pending) {
      return;
    }
    this.pending = {
      ...pending,
      sessionExtensionUiBySession: {
        ...pending.sessionExtensionUiBySession,
        [update.sessionKey]: update.ui,
      },
      revision: Math.max(pending.revision, update.revision),
    };
  }

  /**
   * Sends a pending state now when a queued message left the queue, so the window drops it
   * before the transcript push adds its row.
   */
  flushDelivered(): void {
    const held = new Set(this.pending?.queuedComposerMessages.map((message) => message.id));
    if (this.pending && this.lastSent?.queuedComposerMessages.some(({ id }) => !held.has(id))) {
      this.flush();
    }
  }

  override requestFull(afterSeq?: number): void {
    if (afterSeq !== undefined && this.lastFullSeq > afterSeq) {
      return;
    }
    super.requestFull();
  }
}

import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import type { SessionRef } from "@pi-gui/session-driver/types";
import {
  shouldAdoptComposerSnapshot as shouldAdoptInCore,
  windowCore,
  type CoreResult,
  type DesktopEffect,
} from "../../../../contracts/client-core";
import type { ComposerDraftSyncSource, DesktopAppState } from "../../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../../contracts/ipc";

/** Persist/state/command restore saved or submitted text. They must not overwrite a newer local edit. */
export function shouldAdoptComposerSnapshot(
  source: ComposerDraftSyncSource | undefined,
  localEditPending: boolean,
): boolean {
  return shouldAdoptInCore(source, localEditPending);
}

interface UseComposerDraftSyncParams {
  readonly api: PiDesktopApi | undefined;
  readonly snapshot: DesktopAppState | null;
  /** The task whose draft the composer shows. */
  readonly selectedSession: SessionRef | null;
}

const STALE_TASK_MESSAGE = "The task changed before its draft could be saved.";

/**
 * The window side of the session composer draft. The shared core decides: it holds the text, adopts
 * the host's draft, debounces and orders the saves. This hook shows the text the core gives, runs the
 * timer and makes the calls to main that the core asks for.
 */
export function useComposerDraftSync(params: UseComposerDraftSyncParams) {
  const { api, snapshot, selectedSession } = params;
  const selectedSessionKey = selectedSession
    ? `${selectedSession.workspaceId}:${selectedSession.sessionId}`
    : "";
  const [composerDraft, setComposerDraftState] = useState("");
  const apiRef = useRef(api);
  apiRef.current = api;
  const selectedSessionRef = useRef(selectedSession);
  selectedSessionRef.current = selectedSession;
  const timerRef = useRef<number | null>(null);
  const inFlightWritesRef = useRef(new Map<number, Promise<void>>());
  // The queued message the composer text is an edit of, until it is sent or its delivery is handled.
  const editedRef = useRef<{ readonly sessionKey: string; readonly messageId: string }>(undefined);
  const composerDraftRef = useMemo(
    () => ({
      get current() {
        return windowCore.draftText();
      },
    }),
    [],
  );

  const persistComposerDraft = useCallback(
    (write: Extract<DesktopEffect, { kind: "save-draft" }>) => {
      const host = apiRef.current;
      if (!host) {
        windowCore.draftSaveDone(write.write, undefined);
        return;
      }
      const inFlight = inFlightWritesRef.current;
      const edited = editedRef.current;
      const completion = host
        .updateComposerDraft(
          write.draft,
          { workspaceId: write.workspaceId, sessionId: write.sessionId },
          edited?.sessionKey === `${write.workspaceId}:${write.sessionId}`
            ? edited.messageId
            : undefined,
        )
        .then(
          (state) => {
            inFlight.delete(write.write);
            windowCore.draftSaveDone(write.write, state);
          },
          () => {
            inFlight.delete(write.write);
            windowCore.draftSaveDone(write.write, undefined);
          },
        );
      inFlight.set(write.write, completion);
    },
    [],
  );

  const applyComposerDraftResult = useCallback(
    (result: CoreResult) => {
      if (result.show !== undefined) {
        setComposerDraftState(result.show);
      }
      for (const effect of result.effects) {
        if (effect.kind === "cancel-draft-timer" && timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        } else if (effect.kind === "arm-draft-timer") {
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            applyComposerDraftResult(windowCore.draftTimerFired());
          }, effect.ms);
        } else if (effect.kind === "save-draft") {
          persistComposerDraft(effect);
        }
      }
    },
    [persistComposerDraft],
  );

  const setComposerDraft = useCallback(
    (nextDraft: SetStateAction<string>) => {
      const resolved =
        typeof nextDraft === "function" ? nextDraft(windowCore.draftText()) : nextDraft;
      applyComposerDraftResult(windowCore.draftEdit(resolved));
    },
    [applyComposerDraftResult],
  );

  useEffect(() => {
    if (!snapshot) {
      return;
    }
    if (editedRef.current && editedRef.current.sessionKey !== selectedSessionKey) {
      editedRef.current = undefined;
    }
    if (snapshot.editingQueuedMessageId && selectedSessionKey) {
      editedRef.current = {
        sessionKey: selectedSessionKey,
        messageId: snapshot.editingQueuedMessageId,
      };
    }
    const overtaken =
      snapshot.overtakenQueuedEdit?.messageId === editedRef.current?.messageId
        ? snapshot.overtakenQueuedEdit
        : undefined;
    // Text main has not saved yet: read it before the window takes main's draft.
    const unsaved = overtaken && windowCore.draftEditPending() ? windowCore.draftText() : undefined;
    const selected = windowCore.draftSelect(
      selectedSession?.workspaceId,
      selectedSession?.sessionId,
      snapshot.composerDraft,
      snapshot.composerDraftSyncNonce,
      snapshot.composerDraftSyncSource,
    );
    applyComposerDraftResult(
      selected.hydrated
        ? selected
        : windowCore.draftHostSnapshot(
            snapshot.composerDraft,
            snapshot.composerDraftSyncNonce,
            snapshot.composerDraftSyncSource,
          ),
    );
    if (overtaken) {
      editedRef.current = undefined;
      if (unsaved !== undefined) {
        const typed = unsaved === overtaken.queuedText ? "" : unsaved;
        applyComposerDraftResult(
          windowCore.draftEdit(
            [typed, overtaken.earlierDraft].filter((part) => part.trim() !== "").join("\n\n"),
          ),
        );
      }
    }
  }, [
    selectedSessionKey,
    snapshot?.editingQueuedMessageId,
    snapshot?.overtakenQueuedEdit?.messageId,
    snapshot?.composerDraft,
    snapshot?.composerDraftSyncNonce,
    snapshot?.composerDraftSyncSource,
  ]);

  const flushComposerDraft = useCallback(() => {
    applyComposerDraftResult(windowCore.draftFlush());
  }, [applyComposerDraftResult]);

  useEffect(() => () => flushComposerDraft(), [flushComposerDraft]);

  const flushComposerDraftAsync = useCallback(
    async (target: SessionRef): Promise<void> => {
      if (!api) throw new Error("The desktop connection is unavailable.");
      const inFlight = inFlightWritesRef.current;
      // A task-creating host action must not overtake an older debounced write or lose an
      // edit made while saving. Every explicit write stays bound to the original task.
      for (;;) {
        const start = windowCore.draftExplicitFlushStart(target.workspaceId, target.sessionId);
        if (start.state !== "wait") throw new Error(STALE_TASK_MESSAGE);
        applyComposerDraftResult(start);
        await Promise.allSettled(start.earlier.map((write) => inFlight.get(write)));
        const next = windowCore.draftExplicitFlushWrite(target.workspaceId, target.sessionId);
        if (next.state !== "write") throw new Error(STALE_TASK_MESSAGE);
        applyComposerDraftResult(next);
        const completion = api.persistComposerDraft({ target, draft: next.draft });
        inFlight.set(next.write, completion);
        try {
          await completion;
        } catch (error) {
          windowCore.draftExplicitFlushDone(next.write, true);
          throw error;
        } finally {
          inFlight.delete(next.write);
        }
        const done = windowCore.draftExplicitFlushDone(next.write, false);
        if (done.state === "stale") throw new Error(STALE_TASK_MESSAGE);
        if (done.state === "done") {
          applyComposerDraftResult(done);
          return;
        }
      }
    },
    [api, applyComposerDraftResult],
  );

  // Main asks before the window closes or the app quits, then waits (bounded) for the
  // returned promise, so the debounced draft lands before the store's final flush.
  useEffect(
    () =>
      api?.onPendingComposerDraftFlush(async () => {
        flushComposerDraft();
        // An edit React has not committed yet has no pending write, so also save the latest
        // text for the open task, after that task's earlier writes.
        const target = selectedSessionRef.current;
        if (target && windowCore.draftEditPending()) {
          await flushComposerDraftAsync(target).catch((error: unknown) => {
            console.error("[renderer] saving the draft before shutdown failed", error);
          });
        }
        await Promise.allSettled(inFlightWritesRef.current.values());
      }),
    [api, flushComposerDraft, flushComposerDraftAsync],
  );

  const clearComposerDraftForSubmit = useCallback(() => {
    applyComposerDraftResult(windowCore.draftClearForSubmit());
  }, [applyComposerDraftResult]);

  /** The queued message a send is an edit of. The send ends the edit, so it is asked once. */
  const takeEditedMessageId = useCallback(() => {
    const edited = editedRef.current;
    editedRef.current = undefined;
    return edited?.messageId;
  }, []);

  const readComposerEditCount = useCallback(() => windowCore.draftEditCount(), []);

  return {
    composerDraft,
    setComposerDraft,
    takeEditedMessageId,
    readComposerEditCount,
    composerDraftRef,
    flushComposerDraft,
    flushComposerDraftAsync,
    clearComposerDraftForSubmit,
    applyComposerDraftResult,
  };
}

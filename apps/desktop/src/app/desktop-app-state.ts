import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useRenderSection } from "../lib/lag-probe";
import {
  applySelectedTranscriptPatch,
  type DesktopAppState,
  type SelectedTranscriptRecord,
  type SessionExtensionUiUpdate,
} from "../../contracts/desktop-state";
import { applyDesktopStateDelta } from "../../contracts/desktop-state-delta";
import type { PiDesktopApi, PiDesktopStatePush } from "../../contracts/ipc";

export type HydrationOperation = "state" | "selected-transcript";

export type StateHydrationFailure =
  { readonly code: "bridge-unavailable" } | { readonly code: "state-request-failed" };

export type TranscriptHydrationFailure = {
  readonly code: "selected-transcript-request-failed";
};

export type DesktopHydrationFailure = StateHydrationFailure | TranscriptHydrationFailure;

export type TranscriptHydrationView =
  | { readonly kind: "loading" }
  | {
      readonly kind: "failed";
      readonly failure: TranscriptHydrationFailure;
      readonly retrying: boolean;
    }
  | {
      readonly kind: "ready";
      readonly record: SelectedTranscriptRecord | null;
    };

export type DesktopAppView =
  | { readonly kind: "loading" }
  | {
      readonly kind: "failed";
      readonly failure: StateHydrationFailure;
      readonly retrying: boolean;
    }
  | {
      readonly kind: "ready";
      readonly snapshot: DesktopAppState;
      readonly transcript: TranscriptHydrationView;
    };

export type HydrationTarget = "state" | "selected-transcript";

/** A pure change shown on top of the live state while its action is pending. */
export type OptimisticPatch = (state: DesktopAppState) => DesktopAppState;

export interface OptimisticEntry {
  readonly id: number;
  readonly patch: OptimisticPatch;
}

export interface DesktopHydrationModel {
  readonly nextAttemptId: number;
  readonly bridgeMissing: boolean;
  readonly liveSnapshot: DesktopAppState | null;
  /** The full state of the last applied push; changes apply to it. */
  readonly pushBase: { readonly seq: number; readonly state: DesktopAppState } | null;
  readonly optimistic: readonly OptimisticEntry[];
  readonly stateInFlightId: number | null;
  readonly stateFailed: boolean;
  readonly transcriptInFlightId: number | null;
  readonly transcriptFailed: boolean;
  readonly transcriptSettled: boolean;
  readonly transcriptRecord: SelectedTranscriptRecord | null;
  readonly receivedPushedTranscript: boolean;
}

export type DesktopHydrationEvent =
  | { readonly type: "bridge-missing" }
  | { readonly type: "bridge-present" }
  | { readonly type: "state-pull-started"; readonly attemptId: number }
  | {
      readonly type: "state-pull-succeeded";
      readonly attemptId: number;
      readonly state: DesktopAppState;
    }
  | { readonly type: "state-pull-failed"; readonly attemptId: number }
  | { readonly type: "state-pushed"; readonly push: PiDesktopStatePush }
  | { readonly type: "state-patched"; readonly snapshot: DesktopAppState | null }
  | { readonly type: "optimistic-added"; readonly id: number; readonly patch: OptimisticPatch }
  | { readonly type: "action-settled"; readonly id: number; readonly state?: DesktopAppState }
  | { readonly type: "extension-ui-pushed"; readonly update: SessionExtensionUiUpdate }
  | { readonly type: "transcript-pull-started"; readonly attemptId: number }
  | {
      readonly type: "transcript-pull-succeeded";
      readonly attemptId: number;
      readonly record: SelectedTranscriptRecord | null;
    }
  | { readonly type: "transcript-pull-failed"; readonly attemptId: number }
  | { readonly type: "transcript-pushed"; readonly record: SelectedTranscriptRecord | null };

export interface DesktopAppSession {
  readonly view: DesktopAppView;
  readonly snapshot: DesktopAppState | null;
  readonly selectedTranscript: SelectedTranscriptRecord | null;
  /** True while the shown thread is not yet the thread main has selected. */
  readonly selectionPending: boolean;
  readonly addOptimistic: (patch: OptimisticPatch) => number;
  readonly settleOptimistic: (id: number, state?: DesktopAppState) => void;
  readonly setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>;
  readonly retry: () => void;
  readonly relaunch: () => void;
  readonly canRelaunch: boolean;
}

/**
 * Classify by failed capability only. The cause is accepted so callers can log it,
 * but it is never copied into the returned value.
 */
export function classifyHydrationFailure(
  operation: "state",
  cause: unknown,
): Extract<DesktopHydrationFailure, { readonly code: "state-request-failed" }>;
export function classifyHydrationFailure(
  operation: "selected-transcript",
  cause: unknown,
): TranscriptHydrationFailure;
export function classifyHydrationFailure(
  operation: HydrationOperation,
  cause: unknown,
): DesktopHydrationFailure {
  void cause;
  if (operation === "state") {
    return { code: "state-request-failed" };
  }
  return { code: "selected-transcript-request-failed" };
}

export function initialDesktopHydrationModel(): DesktopHydrationModel {
  return {
    nextAttemptId: 1,
    bridgeMissing: false,
    liveSnapshot: null,
    pushBase: null,
    optimistic: [],
    stateInFlightId: null,
    stateFailed: false,
    transcriptInFlightId: null,
    transcriptFailed: false,
    transcriptSettled: false,
    transcriptRecord: null,
    receivedPushedTranscript: false,
  };
}

function mergeLiveSnapshot(
  current: DesktopAppState | null,
  incoming: DesktopAppState,
): DesktopAppState {
  return current && incoming.revision < current.revision ? current : incoming;
}

function withoutActionError(state: DesktopAppState): DesktopAppState {
  if (state.actionError === undefined) {
    return state;
  }
  const { actionError: _dropped, ...rest } = state;
  return rest;
}

let overlayCache: {
  live: DesktopAppState;
  optimistic: readonly OptimisticEntry[];
  result: DesktopAppState;
} | null = null;

/** The live state with pending optimistic patches applied in start order. */
export function overlaidSnapshot(model: DesktopHydrationModel): DesktopAppState | null {
  const live = model.liveSnapshot;
  if (!live || model.optimistic.length === 0) {
    return live;
  }
  if (overlayCache && overlayCache.live === live && overlayCache.optimistic === model.optimistic) {
    return overlayCache.result;
  }
  const result = model.optimistic.reduce((state, entry) => entry.patch(state), live);
  overlayCache = { live, optimistic: model.optimistic, result };
  return result;
}

/** True while any pending patch moves the shown thread away from the thread main has selected. */
export function isSelectionPending(model: DesktopHydrationModel): boolean {
  const live = model.liveSnapshot;
  if (!live) {
    return false;
  }
  const liveKey = selectedSessionKey(live);
  let state = live;
  for (const entry of model.optimistic) {
    state = entry.patch(state);
    if (selectedSessionKey(state) !== liveKey) {
      return true;
    }
  }
  return false;
}

function selectedSessionKey(snapshot: DesktopAppState | null): string {
  if (!snapshot) {
    return "";
  }
  return `${snapshot.selectedWorkspaceId}:${snapshot.selectedSessionId}`;
}

function transcriptMatchesSnapshot(
  record: SelectedTranscriptRecord | null,
  snapshot: DesktopAppState | null,
): boolean {
  return Boolean(
    record &&
    snapshot &&
    record.workspaceId === snapshot.selectedWorkspaceId &&
    record.sessionId === snapshot.selectedSessionId,
  );
}

function withLiveSnapshot(
  current: DesktopHydrationModel,
  next: DesktopAppState | null,
): DesktopHydrationModel {
  // The first snapshot (or a cleared one) is not a user session switch. Dual-lane
  // hydrate can settle the transcript before state, and those tests keep the record.
  if (!current.liveSnapshot || !next) {
    return { ...current, liveSnapshot: next };
  }
  const selectionChanged = selectedSessionKey(current.liveSnapshot) !== selectedSessionKey(next);
  if (!selectionChanged) {
    return { ...current, liveSnapshot: next };
  }
  if (transcriptMatchesSnapshot(current.transcriptRecord, next)) {
    return {
      ...current,
      liveSnapshot: next,
      transcriptFailed: false,
      transcriptSettled: true,
      transcriptInFlightId: null,
    };
  }
  return {
    ...current,
    liveSnapshot: next,
    transcriptFailed: false,
    transcriptSettled: false,
    transcriptRecord: null,
    receivedPushedTranscript: false,
    transcriptInFlightId: null,
  };
}

export function reduceDesktopHydration(
  current: DesktopHydrationModel,
  event: DesktopHydrationEvent,
): DesktopHydrationModel {
  switch (event.type) {
    case "bridge-missing":
      return { ...current, bridgeMissing: true };
    case "bridge-present":
      return { ...current, bridgeMissing: false };
    case "state-pull-started":
      return {
        ...current,
        nextAttemptId: current.nextAttemptId + 1,
        stateInFlightId: event.attemptId,
      };
    case "state-pull-succeeded":
      if (current.stateInFlightId !== event.attemptId) {
        return current;
      }
      return {
        ...withLiveSnapshot(current, mergeLiveSnapshot(current.liveSnapshot, event.state)),
        stateInFlightId: null,
        stateFailed: false,
      };
    case "state-pull-failed":
      if (current.stateInFlightId !== event.attemptId) {
        return current;
      }
      return {
        ...current,
        stateInFlightId: null,
        stateFailed: current.liveSnapshot === null,
      };
    case "state-pushed": {
      const { push } = event;
      let base: DesktopAppState;
      if (push.kind === "full") {
        base = push.state;
      } else if (current.pushBase?.seq === push.baseSeq) {
        base = applyDesktopStateDelta(current.pushBase.state, push.delta);
      } else {
        return current;
      }
      return {
        ...withLiveSnapshot(current, mergeLiveSnapshot(current.liveSnapshot, base)),
        pushBase: { seq: push.seq, state: base },
        stateFailed: false,
      };
    }
    case "state-patched":
      return withLiveSnapshot(current, event.snapshot);
    case "optimistic-added":
      return {
        ...current,
        optimistic: [...current.optimistic, { id: event.id, patch: event.patch }],
      };
    case "action-settled": {
      const optimistic = current.optimistic.filter((entry) => entry.id !== event.id);
      if (!event.state) {
        return { ...current, optimistic };
      }
      const answer = withoutActionError(event.state);
      return {
        ...withLiveSnapshot(current, mergeLiveSnapshot(current.liveSnapshot, answer)),
        optimistic,
      };
    }
    case "extension-ui-pushed": {
      // Before the first state arrives there is nothing to patch; that state includes this UI.
      const live = current.liveSnapshot;
      if (!live || event.update.revision < live.revision) {
        return current;
      }
      return {
        ...current,
        liveSnapshot: {
          ...live,
          revision: event.update.revision,
          sessionExtensionUiBySession: {
            ...live.sessionExtensionUiBySession,
            [event.update.sessionKey]: event.update.ui,
          },
        },
      };
    }
    case "transcript-pull-started":
      return {
        ...current,
        nextAttemptId: current.nextAttemptId + 1,
        transcriptInFlightId: event.attemptId,
      };
    case "transcript-pull-succeeded":
      if (current.transcriptInFlightId !== event.attemptId) {
        return current;
      }
      if (current.receivedPushedTranscript) {
        return {
          ...current,
          transcriptInFlightId: null,
          transcriptFailed: false,
          transcriptSettled: true,
        };
      }
      return {
        ...current,
        transcriptInFlightId: null,
        transcriptFailed: false,
        transcriptSettled: true,
        transcriptRecord: event.record,
      };
    case "transcript-pull-failed":
      if (current.transcriptInFlightId !== event.attemptId) {
        return current;
      }
      if (current.receivedPushedTranscript) {
        return {
          ...current,
          transcriptInFlightId: null,
          transcriptFailed: false,
          transcriptSettled: true,
        };
      }
      return {
        ...current,
        transcriptInFlightId: null,
        transcriptFailed: true,
        transcriptSettled: true,
      };
    case "transcript-pushed":
      return {
        ...current,
        receivedPushedTranscript: true,
        transcriptFailed: false,
        transcriptSettled: true,
        transcriptRecord: event.record,
      };
  }
}

function deriveTranscriptView(model: DesktopHydrationModel): TranscriptHydrationView {
  if (model.transcriptFailed) {
    return {
      kind: "failed",
      failure: { code: "selected-transcript-request-failed" },
      retrying: model.transcriptInFlightId !== null,
    };
  }
  if (model.transcriptSettled || model.receivedPushedTranscript) {
    return { kind: "ready", record: model.transcriptRecord };
  }
  return { kind: "loading" };
}

export function deriveDesktopAppView(model: DesktopHydrationModel): DesktopAppView {
  if (model.bridgeMissing && model.liveSnapshot === null) {
    return {
      kind: "failed",
      failure: { code: "bridge-unavailable" },
      retrying: false,
    };
  }
  const snapshot = overlaidSnapshot(model);
  if (snapshot) {
    return {
      kind: "ready",
      snapshot,
      transcript: deriveTranscriptView(model),
    };
  }
  if (model.stateFailed) {
    return {
      kind: "failed",
      failure: { code: "state-request-failed" },
      retrying: model.stateInFlightId !== null,
    };
  }
  return { kind: "loading" };
}

export function retryableHydrationTargets(
  model: DesktopHydrationModel,
): readonly HydrationTarget[] {
  if (model.bridgeMissing) {
    return [];
  }
  const targets: HydrationTarget[] = [];
  if (model.liveSnapshot === null && model.stateInFlightId === null) {
    targets.push("state");
  }
  if (model.transcriptInFlightId === null && (model.transcriptFailed || !model.transcriptSettled)) {
    targets.push("selected-transcript");
  }
  return targets;
}

function createInitialHydrationModel(): DesktopHydrationModel {
  const initial = initialDesktopHydrationModel();
  if (typeof window === "undefined" || window.piApp) {
    return initial;
  }
  return reduceDesktopHydration(initial, { type: "bridge-missing" });
}

export function useDesktopAppState(): DesktopAppSession {
  // First hook of App, the only caller, so this spans App's own render.
  useRenderSection("render:app");
  const [model, setModel] = useState<DesktopHydrationModel>(createInitialHydrationModel);
  const modelRef = useRef(model);

  const apply = useCallback((event: DesktopHydrationEvent) => {
    const next = reduceDesktopHydration(modelRef.current, event);
    modelRef.current = next;
    setModel(next);
  }, []);

  const pullState = useCallback(
    (api: PiDesktopApi) => {
      const attemptId = modelRef.current.nextAttemptId;
      apply({ type: "state-pull-started", attemptId });
      void api.getState().then(
        (state) => {
          apply({ type: "state-pull-succeeded", attemptId, state });
        },
        (error: unknown) => {
          console.error(
            "[renderer] getState failed",
            classifyHydrationFailure("state", error),
            error,
          );
          apply({ type: "state-pull-failed", attemptId });
        },
      );
    },
    [apply],
  );

  const pullTranscript = useCallback(
    (api: PiDesktopApi) => {
      const attemptId = modelRef.current.nextAttemptId;
      apply({ type: "transcript-pull-started", attemptId });
      void api.getSelectedTranscript().then(
        (record) => {
          apply({ type: "transcript-pull-succeeded", attemptId, record });
        },
        (error: unknown) => {
          console.error(
            "[renderer] getSelectedTranscript failed",
            classifyHydrationFailure("selected-transcript", error),
            error,
          );
          apply({ type: "transcript-pull-failed", attemptId });
        },
      );
    },
    [apply],
  );

  useEffect(() => {
    let active = true;
    const api = window.piApp;
    if (!api) {
      apply({ type: "bridge-missing" });
      return undefined;
    }

    apply({ type: "bridge-present" });

    const unsubscribeState = api.onStateChanged((push) => {
      if (!active) {
        return;
      }
      if (push.kind === "delta" && modelRef.current.pushBase?.seq !== push.baseSeq) {
        api.resendState(push.seq);
        return;
      }
      apply({ type: "state-pushed", push });
    });
    let resendRequested = false;
    const unsubscribeTranscript = api.onSelectedTranscriptChanged((payload) => {
      if (!active) {
        return;
      }
      if (payload && "rows" in payload) {
        // A patch only fits the record main last pushed, not one this window pulled itself.
        const current = modelRef.current;
        const record = current.receivedPushedTranscript
          ? applySelectedTranscriptPatch(current.transcriptRecord, payload)
          : undefined;
        if (record) {
          apply({ type: "transcript-pushed", record });
        } else if (!resendRequested) {
          resendRequested = true;
          api.resendSelectedTranscript();
        }
        return;
      }
      resendRequested = false;
      apply({ type: "transcript-pushed", record: payload });
    });
    const unsubscribeExtensionUi = api.onExtensionUiChanged((update) => {
      if (active) {
        apply({ type: "extension-ui-pushed", update });
      }
    });

    pullState(api);
    pullTranscript(api);

    return () => {
      active = false;
      unsubscribeState();
      unsubscribeTranscript();
      unsubscribeExtensionUi();
    };
  }, [apply, pullState, pullTranscript]);

  const setSnapshot = useCallback<Dispatch<SetStateAction<DesktopAppState | null>>>((update) => {
    const from = modelRef.current.liveSnapshot;
    const next = typeof update === "function" ? update(from) : update;
    if (next === from) {
      return;
    }
    const reduced = reduceDesktopHydration(modelRef.current, {
      type: "state-patched",
      snapshot: next,
    });
    modelRef.current = reduced;
    setModel(reduced);
  }, []);

  const nextOptimisticId = useRef(1);
  const addOptimistic = useCallback(
    (patch: OptimisticPatch) => {
      const id = nextOptimisticId.current++;
      apply({ type: "optimistic-added", id, patch });
      return id;
    },
    [apply],
  );
  const settleOptimistic = useCallback(
    (id: number, state?: DesktopAppState) => apply({ type: "action-settled", id, state }),
    [apply],
  );

  const view = useMemo(() => deriveDesktopAppView(model), [model]);
  const selectionPending = useMemo(() => isSelectionPending(model), [model]);

  const retry = useCallback(() => {
    const api = window.piApp;
    if (!api) {
      apply({ type: "bridge-missing" });
      return;
    }
    apply({ type: "bridge-present" });
    const targets = retryableHydrationTargets(modelRef.current);
    if (targets.includes("state")) {
      pullState(api);
    }
    if (targets.includes("selected-transcript")) {
      pullTranscript(api);
    }
  }, [apply, pullState, pullTranscript]);

  const relaunch = useCallback(() => {
    const api = window.piApp;
    if (!api) {
      return;
    }
    api.relaunchApplication().catch((error: unknown) => {
      console.error("[renderer] relaunchApplication failed", error);
    });
  }, []);

  return {
    view,
    snapshot: view.kind === "ready" ? view.snapshot : null,
    selectedTranscript: model.transcriptRecord,
    selectionPending,
    addOptimistic,
    settleOptimistic,
    setSnapshot,
    retry,
    relaunch,
    canRelaunch: Boolean(typeof window !== "undefined" && window.piApp) && !model.bridgeMissing,
  };
}

/**
 * Never let a state snapshot with a lower revision overwrite a newer one. IPC
 * responses race the pushed state-changed events: a response is built when the
 * handler returns, but concurrent session events can bump the state (and get
 * pushed) before the response crosses the IPC boundary. Applying the stale
 * response unguarded would silently roll the UI back — e.g. a /name rename
 * right after an aborted run lost its title this way.
 */
export function applySnapshotIfNewer(
  setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>,
  incoming: DesktopAppState,
): void {
  const answer = withoutActionError(incoming);
  setSnapshot((current) => (current && answer.revision < current.revision ? current : answer));
}

export function updateSnapshot(
  setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>,
  action: () => Promise<DesktopAppState>,
) {
  return action()
    .then((state) => {
      applySnapshotIfNewer(setSnapshot, state);
      return state;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      setSnapshot((current) => (current ? { ...current, lastError: message } : current));
      // Keep the rejection so callers do not run success-only actions such as clearing drafts.
      throw error;
    });
}

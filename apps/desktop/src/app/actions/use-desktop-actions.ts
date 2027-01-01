import {
  useCallback,
  useMemo,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { DesktopAppState } from "../../../contracts/desktop-state";
import { applySnapshotIfNewer, type OptimisticPatch } from "../desktop-app-state";
import {
  createActionTracker,
  describeActionError,
  type ActionStatus,
  type ActionTracker,
} from "./action-tracker";
import { settleValue, startValue } from "./pending-values";

export const desktopActionTracker: ActionTracker = createActionTracker();

export type ActionOutcome =
  | { readonly kind: "skipped" }
  | { readonly kind: "succeeded"; readonly state: DesktopAppState; readonly error?: undefined }
  | { readonly kind: "failed"; readonly error: string; readonly state?: DesktopAppState };

export interface StateActionRequest {
  readonly key: string;
  readonly label: string;
  /** Calling release ends the pending state now; the outcome still arrives when the promise settles. */
  readonly run: (release: () => void) => Promise<DesktopAppState>;
  /** Shown on top of the live state until the action settles. Must be pure. */
  readonly optimistic?: OptimisticPatch;
  /** No spinner or pending text: the result already shows. */
  readonly quiet?: boolean;
  /** A start while one is pending replaces it instead of being skipped. */
  readonly replacePending?: boolean;
  readonly beside?: boolean;
  /** Which of several controls sharing the key started it; kept on its pending and failed status. */
  readonly origin?: string;
  /** The picked value, shown by `useShownValue(key)` until main has answered. */
  readonly value?: unknown;
  /** Main's state does not carry the value: it stays held until `confirmReadValues`. */
  readonly readBack?: boolean;
}

export type RunStateAction = (request: StateActionRequest) => Promise<ActionOutcome>;

export interface StateActionDeps {
  readonly setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>;
  readonly addOptimistic: (patch: OptimisticPatch) => number;
  readonly settleOptimistic: (id: number, state?: DesktopAppState) => void;
}

/** Never rejects: a caller that must keep work on failure checks the outcome. */
export function createStateActionRunner(
  deps: StateActionDeps,
  tracker: ActionTracker = desktopActionTracker,
): RunStateAction {
  return async (request) => {
    const { key, label, run, optimistic, replacePending, beside, origin, quiet, value, readBack } =
      request;
    const ticket = tracker.begin(key, label, { replacePending, beside, origin, quiet });
    if (!ticket) {
      return { kind: "skipped" };
    }
    // Both do nothing for a request without a value.
    startValue(key, ticket.id, value);
    const optimisticId = optimistic ? deps.addOptimistic(optimistic) : undefined;
    const applyAnswer = (state?: DesktopAppState) => {
      if (optimisticId !== undefined) {
        deps.settleOptimistic(optimisticId, state);
      } else if (state) {
        applySnapshotIfNewer(deps.setSnapshot, state);
      }
    };
    try {
      const state = await run(() => tracker.release(ticket));
      applyAnswer(state);
      settleValue(key, ticket.id, state.actionError === undefined, readBack);
      if (state.actionError !== undefined) {
        tracker.settle(ticket, { ok: false, error: state.actionError });
        return { kind: "failed", error: state.actionError, state };
      }
      tracker.settle(ticket, { ok: true });
      return { kind: "succeeded", state };
    } catch (error) {
      applyAnswer();
      settleValue(key, ticket.id, false, readBack);
      tracker.settle(ticket, { ok: false, error });
      return { kind: "failed", error: describeActionError(error) };
    }
  };
}

export type ValueActionOutcome<T> =
  | { readonly kind: "skipped" }
  | { readonly kind: "succeeded"; readonly value: T }
  | { readonly kind: "failed"; readonly error: string };

/** Same lifecycle for a call that does not return app state. */
export async function runAction<T>(
  request: {
    readonly key: string;
    readonly label: string;
    readonly run: () => Promise<T>;
    /** Which of several controls sharing the key started it; kept on its pending and failed status. */
    readonly origin?: string;
  },
  tracker: ActionTracker = desktopActionTracker,
): Promise<ValueActionOutcome<T>> {
  const ticket = tracker.begin(request.key, request.label, { origin: request.origin });
  if (!ticket) {
    return { kind: "skipped" };
  }
  try {
    const value = await request.run();
    tracker.settle(ticket, { ok: true });
    return { kind: "succeeded", value };
  } catch (error) {
    tracker.settle(ticket, { ok: false, error });
    return { kind: "failed", error: describeActionError(error) };
  }
}

/** The runner never rejects; this only logs a bug if it ever does. */
export function logUnexpectedActionError(error: unknown): void {
  console.error("[renderer] action runner failed", error);
}

export function useStateActionRunner(deps: StateActionDeps): RunStateAction {
  const { setSnapshot, addOptimistic, settleOptimistic } = deps;
  return useCallback(
    (request) => createStateActionRunner({ setSnapshot, addOptimistic, settleOptimistic })(request),
    [setSnapshot, addOptimistic, settleOptimistic],
  );
}

/** Every pending or failed status among the keys; keeps its identity until one changes. */
export function useActionStatuses(keys: readonly string[]): readonly ActionStatus[] {
  const signature = useSyncExternalStore(desktopActionTracker.subscribe, () =>
    JSON.stringify(desktopActionTracker.statuses(keys)),
  );
  return useMemo(() => desktopActionTracker.statuses(keys), [signature]);
}

/** The keys that are pending or failed now. */
export function useActiveActionKeys(): ReadonlySet<string> {
  const signature = useSyncExternalStore(desktopActionTracker.subscribe, () =>
    desktopActionTracker.activeKeys().join("\n"),
  );
  return useMemo(() => new Set(signature ? signature.split("\n") : []), [signature]);
}

/** Which of the keys are pending now; re-renders when that set changes. */
export function usePendingKeys(keys: readonly string[]): ReadonlySet<string> {
  const signature = useSyncExternalStore(desktopActionTracker.subscribe, () =>
    keys.filter((key) => desktopActionTracker.status(key).phase === "pending").join("\n"),
  );
  return useMemo(() => new Set(signature ? signature.split("\n") : []), [signature]);
}

/** True while an action with this key is pending. */
export function isActionPending(key: string): boolean {
  return desktopActionTracker.status(key).phase === "pending";
}

export function dismissAction(key: string): void {
  desktopActionTracker.dismiss(key);
}

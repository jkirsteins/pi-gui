import type { BillingType } from "@pi-gui/session-driver/billing";
import { useSyncExternalStore } from "react";
import { windowCore } from "../../../contracts/client-core";
import { sessionModelKey, sessionThinkingKey } from "./action-keys";

const listeners = new Set<() => void>();
const changed = () => [...listeners].forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function startValue(key: string, id: number, value: unknown): void {
  windowCore.valueStart(key, id, value);
  changed();
}

export function settleValue(key: string, id: number, ok: boolean, readBack = false): void {
  windowCore.valueSettle(key, id, ok, readBack);
  changed();
}

/** For a value that main's state does not carry: call after it was read again. */
export function confirmReadValues(): void {
  windowCore.valueConfirmAll();
  changed();
}

/** Changes each time a change asks for its values to be read again. */
export function useReadBacks(): number {
  return useSyncExternalStore(subscribe, () => windowCore.valueReadBacks());
}

/** The picked value while one is held for the key, else `live`. */
export function useShownValue<T>(key: string, live: T): T {
  // The snapshot is only the held value: a `live` object is new on every render, and a snapshot
  // that changes each time keeps React from ever skipping a render.
  useSyncExternalStore(subscribe, () => windowCore.valueShown(key, undefined));
  return windowCore.valueShown(key, live);
}

/** The model and thinking level a thread's pickers show. */
export function useShownSessionPicks(
  workspaceId: string | undefined,
  sessionId: string | undefined,
  live: {
    readonly provider: string | undefined;
    readonly modelId: string | undefined;
    readonly billing: BillingType | undefined;
    readonly thinkingLevel: string | undefined;
  },
) {
  const thread = [String(workspaceId), String(sessionId)] as const;
  return {
    ...useShownValue(sessionModelKey(...thread), {
      provider: live.provider,
      modelId: live.modelId,
      billing: live.billing,
    }),
    thinkingLevel: useShownValue(sessionThinkingKey(...thread), live.thinkingLevel),
  };
}

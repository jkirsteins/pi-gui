import { useSyncExternalStore } from "react";

export const BASE_SYNC_STORAGE_KEY = "pi-gui:base-sync-chip";
const CHANGE_EVENT = "pi-gui:base-sync-chip-change";

export function readBaseSyncChip(): boolean {
  try {
    return window.localStorage.getItem(BASE_SYNC_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function writeBaseSyncChip(on: boolean): void {
  try {
    window.localStorage.setItem(BASE_SYNC_STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Storage may be unavailable; the choice then lasts until the next read.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useBaseSyncChip(): boolean {
  return useSyncExternalStore(subscribe, readBaseSyncChip);
}

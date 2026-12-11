import { useSyncExternalStore } from "react";

export type SpecLayout = "folded" | "outline";

export const SPEC_LAYOUT_STORAGE_KEY = "pi-gui:approval-spec-layout";
const CHANGE_EVENT = "pi-gui:spec-layout-change";

export function readSpecLayout(): SpecLayout {
  try {
    const stored = window.localStorage.getItem(SPEC_LAYOUT_STORAGE_KEY);
    return stored === "outline" ? "outline" : "folded";
  } catch {
    return "folded";
  }
}

export function writeSpecLayout(layout: SpecLayout): void {
  try {
    window.localStorage.setItem(SPEC_LAYOUT_STORAGE_KEY, layout);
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

export function useSpecLayout(): SpecLayout {
  return useSyncExternalStore(subscribe, readSpecLayout);
}

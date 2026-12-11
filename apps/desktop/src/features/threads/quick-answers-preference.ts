import { useSyncExternalStore } from "react";

export const QUICK_ANSWERS_STORAGE_KEY = "pi-gui:sidebar-quick-answers";
const CHANGE_EVENT = "pi-gui:sidebar-quick-answers-change";

export function readQuickAnswers(): boolean {
  try {
    return window.localStorage.getItem(QUICK_ANSWERS_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function writeQuickAnswers(on: boolean): void {
  try {
    window.localStorage.setItem(QUICK_ANSWERS_STORAGE_KEY, on ? "on" : "off");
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

export function useQuickAnswers(): boolean {
  return useSyncExternalStore(subscribe, readQuickAnswers);
}

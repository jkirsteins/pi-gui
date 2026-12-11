import { useSyncExternalStore } from "react";

export const FOLDER_ACTIVITY_STORAGE_KEY = "pi-gui:collapsed-folder-activity";
const CHANGE_EVENT = "pi-gui:folder-activity-change";

export function readFolderActivity(): boolean {
  try {
    return window.localStorage.getItem(FOLDER_ACTIVITY_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function writeFolderActivity(on: boolean): void {
  try {
    window.localStorage.setItem(FOLDER_ACTIVITY_STORAGE_KEY, on ? "on" : "off");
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

export function useFolderActivity(): boolean {
  return useSyncExternalStore(subscribe, readFolderActivity);
}

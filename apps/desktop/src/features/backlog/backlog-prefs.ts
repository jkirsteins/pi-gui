import {
  BACKLOG_GROUPINGS,
  BACKLOG_SORTS,
  type BacklogGrouping,
  type BacklogSort,
} from "./backlog-view-model";

export type BacklogLayout = "list" | "board";

export interface BacklogPrefs {
  readonly layout: BacklogLayout;
  readonly sort: BacklogSort;
  readonly grouping: BacklogGrouping;
  readonly showDone: boolean;
}

const STORAGE_KEY = "pi-gui.backlog.prefs";

export const DEFAULT_BACKLOG_PREFS: BacklogPrefs = {
  layout: "list",
  sort: "manual",
  grouping: "status",
  showDone: false,
};

export function loadBacklogPrefs(): BacklogPrefs {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Record<
      string,
      unknown
    > | null;
    if (!raw || typeof raw !== "object") return DEFAULT_BACKLOG_PREFS;
    return {
      layout: raw.layout === "board" ? "board" : "list",
      sort: BACKLOG_SORTS.some((sort) => sort.id === raw.sort)
        ? (raw.sort as BacklogSort)
        : DEFAULT_BACKLOG_PREFS.sort,
      grouping: BACKLOG_GROUPINGS.some((grouping) => grouping.id === raw.grouping)
        ? (raw.grouping as BacklogGrouping)
        : DEFAULT_BACKLOG_PREFS.grouping,
      showDone: raw.showDone === true,
    };
  } catch {
    return DEFAULT_BACKLOG_PREFS;
  }
}

export function saveBacklogPrefs(prefs: BacklogPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage can be unavailable; the choices then last for this session only.
  }
}

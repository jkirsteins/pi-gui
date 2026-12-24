import {
  BACKLOG_GROUPINGS,
  BACKLOG_SORTS,
  NO_FILTERS,
  type BacklogFilters,
  type BacklogGrouping,
  type BacklogReadiness,
  type BacklogSort,
} from "../../../contracts/backlog-view-model";

export type BacklogLayout = "list" | "board";

export interface BacklogPrefs {
  readonly layout: BacklogLayout;
  readonly sort: BacklogSort;
  readonly grouping: BacklogGrouping;
  readonly showDone: boolean;
  readonly filters: BacklogFilters;
}

const STORAGE_KEY = "pi-gui.backlog.prefs";

export const DEFAULT_BACKLOG_PREFS: BacklogPrefs = {
  layout: "list",
  sort: "manual",
  grouping: "status",
  showDone: false,
  filters: NO_FILTERS,
};

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function loadFilters(value: unknown): BacklogFilters {
  if (!value || typeof value !== "object") return NO_FILTERS;
  const raw = value as Record<string, unknown>;
  return {
    epics: raw.epics === true,
    types: strings(raw.types),
    priorities: strings(raw.priorities),
    labels: strings(raw.labels),
    milestones: strings(raw.milestones),
    readiness: strings(raw.readiness).filter(
      (entry): entry is BacklogReadiness => entry === "ready" || entry === "blocked",
    ),
  };
}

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
      filters: loadFilters(raw.filters),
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

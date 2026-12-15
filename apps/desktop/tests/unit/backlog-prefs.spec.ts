import { expect, test } from "@playwright/test";
import {
  DEFAULT_BACKLOG_PREFS,
  loadBacklogPrefs,
  saveBacklogPrefs,
} from "../../src/features/backlog/backlog-prefs";
import { NO_FILTERS } from "../../src/features/backlog/backlog-view-model";

type TestGlobal = { window?: unknown };

test.beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as TestGlobal).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  };
});

test.afterEach(() => {
  delete (globalThis as TestGlobal).window;
});

const KEY = "pi-gui.backlog.prefs";
const store = () =>
  (globalThis as unknown as { window: { localStorage: Storage } }).window.localStorage;

test("saved filters load safely", () => {
  store().setItem(KEY, JSON.stringify({ layout: "board" }));
  expect(loadBacklogPrefs().filters).toEqual(NO_FILTERS);

  store().setItem(
    KEY,
    JSON.stringify({
      filters: { epics: "yes", types: [1, "bug"], labels: "ui", readiness: ["ready", "soon"] },
    }),
  );
  expect(loadBacklogPrefs().filters).toEqual({
    ...NO_FILTERS,
    epics: false,
    types: ["bug"],
    labels: [],
    readiness: ["ready"],
  });

  const filters = {
    ...NO_FILTERS,
    epics: true,
    types: ["feature"],
    readiness: ["blocked" as const],
  };
  saveBacklogPrefs({ ...DEFAULT_BACKLOG_PREFS, filters });
  expect(loadBacklogPrefs().filters).toEqual(filters);
});

import { expect, test } from "@playwright/test";
import {
  DECISION_DEFAULTS,
  DECISION_LABELS,
  DECISION_TYPES,
  EMPTY_LEAD_DECISION_SETTINGS,
  resolveDecisions,
  withDecisionDefault,
  withThreadDecision,
  type DecisionRef,
  type LeadDecisionSettings,
  toDecisionValues,
} from "../../contracts/lead-decisions";
import { decodePersistedUiState } from "../../electron/persistence/app-store-persistence";

const T: DecisionRef = { rootWorkspaceId: "P", sessionKey: "W:T" };
const U: DecisionRef = { rootWorkspaceId: "P", sessionKey: "P:U" };

function view(settings: LeadDecisionSettings, ref: DecisionRef) {
  const rows = resolveDecisions(settings, ref);
  return {
    values: Object.fromEntries(rows.map((row) => [row.type, row.value])),
    pinned: rows.filter((row) => row.pinned).map((row) => row.type),
  };
}

function roundTrip(settings: LeadDecisionSettings): LeadDecisionSettings {
  const saved: unknown = JSON.parse(
    JSON.stringify({
      version: 19,
      leadDecisionDefaultsByWorkspace: settings.defaultsByWorkspace,
      leadDecisionPinsBySession: settings.pinsBySession,
    }),
  );
  const decoded = decodePersistedUiState(saved);
  return {
    defaultsByWorkspace: decoded.leadDecisionDefaultsByWorkspace ?? {},
    pinsBySession: decoded.leadDecisionPinsBySession ?? {},
  };
}

test("a thread follows the project default until the user pins a type", () => {
  const types = [...DECISION_TYPES];
  expect(types).toEqual([
    "question",
    "backlog",
    "understanding",
    "design",
    "amendment",
    "worker_model",
    "task_kind",
    "waive_checks",
    "merge",
    "done",
  ]);
  expect(Object.values(DECISION_DEFAULTS)).toEqual(types.map(() => "ask"));
  expect(DECISION_LABELS.question).toBe("Other questions");
  expect(
    toDecisionValues({ subtask_question: "lead", subthread_card: "lead", merge: "lead" }),
  ).toEqual({ merge: "lead" });
  const old = decodePersistedUiState({
    version: 19,
    leadDecisionDefaultsByWorkspace: { P: { subthread_card: "lead", done: "lead" } },
    leadDecisionPinsBySession: { "W:T": { subthread_card: "lead" } },
  });
  const saved: LeadDecisionSettings = {
    defaultsByWorkspace: old.leadDecisionDefaultsByWorkspace ?? {},
    pinsBySession: old.leadDecisionPinsBySession ?? {},
  };
  expect(saved.defaultsByWorkspace).toEqual({ P: { done: "lead" } });
  expect(view(saved, T).values).toEqual({ ...DECISION_DEFAULTS, done: "lead" });
  expect(view(saved, T).pinned).toEqual([]);

  let settings = EMPTY_LEAD_DECISION_SETTINGS;
  settings = withDecisionDefault(settings, "P", "question", "lead");
  for (const ref of [T, U]) {
    const { values, pinned } = view(settings, ref);
    expect(values.question).toBe("lead");
    for (const type of types.filter((t) => t !== "question")) {
      expect(values[type]).toBe(DECISION_DEFAULTS[type]);
    }
    expect(pinned).toEqual([]);
  }

  settings = withThreadDecision(settings, "W:T", "design", "lead");
  expect(view(settings, T).values.design).toBe("lead");
  expect(view(settings, T).pinned).toEqual(["design"]);
  expect(view(settings, U).values.design).toBe("ask");

  settings = withDecisionDefault(settings, "P", "design", "ask");
  settings = withDecisionDefault(settings, "P", "done", "lead");
  expect(view(settings, T).values.design).toBe("lead");
  expect(view(settings, T).values.done).toBe("lead");

  const reloaded = roundTrip(settings);
  expect(view(reloaded, T)).toEqual(view(settings, T));
  expect(view(reloaded, U)).toEqual(view(settings, U));

  settings = withThreadDecision(settings, "W:T", "design", "default");
  expect(view(settings, T).values.design).toBe("ask");
  expect(view(settings, T).pinned).toEqual([]);
  expect(settings.pinsBySession).toEqual({});

  const other = view(EMPTY_LEAD_DECISION_SETTINGS, { rootWorkspaceId: "Z", sessionKey: "Z:1" });
  expect(other.values).toEqual(DECISION_DEFAULTS);
  expect(other.pinned).toEqual([]);
});

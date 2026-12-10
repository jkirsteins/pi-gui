import { expect, test } from "@playwright/test";
import {
  applyDesktopStateDelta,
  DESKTOP_STATE_RECORD_KEYS,
} from "../../contracts/desktop-state-delta";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type SessionRecord,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import { diffDesktopState } from "../../electron/windows/state-delta";

function thread(workspace: number, index: number): SessionRecord {
  return {
    id: `s${workspace}-${index}`,
    title: `Thread ${workspace}-${index}`,
    updatedAt: "2026-01-01T00:00:00.000Z",
    preview: "preview",
    status: "idle",
    hasUnseenUpdate: false,
  };
}

function fixture(threadsPerWorkspace: number, catalogBytes = 100): DesktopAppState {
  const workspaces: WorkspaceRecord[] = [0, 1, 2].map((w) => ({
    id: `w${w}`,
    name: `Workspace ${w}`,
    path: `/tmp/w${w}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: Array.from({ length: threadsPerWorkspace }, (_, i) => thread(w, i)),
  }));
  const keyed = (value: (id: string) => unknown) => {
    const record: Record<string, unknown> = {};
    for (const w of workspaces) {
      record[w.id] = value(w.id);
      for (const s of w.sessions.slice(0, 3)) {
        record[`${w.id}:${s.id}`] = value(s.id);
      }
    }
    return record;
  };
  const state: Record<string, unknown> = {
    ...createEmptyDesktopAppState(),
    workspaces,
    revision: 1,
  };
  for (const key of DESKTOP_STATE_RECORD_KEYS) {
    state[key] = keyed((id) => ({
      id,
      key,
      pad: key === "runtimeByWorkspace" ? "x".repeat(catalogBytes) : "",
    }));
  }
  state.sessionUsageBySession = {
    ...(state.sessionUsageBySession as object),
    "extra:usage": { tokens: 1 },
    "extra:usage2": { tokens: 2 },
  };
  return state as unknown as DesktopAppState;
}

function withThread(
  state: DesktopAppState,
  workspaceId: string,
  update: (sessions: readonly SessionRecord[]) => readonly SessionRecord[],
): DesktopAppState {
  return {
    ...state,
    revision: state.revision + 1,
    workspaces: state.workspaces.map((w) =>
      w.id === workspaceId ? { ...w, sessions: update(w.sessions) } : w,
    ),
  };
}

function roundTrip(first: DesktopAppState, next: DesktopAppState): DesktopAppState {
  const delta = diffDesktopState(first, next);
  expect(delta).toBeDefined();
  return applyDesktopStateDelta(first, structuredClone(delta!));
}

interface Changed {
  readonly workspaces?: readonly string[];
  readonly threads?: readonly string[];
  readonly records?: readonly string[];
}

/** Every workspace, thread and record entry of `base` that is still there and not changed is the same object. */
function expectKept(base: DesktopAppState, rebuilt: DesktopAppState, changed: Changed = {}): void {
  for (const workspace of base.workspaces) {
    const after = rebuilt.workspaces.find((candidate) => candidate.id === workspace.id);
    if (!after) continue;
    if (!changed.workspaces?.includes(workspace.id)) {
      expect(after, `workspace ${workspace.id}`).toBe(workspace);
    }
    for (const session of workspace.sessions) {
      const key = `${workspace.id}:${session.id}`;
      const kept = after.sessions.find((candidate) => candidate.id === session.id);
      if (kept && !changed.threads?.includes(key)) {
        expect(kept, `thread ${key}`).toBe(session);
      }
    }
  }
  for (const key of DESKTOP_STATE_RECORD_KEYS) {
    const before = base[key] as Record<string, unknown>;
    const after = rebuilt[key] as Record<string, unknown>;
    for (const entry of Object.keys(before)) {
      if (Object.hasOwn(after, entry) && !changed.records?.includes(`${key}:${entry}`)) {
        expect(after[entry], `${key}:${entry}`).toBe(before[entry]);
      }
    }
  }
}

test("a change rebuilds the next state and keeps unchanged objects", () => {
  const first = fixture(20);

  // one thread's preview, status and updatedAt
  {
    const next = withThread(first, "w1", (sessions) =>
      sessions.map((s, i) =>
        i === 5
          ? { ...s, preview: "new", status: "running", updatedAt: "2026-01-02T00:00:00.000Z" }
          : s,
      ),
    );
    const rebuilt = roundTrip(first, next);
    expect(rebuilt).toEqual(next);
    expectKept(first, rebuilt, { workspaces: ["w1"], threads: ["w1:s1-5"] });
  }
  // a thread added
  {
    const next = withThread(first, "w0", (sessions) => [thread(0, 99), ...sessions]);
    const rebuilt = roundTrip(first, next);
    expect(rebuilt).toEqual(next);
    expectKept(first, rebuilt, { workspaces: ["w0"] });
  }
  // a thread removed
  {
    const next = withThread(first, "w2", (sessions) => sessions.filter((_, i) => i !== 3));
    const rebuilt = roundTrip(first, next);
    expect(rebuilt).toEqual(next);
    expectKept(first, rebuilt, { workspaces: ["w2"] });
  }
  // two workspaces swapped
  {
    const [a, b, c] = first.workspaces;
    const next = { ...first, revision: 9, workspaces: [b!, a!, c!] };
    const rebuilt = roundTrip(first, next);
    expect(rebuilt).toEqual(next);
    expectKept(first, rebuilt);
  }
  // a workspace removed
  {
    const next = { ...first, revision: 9, workspaces: first.workspaces.slice(0, 2) };
    const rebuilt = roundTrip(first, next);
    expect(rebuilt).toEqual(next);
    expectKept(first, rebuilt);
  }
  // sessionUsageBySession: one entry added, another removed
  {
    const usage = { ...first.sessionUsageBySession };
    delete usage["extra:usage"];
    (usage as Record<string, unknown>)["extra:usage3"] = { tokens: 3 };
    const next = { ...first, revision: 9, sessionUsageBySession: usage };
    const rebuilt = roundTrip(first, next);
    expect(rebuilt).toEqual(next);
    expect("extra:usage" in rebuilt.sessionUsageBySession).toBe(false);
    expectKept(first, rebuilt);
  }
  // lastError set, then removed again
  {
    const withError = { ...first, revision: 9, lastError: "boom" };
    const rebuiltWith = roundTrip(first, withError);
    expect(rebuiltWith).toEqual(withError);
    expectKept(first, rebuiltWith);
    const { lastError: _gone, ...without } = withError;
    const next = { ...without, revision: 10 } as DesktopAppState;
    const rebuilt = roundTrip(rebuiltWith, next);
    expect(rebuilt).toEqual(next);
    expect("lastError" in rebuilt).toBe(false);
    expectKept(rebuiltWith, rebuilt);
  }
  // only the revision raised
  {
    const next = { ...first, revision: 77 };
    const delta = diffDesktopState(first, next)!;
    expect(delta).toEqual({ set: { revision: 77 } });
    const rebuilt = applyDesktopStateDelta(first, structuredClone(delta));
    expect(rebuilt).toEqual(next);
    expectKept(first, rebuilt);
  }
  // rebuilt but equal objects produce no change
  {
    const copy = structuredClone(first);
    expect(diffDesktopState(first, copy)).toBeUndefined();
  }
});

test("a change for one thread is small and leaves the model catalog out", () => {
  const first = fixture(134, 50_000); // 3 x 134 = 402 threads
  expect(first.workspaces.reduce((n, w) => n + w.sessions.length, 0)).toBeGreaterThanOrEqual(400);

  const changedThread = withThread(first, "w1", (sessions) =>
    sessions.map((s, i) => (i === 7 ? { ...s, preview: "streaming", status: "running" } : s)),
  );
  const threadDelta = diffDesktopState(first, changedThread)!;
  expect(Object.keys(threadDelta.set ?? {})).toEqual(["revision"]);
  expect(threadDelta.records).toBeUndefined();
  expect(threadDelta.workspaces?.ids).toBeUndefined();
  expect(threadDelta.workspaces?.changed).toHaveLength(1);
  expect(threadDelta.workspaces!.changed[0]!.sessions!.map((s) => s.id)).toEqual(["s1-7"]);
  expect(threadDelta.workspaces!.changed[0]!.header).toBeUndefined();
  expect(JSON.stringify(threadDelta).length).toBeLessThan(JSON.stringify(first).length / 100);

  const catalog = { ...first.runtimeByWorkspace, w2: { id: "w2", key: "changed", pad: "y" } };
  const catalogNext = {
    ...first,
    revision: first.revision + 1,
    runtimeByWorkspace: catalog as never,
  };
  const catalogDelta = diffDesktopState(first, catalogNext)!;
  expect(Object.keys(catalogDelta.set ?? {})).toEqual(["revision"]);
  expect(Object.keys(catalogDelta.records ?? {})).toEqual(["runtimeByWorkspace"]);
  expect(Object.keys(catalogDelta.records!.runtimeByWorkspace!.set)).toEqual(["w2"]);
  expect(catalogDelta.records!.runtimeByWorkspace!.remove).toEqual([]);
  expect(catalogDelta.workspaces).toBeUndefined();
});

import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import { threadActionCounters } from "../../contracts/thread-action-facts";
import {
  archiveSessionPatch,
  pinSessionPatch,
  removalPatch,
  renameSessionPatch,
} from "../../src/app/actions/state-patches";

const PUSHES = 100;
const FAMILY = 10;
const PINNED = "t50";
const RENAMED = "t60";
const ARCHIVED = Array.from({ length: FAMILY + 1 }, (_, index) => `t${index}`);

const sessionsOf = (threads: number, prefix: string) =>
  Array.from({ length: threads }, (_, index) => ({
    id: `${prefix}${index}`,
    title: `Thread ${index}`,
    updatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
  }));

const at = (sessionId: string) => ({ workspaceId: "P", sessionId });

const pinnedKeys = (pins: number) =>
  Array.from({ length: pins }, (_, index) => `P:t${100 + index}`);

function stateOf(threads: number, pins: number): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    pinnedSessionOrder: pinnedKeys(pins),
    selectedWorkspaceId: "P",
    selectedSessionId: "t0",
    workspaces: [
      {
        id: "P",
        name: "P",
        path: "/p",
        kind: "primary",
        sessions: sessionsOf(threads, "t"),
      },
      { id: "Q", name: "Q", path: "/q", kind: "primary", sessions: sessionsOf(threads, "q") },
    ],
    childThreadLinks: ARCHIVED.slice(1).map((childSessionId) => ({
      id: childSessionId,
      parentWorkspaceId: "P",
      parentSessionId: "t0",
      childWorkspaceId: "P",
      childSessionId,
      title: childSessionId,
      status: "completed",
    })),
  } as unknown as DesktopAppState;
}

/** Starts the three actions, applies them to the pushed states, and counts the core calls. */
function run(threads: number, pins: number) {
  const pushed = stateOf(threads, pins);
  const patches = [
    archiveSessionPatch(pushed, at("t0")),
    pinSessionPatch(at(PINNED), true),
    renameSessionPatch(at(RENAMED), "New name"),
    removalPatch(pushed, "project", "Q")!,
  ];
  Object.assign(threadActionCounters, { coreCalls: 0, sentBytes: 0, largestCallBytes: 0 });
  const results = Array.from({ length: PUSHES }, () => {
    // Every push is a new state object, as from main.
    const next = { ...pushed };
    return { pushed: next, shown: patches.reduce((state, patch) => patch(state), next) };
  });
  return { results, counted: { ...threadActionCounters } };
}

test("100 pushed states with four pending actions make small calls and keep row identity", () => {
  const large = run(1000, 25);
  expect(large.counted.coreCalls).toBeLessThanOrEqual(4 * PUSHES);
  expect(large.counted.largestCallBytes).toBeLessThanOrEqual(1024);

  const small = run(100, 0);
  expect(small.counted).toEqual(large.counted);

  const touched = new Set([...ARCHIVED, PINNED, RENAMED]);
  for (const { pushed, shown } of large.results) {
    expect(shown.workspaces.map((workspace) => workspace.id)).toEqual(["P"]);
    expect(shown.pinnedSessionOrder).toEqual([`P:${PINNED}`, ...pinnedKeys(25)]);
    const before = pushed.workspaces[0]!.sessions;
    const after = shown.workspaces[0]!.sessions;
    expect(after).toHaveLength(before.length);
    const changed = after.filter((session, index) => session !== before[index]);
    expect(changed.map((session) => session.id).filter((id) => !touched.has(id))).toEqual([]);
    expect(after.filter((session) => session.archivePending)).toHaveLength(ARCHIVED.length);
    expect(after.find((session) => session.id === PINNED)?.pinnedAt).toBeTruthy();
    expect(after.find((session) => session.id === RENAMED)?.title).toBe("New name");
  }
});

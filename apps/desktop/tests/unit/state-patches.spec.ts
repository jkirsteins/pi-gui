import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import { archiveSessionPatch, pinSessionPatch } from "../../src/app/actions/state-patches";

function snapshot(): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [{ id: "ws", sessions: [{ id: "s1" }] }],
  } as unknown as DesktopAppState;
}

function pinnedAtOf(state: DesktopAppState): string | undefined {
  return state.workspaces[0]?.sessions[0]?.pinnedAt;
}

test("pin patch keeps the same pinnedAt across snapshots", () => {
  const RealDate = Date;
  let now = new RealDate("2026-01-01T00:00:00.000Z").getTime();
  class FakeDate extends RealDate {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [now]) as [number]));
    }
  }
  globalThis.Date = FakeDate as unknown as DateConstructor;
  try {
    const patch = pinSessionPatch({ workspaceId: "ws", sessionId: "s1" }, true);
    const first = patch(snapshot());
    now += 60_000;
    const second = patch(snapshot());
    expect(pinnedAtOf(first)).toBeTruthy();
    expect(pinnedAtOf(second)).toBe(pinnedAtOf(first));
  } finally {
    globalThis.Date = RealDate;
  }
});

function archiveFixture(
  sessions: Record<string, { updatedAt: string; archivedAt?: string; archivePending?: true }>,
  extra: Partial<DesktopAppState> = {},
): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      {
        id: "P",
        name: "P",
        path: "/p",
        kind: "primary",
        sessions: Object.entries(sessions).map(([id, fields]) => ({
          id,
          title: id,
          ...fields,
        })),
      },
    ],
    ...extra,
  } as unknown as DesktopAppState;
}

const sessionOf = (state: DesktopAppState, id: string) =>
  state.workspaces[0]?.sessions.find((session) => session.id === id);
const at = (sessionId: string) => ({ workspaceId: "P", sessionId });

test("the archive patch hides the archived threads and moves the selection like main", () => {
  const a = archiveFixture(
    {
      A: { updatedAt: "2026-01-02" },
      B: { updatedAt: "2026-01-01" },
      C: { updatedAt: "2026-01-03", archivedAt: "2026-01-04" },
      D: { updatedAt: "2026-01-05", archivePending: true },
    },
    { selectedWorkspaceId: "P", selectedSessionId: "A", composerDraft: "draft" },
  );
  const afterA = archiveSessionPatch(a, at("A"))(a);
  expect(sessionOf(afterA, "A")?.archivePending).toBe(true);
  expect(afterA.selectedSessionId).toBe("B");
  expect(afterA.activeView).toBe("threads");
  expect(afterA.composerDraft).toBe("");

  const b = archiveFixture(
    { L: { updatedAt: "2026-01-02" }, W: { updatedAt: "2026-01-01" } },
    {
      selectedWorkspaceId: "P",
      selectedSessionId: "W",
      childThreadLinks: [
        {
          parentWorkspaceId: "P",
          parentSessionId: "L",
          childWorkspaceId: "P",
          childSessionId: "W",
        },
      ],
    },
  );
  const afterB = archiveSessionPatch(b, at("L"))(b);
  expect(sessionOf(afterB, "L")?.archivePending).toBe(true);
  expect(sessionOf(afterB, "W")?.archivePending).toBe(true);
  expect(afterB.activeView).toBe("new-thread");
  expect(afterB.selectedWorkspaceId).toBe("P");
  expect(afterB.selectedSessionId).toBe("");

  const c = archiveFixture(
    { A: { updatedAt: "2026-01-02" }, B: { updatedAt: "2026-01-01" } },
    { selectedWorkspaceId: "P", selectedSessionId: "A", activeView: "new-thread" },
  );
  const afterC = archiveSessionPatch(c, at("A"))(c);
  expect(sessionOf(afterC, "A")?.archivePending).toBe(true);
  expect(afterC.selectedSessionId).toBe("B");
  expect(afterC.activeView).toBe("new-thread");

  const d = archiveFixture(
    { A: { updatedAt: "2026-01-02" }, B: { updatedAt: "2026-01-01" } },
    { selectedWorkspaceId: "P", selectedSessionId: "A" },
  );
  const afterD = archiveSessionPatch(d, at("B"))(d);
  expect(sessionOf(afterD, "B")?.archivePending).toBe(true);
  expect(afterD.selectedSessionId).toBe("A");
  expect(afterD.activeView).toBe("threads");
});

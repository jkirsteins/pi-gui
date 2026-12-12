import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import { pinSessionPatch } from "../../src/app/actions/state-patches";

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

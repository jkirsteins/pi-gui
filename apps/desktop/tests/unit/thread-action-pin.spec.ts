import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import { pinSessionPatch } from "../../src/app/actions/state-patches";

const state = {
  ...createEmptyDesktopAppState(),
  workspaces: [
    {
      id: "w",
      name: "w",
      path: "/w",
      kind: "primary",
      sessions: ["a", "b", "c"].map((id) => ({
        id,
        title: id,
        updatedAt: "2026-01-01T00:00:00.000Z",
      })),
    },
  ],
  pinnedSessionOrder: ["w:a", "w:b"],
} as unknown as DesktopAppState;

const target = (sessionId: string) => ({ workspaceId: "w", sessionId });

test("a pending pin takes its pinned order from the core", () => {
  const pin = pinSessionPatch(target("c"), true);
  expect(pin(state).pinnedSessionOrder).toEqual(["w:c", "w:a", "w:b"]);
  expect(pinSessionPatch(target("a"), false)(state).pinnedSessionOrder).toEqual(["w:b"]);
  expect(pin({ ...state, pinnedSessionOrder: ["w:b"] }).pinnedSessionOrder).toEqual(["w:c", "w:b"]);
});

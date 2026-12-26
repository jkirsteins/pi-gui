import { expect, test } from "@playwright/test";
import type { SessionRecord } from "../../contracts/desktop-state";
import { updateSessionRecord } from "../../electron/conversation/app-store-session-state";

function apply(current: string, snapshotTitle: string): string {
  const session = { title: current, updatedAt: "2026-01-01T00:00:00.000Z" } as SessionRecord;
  return updateSessionRecord(session, {
    snapshot: { title: snapshotTitle },
    transcript: [],
    preview: undefined,
    runningSince: undefined,
    lastViewedAt: undefined,
  }).title;
}

test("a late placeholder snapshot does not replace a resolved title", () => {
  const resolved = "[Discuss] Shape the intake";
  expect(apply(resolved, "[Discuss] New thread")).toBe(resolved);
  expect(apply(resolved, "New thread")).toBe(resolved);
  expect(apply("New thread", "[Discuss] New thread")).toBe("[Discuss] New thread");
  expect(apply(resolved, "Renamed")).toBe("Renamed");
});

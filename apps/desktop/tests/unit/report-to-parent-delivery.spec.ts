import type { SessionRef } from "@pi-gui/session-driver";
import { expect, test } from "@playwright/test";
import {
  reportToParent,
  type ReportToParentHost,
} from "../../electron/orchestration/report-to-parent";

const child: SessionRef = { workspaceId: "w", sessionId: "child" };
const parent: SessionRef = { workspaceId: "w", sessionId: "lead" };

function host(overrides: Partial<ReportToParentHost> = {}) {
  const sent: { threadId: string; message: string }[] = [];
  const notes: string[] = [];
  const value: ReportToParentHost = {
    parentOf: () => parent,
    send: async (_ref, input) => {
      sent.push(input);
      return {};
    },
    note: async (_ref, text) => {
      notes.push(text);
    },
    ...overrides,
  };
  return { value, sent, notes };
}

test("a delivered report is sent to the parent and leaves no note", async () => {
  const h = host();
  await reportToParent(h.value, child, "push failed");
  expect(h.sent).toEqual([{ threadId: "w:lead", message: "push failed" }]);
  expect(h.notes).toEqual([]);
});

test("a report whose delivery comes back with an error stays visible in the worker's thread", async () => {
  const h = host({ send: async () => ({ details: { error: "lead cannot start" } }) });
  await reportToParent(h.value, child, "push failed: details");
  expect(h.notes).toHaveLength(1);
  expect(h.notes[0]).toContain("lead cannot start");
  expect(h.notes[0]).toContain("push failed: details");
});

test("a report whose delivery throws, or with no parent, stays visible in the worker's thread", async () => {
  const thrown = host({
    send: async () => {
      throw new Error("boom");
    },
  });
  await reportToParent(thrown.value, child, "report text");
  expect(thrown.notes[0]).toContain("boom");
  expect(thrown.notes[0]).toContain("report text");

  const orphan = host({ parentOf: () => undefined });
  await reportToParent(orphan.value, child, "report text");
  expect(orphan.sent).toEqual([]);
  expect(orphan.notes[0]).toContain("no recorded parent");
  expect(orphan.notes[0]).toContain("report text");
});

import { expect, test } from "@playwright/test";
import { buildChildCompletionNotice } from "../../electron/orchestration/child-completion-notice";

const childThreadId = "c631ec58-1111-4222-8333-444455556666";

function notice(finalReply: string): string {
  return buildChildCompletionNotice({
    title: "Implementer: Archived thread on startup",
    childThreadId,
    status: "completed",
    finalReply,
  });
}

test("a long final reply is cut", () => {
  const whole = `${"a".repeat(3999)}Y`;
  const atLimit = notice(whole);
  expect(atLimit).toContain(whole);
  expect(atLimit).not.toContain("read_thread");

  const long = `${"a".repeat(3999)}YZ`;
  const cut = notice(long);
  expect(cut).toContain(long.slice(0, 4000));
  expect(cut).not.toContain("Z");
  const pointer = cut.split("\n").find((line) => line.includes("read_thread"));
  expect(pointer).toContain(childThreadId);
});

test("the notice names the child, its thread id and the status", () => {
  const text = notice("Done.");
  expect(text).toContain("Implementer: Archived thread on startup");
  expect(text).toContain(childThreadId);
  expect(text).toContain("Status: completed");
  expect(text).toContain("Done.");
  expect(text.startsWith("!")).toBe(false);
});

test("a notice without a reply says so", () => {
  const text = buildChildCompletionNotice({
    title: "Worker",
    childThreadId,
    status: "interrupted",
  });
  expect(text).toContain("Status: interrupted");
  expect(text).not.toContain("final reply:");
});

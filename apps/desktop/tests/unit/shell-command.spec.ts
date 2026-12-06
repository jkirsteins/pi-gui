import { expect, test } from "@playwright/test";
import { parseShellCommand, shellDraftMode } from "@pi-gui/session-driver";

test("a draft that starts with ! runs the rest as a command that is shared with the agent", () => {
  expect(parseShellCommand("!pwd")).toEqual({ command: "pwd", excludeFromContext: false });
  expect(parseShellCommand("  ! ls -la  ")).toEqual({
    command: "ls -la",
    excludeFromContext: false,
  });
  expect(shellDraftMode("!ls")).toBe("shared");
});

test("a draft that starts with !! keeps the output from the agent", () => {
  expect(parseShellCommand("!!echo hi")).toEqual({ command: "echo hi", excludeFromContext: true });
  expect(parseShellCommand("\n!! echo hi")).toEqual({
    command: "echo hi",
    excludeFromContext: true,
  });
  expect(shellDraftMode("!!ls")).toBe("not-shared");
});

test("only the first bangs mark the mode, and an empty command is not a command", () => {
  expect(parseShellCommand("!!!x")).toEqual({ command: "!x", excludeFromContext: true });
  for (const draft of ["!", "!!", "!  ", "!!   ", " ! "]) {
    expect(parseShellCommand(draft)).toBeUndefined();
    expect(shellDraftMode(draft)).toBeDefined();
  }
});

test("other drafts are not shell commands", () => {
  for (const draft of ["", "ls", "hello !", "/model", " a !b"]) {
    expect(parseShellCommand(draft)).toBeUndefined();
    expect(shellDraftMode(draft)).toBeUndefined();
  }
});

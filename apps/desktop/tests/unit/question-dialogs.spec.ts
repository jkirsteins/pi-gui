import { expect, test } from "@playwright/test";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import {
  composerDelivery,
  isQuestionDialog,
  pendingModalDialog,
  pendingQuestion,
  quickAnswerDialog,
  quickAnswerProgressText,
  splitDialogsOnLeave,
  splitQuestionTitle,
} from "../../contracts/question-dialogs";

const confirm: SessionExtensionDialogRecord = {
  kind: "confirm",
  requestId: "c",
  title: "Approve design?",
  message: "Summary",
};
const select: SessionExtensionDialogRecord = {
  kind: "select",
  requestId: "s",
  title: "Which way?",
  options: ["One", "Two"],
};
const input: SessionExtensionDialogRecord = { kind: "input", requestId: "i", title: "Paste URL" };
const editor: SessionExtensionDialogRecord = { kind: "editor", requestId: "e", title: "Edit" };

test("yes/no and pick-one prompts are questions; text prompts are not", () => {
  expect(isQuestionDialog(confirm)).toBe(true);
  expect(isQuestionDialog(select)).toBe(true);
  expect(isQuestionDialog(input)).toBe(false);
  expect(isQuestionDialog(editor)).toBe(false);
});

test("the oldest question is the one shown as a card, the oldest text prompt as a modal", () => {
  expect(pendingQuestion([input, select, confirm])).toBe(select);
  expect(pendingModalDialog([select, editor, input])).toBe(editor);
  expect(pendingQuestion([input, editor])).toBeUndefined();
  expect(pendingModalDialog([confirm])).toBeUndefined();
  expect(pendingQuestion(undefined)).toBeUndefined();
});

test("leaving a thread closes its text prompts and keeps its questions", () => {
  expect(splitDialogsOnLeave([confirm, input, select, editor])).toEqual({
    kept: [confirm, select],
    cancelled: [input, editor],
  });
});

test("the user's reply to an open question steers the turn, whatever mode the window asked for", () => {
  for (const requested of ["followUp", "steer", undefined] as const) {
    expect(composerDelivery({ requested, userSubmit: true, hasQuestion: true })).toEqual({
      deliverAs: "steer",
      closesQuestions: true,
    });
  }
});

test("a message from another agent leaves the question open and keeps its own mode", () => {
  expect(composerDelivery({ requested: "followUp", userSubmit: false, hasQuestion: true })).toEqual(
    { deliverAs: "followUp", closesQuestions: false },
  );
  expect(composerDelivery({ requested: "steer", userSubmit: false, hasQuestion: true })).toEqual({
    deliverAs: "steer",
    closesQuestions: false,
  });
});

test("without an open question a message is queued as the window asked, a follow-up by default", () => {
  expect(composerDelivery({ requested: undefined, userSubmit: true, hasQuestion: false })).toEqual({
    deliverAs: "followUp",
    closesQuestions: false,
  });
  expect(composerDelivery({ requested: "steer", userSubmit: true, hasQuestion: false })).toEqual({
    deliverAs: "steer",
    closesQuestions: false,
  });
});

test("a question's first line is its heading and the lines after it are its context", () => {
  expect(splitQuestionTitle("Which way?")).toEqual({ heading: "Which way?", context: "" });
  expect(splitQuestionTitle("Which way?\n\n## Found\n\n- one\n- two\n")).toEqual({
    heading: "Which way?",
    context: "## Found\n\n- one\n- two",
  });
});

test("only a lone marked select with two or three options is a quick answer", () => {
  const merge: SessionExtensionDialogRecord = {
    kind: "select",
    requestId: "m",
    title: "PR #1 is ready. Merge it?",
    options: ["Merge and archive", "Merge, keep open", "Not yet"],
    quickAnswer: true,
  };
  const yesNo: SessionExtensionDialogRecord = { ...merge, options: ["Yes", "No"] };
  const unmarked: SessionExtensionDialogRecord = { ...select, options: ["One", "Two"] };
  const fourOptions: SessionExtensionDialogRecord = { ...merge, options: ["A", "B", "C", "D"] };
  const withConfirm = [yesNo, confirm];
  expect(quickAnswerDialog([merge])).toBe(merge);
  expect(quickAnswerDialog([yesNo])).toBe(yesNo);
  expect(quickAnswerDialog([unmarked])).toBeUndefined();
  expect(quickAnswerDialog([fourOptions])).toBeUndefined();
  expect(quickAnswerDialog(withConfirm)).toBeUndefined();
  expect(quickAnswerDialog([confirm])).toBeUndefined();
  expect(quickAnswerDialog([input])).toBeUndefined();
  expect(quickAnswerDialog([])).toBeUndefined();
  expect(quickAnswerDialog(undefined)).toBeUndefined();
});

test("quick answer progress text comes only from the sender's own entries", () => {
  const dialog = {
    kind: "select",
    requestId: "r",
    title: "Task done. Archive this thread?",
    options: ["Archive task", "constructor"],
    quickAnswer: true,
    quickAnswerProgress: { "Archive task": "Archiving..." },
  } satisfies SessionExtensionDialogRecord;
  if (dialog.kind !== "select") throw new Error("unreachable");
  expect(quickAnswerProgressText(dialog, "Archive task")).toBe("Archiving...");
  for (const option of ["constructor", "toString", "__proto__", "Keep open"]) {
    expect(quickAnswerProgressText(dialog, option)).toBeUndefined();
  }
  const { quickAnswerProgress: _unused, ...bare } = dialog;
  expect(quickAnswerProgressText(bare, "Archive task")).toBeUndefined();
});

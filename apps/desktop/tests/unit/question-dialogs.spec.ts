import { expect, test } from "@playwright/test";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import {
  isQuestionDialog,
  pendingModalDialog,
  pendingQuestion,
  splitDialogsOnLeave,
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

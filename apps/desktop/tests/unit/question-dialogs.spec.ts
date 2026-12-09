import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { questionOf } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import {
  composerDelivery,
  isQuestionDialog,
  pendingModalDialog,
  pendingQuestion,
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

test("the card-or-modal choice follows the shared question rule", () => {
  for (const dialog of [confirm, select, input, editor]) {
    expect(isQuestionDialog(dialog)).toBe(questionOf(dialog) !== undefined);
  }
  expect(pendingQuestion([input, editor, select, confirm])).toBe(select);
  expect(pendingModalDialog([confirm, select, input, editor])).toBe(input);

  const source = readFileSync(join(__dirname, "../../contracts/question-dialogs.ts"), "utf8");
  expect(source).toContain("questionOf(");

  const requestKinds = new Set([
    "confirm",
    "select",
    "input",
    "editor",
    "notify",
    "status",
    "widget",
    "title",
    "editorText",
    "reset",
    "dismiss",
  ]);
  const file = ts.createSourceFile("question-dialogs.ts", source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    if (ts.isPropertyAccessExpression(node) && node.name.text === "kind") {
      found.push(`line ${line}: .kind`);
    }
    if (ts.isBindingElement(node) && (node.propertyName ?? node.name).getText(file) === "kind") {
      found.push(`line ${line}: kind in a binding pattern`);
    }
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      node.argumentExpression.text === "kind"
    ) {
      found.push(`line ${line}: ["kind"]`);
    }
    if (ts.isStringLiteralLike(node) && requestKinds.has(node.text)) {
      found.push(`line ${line}: "${node.text}"`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  expect(found, "question-dialogs.ts names a request kind of its own").toEqual([]);
});

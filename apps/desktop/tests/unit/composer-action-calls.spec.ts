import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";

const hookFile = join(__dirname, "../../src/features/conversation/hooks/use-session-composer.tsx");

const composerApiMethods = [
  "cancelCurrentRun",
  "submitComposer",
  "pickComposerAttachments",
  "addComposerAttachments",
  "removeComposerAttachment",
  "editQueuedComposerMessage",
  "cancelQueuedComposerEdit",
  "removeQueuedComposerMessage",
  "steerQueuedComposerMessage",
];

function isCallOf(node: ts.Node, name: string): boolean {
  return (
    ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name
  );
}

test("every composer call to main goes through the action runner", () => {
  const text = readFileSync(hookFile, "utf8");
  const source = ts.createSourceFile(
    hookFile,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  expect(text).not.toContain("updateSnapshot");

  const found = new Set<string>();
  const offenders: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "api" &&
      composerApiMethods.includes(node.expression.name.text)
    ) {
      const name = node.expression.name.text;
      found.add(name);
      let inRunner = false;
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (isCallOf(parent, "runStateAction")) {
          inRunner = true;
          break;
        }
      }
      if (!inRunner) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        offenders.push(`${name}@${line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  expect(offenders).toEqual([]);
  expect([...found].sort()).toEqual([...composerApiMethods].sort());
});

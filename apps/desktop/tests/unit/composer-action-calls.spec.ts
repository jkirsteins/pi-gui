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

/** The call's nearest enclosing function is the `run` of an object passed first to runStateAction. */
function isInRunBody(node: ts.Node): boolean {
  let fn: ts.Node | undefined = node.parent;
  while (fn && !ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) fn = fn.parent;
  if (!fn) return false;
  const property = fn.parent;
  if (!property || !ts.isPropertyAssignment(property) || property.initializer !== fn) return false;
  if (!ts.isIdentifier(property.name) || property.name.text !== "run") return false;
  const request = property.parent;
  if (!ts.isObjectLiteralExpression(request)) return false;
  const call = request.parent;
  return isCallOf(call, "runStateAction") && (call as ts.CallExpression).arguments[0] === request;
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
      const inRunner = isInRunBody(node);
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

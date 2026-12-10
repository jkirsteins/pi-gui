import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";

const electronDir = join(__dirname, "../../electron");
const METHODS = new Set(["persistUiState", "persistUiStateFile", "writePersistedUiState"]);
const STORE = "orchestrationChildStore";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

function containerName(node: ts.Node): string {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isConstructorDeclaration(current)) return "constructor";
    if (
      (ts.isMethodDeclaration(current) ||
        ts.isFunctionDeclaration(current) ||
        ts.isPropertyDeclaration(current)) &&
      current.name
    )
      return current.name.getText();
  }
  return "<top level>";
}

/** The member name of `a.b`, or of `a["b"]` and ``a[`b`]`` when the key is written out. */
function memberName(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression))
    return node.argumentExpression.text;
  return undefined;
}

function isDeclarationName(node: ts.Identifier): boolean {
  const parent = node.parent;
  return (
    ((ts.isMethodDeclaration(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isPropertyAssignment(parent)) &&
      parent.name === node) ||
    ts.isImportSpecifier(parent) ||
    ts.isExportSpecifier(parent)
  );
}

/**
 * Every call of, and every other reference to, the protected save methods and the child
 * store's `save`: a call is `<file> <container> -> <name>`, any other use is marked.
 */
function saveReferences(): string[] {
  const sites: string[] = [];
  for (const file of sourceFiles(electronDir)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const where = (node: ts.Node) => `${relative(electronDir, file)} ${containerName(node)}`;
    const record = (node: ts.Node, name: string) => {
      const parent = node.parent;
      const called = ts.isCallExpression(parent) && parent.expression === node;
      sites.push(`${where(node)} -> ${name}${called ? "" : " (reference)"}`);
    };
    const visit = (node: ts.Node): void => {
      const member = memberName(node);
      if (member !== undefined && METHODS.has(member)) {
        record(node, member);
      } else if (member === STORE) {
        const outer = node.parent;
        const outerMember = memberName(outer);
        const assigned =
          ts.isBinaryExpression(outer) &&
          outer.left === node &&
          outer.operatorToken.kind === ts.SyntaxKind.EqualsToken;
        if (outerMember === "save") record(outer, `${STORE}.save`);
        else if (outerMember !== "load" && !assigned) record(node, STORE);
      } else if (ts.isIdentifier(node) && METHODS.has(node.text) && !isDeclarationName(node)) {
        const parent = node.parent;
        if (!(ts.isPropertyAccessExpression(parent) && parent.name === node))
          record(node, node.text);
      } else if (ts.isStringLiteralLike(node) && (METHODS.has(node.text) || node.text === STORE)) {
        const parent = node.parent;
        if (!(ts.isElementAccessExpression(parent) && parent.argumentExpression === node))
          sites.push(`${where(node)} -> "${node.text}" (string)`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return sites.sort();
}

test("only the listed places save ui state at once", () => {
  expect(saveReferences()).toEqual(
    [
      "application/app-store.ts constructor -> persistUiState",
      "application/app-store.ts flushPersistence -> persistUiState",
      "application/app-store.ts initializeInternal -> orchestrationChildStore.save",
      "application/app-store.ts initializeInternal -> writePersistedUiState",
      "application/app-store.ts persistUiState -> orchestrationChildStore.save",
      "application/app-store.ts persistUiState -> writePersistedUiState",
      "application/app-store.ts persistUiStateFile -> writePersistedUiState",
      "application/app-store.ts saveTaskWorkbenchTemplate -> persistUiStateFile",
      "application/app-store.ts setBuiltinExtensionEnabled -> persistUiStateFile",
      "application/app-store.ts setBundledMcpServerEnabled -> persistUiStateFile",
      "application/app-store.ts uiStateSaveScheduler -> persistUiState",
      "orchestration/app-store-orchestration.ts sendChildNotice -> persistUiState",
      "orchestration/app-store-orchestration.ts sendMessageToThreadToolResult -> persistUiState",
    ].sort(),
  );
});

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";

const electronDir = join(__dirname, "../../electron");
const CALLEES = [
  "persistUiState",
  "persistUiStateFile",
  "writePersistedUiState",
  "orchestrationChildStore.save",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

function calleeName(call: ts.CallExpression): string | undefined {
  const target = call.expression;
  if (ts.isIdentifier(target)) return target.text;
  if (!ts.isPropertyAccessExpression(target)) return undefined;
  const name = target.name.text;
  if (
    name === "save" &&
    ts.isPropertyAccessExpression(target.expression) &&
    target.expression.name.text === "orchestrationChildStore"
  )
    return "orchestrationChildStore.save";
  return name;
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

function saveCallSites(): string[] {
  const sites: string[] = [];
  for (const file of sourceFiles(electronDir)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const name = calleeName(node);
        if (name && CALLEES.includes(name))
          sites.push(`${relative(electronDir, file)} ${containerName(node)} -> ${name}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return sites.sort();
}

test("only the listed places save ui state at once", () => {
  expect(saveCallSites()).toEqual(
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

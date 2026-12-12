import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";

const srcDir = join(__dirname, "../../src");

const METHODS = [
  "submitComposer",
  "updateComposerDraft",
  "setSessionModel",
  "setSessionThinkingLevel",
  "loginProvider",
  "logoutProvider",
  "setExtensionEnabled",
  "startThread",
  "updateScheduledTask",
  "deleteScheduledTask",
  "createScheduledTask",
  "beginScheduledTaskInterview",
  "respondToHostUiRequest",
  "pickWorkspace",
];

const FILES: Record<string, readonly string[]> = {
  "features/conversation/hooks/use-slash-menu.tsx": [
    "submitComposer",
    "updateComposerDraft",
    "setSessionModel",
    "setSessionThinkingLevel",
    "loginProvider",
    "logoutProvider",
  ],
  "features/threads/hooks/use-new-thread-controller.tsx": [
    "loginProvider",
    "logoutProvider",
    "setExtensionEnabled",
    "startThread",
  ],
  "features/scheduled-tasks/scheduled-tasks-view.tsx": [
    "updateScheduledTask",
    "deleteScheduledTask",
  ],
  "app/use-app-actions.ts": [
    "setSessionModel",
    "setSessionThinkingLevel",
    "respondToHostUiRequest",
    "beginScheduledTaskInterview",
    "createScheduledTask",
    "updateScheduledTask",
    "setExtensionEnabled",
  ],
  "app/use-desktop-commands.ts": ["pickWorkspace"],
  "features/threads/sidebar.tsx": ["respondToHostUiRequest", "pickWorkspace"],
  "app/App.tsx": [],
};

const ALLOWED_UPDATE_SNAPSHOT = [
  "app/desktop-app-state.ts",
  "app/secondary-surfaces.tsx",
  "features/conversation/hooks/use-session-composer.tsx",
];

function listSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listSources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

function isRunnerCall(node: ts.Node): boolean {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  return (
    (ts.isIdentifier(callee) && callee.text === "runStateAction") ||
    (ts.isPropertyAccessExpression(callee) && callee.name.text === "runStateAction")
  );
}

test("every remaining call to main goes through the action runner", () => {
  const mentions = listSources(srcDir)
    .filter((path) => readFileSync(path, "utf8").includes("updateSnapshot"))
    .map((path) => relative(srcDir, path).split(sep).join("/"))
    .sort();
  expect(mentions).toContain("app/desktop-app-state.ts");
  expect(mentions.filter((path) => !ALLOWED_UPDATE_SNAPSHOT.includes(path))).toEqual([]);

  const offenders: string[] = [];
  const missing: string[] = [];
  for (const [file, required] of Object.entries(FILES)) {
    const source = parse(join(srcDir, file));
    const found = new Set<string>();
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        METHODS.includes(node.expression.name.text)
      ) {
        const name = node.expression.name.text;
        found.add(name);
        let inRunner = false;
        for (let up: ts.Node | undefined = node.parent; up; up = up.parent) {
          if (isRunnerCall(up)) {
            inRunner = true;
            break;
          }
        }
        if (!inRunner) {
          offenders.push(
            `${file}:${name}@${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
          );
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    for (const method of required) if (!found.has(method)) missing.push(`${file}:${method}`);
  }
  expect(offenders).toEqual([]);
  expect(missing).toEqual([]);

  const slash = parse(join(srcDir, "features/conversation/hooks/use-slash-menu.tsx"));
  let sendKeyOk = false;
  const visitSend = (node: ts.Node) => {
    if (isRunnerCall(node)) {
      const call = node as ts.CallExpression;
      const request = call.arguments[0];
      if (
        request &&
        ts.isObjectLiteralExpression(request) &&
        request.getText().includes("submitComposer")
      ) {
        const key = request.properties.find(
          (p): p is ts.PropertyAssignment =>
            ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "key",
        );
        sendKeyOk =
          !!key &&
          ts.isCallExpression(key.initializer) &&
          ts.isIdentifier(key.initializer.expression) &&
          key.initializer.expression.text === "composerSendKey";
      }
    }
    ts.forEachChild(node, visitSend);
  };
  visitSend(slash);
  expect(sendKeyOk).toBe(true);
});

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

const SLASH_FILE = "features/conversation/hooks/use-slash-menu.tsx";

/** The request object of the runner call whose deferred `run` function holds this node. */
function isInRunBody(node: ts.Node): ts.ObjectLiteralExpression | undefined {
  let fn: ts.Node | undefined = node.parent;
  while (
    fn &&
    !ts.isArrowFunction(fn) &&
    !ts.isFunctionExpression(fn) &&
    !ts.isMethodDeclaration(fn)
  ) {
    fn = fn.parent;
  }
  if (!fn) return undefined;
  let holder: ts.Node | undefined;
  if (ts.isMethodDeclaration(fn)) {
    if (!ts.isIdentifier(fn.name) || fn.name.text !== "run") return undefined;
    holder = fn.parent;
  } else {
    const property = fn.parent;
    if (
      !property ||
      !ts.isPropertyAssignment(property) ||
      property.initializer !== fn ||
      !ts.isIdentifier(property.name) ||
      property.name.text !== "run"
    ) {
      return undefined;
    }
    holder = property.parent;
  }
  if (!holder || !ts.isObjectLiteralExpression(holder)) return undefined;
  const call = holder.parent;
  if (!isRunnerCall(call) || (call as ts.CallExpression).arguments[0] !== holder) return undefined;
  return holder;
}

function hasEffectiveSendKey(request: ts.ObjectLiteralExpression | undefined): boolean {
  if (!request) return false;
  if (request.properties.some((p) => ts.isSpreadAssignment(p))) return false;
  if (request.properties.some((p) => !p.name || !ts.isIdentifier(p.name))) return false;
  const keys = request.properties.filter(
    (p) => p.name && ts.isIdentifier(p.name) && p.name.text === "key",
  );
  const key = keys[0];
  return (
    keys.length === 1 &&
    !!key &&
    ts.isPropertyAssignment(key) &&
    ts.isCallExpression(key.initializer) &&
    ts.isIdentifier(key.initializer.expression) &&
    key.initializer.expression.text === "composerSendKey"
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
  let sendCalls = 0;
  const badSendKeys: number[] = [];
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
        const request = isInRunBody(node);
        if (!request) {
          offenders.push(
            `${file}:${name}@${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
          );
        }
        if (file === SLASH_FILE && name === "submitComposer") {
          sendCalls += 1;
          if (!hasEffectiveSendKey(request)) {
            badSendKeys.push(source.getLineAndCharacterOfPosition(node.getStart()).line + 1);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    for (const method of required) if (!found.has(method)) missing.push(`${file}:${method}`);
  }
  expect(offenders).toEqual([]);
  expect(missing).toEqual([]);

  expect(sendCalls).toBeGreaterThan(0);
  expect(badSendKeys).toEqual([]);
});

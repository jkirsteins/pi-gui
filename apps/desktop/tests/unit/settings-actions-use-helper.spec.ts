import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";
import { expect, test } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";

const FILES = [
  "src/app/secondary-surfaces.tsx",
  "src/features/settings/settings-mcp-section.tsx",
  "src/features/settings/settings-custom-endpoints-section.tsx",
  "src/features/mcp/use-mcp-status.ts",
  "src/features/claude-code/use-claude-code-status.ts",
];
const READ_ONLY = new Set([
  "getNotificationPermissionStatus",
  "listMcpServers",
  "listCustomProviders",
  "getMcpStatus",
  "getClaudeCodeStatus",
]);
const IN_SCOPE = [
  "setDefaultModel",
  "setDefaultThinkingLevel",
  "setEnableSkillCommands",
  "setScopedModelPatterns",
  "setModelSettingsScopeMode",
  "loginProvider",
  "logoutProvider",
  "setProviderApiKey",
  "setCustomProvider",
  "deleteCustomProvider",
  "probeCustomProviderModels",
  "addMcpServer",
  "removeMcpServer",
  "setMcpServerEnabled",
  "setBundledMcpServerEnabled",
  "setCodemodeAlwaysOn",
  "signInMcpServer",
  "cancelMcpSignIn",
  "signOutMcpServer",
  "setSkillEnabled",
  "openSkillInFinder",
  "setExtensionEnabled",
  "openExtensionInFinder",
  "setThemeMode",
  "setThemePresetId",
  "setNotificationPreferences",
  "setTurnSlotSettings",
  "setIntegratedTerminalShell",
  "requestNotificationPermission",
  "openSystemNotificationSettings",
  "refreshRuntime",
  "setEnableTransparency",
  "refreshMcpStatus",
  "checkClaudeCode",
];
const HELPERS = new Set(["runStateAction", "runAction"]);

function insideHelperRun(node: ts.Node): boolean {
  for (let current: ts.Node | undefined = node.parent; current; current = current.parent) {
    if (
      (ts.isArrowFunction(current) || ts.isFunctionExpression(current)) &&
      ts.isPropertyAssignment(current.parent) &&
      current.parent.name.getText() === "run" &&
      ts.isObjectLiteralExpression(current.parent.parent)
    ) {
      const call = current.parent.parent.parent;
      if (
        ts.isCallExpression(call) &&
        call.arguments[0] === current.parent.parent &&
        ts.isIdentifier(call.expression) &&
        HELPERS.has(call.expression.text)
      ) {
        return true;
      }
    }
  }
  return false;
}

function isAutomaticRefresh(node: ts.Node): boolean {
  for (let current: ts.Node | undefined = node.parent; current; current = current.parent) {
    if (
      ts.isArrowFunction(current) &&
      ts.isCallExpression(current.parent) &&
      current.parent.arguments[0] === current &&
      ts.isIdentifier(current.parent.expression) &&
      current.parent.expression.text === "useEffect"
    ) {
      return true;
    }
    if (ts.isVariableDeclaration(current) && current.name.getText() === "refreshAfterChange") {
      return true;
    }
  }
  return false;
}

async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) return sourceFiles(path);
      return /\.tsx?$/.test(entry.name) ? [path] : [];
    }),
  );
  return nested.flat();
}

test("settings screens call main only through the action helper", async () => {
  const mainMethods = new Set(Object.keys(desktopIpc));
  const offenders: string[] = [];
  const covered = new Set<string>();

  for (const file of FILES) {
    const text = await readFile(resolve(__dirname, "../..", file), "utf8");
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        if (ts.isIdentifier(callee) && callee.text === "updateSnapshot") {
          offenders.push(`${file}:${line} updateSnapshot`);
        } else if (ts.isElementAccessExpression(callee)) {
          offenders.push(`${file}:${line} computed call`);
        } else if (
          ts.isPropertyAccessExpression(callee) &&
          mainMethods.has(callee.name.text) &&
          !READ_ONLY.has(callee.name.text)
        ) {
          const method = callee.name.text;
          if (insideHelperRun(node)) {
            covered.add(method);
          } else if (!(
            file.endsWith("use-mcp-status.ts") &&
            method === "refreshMcpStatus" &&
            isAutomaticRefresh(node)
          )) {
            offenders.push(`${file}:${line} ${method}`);
          }
        }
      }
      if (
        file.endsWith("settings-mcp-section.tsx") &&
        ts.isIdentifier(node) &&
        node.text === "refreshAfterChange" &&
        !ts.isBindingElement(node.parent)
      ) {
        let insideApply = false;
        for (let up: ts.Node | undefined = node.parent; up; up = up.parent) {
          if (ts.isVariableDeclaration(up) && up.name.getText() === "apply") insideApply = true;
        }
        if (!insideApply) {
          const at = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          offenders.push(`${file}:${at} refreshAfterChange outside apply`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }

  const srcRoot = resolve(__dirname, "../../src");
  for (const path of await sourceFiles(srcRoot)) {
    if (/settings-mcp-section\.tsx$|use-mcp-status\.ts$/.test(path)) continue;
    if ((await readFile(path, "utf8")).includes("refreshAfterChange")) {
      offenders.push(`${path.slice(srcRoot.length - 3)} mentions refreshAfterChange`);
    }
  }

  expect(offenders).toEqual([]);
  expect(IN_SCOPE.filter((method) => !covered.has(method))).toEqual([]);
});

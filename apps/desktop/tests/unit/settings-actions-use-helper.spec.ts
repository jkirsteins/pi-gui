import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";
import { expect, test } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";

const FILES = [
  "src/app/secondary-surfaces.tsx",
  "src/app/phone-confirm-dialog.tsx",
  "src/features/threads/model-setup-panel.tsx",
  "src/features/settings/use-model-settings-actions.ts",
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
  "removeProviderApiKey",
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
  "setQuickAnswers",
  "setPhoneAccessEnabled",
  "setRemoteRelayUrl",
  "createPhonePairing",
  "confirmPhone",
  "revokePhone",
  "refreshMcpStatus",
  "checkClaudeCode",
  "finishModelSetup",
];
const HELPERS = new Set(["runStateAction", "runAction"]);
const AUTOMATIC_MODES = new Set(["unless-recent", "folder-shown"]);
const MCP_SECTION = "src/features/settings/settings-mcp-section.tsx";
const MCP_HOOK = "src/features/mcp/use-mcp-status.ts";

function isTransparent(node: ts.Node): boolean {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node)
  );
}

function unwrap(expression: ts.Expression): ts.Expression {
  let current = expression;
  while (isTransparent(current)) current = (current as ts.ParenthesizedExpression).expression;
  return current;
}

function outer(node: ts.Node): ts.Node {
  let current = node;
  while (current.parent && isTransparent(current.parent)) current = current.parent;
  return current;
}

function isCallee(node: ts.Node): boolean {
  const top = outer(node);
  return ts.isCallExpression(top.parent) && top.parent.expression === top;
}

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

function isAutomaticMode(expression: ts.Expression | undefined): boolean {
  if (!expression) return false;
  const value = unwrap(expression);
  if (ts.isStringLiteralLike(value)) return AUTOMATIC_MODES.has(value.text);
  if (ts.isConditionalExpression(value)) {
    return isAutomaticMode(value.whenTrue) && isAutomaticMode(value.whenFalse);
  }
  return false;
}

function isAutomaticRefresh(node: ts.Node): boolean {
  const call = outer(node).parent;
  for (let current: ts.Node | undefined = node.parent; current; current = current.parent) {
    if (
      ts.isArrowFunction(current) &&
      ts.isCallExpression(current.parent) &&
      current.parent.arguments[0] === current &&
      ts.isIdentifier(current.parent.expression) &&
      current.parent.expression.text === "useEffect"
    ) {
      return ts.isCallExpression(call) && isAutomaticMode(call.arguments[1]);
    }
    if (ts.isVariableDeclaration(current) && current.name.getText() === "refreshAfterChange") {
      return true;
    }
  }
  return false;
}

function within(node: ts.Node, variable: string): boolean {
  for (let current: ts.Node | undefined = node.parent; current; current = current.parent) {
    if (ts.isVariableDeclaration(current) && current.name.getText() === variable) return true;
  }
  return false;
}

function isActionsCallArrow(argument: ts.Expression | undefined): boolean {
  if (!argument) return false;
  const value = unwrap(argument);
  if (!ts.isArrowFunction(value) || ts.isBlock(value.body)) return false;
  const body = unwrap(value.body);
  if (!ts.isCallExpression(body)) return false;
  const callee = unwrap(body.expression);
  return ts.isPropertyAccessExpression(callee) && unwrap(callee.expression).getText() === "actions";
}

function findOffenders(
  sources: ReadonlyMap<string, string>,
  otherSourceTexts: ReadonlyMap<string, string>,
): string[] {
  const mainMethods = new Set(Object.keys(desktopIpc));
  const isMain = (name: string) => mainMethods.has(name) && !READ_ONLY.has(name);
  const offenders: string[] = [];

  for (const [file, text] of sources) {
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const at = (node: ts.Node) =>
      `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    const isSection = file === MCP_SECTION;
    const isHook = file === MCP_HOOK;

    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const callee = unwrap(node.expression);
        if (ts.isElementAccessExpression(callee)) offenders.push(`${at(node)} computed call`);
      }
      if (
        ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression) &&
        isMain(node.argumentExpression.text)
      ) {
        offenders.push(`${at(node)} element access ${node.argumentExpression.text}`);
      }
      if (ts.isBindingElement(node)) {
        const key = (node.propertyName ?? node.name).getText();
        if (isMain(key)) offenders.push(`${at(node)} destructured ${key}`);
      }
      if (ts.isPropertyAccessExpression(node) && isMain(node.name.text)) {
        const method = node.name.text;
        const top = outer(node);
        const presenceCheck =
          ts.isPrefixUnaryExpression(top.parent) &&
          top.parent.operator === ts.SyntaxKind.ExclamationToken;
        const allowed =
          presenceCheck ||
          (isCallee(node) &&
            (insideHelperRun(node) ||
              (isHook && method === "refreshMcpStatus" && isAutomaticRefresh(node))));
        if (!allowed) offenders.push(`${at(node)} ${method}`);
      }
      if (isSection && ts.isIdentifier(node) && node.text === "refreshAfterChange") {
        const parent = node.parent;
        const binding =
          ts.isBindingElement(parent) &&
          parent.name === node &&
          !parent.propertyName &&
          ts.isObjectBindingPattern(parent.parent) &&
          ts.isVariableDeclaration(parent.parent.parent) &&
          parent.parent.parent.initializer !== undefined &&
          ts.isCallExpression(unwrap(parent.parent.parent.initializer)) &&
          (unwrap(parent.parent.parent.initializer) as ts.CallExpression).expression.getText() ===
            "useMcpStatus";
        const called = isCallee(node) && within(node, "apply");
        const dependency = ts.isArrayLiteralExpression(outer(node).parent) && within(node, "apply");
        if (!(binding || called || dependency)) {
          offenders.push(`${at(node)} refreshAfterChange misuse`);
        }
      }
      if (
        isSection &&
        ts.isPropertyAccessExpression(node) &&
        node.name.text === "refreshAfterChange"
      ) {
        offenders.push(`${at(node)} refreshAfterChange property access`);
      }
      if (isHook && ts.isIdentifier(node) && node.text === "refreshAfterChange") {
        const parent = node.parent;
        const declared =
          (ts.isPropertySignature(parent) && parent.name === node) ||
          (ts.isVariableDeclaration(parent) && parent.name === node) ||
          ts.isShorthandPropertyAssignment(parent);
        if (!declared) offenders.push(`${at(node)} refreshAfterChange misuse`);
      }
      if (
        isSection &&
        ts.isIdentifier(node) &&
        (node.text === "apply" || node.text === "run") &&
        !(ts.isPropertyAssignment(node.parent) && node.parent.name === node) &&
        !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) &&
        !(ts.isVariableDeclaration(node.parent) && node.parent.name === node)
      ) {
        const top = outer(node);
        let ok =
          node.text === "apply" && ts.isArrayLiteralExpression(top.parent) && within(node, "run");
        if (isCallee(node)) {
          const call = top.parent as ts.CallExpression;
          const first = call.arguments[0] ? unwrap(call.arguments[0]) : undefined;
          ok =
            (node.text === "apply" &&
              first !== undefined &&
              ts.isIdentifier(first) &&
              first.text === "change" &&
              within(node, "run")) ||
            isActionsCallArrow(call.arguments[0]);
        }
        if (!ok) offenders.push(`${at(node)} ${node.text} misuse`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }

  for (const [file, text] of otherSourceTexts) {
    if (text.includes("refreshAfterChange")) offenders.push(`${file} mentions refreshAfterChange`);
  }
  return offenders;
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

function collectCoverage(sources: ReadonlyMap<string, string>): Set<string> {
  const mainMethods = new Set(Object.keys(desktopIpc));
  const covered = new Set<string>();
  for (const [file, text] of sources) {
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node) => {
      if (
        ts.isPropertyAccessExpression(node) &&
        mainMethods.has(node.name.text) &&
        isCallee(node) &&
        insideHelperRun(node)
      ) {
        covered.add(node.name.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return covered;
}

const SURFACES_ANCHOR = "const handleRequestNotificationPermission = () => {";
const CLICK_ANCHOR = "onClick={checkAgain}";

interface Bypass {
  readonly name: string;
  readonly file: string;
  readonly transform: (text: string) => string;
}

const insertAfter = (anchor: string, code: string) => (text: string) =>
  text.replace(anchor, `${anchor}\n${code}`);
const replaceAnchor = (anchor: string, code: string) => (text: string) =>
  text.replace(anchor, code);

const BYPASSES: readonly Bypass[] = [
  {
    name: "wrapped computed call",
    file: "src/app/secondary-surfaces.tsx",
    transform: insertAfter(
      SURFACES_ANCHOR,
      '(api["setModelSettingsScopeMode"] as any)("per-repo");',
    ),
  },
  {
    name: "non-null wrapped call outside run",
    file: "src/app/secondary-surfaces.tsx",
    transform: insertAfter(SURFACES_ANCHOR, '(api.setThemeMode)!("dark");'),
  },
  {
    name: "aliased method",
    file: "src/app/secondary-surfaces.tsx",
    transform: insertAfter(SURFACES_ANCHOR, 'const f = api.setThemeMode; void f("dark");'),
  },
  {
    name: ".call on a method",
    file: "src/app/secondary-surfaces.tsx",
    transform: insertAfter(SURFACES_ANCHOR, 'void api.setThemeMode.call(api, "dark");'),
  },
  {
    name: "destructured method",
    file: "src/app/secondary-surfaces.tsx",
    transform: insertAfter(SURFACES_ANCHOR, 'const { setThemeMode: s } = api; void s("dark");'),
  },
  {
    name: "refreshAfterChange called from a click",
    file: MCP_SECTION,
    transform: replaceAnchor(
      CLICK_ANCHOR,
      "onClick={() => { checkAgain(); refreshAfterChange(); }}",
    ),
  },
  {
    name: "refreshAfterChange passed as a value",
    file: MCP_SECTION,
    transform: replaceAnchor(
      CLICK_ANCHOR,
      "onClick={() => { const mcp = { r: refreshAfterChange }; mcp.r(); }}",
    ),
  },
  {
    name: "apply called from a click",
    file: MCP_SECTION,
    transform: replaceAnchor(
      CLICK_ANCHOR,
      'onClick={() => { void apply(async () => ({ kind: "skipped" }) as ActionOutcome); }}',
    ),
  },
  {
    name: "renamed refreshAfterChange",
    file: MCP_SECTION,
    transform: (text) =>
      text
        .replace(
          "const { status, checkAgain, refreshAfterChange }",
          "const { status, checkAgain, refreshAfterChange: refresh }",
        )
        .replaceAll("refreshAfterChange();", "refresh();")
        .replace("[refreshAfterChange]", "[refresh]")
        .replace(CLICK_ANCHOR, "onClick={() => { checkAgain(); refresh(); }}"),
  },
  {
    name: "manual refresh in the focus handler",
    file: MCP_HOOK,
    transform: insertAfter(
      "const stopFocusRefresh = api.onWindowFocused(() => {",
      'void api.refreshMcpStatus(workspaceId, "check-again");',
    ),
  },
];

test("settings screens call main only through the action helper", async () => {
  const root = resolve(__dirname, "../..");
  const sources = new Map<string, string>();
  for (const file of FILES) sources.set(file, await readFile(resolve(root, file), "utf8"));
  const srcRoot = resolve(root, "src");
  const otherSourceTexts = new Map<string, string>();
  for (const path of await sourceFiles(srcRoot)) {
    const relative = `src${path.slice(srcRoot.length)}`;
    if (!sources.has(relative)) otherSourceTexts.set(relative, await readFile(path, "utf8"));
  }

  expect(findOffenders(sources, otherSourceTexts)).toEqual([]);
  const covered = collectCoverage(sources);
  expect(IN_SCOPE.filter((method) => !covered.has(method))).toEqual([]);

  for (const bypass of BYPASSES) {
    const original = sources.get(bypass.file) ?? "";
    const changed = bypass.transform(original);
    expect(changed, `${bypass.name}: the anchor must exist`).not.toBe(original);
    const mutated = new Map(sources).set(bypass.file, changed);
    const offenders = findOffenders(mutated, otherSourceTexts).filter((entry) =>
      entry.startsWith(bypass.file),
    );
    expect(offenders.length, `${bypass.name} must be reported`).toBeGreaterThan(0);
  }
});

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const NAME = "pi-gui";
const modelOnlyFiles = new Set([
  "apps/desktop/electron/scheduled-tasks/scheduled-task-runtime.ts",
  "apps/desktop/electron/orchestration/orchestration-runtime.ts",
  "apps/desktop/electron/orchestration/silence-watch.ts",
  "apps/desktop/electron/workflows/workflow-runtime.ts",
  "apps/desktop/electron/workflows/workflow-agent-prompt.ts",
  "apps/desktop/electron/merge-queue/merge-queue-owner.ts",
  "apps/desktop/electron/workspace/closing-turn.ts",
  "apps/desktop/electron/extensions/project-bootstrap-prompt.ts",
  "apps/desktop/electron/diagnostics/lag-report.ts",
  "apps/desktop/electron/diagnostics/lag-compare.ts",
]);

const walk = (dir, extensions, out = []) => {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry !== "node_modules") walk(full, extensions, out);
    } else if (
      extensions.includes(path.extname(entry)) &&
      !entry.includes(".test.") &&
      !entry.includes(".spec.") &&
      !entry.endsWith(".d.ts")
    ) {
      out.push(full);
    }
  }
  return out;
};

const isNameChar = (c) => c !== undefined && /[A-Za-z0-9]/.test(c);

function hasUserVisibleName(text) {
  let from = 0;
  for (;;) {
    const i = text.indexOf(NAME, from);
    if (i === -1) return false;
    from = i + NAME.length;
    const before = text[i - 1];
    const after = text.slice(from, from + 2);
    if (before === "@" || before === "/" || before === ".") continue;
    if (/^[:.\-/_]/.test(after) && isNameChar(after[1])) continue;
    if (after.length === 1 && /^[-/_]/.test(after)) continue;
    return true;
  }
}

const cut = (text) => text.replace(/\s+/g, " ").trim().slice(0, 100);

function scanTypeScript(file, rel, failures) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const propertyName = (node) =>
    node &&
    ts.isPropertyAssignment(node) &&
    (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
      ? node.name.text
      : undefined;
  const isNotVisible = (node) => {
    const parent = node.parent;
    if (propertyName(parent) === "serviceName") return true;
    if (node.text !== NAME) return false;
    if (ts.isLiteralTypeNode(parent)) return true;
    if (
      ts.isBinaryExpression(parent) &&
      [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(
        parent.operatorToken.kind,
      )
    )
      return true;
    if (["kind", "source"].includes(propertyName(parent))) return true;
    return ts.isVariableDeclaration(parent) && parent.name.getText() === "PI_GUI_LEASE_SURFACE";
  };
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "console"
    )
      return;
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      if (hasUserVisibleName(node.text) && !isNotVisible(node)) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        failures.push(`${rel}:${line + 1}: ${cut(node.text)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

function scanLines(file, rel, failures, { skipLineComments }) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, index) => {
      if (skipLineComments && line.trimStart().startsWith("//")) return;
      if (hasUserVisibleName(line)) failures.push(`${rel}:${index + 1}: ${cut(line.trim())}`);
    });
}

export function checkUiAppName(root) {
  const failures = [];
  let checkedFiles = 0;
  const rel = (file) => path.relative(root, file).split(path.sep).join("/");
  const tsDirs = [
    "apps/desktop/src",
    "apps/desktop/electron",
    "apps/desktop/contracts",
    "apps/relay/src",
  ];
  const packagesDir = path.join(root, "packages");
  if (existsSync(packagesDir))
    for (const entry of readdirSync(packagesDir)) tsDirs.push(`packages/${entry}/src`);
  for (const dir of tsDirs)
    for (const file of walk(path.join(root, dir), [".ts", ".tsx", ".mts"])) {
      checkedFiles++;
      if (!modelOnlyFiles.has(rel(file))) scanTypeScript(file, rel(file), failures);
    }
  for (const dir of ["apps/ios/Pi", "apps/ios/PiNotifications"])
    for (const file of walk(path.join(root, dir), [".swift"])) {
      checkedFiles++;
      scanLines(file, rel(file), failures, { skipLineComments: true });
    }
  for (const file of walk(path.join(root, "crates/pi-remote-core/src"), [".rs"])) {
    checkedFiles++;
    scanLines(file, rel(file), failures, { skipLineComments: true });
  }
  for (const name of ["apps/ios/Pi/Info.plist", "apps/ios/project.yml"]) {
    const file = path.join(root, name);
    if (!existsSync(file)) continue;
    checkedFiles++;
    scanLines(file, name, failures, { skipLineComments: false });
  }
  return { failures, checkedFiles };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const result = checkUiAppName(root);
  if (result.failures.length) {
    console.error(result.failures.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`UI app name check passed (${result.checkedFiles} files).`);
  }
}

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkUiAppName } from "./check-ui-app-name.mjs";

function fixture(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), "ui-app-name-"));
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return checkUiAppName(root);
}

test("rejects the app name in every user-visible source kind", () => {
  const cases = {
    "english catalog": [
      "apps/desktop/src/i18n/messages/en.ts",
      'export const en = {\n  a: "Install or update pup, then restart pi-gui:",\n};\n',
      2,
    ],
    "chinese catalog": [
      "apps/desktop/src/i18n/messages/zh-CN.ts",
      'export const zh = {\n  a: "pi-gui 的窗口",\n};\n',
      2,
    ],
    "renderer jsx text": [
      "apps/desktop/src/view.tsx",
      "export const V = () => (\n  <div>\n    pi-gui's window\n  </div>\n);\n",
      3,
    ],
    "desktop contract": ["apps/desktop/contracts/x.ts", 'export const label = "From pi-gui";\n', 1],
    "electron dialog title": [
      "apps/desktop/electron/main.ts",
      'dialog.showMessageBox({\n  title: "pi-gui",\n});\n',
      2,
    ],
    "template literal": [
      "apps/desktop/electron/x.ts",
      "const n = 1;\nexport const m = `Remove ${n} from pi-gui?`;\n",
      2,
    ],
    "package thrown error": [
      "packages/pi-sdk-driver/src/x.ts",
      'export function f() {\n  throw new Error("pi-gui could not start");\n}\n',
      2,
    ],
    "relay source": ["apps/relay/src/push.ts", 'export const PUSH_TITLE = "pi-gui";\n', 1],
    "swift literal": [
      "apps/ios/Pi/X.swift",
      'struct X {\n  let a = "Open pi-gui Settings"\n}\n',
      2,
    ],
    "rust literal": [
      "crates/pi-remote-core/src/x.rs",
      'fn f() -> &\'static str {\n    "Update pi-gui on your Mac."\n}\n',
      2,
    ],
    "swift raw literal": [
      "apps/ios/Pi/X.swift",
      'struct X {\n  let a = #"Open "pi-gui" Settings"#\n}\n',
      2,
    ],
    "swift multiline literal": [
      "apps/ios/Pi/X.swift",
      'let a = """\nOpen pi-gui Settings\n"""\n',
      2,
    ],
    "rust raw literal": [
      "crates/pi-remote-core/src/x.rs",
      'const LABEL: &str = r#"Open "pi-gui" Settings"#;\n',
      1,
    ],
    "rust multiline literal": [
      "crates/pi-remote-core/src/x.rs",
      'const LABEL: &str = "Open\npi-gui Settings";\n',
      2,
    ],
    "info plist": [
      "apps/ios/Pi/Info.plist",
      "<dict>\n  <string>the code that pi-gui shows</string>\n</dict>\n",
      2,
    ],
    "project yml": [
      "apps/ios/project.yml",
      "settings:\n  NSCameraUsageDescription: the code that pi-gui shows\n",
      2,
    ],
  };
  for (const [name, [file, content, line]] of Object.entries(cases)) {
    const { failures } = fixture({ [file]: content });
    assert.equal(failures.length, 1, `${name}: ${failures.join("|")}`);
    assert.ok(failures[0].startsWith(`${file}:${line}:`), `${name}: ${failures[0]}`);
  }
});

test("accepts names that users do not see", () => {
  const files = {
    "apps/desktop/src/a.ts": [
      'export const a = ["pi-gui:locale", "pi-gui.last-theme", "pi-gui-lifecycle", "pi-gui-", ".pi-gui", "refs/pi-gui/snapshots/"];',
      'import x from "@pi-gui/shared";',
      'console.warn("[pi-gui] x");',
      "// pi-gui comment",
      "/* pi-gui block */",
      'export const o = { kind: "pi-gui", source: "pi-gui" };',
      'export type T = { kind: "pi-gui" };',
      'export const same = (x: { kind: string }) => x.kind === "pi-gui";',
      'export const P = { serviceName: "pi-gui MCP hub" };',
      'export const PI_GUI_LEASE_SURFACE = "pi-gui";',
    ].join("\n"),
    "apps/desktop/electron/scheduled-tasks/scheduled-task-runtime.ts":
      'export const p = "Tell the model about the pi-gui thread";\n',
    "apps/ios/Pi/Crypto.swift": ['let info = "pi-gui-notice-v1"', '// shows "pi-gui" text'].join(
      "\n",
    ),
    "crates/pi-remote-core/src/x.rs": '// "pi-gui" in a comment\nfn f() {}\n',
  };
  const { failures, checkedFiles } = fixture(files);
  assert.deepEqual(failures, []);
  assert.equal(checkedFiles, Object.keys(files).length);
});

test("is wired into the baseline checks", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const steps = pkg.scripts["check:architecture"].split(" && ");
  for (const step of steps) assert.match(step, /^node scripts\/[\w-]+\.mjs$/);
  assert.ok(steps.includes("node scripts/check-ui-app-name.mjs"));
  const [node, flag, ...files] = pkg.scripts["test:guards"].split(" ");
  assert.equal(`${node} ${flag}`, "node --test");
  for (const file of files) assert.match(file, /^[\w./-]+\.test\.mjs$/);
  assert.ok(files.includes("scripts/check-ui-app-name.test.mjs"));
  const doc = readFileSync(path.join(root, "docs/ci-baseline.md"), "utf8");
  assert.ok(doc.includes("scripts/check-ui-app-name.mjs"));
});

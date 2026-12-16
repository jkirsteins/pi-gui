import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ensureSwiftTools, swiftFormatVersion, swiftlintVersion } from "./swift-tools.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const iosDir = path.join(repoRoot, "apps", "ios");
const iosScript = path.join(iosDir, "scripts", "ios.mjs");
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function tempDir() {
  return fs.mkdtempSync(path.join(tmpdir(), "ios-lint-test-"));
}

function hashTree(dir) {
  const hashes = new Map();
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!["generated", "Pi.xcodeproj"].includes(entry.name)) walk(full);
      } else if (entry.isFile()) {
        hashes.set(full, crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex"));
      }
    }
  };
  walk(dir);
  return hashes;
}

test("check:ios passes on the app with the pinned tools and changes no file", () => {
  const rootPackage = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.equal(rootPackage.scripts["check:ios"], "node apps/ios/scripts/ios.mjs lint");
  const temp = tempDir();
  try {
    const fakes = path.join(temp, "bin");
    fs.mkdirSync(fakes);
    const marker = path.join(temp, "marker");
    for (const name of ["swiftlint", "swift-format"]) {
      const file = path.join(fakes, name);
      fs.writeFileSync(file, `#!/bin/sh\necho ${name} >> "${marker}"\nexit 1\n`, { mode: 0o755 });
    }
    const before = hashTree(iosDir);
    const result = spawnSync("pnpm", ["check:ios"], {
      cwd: repoRoot,
      env: { ...env, PATH: `${fakes}${path.delimiter}${env.PATH}` },
      encoding: "utf8",
    });
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.status, 0, output);
    assert.match(output, new RegExp(`SwiftLint ${swiftlintVersion.replaceAll(".", "\\.")}`));
    assert.match(output, new RegExp(`swift-format ${swiftFormatVersion.replaceAll(".", "\\.")}`));
    assert.equal(fs.existsSync(marker), false, "a fake tool from PATH was called");
    assert.deepEqual(hashTree(iosDir), before);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("check:ios fails on a planted SwiftLint finding and on a planted swift-format finding", () => {
  const temp = tempDir();
  try {
    for (const name of ["Pi", "PiUITests", ".swiftlint.yml", ".swift-format"]) {
      fs.cpSync(path.join(iosDir, name), path.join(temp, name), { recursive: true });
    }
    const lintOnCopy = () =>
      spawnSync("node", [iosScript, "lint", temp], { cwd: repoRoot, env, encoding: "utf8" });
    const probes = {
      "LintProbe.swift": [
        "import Foundation\n\nfunc lintProbe() -> Data {\n    try! JSONSerialization.data(withJSONObject: [String]())\n}\n",
        "force_try",
      ],
      "FormatProbe.swift": ["func formatProbe() -> Int {\n  1\n}\n", "Indentation"],
    };
    for (const [name, [source, rule]] of Object.entries(probes)) {
      const file = path.join(temp, "Pi", name);
      fs.writeFileSync(file, source);
      const result = lintOnCopy();
      const output = `${result.stdout}\n${result.stderr}`;
      assert.notEqual(result.status, 0, output);
      assert.ok(output.includes(name), output);
      assert.ok(output.includes(rule), output);
      fs.rmSync(file);
    }
    const clean = lintOnCopy();
    assert.equal(clean.status, 0, `${clean.stdout}\n${clean.stderr}`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

const layoutProbe = `import Foundation

enum LayoutProbe {
    static let table: [String: Int] = ["alpha-key-number-one": 1, "beta-key-number-two": 2, "gamma-key-number-three": 3]

    static func check(first: Int, second: Int, third: Int, fourth: Int) -> Int {
        if first > second, second > third, third > fourth, fourth > 0, first < 1_000, second < 1_000, third < 1_000, true {
            return 1
        }
        let sum: (Int, Int, Int, Int, Int) -> Int = { firstNumber, secondNumber, thirdNumber, fourthNumber, fifthNumber in firstNumber + secondNumber + thirdNumber + fourthNumber + fifthNumber }
        return sum(first, second, third, fourth, table.count)
    }
}
`;

test("swift-format output passes SwiftLint on the layout probe", async () => {
  const { swiftlint, swiftFormat } = await ensureSwiftTools();
  const temp = tempDir();
  try {
    const file = path.join(temp, "LayoutProbe.swift");
    fs.writeFileSync(file, layoutProbe);
    const format = spawnSync(
      swiftFormat,
      ["format", "--in-place", "--configuration", path.join(iosDir, ".swift-format"), file],
      { encoding: "utf8" },
    );
    assert.equal(format.status, 0, format.stderr);
    const lint = (config) =>
      spawnSync(
        swiftlint,
        ["lint", "--strict", "--quiet", "--no-cache", "--config", config, file],
        {
          encoding: "utf8",
        },
      );
    const ours = lint(path.join(iosDir, ".swiftlint.yml"));
    assert.equal(ours.status, 0, ours.stdout + ours.stderr);
    assert.equal(ours.stdout.trim(), "");
    const emptyConfig = path.join(temp, "empty.yml");
    fs.writeFileSync(emptyConfig, "");
    const empty = lint(emptyConfig);
    assert.notEqual(empty.status, 0);
    for (const rule of ["opening_brace", "trailing_comma", "closure_parameter_position"]) {
      assert.ok(empty.stdout.includes(rule), `${rule} not reported:\n${empty.stdout}`);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("the iOS README lists every guardrail and the pinned versions", () => {
  const readme = fs.readFileSync(path.join(iosDir, "README.md"), "utf8");
  const section = readme.split(/^## Guardrails$/m)[1]?.split(/^## /m)[0] ?? "";
  const channel = fs
    .readFileSync(path.join(repoRoot, "rust-toolchain.toml"), "utf8")
    .match(/^channel\s*=\s*"([^"]+)"/m)?.[1];
  assert.ok(channel);
  const required = [
    swiftlintVersion,
    swiftFormatVersion,
    channel,
    "SWIFT_TREAT_WARNINGS_AS_ERRORS",
    ".swiftlint.yml",
    ".swift-format",
    "pnpm check:ios",
    "pnpm check:rust",
    "rust-toolchain.toml",
    "rust-version",
    "[workspace.lints]",
    "unsafe_code",
    "missing_docs",
    "pedantic",
    "pre-commit",
    "pre-push",
    "pnpm install",
    "PI_GUI_TOOLS_DIR",
  ];
  for (const text of required)
    assert.ok(section.includes(text), `the Guardrails section lacks ${text}`);
});

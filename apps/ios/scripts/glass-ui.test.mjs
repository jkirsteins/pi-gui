import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

function swiftFilesUnder(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...swiftFilesUnder(full));
    else if (entry.name.endsWith(".swift")) found.push(full);
  }
  return found;
}

function deploymentProblems(yml, mjs, swiftFiles) {
  const problems = [];
  const targets = [...yml.matchAll(/^\s+deploymentTarget: "([^"]*)"$/gm)].map((m) => m[1]);
  if (targets.length !== 3)
    problems.push(`expected 3 deploymentTarget lines, found ${targets.length}`);
  for (const value of targets) {
    if (value !== "26.0") problems.push(`deploymentTarget ${value} is not 26.0`);
  }
  const core = [...mjs.matchAll(/IPHONEOS_DEPLOYMENT_TARGET:\s*"([^"]*)"/g)].map((m) => m[1]);
  if (core.length === 0) problems.push("ios.mjs sets no IPHONEOS_DEPLOYMENT_TARGET");
  for (const value of core) {
    if (value !== "26.0") problems.push(`IPHONEOS_DEPLOYMENT_TARGET ${value} is not 26.0`);
  }
  for (const [name, text] of Object.entries(swiftFiles)) {
    if (/#(?:un)?available\s*\([^)]*\biOS/.test(stripComments(text))) {
      problems.push(`${name} checks for an iOS version`);
    }
  }
  return problems;
}

test("deployment target: every target and the core build need iOS 26", () => {
  const yml = fs.readFileSync(path.join(iosDir, "project.yml"), "utf8");
  const mjs = fs.readFileSync(path.join(iosDir, "scripts", "ios.mjs"), "utf8");
  const swiftFiles = {};
  for (const dir of ["Pi", "PiNotifications", "PiUITests"]) {
    for (const file of swiftFilesUnder(path.join(iosDir, dir))) {
      swiftFiles[path.relative(iosDir, file)] = fs.readFileSync(file, "utf8");
    }
  }
  assert.deepEqual(deploymentProblems(yml, mjs, swiftFiles), []);
  assert.ok(
    deploymentProblems(yml.replace('"26.0"', '"18.0"'), mjs, swiftFiles).length > 0,
    "one 18.0 target is reported",
  );
  assert.ok(
    deploymentProblems(yml, mjs, { ...swiftFiles, "X.swift": "if #available(iOS 26, *) {}" })
      .length > 0,
    "an iOS availability check is reported",
  );
  for (const text of [
    "if #available (iOS 26.1, *) {}",
    "if #available( iOS 26, *) {}",
    "guard #unavailable (iOS 26) else {}",
    "if #available(iOSApplicationExtension 26, *) {}",
    "if #available(macOS 15, iOS 26.1, *) {}",
    "guard #unavailable(macOS 15, iOS 26) else {}",
  ]) {
    assert.ok(
      deploymentProblems(yml, mjs, { ...swiftFiles, "X.swift": text }).length > 0,
      `${text} is reported`,
    );
  }
  for (const text of ["if #available(macOS 15, *) {}", "let iOSOnly = true"]) {
    assert.deepEqual(
      deploymentProblems(yml, mjs, { ...swiftFiles, "X.swift": text }),
      [],
      `${text} is not reported`,
    );
  }
  assert.deepEqual(
    deploymentProblems(yml, mjs, { ...swiftFiles, "X.swift": "// if #available(iOS 26, *) {}" }),
    [],
  );
});

function viewSource(name) {
  const file = path.join(iosDir, "Pi", "Views", name);
  return fs.existsSync(file) ? stripComments(fs.readFileSync(file, "utf8")) : "";
}

const glassRules = {
  "RootView.swift": [
    ".tabBarMinimizeBehavior(.onScrollDown)",
    ".tabViewStyle(.sidebarAdaptable)",
    /Tab\([^)]*role: \.search\s*\)/,
    ".toolbar(.hidden, for: .tabBar)",
  ],
  "ThreadListView.swift": [/\.openBacklogTask\([^)]*\)\)\s*showBacklog\(\)/],
  "ComposerBar.swift": [".glassEffect("],
  "ThreadScreen.swift": [
    ".safeAreaInset(edge: .top",
    ".safeAreaInset(edge: .bottom",
    /\.navigationSubtitle\([^)]*markLabel/,
  ],
  "MessageView.swift": [
    "Theme.Palette.accent.opacity(",
    ".shadow(",
    ".transition(.move(edge: .bottom).combined(with: .opacity))",
  ],
  "SettingsView.swift": [".buttonStyle(.glass)"],
};

function has(text, rule) {
  return typeof rule === "string" ? text.includes(rule) : rule.test(text);
}

// The thread list uses the large title, and every list hands the task ID path to the Backlog tab.
function rootProblems(root) {
  const problems = [];
  const lines = root.split("\n");
  lines.forEach((line, i) => {
    if (!line.includes('.navigationTitle("Threads")')) return;
    const next = lines.slice(i + 1, i + 7).join("\n");
    if (!next.includes(".navigationBarTitleDisplayMode(.large)")) {
      problems.push(`RootView.swift line ${i + 1}: the Threads title is not large`);
    }
    if (next.includes(".navigationBarTitleDisplayMode(.inline)")) {
      problems.push(`RootView.swift line ${i + 1}: the Threads title is inline`);
    }
  });
  if (!lines.some((line) => line.includes('.navigationTitle("Threads")'))) {
    problems.push('RootView.swift has no .navigationTitle("Threads")');
  }
  const calls = root.split("ThreadListView(").length - 1;
  if (calls === 0) problems.push("RootView.swift has no ThreadListView call");
  const handed = [...root.matchAll(/ThreadListView\([^)]*\)\s*\{\s*tab = \.backlog\s*\}/g)].length;
  if (calls !== handed)
    problems.push(
      `RootView.swift: ${calls - handed} ThreadListView calls do not set tab = .backlog`,
    );
  return problems;
}

// A notification tap selects the Threads tab, also when its thread is already open.
function tapProblems(root, shell) {
  const problems = [];
  if (
    !/\.onChange\(of: core\.threadOpens\)[\s\S]{0,200}?tabSelection\.wrappedValue = \.threads/.test(
      root,
    )
  ) {
    problems.push("RootView.swift does not select Threads on a change of core.threadOpens");
  }
  if (root.includes(".onChange(of: core.view.thread?.id)")) {
    problems.push("RootView.swift still observes core.view.thread?.id");
  }
  if (!shell.includes("@Published private(set) var threadOpens = 0")) {
    problems.push("CoreShell.swift has no published threadOpens counter");
  }
  if (!/if PushRouting\.opensThread\(event\) \{ threadOpens \+= 1 \}/.test(shell)) {
    problems.push("CoreShell.swift does not count notification taps");
  }
  return problems;
}

function glassProblems(sources) {
  const problems = [];
  for (const [file, rules] of Object.entries(glassRules)) {
    for (const rule of rules) {
      if (!has(sources[file], rule)) problems.push(`${file} lacks ${rule}`);
    }
  }
  if (sources["MessageView.swift"].includes("Theme.Palette.surfaceMuted")) {
    problems.push("MessageView.swift still uses Theme.Palette.surfaceMuted");
  }
  return [
    ...problems,
    ...rootProblems(sources["RootView.swift"]),
    ...tapProblems(sources["RootView.swift"], sources["CoreShell.swift"]),
  ];
}

test("glass source: the glass APIs and the tinted bubble are used", () => {
  const sources = Object.fromEntries(
    Object.keys(glassRules).map((name) => [name, viewSource(name)]),
  );
  sources["CoreShell.swift"] = stripComments(
    fs.readFileSync(path.join(iosDir, "Pi", "Shell", "CoreShell.swift"), "utf8"),
  );
  assert.deepEqual(glassProblems(sources), []);
  for (const [file, rules] of Object.entries(glassRules)) {
    for (const rule of rules) {
      const text =
        typeof rule === "string"
          ? sources[file].split(rule).join("")
          : sources[file].replace(rule, "");
      const stripped = { ...sources, [file]: text };
      assert.ok(glassProblems(stripped).length > 0, `removing ${rule} is reported`);
    }
  }
  const mutate = (file, from, to) => ({ ...sources, [file]: sources[file].replace(from, to) });
  const mutations = [
    mutate("MessageView.swift", "accent.opacity(", "surfaceMuted.opacity("),
    mutate(
      "RootView.swift",
      ".navigationBarTitleDisplayMode(.large)",
      ".navigationBarTitleDisplayMode(.inline)",
    ),
    mutate("RootView.swift", /\{\s*tab = \.backlog\s*\}/, "{ }"),
    mutate("ThreadListView.swift", "showBacklog()", ""),
    mutate("RootView.swift", /ThreadListView\(/g, "OtherList("),
    mutate("RootView.swift", /\.onChange\(of: core\.threadOpens\)/, ""),
    mutate(
      "RootView.swift",
      ".tabViewStyle(",
      ".onChange(of: core.view.thread?.id) {}\n.tabViewStyle(",
    ),
    mutate("CoreShell.swift", "threadOpens += 1", ""),
  ];
  for (const changed of mutations)
    assert.ok(glassProblems(changed).length > 0, "a mutation is reported");
});

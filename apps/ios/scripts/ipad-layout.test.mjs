import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function must(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  assert.equal(
    result.status,
    0,
    `${command} ${args.join(" ")}\n${result.stdout}\n${result.stderr}`,
  );
  return result.stdout;
}

test("device family: the app target is for iPhone and iPad in every orientation", () => {
  const yml = fs.readFileSync(path.join(iosDir, "project.yml"), "utf8");
  assert.match(yml, /^\s+TARGETED_DEVICE_FAMILY: "1,2"$/m);
  const temp = fs.mkdtempSync(path.join(tmpdir(), "ipad-layout-"));
  try {
    for (const name of ["project.yml", "Pi", "PiNotifications", "PiUITests"]) {
      fs.cpSync(path.join(iosDir, name), path.join(temp, name), { recursive: true });
    }
    for (const pkg of ["PiRemoteCore", "PiRemoteTypes"]) {
      fs.mkdirSync(path.join(temp, "generated", pkg), { recursive: true });
    }
    fs.writeFileSync(
      path.join(temp, "generated", "BuildInfo.xcconfig"),
      "PI_GIT_COMMIT = 0000000\n",
    );
    must("xcodegen", ["generate", "--quiet"], temp);
    const pbx = fs.readFileSync(path.join(temp, "Pi.xcodeproj", "project.pbxproj"), "utf8");
    const lines = pbx.split("\n").filter((line) => line.includes("TARGETED_DEVICE_FAMILY"));
    assert.ok(lines.length >= 2, "the generated project has no TARGETED_DEVICE_FAMILY");
    for (const line of lines) {
      const value = line.match(
        /^\s*"?TARGETED_DEVICE_FAMILY(?:\[[^\]]*\])*"?\s*=\s*"?([^";]*)"?;\s*$/,
      )?.[1];
      assert.equal(value, "1,2", `not iPhone and iPad: ${line.trim()}`);
    }
    const plist = JSON.parse(
      must("plutil", ["-convert", "json", "-o", "-", path.join(temp, "Pi", "Info.plist")], temp),
    );
    const all = [
      "UIInterfaceOrientationLandscapeLeft",
      "UIInterfaceOrientationLandscapeRight",
      "UIInterfaceOrientationPortrait",
      "UIInterfaceOrientationPortraitUpsideDown",
    ];
    assert.deepEqual([...(plist.UISupportedInterfaceOrientations ?? [])].sort(), all);
    if ("UISupportedInterfaceOrientations~ipad" in plist) {
      assert.deepEqual([...plist["UISupportedInterfaceOrientations~ipad"]].sort(), all);
    }
    assert.ok("UILaunchScreen" in plist, "the Info.plist has no UILaunchScreen");
    assert.notEqual(
      plist.UIRequiresFullScreen,
      true,
      "UIRequiresFullScreen blocks iPad multitasking",
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("root layout: split only on an iPad in regular width", () => {
  const temp = fs.mkdtempSync(path.join(tmpdir(), "root-layout-"));
  try {
    fs.writeFileSync(
      path.join(temp, "main.swift"),
      [
        "import SwiftUI",
        "precondition(RootLayout(horizontalSizeClass: .regular, isPad: true) == .split)",
        "precondition(RootLayout(horizontalSizeClass: .compact, isPad: true) == .stack)",
        "precondition(RootLayout(horizontalSizeClass: nil, isPad: true) == .stack)",
        "precondition(RootLayout(horizontalSizeClass: .regular, isPad: false) == .stack)",
        "precondition(RootLayout(horizontalSizeClass: .compact, isPad: false) == .stack)",
        "",
      ].join("\n"),
    );
    const binary = path.join(temp, "root-layout");
    must(
      "xcrun",
      [
        "swiftc",
        "-swift-version",
        "6",
        "-warnings-as-errors",
        path.join(iosDir, "Pi", "Views", "RootLayout.swift"),
        path.join(temp, "main.swift"),
        "-o",
        binary,
      ],
      temp,
    );
    must(binary, [], temp);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

function swiftSource(...parts) {
  return fs
    .readFileSync(path.join(iosDir, "Pi", ...parts), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

test("root view: the split shows the open thread with fresh state per thread, the stack keeps Back", () => {
  const source = swiftSource("Views", "RootView.swift");
  assert.match(source, /@Environment\(\\\.horizontalSizeClass\)/);
  assert.match(
    source,
    /RootLayout\(\s*horizontalSizeClass: horizontalSizeClass,\s*isPad: UIDevice\.current\.userInterfaceIdiom == \.pad\)/,
  );
  assert.match(source, /case \.split: split\s+case \.stack: stack/);
  assert.match(source, /Tab\("Threads"[^)]*\) \{ threads \}/);
  assert.match(
    source,
    /private var split: some View \{\s*NavigationSplitView\(columnVisibility: \$columns\) \{\s*ThreadListView\(core: core,/,
  );
  assert.match(source, /ContentUnavailableView\("Select a thread"/);
  assert.match(
    source,
    /ThreadScreen\(core: core, thread: thread, header: banner\)\s*\.id\(thread\.id\)/,
  );
  assert.match(source, /private var stack: some View \{\s*NavigationStack \{/);
  assert.match(
    source,
    /isPresented: Binding\(\s*get: \{ core\.view\.thread != nil \},\s*set: \{ if !\$0 \{ core\.send\(\.closeThread\) \} \}\s*\)/,
  );
  const list = swiftSource("Views", "ThreadListView.swift");
  assert.equal(
    list.match(/\.openThread\(/g)?.length,
    1,
    "ThreadListView sends openThread from one place only",
  );
  assert.match(
    list,
    /if core\.view\.thread\?\.id != thread\.id \{ core\.send\(\.openThread\(thread: thread\.id\)\) \}/,
  );
});

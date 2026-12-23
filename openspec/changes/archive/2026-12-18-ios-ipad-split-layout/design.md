## Context

The iOS app (`apps/ios`) draws the Rust core's view model. On the threads screen, `apps/ios/Pi/Views/RootView.swift` uses one `NavigationStack`: `ThreadListView` is the root, and a `navigationDestination(isPresented:)` bound to `core.view.thread != nil` pushes `ThreadScreen`. Back sets the binding to false, which sends `core.send(.closeThread)`. A row tap sends `core.send(.openThread(thread:))` (in `ThreadListView`).

On an iPad this is a stretched phone layout. This change adds a split layout for an iPad in regular width and keeps the stack everywhere else. It is SwiftUI layout work only. The core, the protocol and pairing do not change.

## Goals / Non-Goals

**Goals:**

- iPad in regular width: thread list in a sidebar, the open thread in the detail column.
- iPhone, Slide Over and narrow Split View: today's push navigation and Back, unchanged.
- The app installs on iPad in every orientation and follows multitasking resizes.

**Non-Goals:**

- Hardware keyboard send and shortcuts. They would edit `ComposerBar`, which TASK-360.45 changes now.
- A selected-row highlight in the sidebar.
- Keeping the composer draft when the layout switches between split and stack.
- Core, protocol, pairing or multi-device changes. App Store screenshots.

## Decisions

### Decision 1: Device family and orientations

Add `TARGETED_DEVICE_FAMILY: "1,2"` to `targets.Pi.settings.base` in `apps/ios/project.yml`, on the line after `PRODUCT_BUNDLE_IDENTIFIER: me.kirsteins.pi`. Keep `UILaunchScreen: {}` and the four orientations as they are. Do not add `UIRequiresFullScreen`.

Spike (2026-12-18): XcodeGen 2.46.0 on a copy of `apps/ios` without this line already writes `TARGETED_DEVICE_FAMILY = "1,2"` for every configuration of both targets, and the generated `Pi/Info.plist` has `UILaunchScreen` and all four orientations. So the app is already installable on iPad. The explicit line documents the intent and stops it from depending on a tool default.

### Decision 2: `RootLayout` holds the rule

Create `apps/ios/Pi/Views/RootLayout.swift`, exactly:

```swift
import SwiftUI

enum RootLayout: Equatable {
    case split, stack

    init(horizontalSizeClass: UserInterfaceSizeClass?, isPad: Bool) {
        self = isPad && horizontalSizeClass == .regular ? .split : .stack
    }
}
```

The file imports only SwiftUI and uses no UIKit, so the check compiles it on the Mac host with `xcrun swiftc` and runs it. No simulator is needed.

Why `isPad`: an iPhone Plus or Pro Max in landscape has a regular horizontal size class. The user wants the iPhone experience unchanged, so the split is iPad only.

Spike (2026-12-18): `xcrun swiftc -swift-version 6 -warnings-as-errors` (Xcode 27.0) compiles this file with a `main.swift` of `precondition` lines on macOS and runs it. Dropping `isPad &&` makes the run trap with "Precondition failed" and exit non-zero.

### Decision 3: `RootView` switches on `RootLayout`

In `apps/ios/Pi/Views/RootView.swift`:

- Add `@Environment(\.horizontalSizeClass) private var horizontalSizeClass` and `@State private var columns: NavigationSplitViewVisibility = .all` after the `colorScheme` property.
- Replace the body of `case .threads:` with:

```swift
        case .threads:
            let layout = RootLayout(
                horizontalSizeClass: horizontalSizeClass, isPad: UIDevice.current.userInterfaceIdiom == .pad)
            switch layout {
            case .split: split
            case .stack: stack
            }
```

- Move today's `NavigationStack { ... }` block, unchanged, into `private var stack: some View`.
- Add `private var split: some View`:

```swift
    private var split: some View {
        NavigationSplitView(columnVisibility: $columns) {
            ThreadListView(core: core)
                .navigationTitle("Threads")
                .navigationBarTitleDisplayMode(.inline)
        } detail: {
            Group {
                if let thread = core.view.thread {
                    ThreadScreen(core: core, thread: thread)
                        .id(thread.id)
                } else {
                    ContentUnavailableView("Select a thread", systemImage: "bubble.left.and.text.bubble.right")
                        .background(Theme.Palette.main)
                }
            }
            .safeAreaInset(edge: .top, spacing: 0) { banner }
        }
        .navigationSplitViewStyle(.balanced)
    }
```

Reasons:

- `columns` starts at `.all`, so a full-screen iPad in portrait also shows the sidebar next to the detail. The user can still hide the sidebar with the system toggle.
- `.id(thread.id)` gives each thread a new `ThreadScreen` identity. Without it SwiftUI keeps `ComposerBar`'s `@State text` and `ThreadScreen`'s expanded rows when the detail swaps to another thread, so a draft from one thread would show in the next.
- The split never sends `closeThread`. Selection only goes through the `openThread` row action in `ThreadListView`, guarded as in Decision 5. No change to `ThreadScreen`, `ComposerBar` or `CardBar`.
- The banner shows once, at the top of the detail column.
- On a resize, the size class changes and `RootView` switches layout. Both layouts read `core.view.thread`, so the open thread stays open: the stack pushes it, the split shows it in the detail.

Spike (2026-12-18): a copy of `apps/ios` with Decisions 1 to 3 passes `node apps/ios/scripts/ios.mjs lint <copy>` (SwiftLint 0.65.1, swift-format 604.0.0) and all three tests of Decision 4. The first draft had the `switch RootLayout(...)` on one line of 125 characters; SwiftLint rejected it, so the code above wraps it.

### Decision 4: the check script

Create `apps/ios/scripts/ipad-layout.test.mjs` with three `node:test` tests. It needs macOS with Xcode and `xcodegen` on the PATH, like the other iOS commands. Do not add it to `test:guards` in the root `package.json`, because CI runs `test:guards` on Ubuntu.

```js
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
    for (const name of ["project.yml", "Pi", "PiUITests"]) {
      fs.cpSync(path.join(iosDir, name), path.join(temp, name), { recursive: true });
    }
    for (const pkg of ["PiRemoteCore", "PiRemoteTypes"]) {
      fs.mkdirSync(path.join(temp, "generated", pkg), { recursive: true });
    }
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
  assert.match(
    source,
    /private var split: some View \{\s*NavigationSplitView\(columnVisibility: \$columns\) \{\s*ThreadListView\(core: core\)/,
  );
  assert.match(source, /\} else \{\s*ContentUnavailableView\("Select a thread"/);
  assert.match(source, /ThreadScreen\(core: core, thread: thread\)\s*\.id\(thread\.id\)/);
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
    /ThreadRowView\(thread: thread\) \{\s*if core\.view\.thread\?\.id != thread\.id \{ core\.send\(\.openThread\(thread: thread\.id\)\) \}\s*\}/,
  );
});
```

Spike (2026-12-18): this script, pointed at today's `apps/ios`, fails all three tests (no explicit device family line, no `RootLayout.swift`, no size class in `RootView`). Pointed at the patched copy it passes all three. Each of these mutations fails its test: `TARGETED_DEVICE_FAMILY: "1"`, dropping `isPad &&`, deleting `.id(thread.id)`, replacing the sidebar's `ThreadListView` with `EmptyView()`, and deleting the `ContentUnavailableView` placeholder branch. After review fix round 1, these also fail: an added `"TARGETED_DEVICE_FAMILY[sdk=iphoneos*]": "1"` (and, after round 2, the same with two or three qualifiers), swapped `case .split`/`case .stack` views, a `set: { _ in }` Back setter with the old setter in a comment, no row guard, and an `if true` row guard.

### Decision 5: tapping the open thread's row sends nothing

In the split, the sidebar stays visible next to the open thread. Today a tap on the open thread's row sends `openThread` again. The core's `open_thread` (`crates/pi-remote-core/src/app.rs`) then calls `uploads.clear_drafts()`, so unsent attachments are lost. In `apps/ios/Pi/Views/ThreadListView.swift` the row action is:

```swift
                    ThreadRowView(thread: thread) {
                        if core.view.thread?.id != thread.id { core.send(.openThread(thread: thread.id)) }
                    }
```

The modifier chain after it moves left by 4 spaces, as swift-format requires after a multi-line closure. The guard changes nothing in the stack, because the list is hidden while a thread is open. The core does not change.

## Review bar

The checks prove:

- The project targets iPhone and iPad, including conditional overrides with any number of qualifiers, with all four orientations, a launch screen and no full-screen requirement.
- The layout rule: split only for an iPad in regular width, stack in every other case.
- The root view's wiring, at source level: it feeds the size class and the idiom into the rule, draws a split whose sidebar is the thread list and whose detail is the open thread keyed by the thread id or a "Select a thread" placeholder, draws each view for its own case, and keeps the stack with its `closeThread` Back. Comments do not count.
- The thread list sends `openThread` from one place only, and only when the tapped row is not the open thread.
- The app builds for the simulator under the Swift 6 guardrails, and SwiftLint and swift-format pass.

The checks leave out, as accepted risk (the user checks these on the TestFlight build from the push to `jk`):

- How the split and the stack render and animate, on any device or orientation.
- That a multitasking resize really switches the layout at run time.
- That tapping a sidebar row really swaps the detail, and that compact Back really returns to the list. The source check only proves the wiring is in place; the existing UI tests that cover Back are not run.
- The banner and the placeholder's look.

## Risks / Trade-offs

- A resize that switches between split and stack rebuilds the thread screen, so an unsent composer draft is lost. The draft lives in `ComposerBar`'s `@State`; keeping it would mean editing `ComposerBar`, which TASK-360.45 changes now. Accepted.
- The root view check is a source-level text match. A refactor that keeps the behaviour but changes the text fails it. Accepted, because no simulator run is allowed.
- `ios.mjs build` regenerates the Rust core first, so the third scenario's check is slow (minutes on a cold cache).

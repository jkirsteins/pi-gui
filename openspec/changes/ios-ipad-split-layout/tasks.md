## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the exact code, names and file paths. Use them as written.

## 1. Check script

- [x] 1.1 Create `apps/ios/scripts/ipad-layout.test.mjs` exactly as in Decision 4. Run `node --test apps/ios/scripts/ipad-layout.test.mjs` and see all three tests fail.

## 2. Device family (Decision 1)

- [x] 2.1 Add `TARGETED_DEVICE_FAMILY: "1,2"` to `targets.Pi.settings.base` in `apps/ios/project.yml`. Run the `Verified by` command of "The generated project targets iPhone and iPad with every orientation". Commit and push.

## 3. Layout rule (Decision 2)

- [x] 3.1 Create `apps/ios/Pi/Views/RootLayout.swift` as in Decision 2. Run the `Verified by` command of "The layout rule picks the split only for an iPad in regular width". Commit and push.

## 4. Root view (Decision 3)

- [x] 4.1 Change `apps/ios/Pi/Views/RootView.swift` as in Decision 3. Do not edit `ThreadListView`, `ThreadScreen`, `ComposerBar` or `CardBar`.
- [x] 4.2 Run the `Verified by` command of "The root view draws the split for split and keeps the stack and Back for stack". Fix what it reports. Commit and push.

## 5. Finish

- [x] 5.1 Run `node --test apps/ios/scripts/ipad-layout.test.mjs` and `node apps/ios/scripts/ios.mjs guardrails`. Fix what this change broke.
- [x] 5.2 Review the diff for unused code and duplicate paths. Commit and push.

## Review fix round 1

Spiked on a scratch copy of `apps/ios` (2026-12-18). With every change below: the three tests pass, `node apps/ios/scripts/ios.mjs lint <copy>` finds nothing, and the app builds for the simulator. Each of the reviewer's mutations then fails its test. So do two more: no guard on the row tap, and the guard replaced by `if true`.

- [x] R1.1 (finding 1, rule 2: reachable data loss) Tapping the open thread's row in the split sends `openThread` again. The core's `open_thread` (`crates/pi-remote-core/src/app.rs:188`) then clears the draft attachments (`uploads.clear_drafts()`), and the unsent file is lost. Fix it on the view side. Do not change the core. In `apps/ios/Pi/Views/ThreadListView.swift`, replace the row line and its modifier chain with exactly this (the modifiers move left by 4 spaces, as swift-format requires after a multi-line closure):

```swift
                    ThreadRowView(thread: thread) {
                        if core.view.thread?.id != thread.id { core.send(.openThread(thread: thread.id)) }
                    }
                    .listRowInsets(
                        EdgeInsets(
                            top: Theme.Space.xs, leading: Theme.Space.lg * 2, bottom: Theme.Space.xs,
                            trailing: Theme.Space.lg)
                    )
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
```

  The guard does nothing in the stack, because the list is hidden while a thread is open. The test is in R1.2: its last two assertions fail before this fix, because today's row sends `openThread` with no guard.

- [x] R1.2 (findings 2 and 3, rule 3: the check misses a layout swap and a dead Back setter) In `apps/ios/scripts/ipad-layout.test.mjs`, add this helper just above the "root view" test. Then replace the body of the "root view" test with the body below. Keep the test's name. The helper strips `/* */` and `//` comments, so commented-out code cannot satisfy a match. Neither `RootView.swift` nor `ThreadListView.swift` has `//` inside a string.

```js
function swiftSource(...parts) {
  return fs
    .readFileSync(path.join(iosDir, "Pi", ...parts), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}
```

```js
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
  assert.equal(list.match(/\.openThread\(/g)?.length, 1, "ThreadListView sends openThread from one place only");
  assert.match(
    list,
    /ThreadRowView\(thread: thread\) \{\s*if core\.view\.thread\?\.id != thread\.id \{ core\.send\(\.openThread\(thread: thread\.id\)\) \}\s*\}/,
  );
```

  The new tests fail before the fix. In a scratch copy, the reviewer's swap (`case .split: stack` / `case .stack: split`) and the reviewer's `set: { _ in }` with the old setter in a comment both fail them. Today, they pass both.

- [x] R1.3 (finding 4, rule 3: the check misses an SDK-conditional iPhone-only override) In the "device family" test of `apps/ios/scripts/ipad-layout.test.mjs`, change the `families` line to:

```js
    const families = [...pbx.matchAll(/"?TARGETED_DEVICE_FAMILY(?:\[[^\]]*\])?"? = "?([^";]+)"?;/g)].map((m) => m[1]);
```

  XcodeGen writes an override as `"TARGETED_DEVICE_FAMILY[sdk=iphoneos*]" = 1;`. The old regex skips that line, and the new one reads it. Prove it: in a scratch copy, add `"TARGETED_DEVICE_FAMILY[sdk=iphoneos*]": "1"` under the Pi target. The test now fails on that copy; before this fix it passed.

- [x] R1.4 Commit the spec edits in `specs/ios-app/spec.md` with the fixes. Scenario 1 and scenario 3 are reworded; their `Verified by` commands are unchanged. Run `pnpm exec prettier --write apps/ios/scripts/ipad-layout.test.mjs` (run `pnpm install` first if the worktree has no `node_modules`). Run all three scenario `Verified by` commands and `pnpm check:ios`. Commit and push.

No finding was refuted.

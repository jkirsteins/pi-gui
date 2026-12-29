## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the code, names and file paths. Use them as written. Do not edit `apps/ios/Pi/Shell/PushNotifications.swift`, `apps/ios/Pi/Views/NewThreadSheet.swift`, `apps/ios/scripts/ios.mjs`, `apps/ios/project.yml` or `PiApp.init()`.

## 1. The object scan (Decision 5)

- [x] 1.1 Write `apps/ios/scripts/scene-isolation.test.mjs` as in Decision 5. Run `node apps/ios/scripts/ios.mjs build && node --test apps/ios/scripts/scene-isolation.test.mjs` on today's code. See it fail on assertion 2 with `closure #1 in PiApp.body.getter`.

## 2. The fix (Decisions 1 to 3)

- [x] 2.1 Add `apps/ios/Pi/PiWindow.swift` and change `PiApp` as in Decisions 1 and 2.
- [x] 2.2 Run the scenario "No closure in PiApp.body carries the main-actor runtime check" with its `Verified by` command. Commit and push.

## 3. The typing UI test (Decision 6)

- [x] 3.1 Write `apps/ios/PiUITests/DemoTests+TypingStress.swift` as in Decision 6. Run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetTypingDoesNotCrash`. Commit and push.

## 4. Finish

- [x] 4.1 Run `node apps/ios/scripts/ios.mjs guardrails`, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs test` (all UI tests except the desktop ones). Fix what this change broke.
- [x] 4.2 Run the foreground regression check: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app pairs, follows a thread and reconnects"`.
- [x] 4.3 Review the diff for unused code. Check that nothing adds `@preconcurrency`, `nonisolated(unsafe)`, `assumeIsolated` or a flag that turns off isolation checks. Commit and push.

## Review fix round 1

- [x] R1.1 (accepted, blocking rule 3: the check missed a failure the review bar covers) Make the object scan follow the closure that is actually passed to `WindowGroup`, not closures picked by the name `in PiApp.body.getter`.
  - File: `apps/ios/scripts/scene-isolation.test.mjs`. Keep `root`, `objects`, the `.o` listing and its "run ios.mjs build first" assertion.
  - Replace `scan()` with `scan()` that returns `{ name, hasCheck, refs }[]`, one entry per function in all `.o` files:
    - For each `.o` file, run `xcrun objdump -d -r --no-show-raw-insn <file>` and pipe the whole output through `xcrun swift-demangle --simplified` (pass it as `input`). Demangling the whole text demangles the function headers and the relocation targets.
    - Split into functions at lines that match `/^[0-9a-f]+ <(.+)>:$/`; `name` is group 1.
    - For each line that matches `/ARM64_RELOC_\w+\s+(.+)$/`, push group 1 trimmed to the current function's `refs`. Set `hasCheck` when that target matches `/swift_task_isCurrentExecutor|swift_task_reportUnexpectedExecutor/`.
  - Add `function windowContent(functions)` that returns `{ callers, reached }`:
    - `byName = new Map(functions.map((f) => [f.name, f]))`.
    - `isLocal(n)` is true when `byName.has(n)` and `n` matches `/closure #|partial apply|thunk for/`.
    - `callers` = functions whose `name` does not start with `WindowGroup.` and whose `refs` contain a target that starts with `WindowGroup.init(`. (The inlined `WindowGroup.init(makeContent:)` itself is excluded by the first rule.)
    - `reached` = names found by a worklist that starts with every `isLocal` ref of every caller and adds every `isLocal` ref of each visited function, with a `Set` against repeats.
  - Rename the test to `the closure passed to WindowGroup carries no main-actor runtime check`. Assert in this order:
    1. `callers.length > 0`, message `no function calls a WindowGroup initializer`.
    2. `reached.some((n) => n.includes("closure #"))`, message `found no closure passed to WindowGroup`.
    3. `reached.filter((n) => byName.get(n).hasCheck)` deep-equals `[]`; the message lists the names.
    4. `functions.some((f) => f.hasCheck)`, message `no function has the runtime check; the scan cannot see it`.
  - Proof that it fails before the fix, from a prototype of this exact algorithm (`/tmp/scanproto/scan2.mjs`) on 2026-12-22: on the `origin/jk` `PiApp.swift` it reaches `closure #1 in PiApp.body.getter`, which has the check; on the reviewer's mutation (`/tmp/pi-scene-review.VJ9OGu/PiApp.swift`, content closure moved into `PiApp.makeWindow(content:)`) it reaches `closure #1 in PiApp.makeWindow(content:)`, which has the check; on this branch it reaches `closure #1 in PiApp.body.getter` with no check and passes. The current test passes on the mutation, so it fails to catch it.
  - Run `node apps/ios/scripts/ios.mjs build && node --test apps/ios/scripts/scene-isolation.test.mjs`. It must pass. Then, to see it fail, copy `/tmp/pi-scene-review.VJ9OGu/PiApp.swift` over `apps/ios/Pi/PiApp.swift`, run the same command, see assertion 3 fail naming `closure #1 in PiApp.makeWindow(content:)`, and restore the file with `git checkout apps/ios/Pi/PiApp.swift`.
  - Commit the test with the spec and design edits of this round (`openspec/changes/fix-ios-scene-body-isolation-crash/specs/ios-app/spec.md`, `design.md`, this file). Push.

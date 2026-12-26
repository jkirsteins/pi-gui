## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has every old and new text, the guard rules, the relay rollout and the file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Guard (Decisions 3 and 4)

- [x] 1.1 Write `scripts/check-ui-app-name.test.mjs` as in Decision 4, with the three tests `rejects the app name in every user-visible source kind`, `accepts names that users do not see` and `is wired into the baseline checks`. Run the three guard `Verified by` commands and see them fail.
- [x] 1.2 Write `scripts/check-ui-app-name.mjs` as in Decision 3. Run the reject and accept `Verified by` commands; both pass.
- [x] 1.3 Wire the guard into `check:architecture` and `test:guards` in the root `package.json`, and add the sentence to `docs/ci-baseline.md`. Run the wiring `Verified by` command; it passes. Run `node scripts/check-ui-app-name.mjs` and see it fail with the strings of Decision 1.

## 2. Desktop wording (Decision 1)

- [x] 2.1 Create `apps/desktop/tests/unit/extension-display.spec.ts` with a test that builds a built-in extension record (`sourceInfo: { source: "builtin", origin: "top-level", scope: "temporary" }`) and a built-in skill record (`source: "builtin"`) and expects `extensionGroupLabel` to return "Built-in tools" and `skillGroupLabel` to return "Built-in skills". Update the old wording in `renderer-error-boundary.spec.ts`, `worktree-manager.spec.ts`, `script-run-owner.spec.ts`, `workflow-runner.spec.ts`, `cut-off-questions.spec.ts` and `thread-message.spec.ts` (line 108, "From the app"). Run the desktop scenario's `Verified by` command and see it fail.
- [x] 2.2 Change every renderer, catalog, contract, Electron main and package string in Decision 1. Use `app.getName()` for the six titles in `main.ts` and the notification title in `update-checker.ts`. Remove the eyebrow element and its CSS.
- [x] 2.3 Update the old wording in the core and production specs: headings `/pi-gui tools/` and `/pi-gui skills/` become `/Built-in tools/` and `/Built-in skills/` (`extensions.spec.ts`, `skills-settings.spec.ts`, `runtime-process.spec.ts`, `packaged-lifecycle.spec.ts`), the crash text in `renderer-crash-recovery.spec.ts`, the text in `notification-settings.spec.ts`, "not supported in the app yet." in `extension-command-compatibility.spec.ts`, and "From the app" in `reask-after-restart.spec.ts`. Keep every test name. Update `/not managed by pi-gui/` to `/not managed by this app/` in `packages/pi-sdk-driver/test/custom-provider-store.test.mts`.
- [x] 2.4 Run the desktop scenario's `Verified by` command, the `Verified by` commands of the unit-test scenarios in `specs/thread-message-rows/spec.md` and `specs/epic-workflow/spec.md`, and `pnpm --filter @pi-gui/pi-sdk-driver test`. Commit and push.

## 3. Phone wording (Decision 1)

- [x] 3.1 Update the old wording in `crates/pi-remote-core/tests/screen.rs`, `versions.rs`, `new_thread.rs` and `project_header.rs`. Run the `Verified by` commands of `specs/remote-client-core/spec.md` and see them fail.
- [x] 3.2 Change the strings in `crates/pi-remote-core/src/view.rs`, `app.rs` and `header.rs`, in `apps/ios/Pi/Views/PairView.swift`, `apps/ios/Pi/Info.plist` and `apps/ios/project.yml`. Update both `pairing-error` labels in `apps/ios/PiUITests/PairingTests.swift` to `This is not a pairing code from the desktop app.`.
- [x] 3.3 Run the `Verified by` commands of `specs/remote-client-core/spec.md` and `cargo test -p pi-remote-core --test new_thread`. Commit and push.

## 4. Relay push title (Decision 1, relay row)

- [x] 4.1 Update the fixtures listed under the relay row of Decision 1 in `push.test.mjs`, `ios-app.spec.ts`, `NoticeOpenerTests.swift` and `PushRoutingTests.swift`. Run the two `Verified by` commands of `specs/relay/spec.md` and see them fail.
- [x] 4.2 Remove `PUSH_TITLE` from `apps/relay/src/push.ts` and send `alert: { body: PUSH_BODY }`. Run the two relay `Verified by` commands and `node scripts/check-ui-app-name.mjs`. All pass. Commit and push.

## 5. Rollout: deploy the hosted relay (Decision 5; do it after every scenario passes)

- [x] 5.1 Build the bundle with `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` and note the SHA-256 of `worker.js`. Upload it through the Cloudflare MCP tools with the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`. Never run `wrangler login` or `wrangler deploy`. Check afterwards that the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` are still listed, that `workers.dev` and preview URLs are off, and that the custom domain is untouched.
- [x] 5.2 Run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push`. It must print `push reached APNs` and end with `RELAY_SMOKE_OK`.
- [x] 5.3 Add a dated entry to `## Deployed run` in `apps/relay/README.md` with the SHA-256, the steps, the secret names (never values) and the smoke command and output, as in Decision 5. Run the `Verified by` command of "The hosted relay runs the current bundle". Commit and push.

## 6. Finish

- [x] 6.1 Run `rg -n "pi-gui" apps/desktop/tests apps/ios/PiUITests apps/relay/test packages/*/test crates/pi-remote-core/tests` and check that no test still asserts an old text from Decision 1. The fixtures kept in Decision 2 stay.
- [x] 6.2 Run every `Verified by` command of this change that runs without a simulator, and the baseline checks in `docs/ci-baseline.md`. Fix what this change broke.
- [x] 6.3 Review the diff for unused code. Commit and push.

## Review fix round 1

These fixes change no scenario text and no `Verified by` command. The contract stays as approved. Finding 2 replaces one sentence of design.md Decision 3: "Swift and Rust texts. Check each line whose first non-space characters are not `//`. Check every `"..."` literal on it with the regex ...". The new rule is: Swift and Rust lines whose first non-space characters are not `//` are checked as whole lines, like `Info.plist` and `project.yml`.

- [x] R1.1 (finding 1, accepted: rule 3, a check that misses a failure the review bar covers. The bar says "The guard and its test are wired into `check:architecture`, `test:guards` and `docs/ci-baseline.md`". The reviewer changed the last `&&` to `||` and the test still passed. I reproduced it: a substring check passes for `|| node scripts/check-ui-app-name.mjs`.) In `scripts/check-ui-app-name.test.mjs`, replace the body of the test `is wired into the baseline checks` (keep its name) with these steps:
  1. Read the root `package.json` as before, and keep the `docs/ci-baseline.md` assertion as it is.
  2. `const steps = pkg.scripts["check:architecture"].split(" && ");`, then `for (const step of steps) assert.match(step, /^node scripts\/[\w-]+\.mjs$/);`, then `assert.ok(steps.includes("node scripts/check-ui-app-name.mjs"));`. Every step must then be one plain `node` call chained with `&&`, so a failing guard fails `check:architecture`.
  3. `const [node, flag, ...files] = pkg.scripts["test:guards"].split(" ");`, then `assert.equal(\`${node} ${flag}\`, "node --test");`, then `for (const file of files) assert.match(file, /^[\w./-]+\.test\.mjs$/);`, then `assert.ok(files.includes("scripts/check-ui-app-name.test.mjs"));`.
  The current `package.json` passes these assertions. A spike checked them on the real scripts: they pass. They fail for `|| node scripts/check-ui-app-name.mjs`, for `; node scripts/check-ui-app-name.mjs` and for `test:guards` with ` || true` added. Proof: in a scratch copy, change the last `&&` of `check:architecture` to `||`. Then run `node plugins/lifecycle/bin/check.mjs scripts/check-ui-app-name.test.mjs "is wired into the baseline checks"`; it must exit non-zero. Restore the copy and run it again; it must pass.

- [x] R1.2 (finding 2, accepted: rule 1, a demonstrated defect. The reviewer's probe `/tmp/pi-name-review.Y1Xih8/probe.mjs` scanned Swift `Text(#"Open "pi-gui" Settings"#)`, Rust `r#"Open "pi-gui" Settings"#`, a Swift `"""` multiline literal and a Rust multiline `"..."` literal, and got 0 failures for each. The scanned sources are new code in this pull request.) The simpler design removes the literal parsing. In `scripts/check-ui-app-name.mjs`, change `scanLines(file, rel, failures, { literals })` to `scanLines(file, rel, failures, { skipLineComments })`. For each line: if `skipLineComments` is true and `line.trimStart().startsWith("//")`, skip the line. Otherwise, if `hasUserVisibleName(line)` is true, push `` `${rel}:${index + 1}: ${cut(line.trim())}` ``. Delete the `"..."` regex. Pass `{ skipLineComments: true }` for Swift and Rust files and `{ skipLineComments: false }` for `Info.plist` and `project.yml`. A spike ran the reviewer's probe against a copy with this change. It reported one failure for each of the six Swift and Rust cases (plain, raw and multiline), and 0 failures on this repository. The only Swift or Rust non-comment line with "pi-gui" is `NoticeOpener.swift:96` `"pi-gui-notice-v1"`, a name token. Test: in `scripts/check-ui-app-name.test.mjs`, add four cases to the `cases` object of `rejects the app name in every user-visible source kind` (keep the test name):
  - `"swift raw literal"`: `["apps/ios/Pi/X.swift", 'struct X {\n  let a = #"Open "pi-gui" Settings"#\n}\n', 2]`
  - `"swift multiline literal"`: `["apps/ios/Pi/X.swift", 'let a = """\nOpen pi-gui Settings\n"""\n', 2]`
  - `"rust raw literal"`: `["crates/pi-remote-core/src/x.rs", 'const LABEL: &str = r#"Open "pi-gui" Settings"#;\n', 1]`
  - `"rust multiline literal"`: `["crates/pi-remote-core/src/x.rs", 'const LABEL: &str = "Open\npi-gui Settings";\n', 2]`
  Before the script fix, the test fails on these four cases (0 failures instead of 1). After it, run all three guard `Verified by` commands and `node scripts/check-ui-app-name.mjs`. All pass. The accept test still passes: its Swift and Rust comment lines start with `//`, and `"pi-gui-notice-v1"` is a name token.

- [x] R1.3 Commit and push both fixes. Run every `Verified by` command of `specs/ui-app-name/spec.md` once more.

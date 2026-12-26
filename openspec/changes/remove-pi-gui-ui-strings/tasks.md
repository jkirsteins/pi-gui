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

- [ ] 4.1 Update the fixtures listed under the relay row of Decision 1 in `push.test.mjs`, `ios-app.spec.ts`, `NoticeOpenerTests.swift` and `PushRoutingTests.swift`. Run the two `Verified by` commands of `specs/relay/spec.md` and see them fail.
- [ ] 4.2 Remove `PUSH_TITLE` from `apps/relay/src/push.ts` and send `alert: { body: PUSH_BODY }`. Run the two relay `Verified by` commands and `node scripts/check-ui-app-name.mjs`. All pass. Commit and push.

## 5. Rollout: deploy the hosted relay (Decision 5; do it after every scenario passes)

- [ ] 5.1 Build the bundle with `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` and note the SHA-256 of `worker.js`. Upload it through the Cloudflare MCP tools with the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`. Never run `wrangler login` or `wrangler deploy`. Check afterwards that the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` are still listed, that `workers.dev` and preview URLs are off, and that the custom domain is untouched.
- [ ] 5.2 Run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push`. It must print `push reached APNs` and end with `RELAY_SMOKE_OK`.
- [ ] 5.3 Add a dated entry to `## Deployed run` in `apps/relay/README.md` with the SHA-256, the steps, the secret names (never values) and the smoke command and output, as in Decision 5. Run the `Verified by` command of "The hosted relay runs the current bundle". Commit and push.

## 6. Finish

- [ ] 6.1 Run `rg -n "pi-gui" apps/desktop/tests apps/ios/PiUITests apps/relay/test packages/*/test crates/pi-remote-core/tests` and check that no test still asserts an old text from Decision 1. The fixtures kept in Decision 2 stay.
- [ ] 6.2 Run every `Verified by` command of this change that runs without a simulator, and the baseline checks in `docs/ci-baseline.md`. Fix what this change broke.
- [ ] 6.3 Review the diff for unused code. Commit and push.

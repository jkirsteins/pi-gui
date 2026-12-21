## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the names, texts, numbers and file paths. Use them as written.
- [ ] 0.3 Run `pnpm install` once if the worktree has no `node_modules`.
- [ ] 0.4 Read the APNs key only in task 6.1, in the one tool call that sets the secret. Never write it to the repository, a doc, a committed file, a scratch file or a printed log line, and never return or print it from a tool call (design, Decision 8).

## 1. Relay (Decisions 3 to 5)

- [ ] 1.1 Add a `vars` option (an object of names to values) to `startRelay` in `apps/relay/test/wrangler-dev.mjs`; pass each as `--var NAME:VALUE`. Also return `output()`, which gives the runtime's stdout and stderr captured so far (the `output` text it already collects).
- [ ] 1.2 Create `apps/relay/test/push.test.mjs` with the three tests of `specs/relay/spec.md`, named exactly as their `Verified by` lines. Use a local HTTP mock APNs server like `startMockApns` in `spikes/remote-foundation/relay/test/relay.test.mjs`, and `connectDesktop`, `connectPhone`, `relayKey` and `phoneId` from `apps/relay/scripts/relay-client.mjs`. For the stored-token check, scan the persist folder like the marker check in `apps/relay/test/relay.test.mjs`. For the log check, read `relay.output()` after the runtime stops. See them fail.
- [ ] 1.3 Export `TEAM_ID` and `BUNDLE_ID` from `apps/relay/src/attest.ts` and build `APP_ID` from them.
- [ ] 1.4 Create `apps/relay/src/push.ts` with `apnsSettings`, the JWT cache and `sendPush` (Decisions 3 and 5). Add `PUSH_BURST` and `PUSH_REFILL_MS` to `apps/relay/src/limits.ts`.
- [ ] 1.5 Add the `push` branch and the room's `pushBucket` to `Room` in `apps/relay/src/worker.ts` (Decisions 3 and 4). Add the settings to `RelayVars`.
- [ ] 1.6 Run the three `Verified by` commands of `specs/relay/spec.md`, then `pnpm --filter @pi-gui/relay test` and `pnpm --filter @pi-gui/relay typecheck`.
- [ ] 1.7 Update `apps/relay/README.md`: the `push` and `push-result` messages in `## Protocol`, the two new rows in `## Limits`, a short `## Push` section (the fixed text, the secrets `APNS_KEY`, `APNS_KEY_ID` and `APNS_ENVIRONMENT`, `APNS_ORIGIN` for tests only, the per-room bucket in memory, nothing stored), and in `## Self-hosting` how to set the three secrets with `wrangler secret put`. Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/readme.test.mjs "the readme documents the protocol, the limits, App Attest, self-hosting and the live run"`.
- [ ] 1.8 Add the `--push` flag to `apps/relay/scripts/smoke.mjs` (design, Decision 8, Smoke run).

## 2. Desktop bridge (Decision 2)

- [ ] 2.1 In `crates/pi-remote-node/tests/bridge.rs`, write `a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it` from `specs/desktop-remote-bridge/spec.md`. See it fail.
- [ ] 2.2 Add `push_token` to `PhoneRecord` and `BridgeInput::Push { thread }` in `crates/pi-remote-node/src/io.rs`. Implement Decision 2 in `crates/pi-remote-node/src/bridge.rs`. Regenerate the bridge's TypeScript types the way its `generated.rs` test expects.
- [ ] 2.3 Run the scenario's `Verified by` command and `cargo test -p pi-remote-node`.

## 3. Phone core (Decision 6)

- [ ] 3.1 Create `crates/pi-remote-core/tests/push.rs` with the two tests of `specs/remote-client-core/spec.md`, using the helpers in `crates/pi-remote-core/tests/common/mod.rs` (`Shell`, `FakeDesktop`, `paired_online`, `snapshot`, `thread`). See them fail.
- [ ] 3.2 Add `PushToken` and `NotificationOpened` to `Event` in `crates/pi-remote-core/src/effects.rs`, the two `Model` fields and their handling in `crates/pi-remote-core/src/app.rs` and `connection.rs`. Regenerate the Swift and TypeScript types the way the core's `typegen.rs` test expects.
- [ ] 3.3 Run both `Verified by` commands and `cargo test -p pi-remote-core`.

## 4. Desktop notifier (Decision 1)

- [ ] 4.1 Write `apps/desktop/tests/unit/thread-notifier.spec.ts` with the test "the phone push follows the desktop notification decision" from `specs/desktop-notifications/spec.md`, with a fake store whose `subscribeToSessionEvents` the test drives. For the workflow card, build a state whose `workflows` make L a subtask lead of workflow thread F (see `workflowLeadOf` in `apps/desktop/contracts/workflow-cards.ts`). See it fail.
- [ ] 4.2 Create `apps/desktop/electron/platform/thread-notifier.ts` and move the decision out of `apps/desktop/electron/platform/notification-manager.ts` as in Decision 1. Add `showThreadNotification` to the manager. Reword the moved "workflow lead's card" comment so no role word remains.
- [ ] 4.3 Add `pushToPhone(thread)` to `RemoteBridgeOwner` and export `phonePushSink` in `apps/desktop/electron/remote/remote-bridge-owner.ts`, as in Decision 1. Write the test "a pick reaches the running bridge process as a push input" in `apps/desktop/tests/unit/thread-notifier.spec.ts`, with a fake `BridgeProcess` like `rig()` in `apps/desktop/tests/unit/remote-bridge-owner.spec.ts` that records `postMessage`, first, and see it fail. Build and start the `ThreadNotifier` in `apps/desktop/electron/main.ts` next to the `NotificationManager`, with the options of Decision 1, and stop it where `stopNotifications` is called.
- [ ] 4.4 Run both `Verified by` commands of the thread notifier, the grep scenario of `specs/desktop-notifications/spec.md`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/remote-bridge-owner.spec.ts apps/desktop/tests/unit/notification-preferences.spec.ts` and the desktop typecheck.

## 5. iOS app (Decision 7)

- [ ] 5.1 Add `aps-environment` to `apps/ios/Pi/Pi.entitlements` (`development`) and `apps/ios/Pi/PiRelease.entitlements` (`production`). Update `signing()` in `apps/ios/scripts/ios.mjs` to expect both keys, and its success line. Run `node apps/ios/scripts/ios.mjs signing`.
- [ ] 5.2 Write `apps/ios/PiUITests/PushRoutingTests.swift` with the two tests of `specs/ios-app/spec.md` (`testTokenAndTapBecomeCoreEventsInOrderAfterAttach` and `testPermissionIsAskedOnceWhenPairedAndRegistrationFollowsOnlyAYes`). In `apps/ios/project.yml`, add `- path: Pi/Shell/PushRouting.swift` to the `PiUITests` sources next to `AttachmentReader.swift`, and `- package: PiRemoteTypes` to its dependencies. Create `apps/ios/Pi/Shell/PushRouting.swift` as in Decision 7. Run each test with `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/<test>`. Never run the whole suite.
- [ ] 5.2a Create `apps/ios/Pi/Shell/PushNotifications.swift` with `SystemPushCenter` and `AppDelegate`, add the adaptor and the `attach` call to `apps/ios/Pi/PiApp.swift`, and add the `PushRegistrar` and its `viewChanged` call to `apps/ios/Pi/Views/RootView.swift`, as in Decision 7.
- [ ] 5.3 Run `node apps/ios/scripts/ios.mjs build` and `node apps/ios/scripts/ios.mjs guardrails`. Do not run the UI test suite.
- [ ] 5.4 Update `apps/ios/README.md` `## Signing` and the TestFlight table: the `aps-environment` entitlement, and that the App ID has Push and Xcode Cloud manages the profile.

## 6. Rollout: deploy the hosted relay (Decision 8; not acceptance criteria, do it after every scenario passes)

- [ ] 6.1 Set the secret `APNS_KEY` on `pi-relay` in one codemode script: read the key with `tools.bash` running `security find-generic-password -s apns-authkey -a A73TG8U67Y -w | base64 -d`, keep it in a variable, and pass it to `tools.mcp__cloudflare__execute` with code that calls `PUT /accounts/{account_id}/workers/scripts/pi-relay/secrets` with `{ "name": "APNS_KEY", "text": <key>, "type": "secret_text" }`. Return only the API's `success` and the secret name, never the key. Do not pipe the key into a file, `echo` it or log it. Then check through the Cloudflare MCP secrets list that `APNS_KEY` exists (the API never returns its value).
- [ ] 6.2 Set the secrets `APNS_KEY_ID` = `A73TG8U67Y` and `APNS_ENVIRONMENT` = `production` on `pi-relay` through the Cloudflare MCP tools.
- [ ] 6.3 Build the bundle with `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` and note the SHA-256 of `worker.js`. Upload it through the Cloudflare MCP tools with the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`. Never run `wrangler login` or `wrangler deploy`. Check afterwards that the three secrets are still listed, that `workers.dev` and preview URLs are off, and that the custom domain is untouched.
- [ ] 6.4 Run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push`. It must print `push reached APNs` and end with `RELAY_SMOKE_OK`.
- [ ] 6.5 Add a dated entry to `## Deployed run` in `apps/relay/README.md` with the SHA-256, the steps, the secret names (never values) and the smoke command and output. Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"`.

## 7. Close

- [ ] 7.1 Review the diff for unneeded code, then run every `Verified by` command of this change once more.
- [ ] 7.2 Update backlog task TASK-360.12: replace criterion #2 with the reworded criterion in design.md Decision 1, and check off the criteria the change meets.

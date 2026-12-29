## 0. Start

- [x] 0.1 Read `design.md` first and use its names. Run `git fetch origin jk && git merge origin/jk`; never rebase. Run `pnpm install` once. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Shared core and both clients (Decisions 1 to 3)

- [x] 1.1 Add `RequestKind::Stop` to the fake host. Add to the `Surface` trait what the case needs: open a running thread, set its status, press Stop, whether it is stopping, whether Stop is offered for the open thread, and let time pass. Write `a_stop_shows_until_its_run_ends` in `testing/suite.rs`, with its line in the macro and in `scripts/check-client-core-suite.mjs`. See it fail on both surfaces.
- [x] 1.2 Implement Decision 1, and the Rust parts of Decisions 2 and 3. Run the scenario of `shared-client-core`.
- [x] 1.3 In `crates/pi-remote-core/tests/mirror.rs`, write `a_stop_waiting_at_a_connection_loss_gives_way_to_the_real_state`. Change the two tests that `design.md` names. Run `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.

## 2. Window (Decision 2)

- [x] 2.1 In `composer-responsive-actions.spec.ts`, write `a stopping thread says so at once and a failed stop says Working again`. Measure the 100 ms in the page: a capturing click listener and a `MutationObserver`, both with `performance.now()`. In `extension-draft-actions.spec.ts`, extend the named test with the held stop. See both fail.
- [x] 2.2 Implement the TypeScript part of Decision 2. Run both scenarios, all of `composer-responsive-actions.spec.ts`, `thread-stop.spec.ts`, `run-end.spec.ts` and `stop-running-prompt.spec.ts`, and `node scripts/check-client-core-owner.mjs`.

## 3. Main (Decision 4)

- [x] 3.1 In `remote-api.spec.ts`, write `a phone stop is answered when it is done, and a failed one says why`. Hold and fail `cancelCurrentRun` by patching `RuntimeClient.prototype.request`, as `stop-running-prompt.spec.ts` does. See it fail.
- [x] 3.2 Implement Decision 4. Update `phone-commands.spec.ts` as `design.md` says. Run the scenario, all of `phone-commands.spec.ts` and `remote-api.spec.ts`.

## 4. Phone screen (Decision 5)

- [x] 4.1 Write `testStopShowsStoppingAtOnce` in a new `apps/ios/PiUITests/DesktopE2ETests+Stop.swift` and `the simulator app shows Stopping while the desktop holds the stop` in `ios-app.spec.ts`. Follow the archive pair: `DesktopE2ETests+Archive.swift` and "takes an archived row out of the list before the desktop answers". Start the run with a scripted reply that hangs. Hold the phone's commands only after Alpha is open. See it fail.
- [x] 4.2 Implement Decision 5. Run `node apps/ios/scripts/ios.mjs build`, then the scenario, then `node apps/ios/scripts/ios.mjs lint`. Look at a screenshot of the stopping composer at the default and at the largest text size.

## 5. Finish

- [x] 5.1 Run every `Verified by` command of this change and `pnpm check`. Review the diff for unused code. Commit and push.

## 6. Review fix round 1 (`design.md`, section "Review fix round 1")

The implementer does these in order, one commit each, and writes the test first.

- [x] 6.1 Finding 1: the test, then the fix. Run `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.
- [x] 6.2 Finding 3: the stricter case. Run the scenario of `shared-client-core`.
- [ ] 6.3 Finding 4: the two steps. Run `node apps/ios/scripts/ios.mjs build`, the scenario of `ios-app`, the large image test, and `node apps/ios/scripts/ios.mjs lint`.
- [ ] 6.4 Run `pnpm check`. Push.

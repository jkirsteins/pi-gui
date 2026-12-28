For each scenario: write its test first, see it fail, then implement. Run the scenario's `Verified by` command.

## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk` (never rebase) and `pnpm install` once. Read `design.md`. Open a draft pull request with `--base jk` at the first push. Commit and push after every passing scenario.

## 1. Order of picks and messages (Decision 4)

- [x] 1.1 Scenario "Picks apply in order and a message waits for the picks before it" in the new file `packages/pi-sdk-driver/test/thread-pick-order.test.mts`. Take the scripted session setup from `message-ids.test.mts`.
- [ ] 1.2 Use `immediate` for `setSessionModel` and `setSessionThinkingLevel` in `register-desktop-ipc.ts`. Run `apps/desktop/tests/core/slow-work-outside-queue.spec.ts` in the core lane.

## 2. Shared core (Decision 1)

- [x] 2.1 Add `pending_values.rs`. Add a pick request kind to the fake host, pick methods to the suite's `Surface` trait, and the scenario "A picked value shows until its answer, and the newest pick wins" to `src/testing/suite.rs`. Run it on both surfaces: this needs the phone field of 3.1 and the `DesktopClient` methods of 4.1. Run `node scripts/check-client-core-suite.mjs`.

## 3. Phone (Decision 3)

- [x] 3.1 Scenario "A pick shows at once, and a refused pick shows the old value and the reason" in `crates/pi-remote-core/tests/thread_model.rs`. It replaces `a_pick_sends_its_command_and_waits_for_the_desktops_answer`.
- [x] 3.2 Scenario "The chip keeps the pick when the answer comes before the state change" in the same file.
- [x] 3.3 Run `cargo test -p pi-remote-core`.

## 4. Window: model and thinking (Decision 2)

- [ ] 4.1 Add the `ClientCore` value methods, `pending-values.ts` with `useShownValue`, and `value` and `readBack` in the action runner.
- [ ] 4.2 Scenario "A held model change shows at once and can be replaced, and a failed thinking change goes back" in `remaining-responsive-actions.spec.ts`. It replaces the test "a held model change runs once across the picker and /model, ...". Measure the 150 ms inside the page, from the click event to the first frame with the new text.

## 5. Window: settings (Decision 2)

- [ ] 5.1 Rewrite the test "a skill switch shows progress on its own row and a failure shows under that row" in `responsive-settings-actions.spec.ts` to its new scenario text. Change the switch in the skill's detail view too.
- [ ] 5.2 Rewrite the test "a model scope change shows progress, runs once and keeps the saved value on failure" to its new scenario text.
- [ ] 5.3 Scenario "Every other setting shows its new value at once and goes back on failure".
- [ ] 5.4 Scenario "An MCP switch does not flip back before its list is read again".
- [ ] 5.5 Scenario "Two quick changes to the enabled models keep both".

## 6. Finish

- [ ] 6.1 Run `node scripts/check-client-core-owner.mjs`. Where a count fell, lower it with `--write`. No count may rise.
- [ ] 6.2 Run the unit specs `settings-actions-use-helper`, `remaining-action-calls` and `action-tracker`, and the core specs `mcp-settings`, `bundled-mcp-servers`, `extensions`, `skills-settings`, `enabled-model-globs`, `model-scope-toggle`, `composer-controls` and `phone-pairing`.
- [ ] 6.3 Run `pnpm check`.

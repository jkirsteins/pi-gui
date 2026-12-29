For each scenario: write its test first, see it fail, then implement. Run the scenario's `Verified by` command.

## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk` (never rebase) and `pnpm install` once. Read `design.md`. Open a draft pull request with `--base jk` at the first push. Commit and push after every passing scenario.

## 1. Order of picks and messages (Decision 4)

- [x] 1.1 Scenario "Picks apply in order and a message waits for the picks before it" in the new file `packages/pi-sdk-driver/test/thread-pick-order.test.mts`. Take the scripted session setup from `message-ids.test.mts`.
- [x] 1.2 Use `immediate` for `setSessionModel` and `setSessionThinkingLevel` in `register-desktop-ipc.ts`. Run `apps/desktop/tests/core/slow-work-outside-queue.spec.ts` in the core lane.

## 2. Shared core (Decision 1)

- [x] 2.1 Add `pending_values.rs`. Add a pick request kind to the fake host, pick methods to the suite's `Surface` trait, and the scenario "A picked value shows until its answer, and the newest pick wins" to `src/testing/suite.rs`. Run it on both surfaces: this needs the phone field of 3.1 and the `DesktopClient` methods of 4.1. Run `node scripts/check-client-core-suite.mjs`.

## 3. Phone (Decision 3)

- [x] 3.1 Scenario "A pick shows at once, and a refused pick shows the old value and the reason" in `crates/pi-remote-core/tests/thread_model.rs`. It replaces `a_pick_sends_its_command_and_waits_for_the_desktops_answer`.
- [x] 3.2 Scenario "The chip keeps the pick when the answer comes before the state change" in the same file.
- [x] 3.3 Run `cargo test -p pi-remote-core`.

## 4. Window: model and thinking (Decision 2)

- [x] 4.1 Add the `ClientCore` value methods, `pending-values.ts` with `useShownValue`, and `value` and `readBack` in the action runner.
- [x] 4.2 Scenario "A held model change shows at once and can be replaced, and a failed thinking change goes back" in `remaining-responsive-actions.spec.ts`. It replaces the test "a held model change runs once across the picker and /model, ...". Measure the 150 ms inside the page, from the click event to the first frame with the new text.

## 5. Window: settings (Decision 2)

- [x] 5.1 Rewrite the test "a skill switch shows progress on its own row and a failure shows under that row" in `responsive-settings-actions.spec.ts` to its new scenario text. Change the switch in the skill's detail view too.
- [x] 5.2 Rewrite the test "a model scope change shows progress, runs once and keeps the saved value on failure" to its new scenario text.
- [x] 5.3 Scenario "Every other setting shows its new value at once and goes back on failure".
- [x] 5.4 Scenario "An MCP switch does not flip back before its list is read again".
- [x] 5.5 Scenario "Two quick changes to the enabled models keep both".

## 6. Finish

- [x] 6.1 Run `node scripts/check-client-core-owner.mjs`. Where a count fell, lower it with `--write`. No count may rise.
- [x] 6.2 Run the unit specs `settings-actions-use-helper`, `remaining-action-calls` and `action-tracker`, and the core specs `mcp-settings`, `bundled-mcp-servers`, `extensions`, `skills-settings`, `enabled-model-globs`, `model-scope-toggle`, `composer-controls` and `phone-pairing`.
- [x] 6.3 Run `pnpm check`.

## Review fix round 1

- [x] R1.1 (finding 1, rule 1) A pick made right after a message must not change the model the message uses.
  - **Test first.** In `packages/pi-sdk-driver/test/thread-pick-order.test.mts`, change the second part of the test "picks apply in order and a message waits for the picks before it". Replace `await driver.sendUserMessage(ref, { text: "one" });` with `const sent = driver.sendUserMessage(ref, { text: "one" });` and `const later = pick("fast");`, and await `Promise.all([picked, sent, later])` before the existing wait for the run. Then assert `asked` equals `["slow"]` and `session.model?.id` equals `"fast"`. In the third part, change the expected `asked` to `["slow", "fast"]`. Before the fix the first message goes to "fast", so the test fails (the reviewer's repro in `review.4ZFSa5/driver-repro` shows this).
  - **Fix.** In `packages/pi-sdk-driver/src/session-supervisor.ts`:
    - Add the field `private readonly sendsInFlight = new Map<string, Set<Promise<void>>>();` next to `pickChains`, with the comment "Sends of each session that have not settled; a pick waits for them."
    - Rename the current `async sendUserMessage` to `private async sendAfterPicks(sessionRef: SessionRef, input: SessionMessageInput, options: SendMessageOptions | undefined, picks: Promise<void> | undefined): Promise<void>`. Delete its first line, which reads `pickChains`, and use the `picks` parameter. Change nothing else in its body.
    - Add a new, non-async `sendUserMessage(sessionRef, input, options): Promise<void>`. It computes `key = sessionKey(sessionRef)` and calls `const sent = this.sendAfterPicks(sessionRef, input, options, this.pickChains.get(key))`. It then makes `const ended = sent.then(() => undefined, () => undefined)` and adds `ended` to the set of `key` in `sendsInFlight`, creating the set when missing. When `ended` resolves, it removes `ended` from the set, and deletes the map entry when the set is empty and is still the map's set for `key`. It returns `sent`. Keep the doc comment of the old method.
    - In `inPickOrder`, replace `(this.pickChains.get(key) ?? Promise.resolve()).then(pick)` with `Promise.all([this.pickChains.get(key), ...(this.sendsInFlight.get(key) ?? [])]).then(pick)`. Update its doc comment: "Runs a session's picks one after another, in call order, each after the sends made before it. A failed one does not stop the next."
  - I ran this patch on the built driver in `round1-spike`. The reviewer's repro, `thread-pick-order`, `message-ids` and the `session-supervisor*` driver tests pass (21 of 21).
  - Commit with the spec edit to `specs/composer-send/spec.md` and the `design.md` edits of this round.
- [x] R1.2 (finding 2, rule 1) A state from an older pick must not end the newest accepted pick.
  - **Test first.** In `crates/pi-remote-core/tests/thread_model.rs`, append these steps to the end of `an_accepted_pick_never_flips_back_before_the_state_change`: `shell.send(pick_thinking("medium"))`, `shell.send(pick_thinking("high"))`, `deliver` `result("c3", None)` and `result("c4", None)`, then `publish` seq 5 with `summary("New title", "claude-x", "medium")` and assert `shown` is `values("claude-x", "high")`. Then `publish` seq 6 with "high" and assert "high", and seq 7 with "low" and assert "low". Before the fix the "medium" state ends the hold, so the first new assertion fails (the reviewer's repro `accepted_newest_pick_survives_older_batched_state` exits 101).
  - **Fix.** In `crates/pi-remote-core/src/app.rs`, delete `picked_summaries` and `confirm_changed_picks`. Add `fn confirm_shown_picks(&mut self)`. It collects `self.picks.keys().cloned()` into a `Vec`, and for each key calls `self.picks.confirm(&key)` when `self.summary_value(&key).as_ref() == self.picks.shown(&key)`. Doc comment: "Stops holding each accepted pick that the desktop's state now has." In the `Message::StateSnapshot` arm and in `on_change`, delete the `let picked = self.picked_summaries();` line, and call `self.confirm_shown_picks()` where `confirm_changed_picks(picked)` was. The 2 second timer in `on_pick_result` stays as it is.
  - I ran this patch in a clone. The new steps and all `pi-remote-core` tests pass.
  - Commit with the spec edit to `specs/remote-client-core/spec.md`.
- [x] R1.3 (finding 3, rule 2) An MCP value must be read back by whichever MCP section is mounted when its change ends.
  - **Test first.** Add the test "an mcp switch that fails after leaving and coming back shows the saved value" to `apps/desktop/tests/core/responsive-settings-actions.spec.ts`. Set it up like "an mcp switch does not flip back before its list is read again" (`seededHarness`, row "existing"). Steps:
    1. Hold `desktopIpc.setMcpServerEnabled` with `failWith` "forced mcp failure", and click the switch. Wait for one call, and expect the switch to be unchecked.
    2. Open the "General" section, then "MCP servers" again. Wait until the row is visible and the switch is unchecked.
    3. Release the handler.
    4. Expect the switch to be checked within 5 seconds, and `alertUnder(row)` to contain "forced mcp failure".
    Before the fix the remounted section never reads the list again, so the switch stays unchecked and step 4 fails.
  - **Fix.**
    - `crates/pi-client-wasm/src/client.rs`: add `read_backs: u32` to `DesktopClient`, starting at 0. In `value_settle`, in the `read_back` branch, also do `self.read_backs = self.read_backs.wrapping_add(1)`. Add `pub fn value_read_backs(&self) -> u32` with the doc comment "How many changes so far asked for their values to be read again."
    - `crates/pi-client-wasm/src/lib.rs`: add `#[wasm_bindgen(js_name = valueReadBacks)] pub fn value_read_backs(&self) -> u32`.
    - `apps/desktop/contracts/client-core.ts`: add `valueReadBacks(): number` to `windowCore`.
    - `apps/desktop/src/app/actions/pending-values.ts`: add `export function useReadBacks(): number { return useSyncExternalStore(subscribe, () => windowCore.valueReadBacks()); }` with the doc comment "Changes each time a change asks for its values to be read again." `settleValue` already notifies the listeners.
    - `apps/desktop/src/features/settings/settings-mcp-section.tsx`: call `const readBacks = useReadBacks();` before the list effect, and add `readBacks` to that effect's dependencies (`[workspaceId, reloadKey, readBacks]`). The effect's cleanup already drops a read that started before the change ended. Leave `apply` as it is.
  - Add no decision. Run `node scripts/check-client-core-owner.mjs`, and the tests "an mcp switch does not flip back before its list is read again" and "every other setting shows its new value at once and goes back on failure".
  - Commit with the `design.md` edit to Decision 2.
- [x] R1.4 Run every scenario's `Verified by` command of `composer-send`, `remote-client-core` and the MCP tests above, then `pnpm check`. Push.


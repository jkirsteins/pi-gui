## 1. The record and the plugin's rule

- [x] 1.1 Update `plugins/lifecycle/test/lifecycle-lead-model.test.ts` first: the fake pi's event bus answers `pi-gui:decision-policy` with `picks` that a test can change between messages. Replace the picked flags with it, and check that the plugin registers neither flag. See the changed tests fail.
- [x] 1.2 Add `picks` to `DecisionPolicy` and `decisionPolicyOf`, and to `Policy` and `askPolicy` in `plugins/lifecycle/src/decisions.ts` (design decision 2).
- [x] 1.3 Use the picks in `applyLeadModel` and the `propose_epic_plan` branch. Remove the two flag registrations.
- [x] 1.4 Make `resolveExtensionFlags` always accept the two flags. Add `picksOf` and `withoutPicks`, and use `withoutPicks` at the three places that give flags to pi (design decision 1).

## 2. Picks and Default in a running thread

- [x] 2.1 Write the "each way to pick" test and the "thread from before this change" test in `apps/desktop/tests/unit/thread-picks.spec.ts`. The second one reads a fixed `ui-state.json` text, not one the new code wrote. Then add `recordPick` and `changeSessionThinking`, and record each pick after the driver accepts it (design decision 3).
- [x] 2.2 Write `apps/desktop/tests/unit/thread-default.spec.ts`. Then add `electron/orchestration/thread-default.ts` (design decision 4). The test also covers the fallback model and the refused default, with a fake driver, for task 2.3.
- [x] 2.3 Add the IPC call `setSessionDefault` in the contract, the preload, the registration and the conversation owner.

## 3. The pickers

- [x] 3.1 Write `apps/desktop/tests/core/picker-default.spec.ts` and see it fail. The command palette pick starts from Default, so the test fails when the palette pick is not recorded.
- [x] 3.2 Add the Default line and button text to `ModelSelector`, and wire them in the composer, the read-only box and New thread (design decision 5).
- [x] 3.3 Carry "is Default" in the held values of `use-app-actions.ts`, `use-slash-menu.tsx` and `pending-values.ts`.
- [x] 3.4 Write the restart test in `apps/desktop/tests/core/epic-workflow.spec.ts`. The scripted model needs `reasoning: true`, else pi turns each effort into `off`.

## 4. Existing tests that read a default value on a button

- [x] 4.1 Change these tests in `apps/desktop/tests/core/` to expect `Default` before a pick, and run each file: `model-picker-billing`, `remaining-responsive-actions`, `sidebar-model-mark`, `model-change-keeps-draft`, `model-scope-toggle`, `workbench-tabs`. Where a test checks which default model is used, read it from the Default line of a running thread or from the app state, so the check is not lost.
- [x] 4.2 Run these files, which use the picker but should not change: `new-thread-composer`, `new-thread-notice-slot`, `claude-bridge-models`, `enabled-model-globs`, `task-pills`, `new-thread-process`, and the unit tests `picker-flags` and `phone-start`.

## 5. Finish

- [x] 5.1 Run `pnpm --dir apps/desktop run typecheck` and the check of every scenario in this change.
- [x] 5.2 Take a screenshot of the open model list and the open effort list, on New thread and in a running thread, for the pull request.

## Review fix round 1

No scenario or requirement changes. Write each test first and see it fail.

- [x] R1.1 (blocker 1) Default reads the effective settings. In `threadDefaultOf` (`electron/application/app-store.ts`), pass `runtime: getEffectiveModelRuntime(this.state, workspace)` in place of `this.runtimeByWorkspace.get(...)`. `this.state.runtimeByWorkspace` already has the repo's settings and model scopes, and the pickers and the phone read the same function.
  - Test: in `tests/core/model-scope-toggle.spec.ts`, after the worktree thread picks GPT-4.1 and while repo A's default is GPT-4o, choose Default in the model picker and call `expectDefaultLine` with `OpenAI - GPT-4o - API key`. Then pick GPT-4.1 again, so the rest of the test stays as it is. Do it at this point: later the repo default is GPT-5, the same as the global one, and the test would pass without the fix.
- [x] R1.2 (blocker 3) A thread's model, effort and Default changes run one after another. In `app-store-composer.ts`, keep one promise chain per thread. Run the body of `changeSessionModel`, `changeSessionThinking` and `setSessionDefault` in it, from reading the default or the picks to `recordPick`. A failed change does not stop the next one. With no change pending, call the driver at once, as today.
  - The three `driver.sendUserMessage` calls that send a message (not the extension command) wait for the thread's chain first, when there is one. Without this, a message sent after two quick picks would no longer wait for the second pick, because the driver does not know it yet.
  - Do not wait for the chain inside the chain: `setSessionDefault` calls `applyModel` directly, not `changeSessionModel`.
  - Test in `tests/unit/thread-default.spec.ts`: a fake driver holds the refusal of `openai-codex/gpt-6.2-sol`. Choose Default, pick `anthropic/claude-haiku-4-5`, send a message, then let the refusal go. The driver gets the refused model, the fallback, the picked model and the message, in this order, and the model pick is recorded. The fake driver must call through in call order, like the real one.
- [x] R1.3 (blocker 2) A model change keeps a picked effort. Give `ComposerStore` a `picksOf(sessionRef)` that reads the same record as `recordPick`. In `applyModel`, when the thread has a picked effort, call `driver.setSessionThinkingLevel` with it right after `driver.setSessionModel`, before waiting for either, and wait for both. Then a message sent meanwhile waits for both. This covers Default and a user's model pick, because both lose the effort today. Do it after R1.2: only the chain makes sure that the record is current.
  - Test in `tests/unit/thread-picks.spec.ts`: a fake driver whose `setSessionModel` sets the effort to `medium`, as the real one does after a model without thinking levels. With the picked effort `low`, choose Default for the model, and then pick a model. After each step the driver's effort is `low` and the recorded effort is `low`. With no picked effort, the effort stays `medium`.
- [x] R1.4 (blocker 4) New thread always shows the effort picker. In `crates/pi-client-core/src/picker.rs`, `view` returns `thinking` also when there is no level and `show_default_value` is false (New thread). Its button reads `Default` and it has no value. A running thread without a level still shows no effort picker. Correct the two doc comments that say "absent".
  - Test in the same file: with `thinking_level: None` and `thinking_is_default: true`, New thread gives an effort picker with the badge `Default` and no value, and a running thread gives none. Run `cargo test -p pi-client-core picker`.
- [x] R1.5 (found with blocker 4) Default gives an effort also when no default effort is set. Today a thread that picked `low` and goes back to Default stays on `low`. New thread starts on pi's own default `medium` in that case. In `threadDefault`, use `medium` when the settings have none, and make `ThreadDefault.thinkingLevel` required, which removes a branch in `setSessionDefault`. A missing default model still keeps the thread's model.
  - Test in `thread-default.spec.ts`: a helper with a runtime without `defaultThinkingLevel` gets `medium`.
- [x] R1.6 (note 1, fix) In `model-scope-toggle.spec.ts`, prove the model New thread really uses. After the New thread check, start a Local thread from that screen with the prompt `!true`, a shell command that sends no model request, and call `expectDefaultLine` with `OpenAI - GPT-4o - API key`. Read `selectedSessionId` before the start, so the test can go back to the worktree thread. Then remove the read of the repo runtime default, which this replaces.
- [x] R1.7 (note 2, fix) A click on the Default line in a running thread always applies the default, also when the picker is already on Default. In `model-selector.tsx`, let the two Default lines call `onPick` when they are active. The other lines stay as they are. On New thread the click changes nothing.
  - Test: at the end of `picker-default.spec.ts`, with both pickers on Default, change the default effort setting to `low` through the app's IPC call. The Default line still shows `medium`. Choose Default in the effort picker, and the line shows `low`.
- [x] R1.8 Run the typecheck, `picker-default`, `model-scope-toggle`, `new-thread-composer`, `new-thread-notice-slot`, `model-change-keeps-draft`, `model-picker-billing`, `epic-workflow`, the unit tests `thread-picks` and `thread-default`, `pnpm --filter @pi-gui/pi-sdk-driver test`, and `cargo test -p pi-client-core`. Look for tests that count on no effort picker on New thread.

## Review fix round 2

No scenario or requirement changes. One change becomes one driver call, and the queue in main goes away. Write each test first and see it fail.

- [x] R2.1 (findings 3 and 5) Driver, in `packages/pi-sdk-driver/src/session-supervisor.ts`:
  - `setSessionModel(ref, selection, options?: { fallbacks?: readonly SessionModelSelection[]; thinkingLevel?: string }): Promise<SessionConfig>`. In `applyModelPick`, move the checks (`requireSessionModel`, the billing type, the credential check) into one function. Try `[selection, ...fallbacks]` with it, and throw the last refusal when all are refused. Only the checks count as a refusal: an error after the model is set is thrown and no fallback is tried. Then set the model once, with `options.thinkingLevel ?? previousThinkingLevel`. Return `record.config`.
  - `setSessionThinkingLevel(ref, level: string | undefined): Promise<string>`. Without a level use `settingsManager.getModelThinkingLevel(provider, id) ?? getDefaultThinkingLevel() ?? DEFAULT_SESSION_THINKING_LEVEL`, as pi's `sdk.js` does for a new thread. Return `session.thinkingLevel` after the change.
  - `inPickOrder` becomes generic in its result. Its order rules stay.
  - Change the same two signatures in `packages/session-driver/src/types.ts`, `pi-sdk-driver.ts` and `apps/desktop/electron/runtime/runtime-driver.ts`. The runtime host, client and protocol pass parameters and results through and need no change.
  - Tests in `packages/pi-sdk-driver/test/thread-pick-order.test.mts`, with a held refusal of the `broken` model:
    - Call `broken` with the fallback `slow`, then pick `fast`, then send a message. The message runs on `fast` and the thread stays on `fast`. The first call returns `slow`.
    - Every model refused, with a `thinkingLevel`: the call fails, and the model and the effort stay as they were.
    - From a model without thinking levels to one with them, with `thinkingLevel: "low"`: the effort is `low`.
    - A level the model does not support returns the lower level that was set.
    - No level, with `modelThinkingLevels` set to `high` for the model and no `defaultThinkingLevel`: returns `high`. Without the setting for the model: returns `medium`.
    - Add a scripted model with `reasoning: true` for the effort cases.
- [x] R2.2 (findings 1 and 3) Main, in `apps/desktop/electron/conversation/app-store-composer.ts`. Delete `pendingChanges`, `inChangeOrder`, `pendingChange`, `applyFirstModel`, the `Promise.all` in `applyModel`, its billing calculation, and every wait for `pendingChange` before `driver.sendUserMessage`.
  - `applyModel` makes one `setSessionModel` call with the fallbacks and `picksOf(sessionRef).effort`, stores the returned config in `sessionConfigBySession`, and returns the name of the model in it.
  - A user's model pick and the Default for the model still write their record right after the call returns. The driver ends the calls in order, so the records are written in order.
  - One function changes the effort, for a pick and for Default. It writes the record before the call. When the call fails and the record still has that value, it puts the earlier value back.
  - Tests in `tests/unit/thread-picks.spec.ts`: hold the effort call `low`, pick a model, and check that the model call has `thinkingLevel: "low"`. The same with an effort put on Default while `low` was picked: the model call has no `thinkingLevel`. A refused effort leaves the earlier pick.
- [x] R2.3 (finding 4) Default for the effort stores and shows the level the driver returns, in the config and in the line `Thinking set to Default (<effort>)`. The value and line after a user's own effort pick stay as they are on `jk`.
  - Test in `tests/unit/thread-default.spec.ts`: a default of `xhigh`, and a fake driver that returns `high`. The config and the line say `high`.
- [x] R2.4 (finding 5) `ThreadDefault.thinkingLevel` is optional again. `threadDefault` gives the settings' effort or none, without `medium`, and main passes it on as it is.
  - Test: change "with no default effort set, Default gives a helper medium" to expect no level. The driver test in R2.1 proves the value.
- [x] R2.5 Round 1 tests:
  - Keep `model-scope-toggle` (R1.1, R1.6), `picker-default` (R1.7) and the Rust test (R1.4) as they are.
  - Keep "a model change keeps a picked effort" with a fake driver that uses the new `thinkingLevel` option.
  - Keep "each kind of thread has its own default". Its fake driver tries the fallbacks and returns the config.
  - Delete "a later model pick and a message wait for Default to finish" and the parts of its fake that only it uses. The first driver test in R2.1 replaces it, on the real driver.
- [x] R2.6 Run the typecheck, `pnpm --filter @pi-gui/pi-sdk-driver test`, the unit tests `thread-picks`, `thread-default` and `phone-thread-model`, and the Electron tests `picker-default`, `model-scope-toggle`, `composer-controls`, `model-picker-billing`, `slow-work-outside-queue` and `epic-workflow`.

Not fixed here, because `jk` behaves the same once the queue in main is gone (lines are from `origin/jk` at `403739a7c`):

- Finding 1, a pick that never ends: `session-supervisor.ts:1490` and `:1513` make a message wait for the pick, `:2727` waits for the extension's `model_select` handler, and `app-store-composer.ts:1912` clears the draft before `:1932` sends.
- Finding 2, a queued message at turn start: `session-supervisor.ts:2313` calls `sendReadyMessage` without waiting for `pickChains`. The app sends queued messages through `replaceQueuedMessages` (`app-store-composer.ts:1133`), which does not wait either.

## Review fix round 3

No scenario or requirement changes. Both findings are accepted under rule 1: the test in R3.1 reproduces them. All product edits are in `apps/desktop/electron/conversation/app-store-composer.ts`.

The record after two changes of one picker, in the order they start. "Start" is the record from before both changes. The end record is always the last accepted change:

| Picker | Changes | both succeed | only the first succeeds | only the second succeeds | both fail |
| --- | --- | --- | --- | --- | --- |
| Effort | `low`, `high` | `high` | `low` | `high` | start |
| Effort | `low`, `low` | `low` | `low` | `low` | start |
| Effort | `low`, Default | Default | `low` | Default | start |
| Effort | Default, `low` | `low` | Default | `low` | start |
| Model | pick, pick | picked | picked | picked | start |
| Model | pick, Default | Default | picked | Default | start |
| Model | Default, pick | picked | Default | picked | start |
| Model, no default model | pick, Default | Default | not possible | Default | not possible |
| Model, no default model | Default, pick | picked | Default | not possible | not possible |

- [ ] R3.1 Write the table as one test in `tests/unit/thread-picks.spec.ts`: "two changes of one picker leave the last accepted one recorded". Loop over the rows. Run each row from a start on Default and from a start with a pick (`medium` for the effort). Start both changes, then end the held driver calls one by one in call order. Name the row in the `expect` message. Give `pickHost` a second parameter that overrides its `threadDefault`, for the rows with no default model. Without the fix the test fails at `low`, `high`, both fail.
  - Delete "the last of an effort pick and Default is the one recorded" and "a refused effort leaves the earlier pick". They expect the record before the call ends, and the table covers what they protect.
  - Keep the two tests "a model change sends ...". They prove that a model change sends the effort asked last.
- [ ] R3.2 (finding 1) In `changeSessionThinking`, delete `earlier`, the `recordPick` before the call and the whole `catch`. Add a module-level `askedEfforts = new Map<string, Pick<SessionPicks, "effort">>()`, by session key.
  - Before the call, set the entry to a new object `asked = { effort: pick }`. In a `finally`, delete the entry when it is still that same object. Compare the object, not the value. After the `try`, call `recordPick(sessionRef, "effort", pick)`.
  - In `applyModel`, send `(askedEfforts.get(key) ?? store.picksOf(sessionRef)).effort`. An entry without an effort means Default, so do not fall back to the record then.
- [ ] R3.3 (finding 2) Add a module-level `uncalledDefaults = new Map<string, symbol>()`, by session key. In `setSessionDefault`, when there is no default model, set the entry to a new `Symbol()` before the record is removed. In `changeSessionModel`, read the entry before the driver call, and record the pick only when the entry is the same after it.
- [ ] R3.4 Run the typecheck and the unit tests `thread-picks`, `thread-default` and `phone-thread-model`, and the Electron test `picker-default`.

Notes, not fixed, because neither fix is free:

- Note `:1683`, a model change can send an effort that is refused later: the model call is already sent when the refusal comes.
- Note `:1766`, `off` can be lost after a later snapshot: `deriveSessionConfig` in the driver leaves out `off`, also on `jk`.

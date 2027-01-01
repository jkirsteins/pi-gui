Write each test first and see it fail. Commit and push after each scenario that passes.

## 1. Driver

- [x] 1.1 Write `packages/pi-sdk-driver/test/late-provider-effort.test.mts`. Use the helpers of `session-extension-provider-scope.test.mts` as the pattern, with `reasoning: true` and the provider registered in `session_start`.
- [x] 1.2 In `createSession` in `session-supervisor.ts`, set the effort again after the late model (design decision 4).

## 2. App

- [x] 2.1 In `orchestration-runtime.ts`, add `model`, `effort` and `lead_decisions` to `create_child_thread`. Take the `lead_decisions` schema from `leadDecisionsSchema(["worker_model"])` in `plugins/lifecycle/src/decisions.ts`. Name the efforts in the description of `effort`. Say in the descriptions that both are only for a helper that a task lead starts.
- [x] 2.2 Keep approvals from `pi-gui:helper-settings` in one map per session, made inside `createOrchestrationRuntimeExtension`. In `execute`, take the approval or refuse (design decision 2). Write `apps/desktop/tests/unit/helper-settings-tool.spec.ts`.
- [x] 2.3 Pass the settings through `createChildThreadToolResult` to `createChildThreadRecord`. Use them as create options and record the picks before the prompt is sent (design decision 3). Add `recordPick` to `OrchestrationOwnerHost`.
- [x] 2.4 Change the `worker_model` subtitle in `apps/desktop/contracts/lead-decisions.ts` and in `apps/desktop/tests/core/lead-decisions.spec.ts`.

## 3. Lifecycle plugin

- [x] 3.1 Write `plugins/lifecycle/test/lifecycle-helper-settings.test.ts`. Use `lifecycle-worker-model.test.ts` as the pattern.
- [x] 3.2 Add the gate to the `tool_call` hook, in the order of design decision 1. Share the model checks with `switchWorkerModel` in one function.
- [x] 3.3 Post the lead's decision in `tool_result` and drop it in `tool_execution_end` (design decision 5).
- [x] 3.4 In `prompts/lead.md`, add the helper settings line and add `create_child_thread` to the "You decide" line. Add the test to `plugins/lifecycle/test/prompts.test.ts`.

## 4. Real app

- [x] 4.1 Let `scripted-openai-server.ts` give a test each request's `model` and `reasoning_effort`.
- [x] 4.2 Write `apps/desktop/tests/core/helper-settings.spec.ts` with the test "a confirmed helper runs its first request on the chosen settings". Use `startStopWorkRig` with a second thinking model in `models.json`.

## Scenario checks

### task-workers

#### A lead can start a helper on a chosen model and effort

- One card names the choice and only a yes lets the call run: `node --test plugins/lifecycle/test/lifecycle-helper-settings.test.ts`
  (about 10 s)
- On Lead decides the lead's decision replaces the card: `node --test plugins/lifecycle/test/lifecycle-helper-settings.test.ts`
  (about 10 s)

#### Bad helper settings are refused before any card

- Each bad call is blocked with its reason: `node --test plugins/lifecycle/test/lifecycle-helper-settings.test.ts`
  (about 10 s)
- The app refuses settings that nobody approved: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/helper-settings-tool.spec.ts`
  (about 10 s)

#### A helper's chosen settings hold from its first run

- A confirmed helper runs its first request on the chosen settings: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/helper-settings.spec.ts apps/desktop/tests/core/lead-decisions.spec.ts -g "a confirmed helper runs its first request|each decision type shows the same subtitle"`
  (about 3 min)
- A late provider keeps the asked effort: `pnpm --dir packages/pi-sdk-driver exec tsc -p tsconfig.json && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG node --test packages/pi-sdk-driver/test/late-provider-effort.test.mts`
  (about 15 s)

### lead-decisions

#### Each decision type has a subtitle that says what it covers

- Each decision type shows the same subtitle in Settings and in the Decisions control: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/helper-settings.spec.ts apps/desktop/tests/core/lead-decisions.spec.ts -g "a confirmed helper runs its first request|each decision type shows the same subtitle"`
  (about 3 min)

### role-instructions

#### The lead sets a helper's model or effort only when the user asks

- The lead's instructions cover helper settings: `node --test plugins/lifecycle/test/prompts.test.ts`
  (about 5 s)

## Review fix round 1

All four findings are accepted. No scenario and no check command changes. The full diff of R1.1 to R1.4, already formatted, is `fix-round-1.patch` in the task's scratch folder. Apply it with `git apply`. The text below says what it holds.

- [x] R1.1 (rules 1 and 2) Drop an approval when its tool call ends. In `createOrchestrationRuntimeExtension` in `apps/desktop/electron/orchestration/orchestration-runtime.ts`, right after the `helperSettingsEvent` listener, add `pi.on("tool_execution_end", (event) => { helperSettings.delete(event.toolCallId); });`. Comment: a call stopped before it runs never takes its approval, and a later call may reuse its id. pi sends this event for every call, also a stopped one.
  - Test: "an approval does not outlive its tool call" in `apps/desktop/tests/unit/helper-settings-tool.spec.ts`. It approves call `a` with `high` and runs it. Then it approves `a` again, sends `tool_execution_end` for `a`, and runs `a` with only a prompt. The second child must have no settings. Before the fix it gets `high`.
- [x] R1.2 (rule 2) Close a helper card when the codemode script that asked for it ends. A `tool_call` hook cannot reach the nested call's signal: pi gives the signal to `beforeToolCall`, and `_beforeToolCall` does not pass it on. But a nested call's id is `<parent id>/<n>`, and pi sends `tool_execution_end` for the parent when the script ends or times out. In `plugins/lifecycle/extensions/lifecycle.ts`:
  - Next to `helperDecisions`, add `const helperCards = new Map<string, AbortController>();`.
  - In `approveHelperSettings`, right before `await decider(ctx)`, make `const card = new AbortController()` and store it under `event.toolCallId`.
  - Before `ctx.ui.confirm`, set `const signal = ctx.signal ? AbortSignal.any([ctx.signal, card.signal]) : card.signal`. Pass `signal` to the card, and test `signal.aborted` after it.
  - In the `tool_execution_end` handler, delete the entry of `event.toolCallId`. Then abort every entry whose id starts with `${event.toolCallId}/`.
  - Test: "a codemode call's card closes when its script ends" in `plugins/lifecycle/test/lifecycle-helper-settings.test.ts`. The fake `confirm` gets the answer `"wait"`, which waits for the abort. The call id is `script-1/1`. The end of `script-10` must not abort the card. The end of `script-1` must abort it, block the call and give no approval. Before the fix the card has no signal that aborts.
- [x] R1.3 (rule 3) Check the approval on Lead decides. In the test "on Lead decides the lead's decision replaces the card" in the same file, after `assert.equal(good.result, undefined)`, assert that `lead.approvals` is exactly one approval with session `s`, the id of the good call, the model and the effort `high`. No product code changes. With the reviewer's `drop-lead-approval.mjs` loaded, this test now fails.
- [x] R1.4 (rules 1 and 2) Put the whole prompt on the card. In `approveHelperSettings`, change the last card line to `Task: ${prompt.trim()}`. A saved answer then fits only a card for the same prompt, model and effort.
  - Test: "the card's text holds the whole prompt" in the same file. The prompt has two lines, and the card text must end with both. Before the fix it ends with the first.
- [x] R1.5 Run the two test files with their commands from `## Scenario checks`. Commit the fixes together with the edits of `design.md` and `tasks.md`, and push.

## Review fix round 2

Both findings are accepted under rules 1 and 2. One rule replaces R1.2: a helper's model or effort needs a direct call. A call from codemode or another tool is refused before any card. So no card can outlive its script, and no script can close the card of another.

This changes the contract. In `task-workers`, the requirement "Bad helper settings are refused before any card" and its scenario "Each bad call is blocked with its reason" get this one case. No scenario is added or removed, and no check command changes.

The full diff of R2.1 and R2.2, already formatted, is `fix-round-2.patch` in the task's scratch folder. Apply it with `git apply` on top of 99f8d9068.

- [x] R2.1 In `plugins/lifecycle/extensions/lifecycle.ts`, remove all of R1.2: the `helperCards` map, the `card` controller, the combined `signal`, and the two `helperCards` statements with their comment in the `tool_execution_end` handler. Pass `signal: ctx.signal` to the card again, and test `ctx.signal?.aborted` after it. Then add `parentToolCallId?: string` to the `event` type of `approveHelperSettings`. Right after the `workerBrief` refusal, when `event.parentToolCallId !== undefined`, return "To set a model or an effort, call create_child_thread directly, not from codemode or another tool." The caller adds "No thread was created." Comment: a hook cannot see when another tool stops its call, so a card could outlive the call.
- [x] R2.2 In `plugins/lifecycle/test/lifecycle-helper-settings.test.ts`, remove the test "a codemode call's card closes when its script ends" and what only it used: `CardOptions`, the `"wait"` answer and the returned `emit`. The second parameter of `call` becomes `parentToolCallId?: string`, and `call` puts it on the event when given. In the test "each bad call is blocked with its reason", add after the worker header case: a lead call with the effort `high` and the parent `script-1`, with the reason `/call create_child_thread directly, not from codemode/`. Before the fix this call is allowed after a card, so the test fails.
- [x] R2.3 Run `node --test plugins/lifecycle/test/lifecycle-helper-settings.test.ts`. Commit the fix together with the edits of `specs/task-workers/spec.md`, `design.md` and `tasks.md`, and push.

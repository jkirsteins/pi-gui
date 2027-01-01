Write each test first and see it fail. Commit and push after each scenario that passes.

## 1. Driver

- [x] 1.1 Write `packages/pi-sdk-driver/test/late-provider-effort.test.mts`. Use the helpers of `session-extension-provider-scope.test.mts` as the pattern, with `reasoning: true` and the provider registered in `session_start`.
- [x] 1.2 In `createSession` in `session-supervisor.ts`, set the effort again after the late model (design decision 4).

## 2. App

- [ ] 2.1 In `orchestration-runtime.ts`, add `model`, `effort` and `lead_decisions` to `create_child_thread`. Take the `lead_decisions` schema from `leadDecisionsSchema(["worker_model"])` in `plugins/lifecycle/src/decisions.ts`. Name the efforts in the description of `effort`. Say in the descriptions that both are only for a helper that a task lead starts.
- [ ] 2.2 Keep approvals from `pi-gui:helper-settings` in one map per session, made inside `createOrchestrationRuntimeExtension`. In `execute`, take the approval or refuse (design decision 2). Write `apps/desktop/tests/unit/helper-settings-tool.spec.ts`.
- [ ] 2.3 Pass the settings through `createChildThreadToolResult` to `createChildThreadRecord`. Use them as create options and record the picks before the prompt is sent (design decision 3). Add `recordPick` to `OrchestrationOwnerHost`.
- [ ] 2.4 Change the `worker_model` subtitle in `apps/desktop/contracts/lead-decisions.ts` and in `apps/desktop/tests/core/lead-decisions.spec.ts`.

## 3. Lifecycle plugin

- [x] 3.1 Write `plugins/lifecycle/test/lifecycle-helper-settings.test.ts`. Use `lifecycle-worker-model.test.ts` as the pattern.
- [x] 3.2 Add the gate to the `tool_call` hook, in the order of design decision 1. Share the model checks with `switchWorkerModel` in one function.
- [x] 3.3 Post the lead's decision in `tool_result` and drop it in `tool_execution_end` (design decision 5).
- [x] 3.4 In `prompts/lead.md`, add the helper settings line and add `create_child_thread` to the "You decide" line. Add the test to `plugins/lifecycle/test/prompts.test.ts`.

## 4. Real app

- [ ] 4.1 Let `scripted-openai-server.ts` give a test each request's `model` and `reasoning_effort`.
- [ ] 4.2 Write `apps/desktop/tests/core/helper-settings.spec.ts` with the test "a confirmed helper runs its first request on the chosen settings". Use `startStopWorkRig` with a second thinking model in `models.json`.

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

# Tasks

## 1. Driver: refiner and guidance

- [x] 1.1 Write `packages/pi-sdk-driver/test/prompt-refiner.test.mts` first, with the three tests named in `specs/new-thread-prompt-refine/spec.md` ("a refine request goes to the cheap model with the guidance from prompt-refine-prompt", "a fenced answer gives the refined prompt and the first 3 questions", "an unusable answer is a failure"). Use the stub server and temp agent dir pattern of `packages/pi-sdk-driver/test/workspace-icon-picker.test.mts` (design.md decision 8). Confirm they fail before the refiner exists.
- [x] 1.2 Create `packages/pi-sdk-driver/src/prompt-refine-prompt.ts` with the exact text of design.md decision 3.
- [x] 1.3 Create `packages/pi-sdk-driver/src/prompt-refiner.ts` as in design.md decisions 1 and 2, and export `refinePrompt`, `PromptRefineQuestion` and `PromptRefineResult` from `packages/pi-sdk-driver/src/index.ts`. Verify the three driver scenario checks pass and `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && pnpm --dir packages/pi-sdk-driver test` stays green. Commit this with the `openspec/changes/new-thread-prompt-refine/` folder, then push and open the draft pull request against `jk`.

## 2. Main process and preload

- [x] 2.1 Add `apps/desktop/contracts/prompt-refine.ts`, the `refinePrompt` channel and `PiDesktopApi` method in `apps/desktop/contracts/ipc.ts`, the preload method in `apps/desktop/electron/preload.ts`, the IPC handler and `DesktopIpcCapabilities.refinePrompt` in `apps/desktop/electron/ipc/register-desktop-ipc.ts`, the store method in `apps/desktop/electron/application/app-store.ts`, and the wiring in `apps/desktop/electron/main.ts`, all as in design.md decision 4. Verify `pnpm --dir apps/desktop typecheck` (or the package's type check script) passes and `pnpm build:shared && node --test scripts/check-action-helper.test.mjs` stays green.

## 3. Renderer

- [x] 3.1 Write `apps/desktop/tests/core/prompt-refine.spec.ts` first, with the four tests named in the spec ("the refine button is disabled for an empty draft and busy while the model runs", "refine replaces the draft and undo brings the original back", "the user picks, types and dismisses answers on question cards", "a refine that cannot run keeps the draft and says why"), using the setup in design.md decision 8.
- [x] 3.2 Add the optional `onAnswerText` prop and its CSS to `QuestionCard` as in design.md decision 7. Check `apps/desktop/tests/core/question-cards.spec.ts` and `apps/desktop/tests/core/question-card-reply.spec.ts` still pass.
- [x] 3.3 Add `newThreadRefineKey`, the `use-prompt-refine.ts` hook, its use in `useNewThreadController` (including `reset()` in `resetSurface` and after a successful `startThread`), and the buttons and card in `new-thread-view.tsx`, as in design.md decisions 5 and 6. Verify the four desktop scenario checks pass, one by one, committing and pushing after each one that passes. Also check `apps/desktop/tests/core/new-thread-composer.spec.ts` and `apps/desktop/tests/core/new-thread-start.spec.ts` still pass.

## 4. Integration

- [x] 4.1 Run every "Verified by" command in `specs/new-thread-prompt-refine/spec.md` plus `pnpm check` from the repository root (see `docs/ci-baseline.md`), and confirm all pass. Push.

## Review fix round 1

Findings come from `.pi/task/review-log.md`, "PR #120 first pass". All 9 are accepted. R1.1 fixes findings 1, 4 and 5 with one simpler design: refine no longer runs an agent session. It makes one direct model call.

Spike (outside the worktree, `/tmp/refine-spike2/spike.mjs`, fallback model routed to a local stub): `ModelRuntime.completeSimple(model, { systemPrompt, messages: [{ role: "user", content, timestamp }] })` sent exactly `[{role:"system",content:<guidance>},{role:"user",content:"  DRAFT  "}]`, with no `<cwd>` and the spaces kept. Results: normal reply -> `stopReason "stop"`, 1 request. Tool call -> `stopReason "toolUse"`, 1 request (no follow-up). Stream cut before its end -> `stopReason "error"`. HTTP 500 -> `stopReason "error"`. The agent session path adds `<cwd>` itself (`pi-coding-agent/dist/core/system-prompt.js:109`, `promptSections.cwd = cwd`) and runs an agent loop, so it cannot meet the contract.

Contract change: two scenarios are reworded, and the requirement "The model's answer becomes a refined prompt and at most 3 questions" is reworded to match. Their titles and `Verified by` commands are unchanged. "A refine request goes to the cheap model ..." now checks the exact two messages, with no working folder and the draft's spaces kept. "An unusable answer is a failure" now also covers a cut-off stream and a tool call, and checks one request per refine. Commit the spec edit with R1.1.

- [x] R1.1 (findings 1, 4, 5) One direct model call, success only on a normal stop.
  - `packages/pi-sdk-driver/src/small-model-session.ts`: move the lines that build the model runtime into a private `async function createSmallModelRuntime(agentDir: string): Promise<ModelRuntime>` (the `ModelRuntime.create({ authPath, modelsPath, refreshOnCreate: false })` plus `refresh({ allowNetwork: false })` lines), and use it in `runSmallModelPrompt`. Add and export:
    ```ts
    export type SmallModelCompletion =
      | { readonly status: "no-model" }
      | { readonly status: "failed" }
      | { readonly status: "completed"; readonly text: string };

    /** One request to the first fallback model with credentials. No agent session, no tools, no working folder. */
    export async function completeWithFallbackModel(
      options: {
        readonly systemPrompt: string;
        readonly userPrompt: string;
        readonly skippedLabel: string;
      },
      deps: { readonly agentDir: string },
    ): Promise<SmallModelCompletion>;
    ```
    Body: `const modelRuntime = await createSmallModelRuntime(deps.agentDir)`; `const resolved = await resolveSmallModel(modelRuntime, undefined)`; when undefined, `console.warn(\`${options.skippedLabel} skipped: no usable title model (selected: none).\`)`and return`{ status: "no-model" }`. Otherwise, in `try`, `const message = await modelRuntime.completeSimple(resolved.model, { systemPrompt: options.systemPrompt, messages: [{ role: "user", content: options.userPrompt, timestamp: Date.now() }] })`. On a thrown error return `{ status: "failed" }`. When `message.stopReason !== "stop"`return`{ status: "failed" }`. Else return `{ status: "completed", text }`where`text`is the`text`of every content part with`type === "text"`, joined with `""`. Pass no reasoning option.
  - `packages/pi-sdk-driver/src/prompt-refiner.ts`: change the signature to `refinePrompt(options: { readonly draft: string }, deps: { readonly agentDir: string }): Promise<PromptRefineResult>` (no workspace, no signal: nothing passes one). Call `completeWithFallbackModel({ systemPrompt: PROMPT_REFINE_SYSTEM_PROMPT, userPrompt: <same join as today>, skippedLabel: "Prompt refine" }, deps)`. Map `no-model` -> `{ ok: false, reason: "no-model" }`, `failed` -> `{ ok: false, reason: "failed" }`, `completed` -> `parseRefineAnswer(text) ?? { ok: false, reason: "failed" }`. Remove the `runSmallModelPrompt` and `WorkspaceRef` imports.
  - `packages/pi-sdk-driver/test/prompt-refiner.test.mts`:
    - The stub records `messages: { role: string; content: string }[]` (role plus `contentText(content)`) for each request, next to the existing fields. The `answer` callback may return `string | number | { readonly cutAfter: string } | { readonly toolCall: string }`. For `cutAfter`, write the 200 event-stream header and one chunk with `{ role: "assistant", content: cutAfter }`, then call `response.socket?.destroy()` with no finish chunk and no `[DONE]`. For `toolCall`, write one chunk with `{ role: "assistant", tool_calls: [{ index: 0, id: "call-1", type: "function", function: { name: toolCall, arguments: "{}" } }] }`, then a chunk with finish reason `"tool_calls"`, then `data: [DONE]`.
    - Every `refinePrompt(context.workspace, ...)` call becomes `refinePrompt({ draft }, { agentDir: context.agentDir })`.
    - Test "a refine request goes to the cheap model with the guidance from prompt-refine-prompt": use the draft `"  add a refine button to src/app.ts  "`. Delete the `<cwd>` strip regex and the two `includes` checks. Assert `assert.deepEqual(request.messages, [{ role: "system", content: PROMPT_REFINE_SYSTEM_PROMPT }, { role: "user", content: [PROMPT_REFINE_INSTRUCTION, "", "<user_message>", draft, "</user_message>"].join("\n") }])`. Keep the model and guidance-text checks. It fails before the fix because the system message ends with a `<cwd>` block.
    - Test "an unusable answer is a failure": replies become `["Sure, here is a better prompt.", JSON.stringify({ questions: [] }), 500, { cutAfter: JSON.stringify({ prompt: "Goal: x", questions: [] }) }, { toolCall: "read" }]`. Loop 5 times, and after each refine assert that `context.server.requests.length` equals the loop count plus 1. It fails before the fix on the tool-call reply (a second request) and can fail on the cut-off reply (`ok: true`).
  - Verify: both scenario checks above, the other driver checks, and `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && pnpm --dir packages/pi-sdk-driver test` stay green (the title and icon tests still use `runSmallModelPrompt`).

- [x] R1.2 (finding 2) Send the draft exactly as typed. Because the driver no longer needs a workspace, the IPC call drops it too.
  - `apps/desktop/contracts/ipc.ts`: `refinePrompt(draft: string): Promise<PromptRefineResult>`.
  - `apps/desktop/electron/preload.ts`: `refinePrompt: (draft: string) => ipcRenderer.invoke(desktopIpc.refinePrompt, draft) as Promise<PromptRefineResult>`.
  - `apps/desktop/electron/ipc/register-desktop-ipc.ts`: `DesktopIpcCapabilities.refinePrompt: (draft: string) => Promise<PromptRefineResult>`. The handler becomes `(event, rawDraft: unknown) => { windows.windowForSender(event.sender); const draft = expectString(rawDraft, "draft"); if (!draft.trim()) throw new TypeError("draft must not be empty"); return capabilities.refinePrompt(draft); }`. Import `expectString` from `./request-validation`. Drop the now-unused `WorkspaceRef` import if nothing else uses it.
  - `apps/desktop/electron/application/app-store.ts`: `refinePrompt(draft: string): Promise<PromptRefineResult> { return refinePrompt({ draft }, { agentDir: dirname(resolveGlobalSettingsPath()) }); }`. `apps/desktop/electron/main.ts`: `refinePrompt: (draft) => store.refinePrompt(draft)`.
  - `use-prompt-refine.ts`: `run: () => api.refinePrompt(original)`.
  - Regression test in `apps/desktop/tests/core/prompt-refine.spec.ts`, named "the draft reaches the model as typed": fill `"  add a refine button  "`, press "Refine prompt", wait for the composer to hold `REFINED`, then assert that `server.requests[0]` has a user message whose content contains `"<user_message>\n  add a refine button  \n</user_message>"`. It fails before the fix because main trims the draft.

- [x] R1.3 (findings 3, 6) Drop stale refine results, and give every refine run its own card key. In `apps/desktop/src/features/threads/hooks/use-prompt-refine.ts`:
  - Add `readonly run: number` to `RefineState` (`IDLE.run = 0`), and `const runRef = useRef(0)`.
  - `const reset = useCallback(() => { runRef.current += 1; setState(IDLE); }, [])`. Add `useEffect(() => { reset(); }, [workspaceId, reset])`, so a project change drops the undo state, the cards and any refine still running. The controller keeps calling `reset` from `resetSurface` and after a successful `startThread`.
  - In `refine()`, take `const run = ++runRef.current` before `runAction`. In `.then`, after the `skipped` return, add: `if (runRef.current !== run) { if (outcome.kind !== "succeeded" || !outcome.value.ok) dismissAction(key); return; }`. On success, set state to `{ run, undoDraft: original, questions: result.questions, questionIndex: 0, answered: 0 }`.
  - Dialog `requestId`: `` `prompt-refine-${state.run}-${state.questionIndex}` ``, with `state.run` added to the `useMemo` deps. `new-thread-view.tsx` already keys the card by `requestId`, so the card remounts for each run and its typed text is cleared.
  - Regression tests in `prompt-refine.spec.ts`:
    - "a refine result from another project is dropped": give `launchRefineDesktop` an option `secondWorkspace?: boolean` that also creates `makeGitWorkspace("prompt-refine-workspace-b")` and passes both in `initialWorkspaces`. Hold the reply as the busy-state test does (the answer has the question "Where should the button go?"). Fill `DRAFT`, press "Refine prompt", switch the project picker to the second project (use the picker steps of `apps/desktop/tests/core/new-thread-project-picker.spec.ts`), fill `"project b draft"`, and release the reply. Switch the picker back to the first project, then wait until "Refine prompt" is enabled and has no `aria-busy="true"` (the first project's refine has ended, so its result was handled). Assert that the composer holds exactly `"project b draft"`, no question card is shown, and no "Undo refine" button is shown. It fails before the fix because A's result replaces the draft and opens A's card.
    - "a new refine run shows an empty typed answer": the reply callback counts calls. Call 1 returns `REFINED` with the question "Where should the button go?" (options "Composer footer", "Toolbar"). Call 2 returns the prompt `"Goal: second."` with the question "Any shortcut?" (options "Yes", "No"). Refine, type `"The button label"` into "Your answer" without submitting, press "Refine prompt" again, wait for the composer to hold `"Goal: second."` and the card title "Any shortcut?". Then assert that "Your answer" has the value `""` and "Use answer" is disabled. It fails before the fix because both cards have the key `prompt-refine-0`, so the input keeps its text.

- [x] R1.4 (findings 7, 8, 9) Make three e2e checks prove their scenario text. The scenario text does not change. In `apps/desktop/tests/core/prompt-refine.spec.ts`:
  - "the refine button is disabled for an empty draft and busy while the model runs": in the environment loop, right after the click, add `await expect(window.getByRole("button", { name: environment, exact: true })).toHaveClass(/new-thread__environment--active/)`, before any Refine assertion.
  - "refine replaces the draft and undo brings the original back": before pressing "Refine prompt", read `const sessionIds = async () => (await getDesktopState(window)).workspaces.flatMap((workspace) => workspace.sessions.map((session) => session.id)).sort()` and store `before = await sessionIds()`. After the composer holds `REFINED`, assert `expect(await sessionIds()).toEqual(before)` and keep the `activeView` check. Do the same comparison once more after "Undo refine".
  - "the user picks, types and dismisses answers on question cards": after the second "Refine prompt" click, and before "Undo refine", add `await expect.poll(() => server.requests.length).toBe(2)`, an assert that `server.requests[1]` has a user message containing `"Answers to open questions:"`, `await expect(composer).toHaveValue(REFINED)`, `await expect(cards(window)).toHaveCount(1)` and `await expect(title()).toHaveText("Where should the button go?")`. Keep the existing Undo assertions.

- [x] R1.5 Run every "Verified by" command in `specs/new-thread-prompt-refine/spec.md`, the four new regression tests, `apps/desktop/tests/core/question-cards.spec.ts`, `apps/desktop/tests/core/question-card-reply.spec.ts`, and `pnpm check`. Commit the spec edit with R1.1, and commit and push after each task that passes.

## Review fix round 2

Findings come from `.pi/task/review-log.md`, lines 18-19. Both are accepted. Both are test-fixture fixes in `packages/pi-sdk-driver/test/prompt-refiner.test.mts`. No product code changes. No scenario text or `Verified by` command changes: the scenarios already say "compared without any change" and "a valid answer whose stream is cut off before its end". The fixture now does what they say.

Spike (outside the worktree, `/tmp/refine-spike2/spike-cut.mjs`): the stub called `response.flushHeaders()`, wrote one chunk with the full answer JSON using `response.write(data, callback)`, and called `response.socket.end()` in that callback. In 3 of 3 runs, `completeSimple` returned `stopReason "error"` ("terminated: other side closed"), with the full JSON text already in its content. So the client receives parseable text and only then sees the stream fail. The earlier spike also showed that both `content` fields are plain strings on the wire.

- [x] R2.1 (finding 1) Compare the raw messages.
  - In `TitleRequest`, change `messages` to `readonly messages: unknown[]`. In the server, set `messages: payload.messages` (the parsed JSON array, not mapped). Delete the `.map(... contentText ...)` for `messages`. Keep `system`, `user` and `contentText` for the other tests.
  - In "a refine request goes to the cheap model with the guidance from prompt-refine-prompt", keep `assert.deepEqual(request.messages, [{ role: "system", content: PROMPT_REFINE_SYSTEM_PROMPT }, { role: "user", content: <same join> }])`. It now compares the raw payload, so an extra content part, an array instead of a string, or an extra field on a message fails it.
  - Check it bites: temporarily make the user message content an array `[{ type: "text", text: <same join> }]` in the expected value. The test must fail. Then restore it.

- [x] R2.2 (finding 2) Deliver the valid JSON before the disconnect. Replace the `cutAfter` branch with:

  ```ts
  if (typeof reply === "object" && "cutAfter" in reply) {
    response.flushHeaders();
    response.write(
      `data: ${JSON.stringify({
        id: "title",
        object: "chat.completion.chunk",
        model: payload.model,
        choices: [
          { index: 0, delta: { role: "assistant", content: reply.cutAfter }, finish_reason: null },
        ],
      })}\n\n`,
      () => response.socket?.end(),
    );
    return;
  }
  ```

  `socket.end()` closes cleanly after the written data, so the chunk arrives before the stream fails. `destroy()` could drop it.
  - Check it bites: temporarily change `completeWithFallbackModel` in `packages/pi-sdk-driver/src/small-model-session.ts` to ignore `stopReason`, so it returns `completed` for any reply. Then "an unusable answer is a failure" must fail on the cut-off reply (`ok: true`). Restore the code, and confirm the test passes again.

- [x] R2.3 Run the two driver scenario checks ("a refine request goes to the cheap model with the guidance from prompt-refine-prompt", "an unusable answer is a failure") and `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && pnpm --dir packages/pi-sdk-driver test`. Commit and push.

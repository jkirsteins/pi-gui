# Tasks

Names, signatures, constants and file paths follow design.md "Decisions". Run `pnpm install` in the worktree first; it has no `node_modules`. Unit checks run with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "<name>"` from the worktree root.

## 1. Tests first

- [x] 1.1 Write `apps/desktop/tests/unit/thread-activity.spec.ts` with the five unit tests named in `specs/thread-activity-line/spec.md`. Use a fake clock built in the test file: `now()` returns a number the test advances, `setInterval` stores the callback, and an `advance(ms)` helper moves the clock and calls the stored callback once per full 15 seconds passed. The summary stub records each call's input and returns a promise the test controls. Await settled promises before checking a summary result. For "null, empty and rejected summaries keep the line", listen for `unhandledRejection` on `process` during the test and fail if it fires. Verify all five fail before section 2 exists.

## 2. Main process

- [x] 2.1 Add `ThreadActivity` and `SessionRecord.activity` to `apps/desktop/contracts/desktop-state.ts`.
- [x] 2.2 Add `apps/desktop/electron/conversation/thread-activity.ts` with `ACTIVITY_MAX_CHARS`, `oneActivityLine`, `activityFromTranscript` and `activityExcerpt`. Verify "activity text comes from the newest output" passes.
- [x] 2.3 Add `apps/desktop/electron/conversation/thread-activity-owner.ts` with `ThreadActivityOwner`. Verify the other four unit tests pass.
- [x] 2.4 Write `packages/pi-sdk-driver/test/thread-activity-summarizer.test.mts` with the test "the summary goes to a fallback model with the recent output". Copy the local fake model server, `createAgentDir` and the environment setup from `packages/pi-sdk-driver/test/prompt-refiner.test.mts`. Import from `../dist/thread-activity-summarizer.js`. Check every item in the scenario's THEN. Verify it fails, then add `packages/pi-sdk-driver/src/thread-activity-summarizer.ts` with `summarizeThreadActivity`, export it from `packages/pi-sdk-driver/src/index.ts`, and verify it passes.
- [x] 2.5 Wire the owner into `apps/desktop/electron/application/app-store.ts`: constructor option `summarizeThreadActivityOverride`, the event calls in `handleSessionEvent`, `withThreadActivity` in `emit()`, the public `tickThreadActivity()`, and disposal.

## 3. Sidebar

- [x] 3.1 Render `.session-row__activity` in `SessionRow` in `apps/desktop/src/features/threads/sidebar.tsx` and add its CSS in `apps/desktop/src/styles/sidebar.css`.

## 4. Electron check

- [x] 4.1 Add the test hooks `setThreadActivitySummary` and `tickThreadActivity` in `apps/desktop/electron/main.ts`, pass the override into the app store, and add helper functions for both in `apps/desktop/tests/helpers/electron-app.ts`.
- [x] 4.2 Add the script `"test:core:thread-activity-line": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/thread-activity-line.spec.ts"` to `apps/desktop/package.json`.
- [x] 4.3 Write `apps/desktop/tests/core/thread-activity-line.spec.ts` with the test "sidebar shows the activity line next to the roll-up subtitle". Seed two text sessions with `seedNamedTextSessionFixture`. Before launch, write `workflows.json` in the user data dir with `writeWorkflowsFile` format (`version: WORKFLOWS_FILE_VERSION`) holding one workflow whose `workspaceId` and `sessionId` are the first session's, with one waiting node, so its row shows a roll-up subtitle. If the app does not accept the seeded file, build the workflow with the flow `setupProgress` uses in `apps/desktop/tests/core/epic-workflow.spec.ts`. Make the workflow thread run with `emitTestSessionEvent` (`sessionUpdated`, status "running", as `setChildStatus` does in `sidebar-child-activity.spec.ts`), add the assistant text with `assistantDelta` and `assistantMessageEnded`, call the tick hook, set the summary stub, then emit `runCompleted`. Check every item in the scenario's THEN. Verify it passes with `pnpm --filter @pi-gui/desktop run test:core:thread-activity-line --grep "sidebar shows the activity line next to the roll-up subtitle"`.

## 5. Integration

- [x] 5.1 Run `pnpm check` and fix what fails.
- [x] 5.2 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/workflow-progress.spec.ts` and `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity` and verify they still pass.
- [x] 5.3 Run `openspec validate thread-activity-line --strict` and verify it passes.

## Review fix round 1

Review of PR #181 at 86bcda97. Five BLOCKING findings: four accepted, one refuted. Run every unit check with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "<name>"`. Commit the spec, design and tasks edits in `openspec/changes/thread-activity-line/` together with the first fix commit.

- [x] R1.1 (finding 1, rule 1: demonstrated by a failing test) A run boundary in `apps/desktop/electron/conversation/thread-activity-owner.ts`.
  - Add to `Entry`: `boundaryId: string | undefined` (initial `undefined`) and `runEndHandled: boolean` (initial `false`).
  - `runStarted(key)`: as now, and also set `entry.boundaryId = this.deps.transcriptFor(key).at(-1)?.id`, `entry.runEndHandled = false`, `entry.requestSeq += 1` and `entry.inFlight = false`. Bumping `requestSeq` drops the answer of any request made before this run.
  - Add `private runItems(key: string, entry: Entry): readonly TranscriptMessage[]`. It takes `this.deps.transcriptFor(key)`. When `entry.boundaryId` is undefined, it returns the whole transcript. Else it finds the index of the item whose `id === entry.boundaryId`. When the index is `-1`, it returns the whole transcript. Else it returns `transcript.slice(index + 1)`.
  - `refreshOutput` calls `activityFromTranscript(this.runItems(key, entry))` instead of `activityFromTranscript(this.deps.transcriptFor(key))`. With no text, it keeps the current activity, as now. `activityExcerpt` still gets the whole transcript.
  - Tests in `apps/desktop/tests/unit/thread-activity.spec.ts`. Both fail on the current code, as the reviewer showed in scratch `activity-stale.L4GsYQ`:
    - "a new run keeps the previous summary until it has its own output": transcript `[assistant("Old run output")]`. Call `runStarted`, then `runEnded` with the thread not running. Answer the summary "Old run summary" and settle. Mark the thread running, call `runStarted`, advance 15 s. Expect `{ text: "Old run summary", source: "summary" }`.
    - "an end summary that answers after the next run started is dropped": same start. Do not answer. Mark the thread running and call `runStarted`. Push `assistant("New run output")` with a new id. Advance 15 s and expect the text "New run output". Answer the first call with "Old run summary" and settle. Expect `{ text: "New run output", source: "output" }`.
  - Change the existing tests to match the boundary: in "line refreshes every 15 seconds with no model call", "long run gets a summary every 3 minutes" and "null, empty and rejected summaries keep the line", set or append the run's transcript items after `runStarted`, not before. Rewrite "end-of-run summary stays after the run" to its new scenario text. After the 10 minutes, mark the thread running and call `runStarted` with the old transcript unchanged. Advance 15 s and expect the summary still. Push `assistant("Looking at the next bug")`, advance 15 s and expect it with source "output". Change the excerpt check to `toContain("Tool: bash")` and `not.toContain("Ran pnpm test")`. This excerpt check fails until R4.1 is done.

- [x] R2.1 (finding 2, rule 2: a reachable trigger (Stop emits an idle `sessionUpdated` with no `runCompleted`, `packages/pi-sdk-driver/src/session-supervisor.ts:3976`), and the broken invariant "a summary when a run ends", with a blank or stale row as the consequence) End the run on the idle edge.
  - In `ThreadActivityOwner.runEnded(key)`: when `entry.runEndHandled` is true, return at once. Else set `entry.runEndHandled = true` and go on as now. So a run end reported twice (idle `sessionUpdated` and then `runCompleted`) makes one summary request. An entry that never saw `runStarted`, such as a run already going at app start, still gets its end summary.
  - In `apps/desktop/electron/application/app-store.ts`, `handleSessionEvent`, case `"sessionUpdated"`: after the existing `if` for the running edge, add `else if (event.snapshot.status !== "running" && knownSession?.status === "running") { this.activityRefs.set(key, event.sessionRef); this.threadActivity.runEnded(key); }`. Keep the `runCompleted` and `runFailed` calls.
  - Unit test "a run end reported twice requests one summary" in `thread-activity.spec.ts`: call `runStarted`, push a running tool, call `runEnded` twice, and expect `calls` to have length 1. It fails before the fix, with 2 calls.
  - Core test "stop after partial output gets an end summary" in `apps/desktop/tests/core/thread-activity-line.spec.ts`. First move the setup of the existing test (seeding, `workflows.json`, launch, `selectSession(window, OTHER_TITLE)`, `row`, `activity`, `snapshot` and `emit`) into a local `async function launchScene()` that returns them, and use it in both tests. The new test emits `sessionUpdated` running, an `assistantDelta` "Half way through the fix" and `assistantMessageEnded`. It calls no tick. It calls `setThreadActivitySummary(harness, "Stopped while fixing tests")` and emits `sessionUpdated` with `snapshot("idle")` and no `runCompleted`. It expects `activity` to have the text "Stopped while fixing tests" and `data-activity-source="summary"`. It fails before the fix, because the row has no activity element. Run it with `pnpm --filter @pi-gui/desktop run test:core:thread-activity-line --grep "stop after partial output gets an end summary"`.

- [x] R4.1 (finding 4, rule 4: security) The excerpt leaves out user text and tool input, and redacts secrets. This is in `apps/desktop/electron/conversation/thread-activity.ts`.
  - Add `export function redactSecrets(text: string): string`. It applies these replacements in this order:
    1. `/\b(Bearer|Basic)\s+\S+/gi` -> `"$1 [redacted]"`.
    2. `/\b([A-Za-z0-9_.-]*(?:key|token|secret|password|passwd|pwd|auth|credential)[A-Za-z0-9_.-]*)(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi` -> `"$1$2[redacted]"`.
    3. `/\b(?:sk-|sk_|pk_|rk_|ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|xox[abprs]-|AKIA|ASIA|AIza)[A-Za-z0-9_-]{8,}/g` -> `"[redacted]"`.
    4. `/[A-Za-z0-9+_=-]{32,}/g`: a match that has at least one letter and at least one digit becomes `"[redacted]"`; any other match stays as it is.
  - Change `activityExcerpt`: keep only assistant messages, as `Assistant: ${redactSecrets(item.text)}`, and tool rows, as `Tool: ${item.toolName}`. Skip user messages and every other kind of item. Keep the limits of 30 items and the last 4000 characters.
  - Test "excerpt holds no user text, tool input or secret" in `thread-activity.spec.ts`. Build the transcript from the scenario with the `user`, `tool` and `assistant` helpers; the `tool` helper's `toolName` is "bash". Check every item in the scenario's THEN. It fails before the fix, because the excerpt has "hunter2" and "curl".

- [x] R5.1 (finding 5, rule 3: the reviewer changed the owner constants to a 1 s refresh and a 40 s hold, and both timing checks still passed) Make the fake clock honour the delay, and sample the hold at its edge.
  - In `harness()` in `thread-activity.spec.ts`, store the `ms` argument of `setInterval` as `intervalMs`. In `advance`, step by `intervalMs` instead of the literal `15_000`.
  - "line refreshes every 15 seconds with no model call": advance exactly 15 000 ms and expect "Reading the specs". After the transcript change, advance 14 000 ms and expect "Reading the specs". Then advance 1 000 ms and expect "Ran pnpm lint". With a 1 s refresh the 14 s check fails. With a refresh longer than 15 s the first check fails.
  - "long run gets a summary every 3 minutes": rewrite it to the new scenario text. Advance 180 000 ms and answer the first call at once, at 180 000. Advance 45 000 ms and expect the summary. Advance 15 000 ms (now 240 000) and expect `{ text: "Ran pnpm test", source: "output" }`. Advance to 420 000 ms, answering the second call when it comes. Expect the call times `[180_000, 360_000]`. A hold of 45 s or less fails the 3:45 check. A hold of more than 60 s fails the 4:00 check.
  - Verify the fix: set `ACTIVITY_REFRESH_MS = 1_000` and `ACTIVITY_SUMMARY_HOLD_MS = 40_000` in a scratch copy, or temporarily in the worktree without committing. Both tests must fail. Restore the constants and confirm both pass.

- [x] R6.1 Run the five unit tests of the original scenarios, the new unit tests, and both core tests in `thread-activity-line.spec.ts`. Also run `pnpm build:shared && node --test --test-name-pattern "the summary goes to a fallback model with the recent output" packages/pi-sdk-driver/test/thread-activity-summarizer.test.mts`, `pnpm check` and `openspec validate thread-activity-line --strict`. Commit and push.

Refuted:

- Finding 3 (catalog removal without `sessionClosed` keeps activity state). It is closest to rule 2, but it lacks a material consequence. The kept data is one small `Entry` and one `SessionRef` per removed thread, and only on a rare path (a workspace removed while its runtime is down). `tick` skips these keys, because `isRunning` finds no session and returns false (`app-store.ts`, `isRunning` in the owner deps). So they start no timer and no summary request, and the interval stops when nothing runs. `withThreadActivity` looks up only sessions that are still in state, so the removed thread's line shows nowhere. The data goes away at app exit. Nothing the user sees or pays for changes.

## Review fix round 2

Review of PR #181 at c414cb0e. Three BLOCKING findings, all accepted. Commit the edits to `proposal.md`, `specs/thread-activity-line/spec.md` and this `tasks.md` together with the first fix commit of this round.

- [x] R7.1 (finding "catalog removal without `sessionClosed`", rule 2. The trigger is a workspace removed while its threads are not open in a runtime, then added back. Activity state is supposed to go away with its thread. Instead, the re-added thread shows its old line with no new run. The user decided to fix it in this round.) Drop activity state when the catalog prunes a thread.
  - In `apps/desktop/electron/application/app-store.ts`, in `pruneStaleSessionSubscriptions`, right after the loop over `this.sessionCreatedAtRead` that completes `activeKeys`, add:
    ```ts
    for (const key of [...this.activityRefs.keys()]) {
      if (!activeKeys.has(key)) {
        this.threadActivity.forget(key);
        this.activityRefs.delete(key);
      }
    }
    ```
    Every owner entry has a ref, because the store sets `activityRefs` before each `runStarted` and `runEnded` call, so this drops all of the thread's state. The publish after the refresh then removes the line through `withThreadActivity`.
  - Core test "a removed and re-added thread shows no stale line" in `apps/desktop/tests/core/thread-activity-line.spec.ts`, using `launchScene()`. Give the workflow thread a line, as the first test does: emit `sessionUpdated` running, `assistantDelta` "Checking the merge queue" and `assistantMessageEnded`, then call `tickThreadActivity`. Call `setThreadActivitySummary(harness, "Waiting for 2 subtasks")` and emit `runCompleted` idle. Expect `activity` to have the text "Waiting for 2 subtasks". Do not select the workflow thread, so it is never opened in a runtime and its removal sends no `sessionClosed`. Then run `await window.evaluate((id) => window.piApp!.removeWorkspace(id), workspacePath)`. Expect the workflow thread's row to have count 0. Then run `await window.evaluate((path) => window.piApp!.addWorkspacePath(path), workspacePath)`. Expect the row to have count 1 and `.session-row__activity` in it to have count 0.
  - Write the test first and run it on the code without the prune change, with `pnpm --filter @pi-gui/desktop run test:core:thread-activity-line --grep "a removed and re-added thread shows no stale line"`. It must fail on the last check, because the old line is shown. If it passes before the fix, stop and report that to the lead; do not change the test to make it fail. Then add the prune change and verify it passes.

- [x] R8.1 (finding "the name-and-value rule misses JSON credentials", rule 4: security. The reviewer showed in scratch `activity-round2.SVmH7W` that `{"password": "fake-demo-123"}` keeps its value. I confirmed the cause: the rule needs `:` or `=` right after the name, so the closing quote of a quoted name stops it.) In `redactSecrets` in `apps/desktop/electron/conversation/thread-activity.ts`, change the second group of the name rule from `(\s*[:=]\s*)` to `(["']?\s*[:=]\s*)`. The whole regex becomes `/\b([A-Za-z0-9_.-]*(?:key|token|secret|password|passwd|pwd|auth|credential)[A-Za-z0-9_.-]*)(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi`, and the replacement stays `"$1$2[redacted]"`. I checked it with node: `config {"password": "fake-demo-123"} done` becomes `config {"password": [redacted]} done`, `{'api_key':'abc def'}` becomes `{'api_key':[redacted]}`, and `API_TOKEN=s3cr3tvalue` still becomes `API_TOKEN=[redacted]`.

- [x] R9.1 (finding "the excerpt check does not use real tool input", rule 3. The reviewer made the tool branch append `JSON.stringify(item.input)` and the check still passed, because the fixture had no `input`.) Update the test "excerpt holds no user text, tool input or secret" in `apps/desktop/tests/unit/thread-activity.spec.ts` to the reworded scenario.
  - Give the helper a third parameter: `function tool(label: string, status: "running" | "success", input?: unknown)`, which adds `...(input !== undefined ? { input } : {})` to the returned item.
  - Build the tool row as `tool("Ran curl -H 'X-Api: zz9plural'", "success", { command: "curl -H 'X-Api: zz9plural' https://inputonly.example" })`.
  - Add `, config {"password": "fake-demo-123"}` to the assistant text before `, then Read src/app.ts`, exactly as the scenario says.
  - Expect the excerpt to contain `"password": [redacted]`, and to contain none of "inputonly", "command" and "fake-demo-123", next to the checks already there.
  - Verify the test fails before R8.1 (it fails on "fake-demo-123"). Verify it also fails with the reviewer's mutation, where the tool branch appends `JSON.stringify(item.input)` (it fails on "inputonly"); try the mutation only temporarily and do not commit it. Then verify it passes with R8.1 in place.

- [x] R10.1 Run every unit test in `thread-activity.spec.ts`, every core test in `thread-activity-line.spec.ts`, `pnpm build:shared && node --test --test-name-pattern "the summary goes to a fallback model with the recent output" packages/pi-sdk-driver/test/thread-activity-summarizer.test.mts`, `pnpm check` and `openspec validate thread-activity-line --strict`. Commit and push.

## Review fix round 3

Review of PR #181 at 5a63d0b6. One BLOCKING finding, accepted. This is the last round. Commit the edits to `design.md` and this `tasks.md` together with the fix.

- [x] R11.1 (finding "a JSON password value with an escaped quote is redacted only in part", rule 4: security. The reviewer showed it in scratch: `JSON.stringify({ password: '"' + "synthetic-tail-456" })` gave `{"password":[redacted]synthetic-tail-456"}`. The cause: the value alternative `"[^"]*"` stops at the escaped quote.) Read a quoted value up to its real closing quote.
  - In `redactSecrets` in `apps/desktop/electron/conversation/thread-activity.ts`, change only the third group of the name rule from `("[^"]*"|'[^']*'|[^\s,;]+)` to `("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+)`. The whole regex becomes `/\b([A-Za-z0-9_.-]*(?:key|token|secret|password|passwd|pwd|auth|credential)[A-Za-z0-9_.-]*)(["']?\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+)/gi`. The replacement stays `"$1$2[redacted]"`.
  - I checked it with node. `{"password":"\"synthetic-tail-456"}` -> `{"password":[redacted]}`. `config {"password": "fake-demo-123"} done` -> `config {"password": [redacted]} done`. `{'api_key':'abc def'}` -> `{'api_key':[redacted]}`. `API_TOKEN=s3cr3tvalue with` -> `API_TOKEN=[redacted] with`. A value ending in an escaped backslash, `{"password":"a\\\\"} after`, -> `{"password":[redacted]} after`.
  - Add the unit test "a quoted secret with an escaped quote is redacted whole" in `apps/desktop/tests/unit/thread-activity.spec.ts`. It calls `activityExcerpt([assistant(JSON.stringify({ password: '"' + "synthetic-tail-456" }))])`. It expects the excerpt to be exactly `Assistant: {"password":[redacted]}`, and not to contain "synthetic-tail-456". Verify that it fails before the regex change and passes after it. Run it with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "a quoted secret with an escaped quote is redacted whole"`.
  - Then run every test in `thread-activity.spec.ts`, `pnpm check` and `openspec validate thread-activity-line --strict`. Commit and push.

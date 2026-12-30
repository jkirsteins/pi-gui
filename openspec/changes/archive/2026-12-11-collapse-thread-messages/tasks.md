# Tasks

Read `design.md` first. It names every file, function, signature and test id. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first desktop test.

Title each test exactly as the `--grep` or `-g` text of its scenario's "Verified by" line.

## 1. The header and its summary

- [ ] 1.1 Rename the functions and types in `apps/desktop/contracts/thread-message.ts` and every import (design D1). Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts` and see it pass.
- [ ] 1.2 Write "the row summary names the sender and the first line" in `apps/desktop/tests/unit/thread-message.spec.ts` (design "Test details"). See it fail. Add `WORKER_RUN_ENDED_PREFIX`, `ThreadMessageSummary` and `summarizeThreadMessage`, and use the prefix in `child-completion-notice.ts` (design D1). Verify the scenario's command passes, and `apps/desktop/tests/unit/child-completion-notice.spec.ts` still passes.

## 2. Delivery

- [ ] 2.1 Write "a parent and its child message each other with the origin header" in `apps/desktop/tests/core/same-project-thread-messages.spec.ts`. Delete "a message within the caller's own worktree is unchanged" from that file. See the new test fail. Implement design D2. Verify the scenario's command passes, and `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "agent message starting with bang is refused"` passes.
- [ ] 2.2 Write "the notice starts with the worker's origin header" in `apps/desktop/tests/core/child-completion-notice.spec.ts`, and change `notices()` there (design "Test details"). See the new test fail. Implement design D3. Verify the scenario's command passes.

## 3. Timeline row

- [ ] 3.1 Write "a message from another thread is a collapsed row, not a user bubble". See it fail. Implement design D4 and D6. Verify the scenario's command passes.
- [ ] 3.2 Write "clicking the row shows the full message as markdown". See it fail. Implement the expand state of design D5. Verify the scenario's command passes.
- [ ] 3.3 Write "the sender in the expanded card opens the sending thread while it exists". See it fail. Implement the thread opening of design D5. Verify the scenario's command passes.

## 4. Queued list

- [ ] 4.1 Write "a queued message from another thread shows one muted line". See it fail. Implement design D7. Verify the scenario's command passes.

## 5. Existing tests and checks

- [ ] 5.1 Update the existing tests listed in design "Test details" ("Existing tests that change"). Run each named core file with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/<file>.spec.ts`, and run the whole of `same-project-thread-messages.spec.ts`, `cross-project-thread-messages.spec.ts` and `child-completion-notice.spec.ts`. Fix only matchers; do not change what a test proves.
- [ ] 5.2 Run `pnpm check` and fix what fails. Run every "Verified by" command of the change once more and report each result.
- [ ] 5.3 Open the app with a lead thread and a worker (`create_child_thread`), and look at the lead's timeline: the worker's report and the "Worker run ended" notice are collapsed rows, a click expands them, and the user's own messages are still bubbles. Take a screenshot of the collapsed and the expanded state and attach both to the pull request.

## Review fix round 1

Findings from the review of PR #86 at `01d00ca6`. All seven are accepted. Finding 2 (a header typed or pasted by a person is drawn as another thread's message) is fixed by new plumbing, as the user asked: a message one thread sends another becomes a pi custom message with its sender in structured details, and nothing decides from text. Read design.md, section "Review fix round 1", first. It holds the spike results and the decisions F1 to F7, and it wins over D1 to D7 where they differ. The contract was rewritten for this round, and the specs hold it:

- thread-message-rows: every requirement now speaks of thread messages. There is a new requirement, "A person's own message is always a bubble", with the scenario "A person's own message that starts with the origin line stays a bubble". The summary requirement takes the sender and status from the recorded details.
- thread-messages: a new requirement, "A thread message is recorded as the app's own message with its sender", with two driver scenarios.
- same-project-threads: in-worktree messages take the background path.
- child-completion-notice: the notice is a thread message, and its scenario also checks the row. "An idle parent is told and starts a run" now says "a thread message from the worker".

R1 and R3 to R6 are as before. R7 gets one more check. R2 is the new plumbing. Do R2 before R7's new check and before R8.

Run the reviewer's script from the worktree root, after R1, R2 and R3, as a check: `NODE_PATH="$PWD/node_modules" node /tmp/pi-pr86-review.CN29Nq/renderer.cjs`. F6 changes `ThreadMessageRow`'s props, so first copy the script to a scratch folder outside the worktree, keep its `root` as the worktree root, and change its `row(title)` to render `<ThreadMessageRow details={{ id: "x", kind: "message", senderWorkspaceId: "a", senderSessionId: "b", project: "Test", title }} text={formatThreadMessage({ project: "Test", threadId: "a:b", title }, "Please take over 4K\\n\\nDetails line 4L")} expanded={false} onToggle={() => {}} canOpenThread={false} />`. Run the copy the same way. All three of its tests must pass: the scheduled style, the long sender, and the attachment test, which renders a user message through `TimelineItem` and passes because no user message is drawn as a row any more.

In this environment, run the driver tests with `env -u PI_GUI_PROCESS_ROLE`. pi-gui's agent threads set that variable, and with it the catalog refuses writes.

- [ ] R1 (finding 1: a long sender hides the preview). Accepted: `.thread-message__sender` has `flex-shrink: 0` and no overflow rule, so a long title pushes the preview to 0px. In `apps/desktop/src/styles/timeline.css`, replace the `.thread-message__sender` rule with:
  ```css
  .thread-message__sender {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 50%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 560;
  }
  ```
  In `.thread-message__preview`, add `flex: 1 1 0;` as its first line. Keep its other lines. In the spike, a 440px column gave the sender 250px right edge inside a 448px row and the preview 192px. No new test: the row's one-line layout is a style detail that no scenario names. Check it with the reviewer's script.
- [ ] R2 (finding 2: a person's text is drawn as another thread's message). Accepted. Fixed by design F1 to F7. Write each test first and see it fail.
  1. R2.1 Shared type and driver types: design F1 and F2. Run `pnpm build:shared`.
  2. R2.2 Write `packages/pi-sdk-driver/test/thread-messages.test.mts` with "a thread message to an idle thread starts a turn and keeps its sender after reopening" and "a running thread takes thread messages as steer and follow-up, each once" (design "Test details (round 1)"). See both fail. Implement design F3. Add the `lastRunOutcome` case to `packages/pi-sdk-driver/test/session-supervisor-utils.test.mts` and see it fail before F3's `lastRunOutcome` change. Verify both scenarios' commands pass, then run `pnpm --filter @pi-gui/pi-sdk-driver test` and fix what fails.
  3. R2.3 Implement design F4 and F5. Change `notices()` and `parentText()` in `apps/desktop/tests/core/child-completion-notice.spec.ts` (design "Test details (round 1)"). Verify `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a parent and its child message each other with the origin header"` passes, and that the whole `child-completion-notice.spec.ts` passes.
  4. R2.4 Write "a person's own message that starts with the origin line stays a bubble" in `apps/desktop/tests/core/same-project-thread-messages.spec.ts` (design "Test details (round 1)"). This is the test of the scenario of the same name. See it fail. Change "the row summary names the sender and the first line" in `apps/desktop/tests/unit/thread-message.spec.ts` to the new signature and see it fail. Implement design F6. Verify both scenarios' commands pass, and that "a message from another thread is a collapsed row, not a user bubble", "clicking the row shows the full message as markdown", "the sender in the expanded card opens the sending thread while it exists" and "a queued message from another thread shows one muted line" pass.
- [ ] R3 (finding 3: scheduled origin lost its style). Accepted: the diff to `apps/desktop/src/styles/scheduled-tasks.css` removed the rule body and left `.timeline-item__scheduled-origin,` as a selector of `.chat-header__menu-wrap`. Replace the dangling `.timeline-item__scheduled-origin,` line with:
  ```css
  .timeline-item__scheduled-origin {
    color: var(--muted-subtle);
    font-size: 11px;
    font-weight: 560;
    letter-spacing: 0.04em;
  }
  ```
  Leave `.chat-header__menu-wrap` with its own rule as on `jk`. Check it with the reviewer's script (its "scheduled marker preserves its base text style" test compares the style with `origin/jk`).
- [ ] R4 (finding 4: the markdown check passes with the second paragraph hidden). Accepted: the test checks only the `strong` text, not that it is visible or that its paragraph is complete. The scenario says the body "shows" both. In "clicking the row shows the full message as markdown", after `await expect(body).toContainText("Please take over 4K");`, add `const second = body.locator("p", { hasText: "Details" });`, `await expect(second).toBeVisible();`, `await expect(second).toHaveText("Details bold 4M line");` and `await expect(second.locator("strong")).toBeVisible();`. Keep the existing `strong` text check. Verify the scenario's command passes.
- [ ] R5 (finding 5: archive through IPC). Accepted: the test calls `piApp.archiveSession`, and `tests/AGENTS.md` asks for the visible surface. `s.archive(title)` in the same file already clicks the sidebar's Archive button, and "archived threads in sibling worktrees are not listed" uses it on a worktree thread. In "the sender in the expanded card opens the sending thread while it exists", replace the `s.window.evaluate(... archiveSession ...)` line with `await s.archive(SENDER_TITLE);`. Then wait with `expect.poll` until the caller's session in `getDesktopState(s.window)` has `archivedAt`, as that other test does, before `openReceiver(s)`. Verify the scenario's command passes.
- [ ] R6 (finding 6: the parent/child test does not check which session received each message). Accepted: `receivedByModel` searches every request, so a swapped delivery passes. The scripted server records each request's `sessionId` (`tests/helpers/scripted-openai-server.ts`, `ScriptedChatRequest.sessionId`), and `archived-schedules-removed.spec.ts` already compares it with the app's session id. In `same-project-thread-messages.spec.ts`, add a helper next to `receivedByModel`:
  ```ts
  function receivedInSession(
    server: {
      requests: readonly {
        sessionId?: string;
        toolNames: readonly string[];
        messages: readonly { role: string; content: string }[];
      }[];
    },
    sessionId: string,
    tail: string,
  ) {
    return server.requests
      .filter((r) => r.sessionId === sessionId && r.toolNames.includes("send_message_to_thread"))
      .flatMap((r) => r.messages)
      .find((m) => m.role === "user" && m.content.endsWith(tail))?.content;
  }
  ```
  In "a parent and its child message each other with the origin header", read the child record and `childRef` from `getDesktopState` before the first send. Replace each `receivedByModel(s.server, "Child task 4D")` with `receivedInSession(s.server, childRef.sessionId, "Child task 4D")`, and each `receivedByModel(s.server, "Child report 5E")` with `receivedInSession(s.server, parent.sessionId, "Child report 5E")`. Keep the exact `toBe` comparisons. Verify the scenario's command passes.
- [ ] R7 (finding 7: the notice test has no parent turn and a loose request search). Accepted: the scenario's WHEN has the parent's turn end before the child's run ends. The test calls `create_child_thread` through the harness, so the parent never runs. Its final search also takes any request whose first user message lacks the child prefix. Rewrite "the notice starts with the worker's origin header" in `apps/desktop/tests/core/child-completion-notice.spec.ts` on the pattern of "an idle parent is told when its worker finishes without reporting":
  - `const ask = "Delegate the header job 6H.";`, `const brief = \`${CHILD} header 6H\`;`, `const childMayReply = deferred();`.
  - The server's `child` handler awaits `childMayReply.promise`, then returns `{ text: "Header reply 6H" }`. The `parent` handler is the same as in that test: `create_child_thread` with `brief` when the last user message is `ask`, and `{ text: "Delegated." }` after the tool result.
  - The user sends `ask` from the composer. Wait for "Delegated." in `parentText(rig)`, for one orchestration child, and for the parent session's status `"idle"`. Then call `childMayReply.resolve()`.
  - `const text = await expectOneNoticeWith(rig, "Header reply 6H");`. Build `header` as today. Expect `text.startsWith(\`${header}${NOTICE}\`)` to be true.
  - Then poll until `server.requests.some((request) => firstUser(request) === ask && lastUser(request) === text)` is true.
  - Call `childMayReply.resolve()` again in `finally`, before closing.
  - Then `await select(rig, rig.parent)` and `await waitForTimelineLayout(rig.window)`, and expect `rig.window.getByTestId("transcript").getByTestId("thread-message-preview")` to have the text `Run ended: completed`. This check needs R2.
    Verify the scenario's command passes.
- [ ] R8 Run `pnpm check`. Run the reviewer's `renderer.cjs` as above. Run `pnpm --filter @pi-gui/pi-sdk-driver test`. Run the whole of `same-project-thread-messages.spec.ts`, `cross-project-thread-messages.spec.ts` and `child-completion-notice.spec.ts`, and the files listed in task 5.1, with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <files>`. Fix only matchers in tests that are not this change's. Run every "Verified by" command of the change and report each result.

## Review fix round 2

Findings from the review of PR #86 at `1ac7c504` (review log section "Fix round 1 at 1ac7c504"). All three are accepted. S1's test checks a new AND line in thread-message-rows / "A queued message from another thread shows one muted line". The spec now holds that line, so every task here can start now. The line was worded to match what the app really does after Steer: the app's queued list shows only follow-up rows (`resolveQueuedComposerMessages` in `apps/desktop/electron/application/app-store.ts` filters `mode === "followUp"`), so a steered message leaves the list at once. The driver still holds it and pi delivers it after the current model call. The designer's spikes confirmed both: `/tmp/spike-pr86-r2/ui/steer-stays.spec.ts` (real Electron app) and `/tmp/spike-thread-custom/steer-queue.test.mts` (driver). Once S1 is fixed, a steered thread message shows nothing until pi delivers it, and then it shows as its row. The designer's spikes are in `/tmp/spike-pr86-r2`: each fix passes on the PR's code with the fix, and fails on the reviewer's mutant or on the unchanged code.

- [ ] S1 (finding 1: Steer on a queued thread message draws it as the person's bubble). Accepted: `steerQueuedComposerMessage` in `apps/desktop/electron/conversation/app-store-composer.ts` calls `appendQueuedUserMessage` for every steered row, so a thread message gets an optimistic user bubble before delivery. The round-1 guard only covers the driver's `queuedMessageStarted` event. Rule: a thread message reaches the transcript only as the driver's custom item, never as an app-made user row.
  1. In `apps/desktop/electron/conversation/app-store-timeline.ts`, `appendQueuedUserMessage`: add `if (message.threadMessage) return;` as its first line, with the comment `// A thread message reaches the transcript only as the driver's custom item.` This covers every caller in one place: the `queuedMessageStarted` case, `steerQueuedComposerMessage`, and the steer branch of `submitComposerToSession`.
  2. In the same file, case `"queuedMessageStarted"`: remove the round-1 `if (!event.message.threadMessage)` guard and its comment, and call `appendQueuedUserMessage(transcriptCache, event.sessionRef, event.message);` directly.
  3. Leave `steerQueuedComposerMessage` as it is. On a failed steer, `removeOptimisticQueuedUserMessage` filters by the queued id and finds nothing, which is correct.
     Spike: `/tmp/spike-pr86-r2/steer-probe.cjs`, run from a scratch copy, calls the real `steerQueuedComposerMessage` once for a queued thread message and once for a person's queued message. It counts the user message items in each published transcript. Unchanged code: thread 1, person 1 (exit 1). With steps 1 and 2 applied: thread 0, person 1 (exit 0).
  4. Test, for the new AND line: in `apps/desktop/tests/core/same-project-thread-messages.spec.ts`, at the end of "a queued message from another thread shows one muted line":
     - Record `const requestsBefore = s.server.requests.length;`.
     - Click the row's `Steer` button (`row.getByRole("button", { name: "Steer", exact: true })`).
     - Wait until `s.window.getByTestId("queued-composer-message")` has count 0. The row leaves only after `replaceQueuedMessages` returned and the state was refreshed. The old code published its bubble before that call, so waiting for this is enough.
     - Call `waitForTimelineLayout(s.window)`.
     - Expect `(await getSelectedTranscript(s.window))?.transcript` to hold no item with `kind === "message"`, `role === "user"` and text containing "Queued hand-over 9T".
     - Expect the transcript to have no `.timeline-item__bubble` with that text.
     - Expect `s.server.pendingRequestCount()` to be greater than 0, and `s.server.requests.length` to equal `requestsBefore`, so the model has not answered.
       See the test fail without steps 1 and 2, then pass. Verify the scenario's command passes.
- [ ] S2 (finding 2: the idle/reopen driver test checks the queued item only by id). Accepted: the scenario says both items keep "the details they were sent with", but the test compares the second item's id only, live and after reopening. In `packages/pi-sdk-driver/test/thread-messages.test.mts`, "a thread message to an idle thread starts a turn and keeps its sender after reopening":
  1. Replace the live lines `custom = messagesOf(transcript); assert.equal(custom.length, 2); assert.equal((custom[1]!.threadMessage as { id: string }).id, "q2");` with:
     ```ts
     const expected = [
       { customType: "pi-gui.thread-message", text: t1, threadMessage: d1 },
       { customType: "pi-gui.thread-message", text: t2, threadMessage: { ...d1, id: "q2" } },
     ];
     const projected = (items: ReturnType<typeof messagesOf>) =>
       items.map(({ customType, text, threadMessage }) => ({ customType, text, threadMessage }));
     custom = messagesOf(transcript);
     assert.deepEqual(projected(custom), expected);
     ```
  2. Replace the three reload lines after `const reloaded = ...` with `assert.deepEqual(projected(reloaded), expected);`.
     Spike: `/tmp/spike-pr86-r2/strong.test.mts` (this change on the worktree's built driver) passes. `strong-mutant.test.mts` (the same test with the reviewer's `getTranscript` patch) fails. Verify the scenario's command passes.
- [ ] S3 (finding 3: the summary test cannot tell recorded fields from text). Accepted: in every case the text header and the notice's own status line match the recorded details. In `apps/desktop/tests/unit/thread-message.spec.ts`, "the row summary names the sender and the first line", keep case 1 as it is and change:
  1. Case 2: the text is `formatThreadMessage({ project: "gamma", threadId: "x:y", title: "Header title" }, "Body")`, with the recorded details still project "beta" and no title. Expect only `.sender` to be `"From project beta"`.
  2. Case 3: the text is `buildChildCompletionNotice({ title: "Worker 2", childThreadId: "c-1", status: "completed", finalReply: "Done.\nStatus: completed" })` with no origin header. The recorded details are still `kind: "run-ended"`, `status: "failed"`, `title: "Worker 2"`. Expect `{ sender: "From thread Worker 2", preview: "Run ended: failed" }`.
     The scenario's WHEN says nothing about the text of case 2. For case 3 it requires only the title "Worker 2", the recorded status "failed" and a final reply holding `Status: completed`, so both changes stay inside its wording. Spike: `/tmp/spike-pr86-r2/summary-body.ts` holds these cases. On the real module it passes (`real.spec.ts`). It fails on the reviewer's text-reading `text-summary.ts` at case 2 (`mutant.spec.ts`). It fails at case 3 on a mutant that takes the sender from details but the status from text (`status-mutant.spec.ts`). Verify the scenario's command passes.
- [ ] S5 (design check: the "Worked for" turn of a thread message had no scenario). New scenario "A message from another thread starts its own Worked for turn" (thread-message-rows). The code already does this (`startsTurn` in `timeline-turns.ts`); only the test is new. In `apps/desktop/tests/unit/timeline-turns.spec.ts`, write "a message from another thread starts its own Worked for turn":
  - Build the transcript `[message("u1", "user", 0), message("a1", "assistant", 5), C, tool("t1", 23), message("a2", "assistant", 30)]`. Use the file's own helpers. `C` is `{ kind: "custom", id: "c1", customType: "pi-gui.thread-message", text: "report", createdAt: at(20), threadMessage: { id: "m", kind: "message", senderWorkspaceId: "w", senderSessionId: "s", project: "p", title: "Worker" } }`.
  - Expect `ids(transcript)` to equal `["u1", "turn-marker:u1", "a1", "c1", "t1", "turn-marker:c1", "a2"]`.
    The designer's spike `/tmp/spike-pr86-r3/new.spec.ts` passes on the PR's `timeline-turns.ts`. `old.spec.ts` (the same test on `origin/jk`'s file) fails. To see it fail, change `startsTurn` back to user messages only, then restore it. Verify the scenario's command passes.
- [ ] S6 (design check: no scenario showed an in-worktree message keeps the receiver's draft). New scenario "A message within the caller's own worktree keeps the receiver's draft" (same-project-threads). The code already does this: every target uses `deliverBackgroundInstruction`, and the old composer path deleted the draft in `sendMessageToSession`. Only the test is new. In `apps/desktop/tests/core/same-project-thread-messages.spec.ts`, write "a message within the caller's own worktree keeps the receiver's draft", on the pattern of "a message reaches a thread in a sibling worktree and keeps its draft":
  - `const { caller } = await threadsInWorktrees(s);`
  - `const receiver = await s.thread(s.worktreeA.id, "Same worktree receiver");`
  - `await s.select("Same worktree receiver");`, then fill the composer with "Half-typed note 3L".
  - Find the receiver in `list_threads` from `caller`, and expect its relationship to be `workspace`.
  - Send it "Same worktree hello 3M" with `send_message_to_thread`, and expect no error.
  - Poll until `receivedInSession(s.server, receiver.sessionId, "Same worktree hello 3M")` is defined.
  - Expect `s.window.getByTestId("composer")` to have the value "Half-typed note 3L".
    To see it fail, call `store.submitComposerToSession` for that target in `sendMessageToThreadToolResult` once, by hand, then restore the code. Verify the scenario's command passes.
- [ ] S7 (design check: the unanswered-input reading had no scenario). New scenario "A thread message after a finished reply leaves the run incomplete" (thread-messages). Its test already exists: "lastRunOutcome reports how the newest assistant reply ended" in `packages/pi-sdk-driver/test/session-supervisor-utils.test.mts`, with the thread-message case and the other-custom-type case. Nothing to write. Verify the scenario's command passes, with `env -u PI_GUI_PROCESS_ROLE`.
- [ ] S8 (design check: no scenario showed that a queued thread message has no Edit button). New AND line "the row has no Edit button" in thread-message-rows / "A queued message from another thread shows one muted line", before the Steer line. The code already hides Edit (`queued-composer-messages.tsx`, `message.threadMessage`). The designer checked it on the built app with `/tmp/spike-pr86-r2/ui/steer-stays.spec.ts`: the thread row had 0 Edit buttons and 1 Steer button, and a person's queued row had 1 Edit button. In "a queued message from another thread shows one muted line", right after the existing class and text checks and before the Steer click of S1 step 4, add `await expect(row.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);`. To see it fail, remove `|| message.threadMessage` from the Edit condition once, then restore it. Verify the scenario's command passes.
- [ ] S4 Run `pnpm check`. Run `pnpm --filter @pi-gui/pi-sdk-driver test` with `env -u PI_GUI_PROCESS_ROLE`. Run the whole of `same-project-thread-messages.spec.ts` and `child-completion-notice.spec.ts` with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <files>`. Run every "Verified by" command of the change and report each result.

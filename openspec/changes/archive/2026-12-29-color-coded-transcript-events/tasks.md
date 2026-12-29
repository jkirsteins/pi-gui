## 1. Prepare

- [x] 1.1 Merge `origin/jk` into the task branch before any other work. Merge, never rebase. The branch is about 1900 commits behind, and the files named here exist only on `jk`.

## 2. Tests first

- [x] 2.1 Write `apps/desktop/tests/core/transcript-event-boxes.spec.ts` with its two scenarios. Seed the saved threads with `SessionManager`, as `seedNamedTextSessionFixture` does.
- [x] 2.2 Add "event box text is readable in every preset" to `apps/desktop/tests/unit/theme.spec.ts`.
- [x] 2.3 Write `apps/desktop/tests/unit/workflow-tool-results.spec.ts` and `plugins/lifecycle/test/tool-errors.test.ts`.
- [x] 2.4 Update the tests of the four modified specs: `lead-decisions.spec.ts`, `epic-workflow.spec.ts` and `question-records.spec.ts`. The test for the collapsed thread message row stays as it is.

## 3. Tool results and transcript

- [x] 3.1 Set `details.error` on every refusal of `answer_subtask_question` and `update_epic_plan` in `workflow-runtime.ts`.
- [x] 3.2 Do the same for `set_stage` and `amend_contract` in `plugins/lifecycle/extensions/lifecycle.ts`. Read every return of both.
- [x] 3.3 Put the tool call id in `details.toolCallId` of both answer entries. Pass it on in `customMessageTranscriptItem` as the optional `toolCallId` of `SessionTranscriptCustomMessage`.

## 4. The box

- [x] 4.1 Add the four `--event-*-bg` tokens to `deriveThemeTokens`.
- [x] 4.2 Add the function that maps an item to its kind, label, preview and failure (design.md decisions 2, 3 and 5).
- [x] 4.3 Add `EventBox` and its styles. Move thread messages, decisions, question records, notes and the seven tool calls onto it. Remove the styles that are no longer used.
- [x] 4.4 Keep one set of expanded ids in `conversation-timeline.tsx`.
- [x] 4.5 Drop an `answer_subtask_question` call that an entry names, in the timeline rows only.
- [x] 4.6 Update `estimateRowHeight` for collapsed boxes and for a box with a failure text, and `sameRowContent` when an item's drawn content depends on a new field.

## 5. Finish

- [x] 5.1 Fix other desktop tests that read a decision, a note or one of the seven tool rows without a click. Check `extension-custom-messages`, `extension-cards`, `merge-card`, `merge-queue`, `sidebar-quick-answers`, `start-thread-tool`, `sub-thread-cards`, `task-kind-chip`, `thread-pause`, `runtime-process`, `tool-progress` and `production/ios-app`.
- [x] 5.2 Run every "Verified by" command of this change, then the repository's lint, format and type checks.
- [x] 5.3 Use the app with a real workflow thread. Take one light and one dark screenshot for the pull request.

## Review fix round 1

Point the implementer at this section. Make the changes in this order and commit them with the spec edits of this round (`specs/transcript-event-boxes/spec.md`, `design.md`).

- [x] R1.1 (rule 1, demonstrated defect) A long question heading pushes the outcome out of the header.
  - Cause: `question-record.tsx` puts the heading and the outcome (or "Waiting for your answer") together inside `EventBox`'s `preview`. `.event-box__preview` is one `nowrap` span with `overflow: hidden`, so a long heading clips the outcome, collapsed and expanded.
  - Fix: add an optional prop `trailing?: ReactNode` to `EventBox` in `apps/desktop/src/features/conversation/event-box.tsx`. Render it right after the preview span as `<span className="event-box__trailing">{trailing}</span>` only when it is given, before the running span. In `apps/desktop/src/styles/timeline.css` add `.event-box__trailing { flex: 0 0 auto; margin-left: 12px; font-size: 12px; white-space: nowrap; }`. In `question-record.tsx`, pass only `headingText` as `preview` in both branches. Pass the `question-record__outcome` span as `trailing` in the closed branch and the `question-record__waiting` span as `trailing` in the open branch, with their test ids unchanged. Remove `margin-left` and `font-size` from the `.question-record__outcome, .question-record__waiting` rule, because `.event-box__trailing` now sets them.
  - Test: add `test("a long question heading keeps its outcome in view", ...)` to `apps/desktop/tests/core/transcript-event-boxes.spec.ts`. Use `openSavedThread` with one `pi-gui.question` entry, seeded the same way as in the first test, whose title is "Long heading " repeated 40 times and whose outcome picks "Blue". Read the bounding boxes of `question-record-outcome` and of `question-record-toggle`. Expect the outcome's right edge to be at most the toggle's right edge, and its left edge to be at least the toggle's left edge. Click the toggle and check the same again. Before the fix the outcome starts at x=1357, right of the toggle, which clips at about x=1130, so the test fails.
  - Verify: run this test, and the `user-questions` scenario's `Verified by` command (`question-records.spec.ts`).

- [x] R1.2 (rule 5, `apps/desktop/AGENTS.md`: "Do not raise a count in `scripts/client-core-ratchet.json`") Four ratchet counts went up, and the de-duplication of answers is a decision in the window's TypeScript.
  - `apps/desktop/contracts/client-core.ts` (7 -> 6): in `crates/pi-client-wasm/src/lib.rs` change `event_view` to return `String`, and return the text `null` when `events::view_json(item)` gives `None` (`events::view_json(item).unwrap_or_else(|| "null".to_owned())`). Update its doc comment. In `client-core.ts`, write `eventView` as `return JSON.parse(coreEventView(JSON.stringify(item))) as EventView | null;`, with the return type `EventView | null`. In `timeline-events.ts`, change the return types of `customEvent` and `toolEvent` to `EventView | null`, and in `toolEvent` return `null` instead of `undefined`. Fix every caller's type that names `undefined` for these.
  - `timeline-item.tsx` (96 -> 94): at the top of `TimelineItem`, before the `switch`, add `const expanded = expandedIds?.has(item.id) === true;`. Every display item has an `id`. Delete the two `const expanded = expandedIds?.has(item.id) ?? false;` lines in the `tool` and `custom` cases, and use the new one.
  - `timeline-layout.ts` (68 -> 66): set the `tool` case of `estimateRowHeight` back to `return 52;`, as on `origin/jk`. Remove the `toolEvent` import. Keep `EVENT_BOX_HEIGHT` for the custom and question cases. A wrong estimate is an accepted risk in the review bar, and the row is measured once drawn.
  - `timeline-turns.ts` (44 -> 39): restore `buildDisplayTimelineItems` to its `origin/jk` text. Remove `answerCalls`, and set `hidden` back to `item.kind === "question" && !item.outcome && !isOpen(item)`.
  - Move the de-duplication into the main process, in `apps/desktop/electron/conversation/app-store-timeline.ts`:
    - In `timelineFromDriverTranscript`, build `const named = new Set(items.flatMap((item) => (item.kind === "custom" && item.toolCallId ? [item.toolCallId] : [])));` and filter out every item with `item.kind === "tool" && named.has(item.callId)` before the existing `map`.
    - In `applyTimelineEvent`, case `transcriptItemAppended`, right after the `shell` branch, add: when `event.item.kind === "custom"` and `event.item.toolCallId` is set, find the index of the item with `kind === "tool"` and that `callId`, and remove it with `splice` when found. Then go on as today.
    - At the start of `upsertToolRow`, return without a change when `transcript.some((item) => item.kind === "custom" && item.toolCallId === callId)`. Then a `toolFinished` or `toolUpdated` event that arrives after the entry does not add the row again.
  - Test: add `apps/desktop/tests/unit/answer-call-dedupe.spec.ts` with `test("a call its entry names is left out, saved and live", ...)`. (1) `timelineFromDriverTranscript` over a tool item `answer_subtask_question` with call id "c1", a custom `workflow-answer` item with `toolCallId` "c1", and a tool item `answer_subtask_question` with call id "c2" gives no tool item "c1", one tool item "c2" and the custom item. (2) `applyTimelineEvent` with `toolStarted` "c1", then `transcriptItemAppended` of that custom item, then `toolFinished` "c1" leaves a transcript with the custom item and no tool item "c1". Build the runtime state the same way `tests/unit/run-start-time.spec.ts` does. Both parts fail today: on this branch the main process keeps the tool item.
  - Then run `node scripts/check-client-core-owner.mjs --area ratchet --write` and check that `scripts/client-core-ratchet.json` now has the four files at 6, 94, 66 and 39, at or below `origin/jk`, and that no other existing file went up compared with `origin/jk`. Run `node scripts/check-client-core-owner.mjs` with no flag. It must pass.
  - Verify: run the `epic-workflow` scenario "a lead's question is answered through the workflow thread", which covers the live path, and the new unit test.

- [x] R1.3 (rule 3, the review bar names "the right icon" for each kind) The first scenario's test only checks that an icon exists.
  - Fix in `apps/desktop/tests/core/transcript-event-boxes.spec.ts`, test "every event is a collapsed box of its kind": at the top of the file, read `apps/desktop/src/ui/icons.tsx` with `readFileSync`. For each of `ChatIcon`, `CheckIcon`, `PencilIcon` and `BellIcon`, take the first `d="..."` value after `export function <Name>(` with a regular expression. Build `const ICON_PATH = { thread: <ChatIcon d>, decision: <CheckIcon d>, question: <PencilIcon d>, system: <BellIcon d> }`. In the `evaluateAll` call, replace `icon: element.querySelector(".event-box__icon svg") !== null` with `icon: element.querySelector(".event-box__icon svg path")?.getAttribute("d") ?? null`. Expect each box's `icon` to equal `ICON_PATH[kind]`, in place of `icon: true`.
  - Why it fails before the fix: with the thread icon set to `BellIcon`, the thread boxes show the bell's path, not the chat path.
  - No product code changes.

- [x] R1.4 (rule 3, the requirement limits the collapsed reason to four lines) The failure test still passes with an eight-line clamp.
  - Contract change: the scenario "A failed call shows its reason while collapsed" now says that "Gate line 1" to "Gate line 4" are in view and "Gate line 5" to "Gate line 10" are not. The `Verified by` command is unchanged.
  - Fix in `apps/desktop/tests/core/transcript-event-boxes.spec.ts`, test "a failed call shows its reason while collapsed": replace the two checks `inView("Gate line 1")` true and `inView("Gate line 10")` false with a loop. Lines 1 to 4 must be in view and lines 5 to 10 must not. Keep the check after the click. Keep the `inView` helper as it is: `indexOf` finds the first match, and "Gate line 1" comes before "Gate line 10" in the text.
  - Why it fails before the fix: with a clamp of 8, "Gate line 5" is in view. With a clamp of 3, "Gate line 4" is not.
  - No product code changes.

Refuted: none.

## Review fix round 2

- [x] R2.1 (rule 1, demonstrated defect, and the design's "The phone projection does not change") The round 1 filter runs on the shared transcript cache. So it also removes the `answer_subtask_question` call from the phone, and the phone does not project a `workflow-answer` entry. A passed-on answer then leaves no entry on the phone.
  - Fix, part 1. In `apps/desktop/electron/conversation/app-store-timeline.ts`, undo all three round 1 changes:
    - In `timelineFromDriverTranscript`, remove `named` and `shown`, and map over `items` as on `origin/jk`.
    - In `applyTimelineEvent`, case `transcriptItemAppended`, remove the block that splices out the tool item an entry names.
    - In `upsertToolRow`, remove the early return when a custom item names the call.
    - The cache then holds every tool call, as on `origin/jk`.
  - Fix, part 2. Drop the call only in the desktop projection. In `apps/desktop/electron/application/app-store-utils.ts`, inside `transcriptForWindow`, in the branch that builds `result` when it is not cached:
    - Build `const named = new Set(transcript.flatMap((message) => (message.kind === "custom" && message.toolCallId ? [message.toolCallId] : [])));`.
    - Set `result = transcript.filter((message) => message.kind !== "tool" || !named.has(message.callId)).map((message) => messageForWindow(sessionRef, message));`.
    - Add the comment `// An answer's entry names its tool call, so the window shows that answer once. The phone keeps the call.`
    - The `WeakMap` cache keyed by the transcript array stays, so the filter runs once per new transcript array. `buildSelectedTranscriptRecord` is the only place that sends a transcript to the window, and it already calls `transcriptForWindow`.
    - The file is main-process code, so it is not in the ratchet. No count in `scripts/client-core-ratchet.json` changes, and no decision goes back into window TypeScript.
  - Test: rewrite `apps/desktop/tests/unit/answer-call-dedupe.spec.ts` as one test, `test("a call its entry names is left out of the window transcript only, saved and live", ...)`. Keep the existing `call`, `entry` and `callIds` helpers and the runtime state set-up.
    - (1) Saved: `const saved = timelineFromDriverTranscript([call("c1"), entry, call("c2")], new Map())`. Expect `callIds(saved)` to equal `["c1", "c2"]`. Expect `callIds(transcriptForWindow(sessionRef, saved))` to equal `["c2"]`, with the custom item still in that result. Expect `projectTranscript(saved, "idle").filter((e) => e.kind === EntryKind.Tool)` to have length 2, one entry for each call. Import `EntryKind` from the same module that `phone-projection.ts` imports it from. Before the fix the length is 1.
    - (2) Live: send `toolStarted` "c1" (tool `answer_subtask_question`), then `transcriptItemAppended` with `entry`, then `toolFinished` "c1" with success, through `applyTimelineEvent`. Expect the cache to hold a tool item "c1" with status "success". Expect `transcriptForWindow(sessionRef, cache)` to have no tool item "c1".
    - Why it fails before the fix: on head `8adfcbba9`, `saved` has no call "c1", so `callIds(saved)` is `["c2"]` and the phone projection has no entry for "c1". The live cache also has no tool item "c1".
  - Verify: run this unit test, the `epic-workflow` scenario "a lead's question is answered through the workflow thread" (the desktop shows the answer once), `node scripts/check-client-core-owner.mjs`, and the existing phone projection unit tests: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts`.

Refuted: none. The contract does not change. No scenario text and no Verified by command changes. design.md decision 6 now says where the de-duplication happens.

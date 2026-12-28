## 1. Prepare

- [ ] 1.1 Merge `origin/jk` into the task branch before any other work. Merge, never rebase. The branch is about 1900 commits behind, and the files named here exist only on `jk`.

## 2. Tests first

- [ ] 2.1 Write `apps/desktop/tests/core/transcript-event-boxes.spec.ts` with its two scenarios. Seed the saved threads with `SessionManager`, as `seedNamedTextSessionFixture` does.
- [ ] 2.2 Add "event box text is readable in every preset" to `apps/desktop/tests/unit/theme.spec.ts`.
- [ ] 2.3 Write `apps/desktop/tests/unit/workflow-tool-results.spec.ts` and `plugins/lifecycle/test/tool-errors.test.ts`.
- [ ] 2.4 Update the tests of the four modified specs: `lead-decisions.spec.ts`, `epic-workflow.spec.ts` and `question-records.spec.ts`. The test for the collapsed thread message row stays as it is.

## 3. Tool results and transcript

- [ ] 3.1 Set `details.error` on every refusal of `answer_subtask_question` and `update_epic_plan` in `workflow-runtime.ts`.
- [ ] 3.2 Do the same for `set_stage` and `amend_contract` in `plugins/lifecycle/extensions/lifecycle.ts`. Read every return of both.
- [ ] 3.3 Put the tool call id in `details.toolCallId` of both answer entries. Pass it on in `customMessageTranscriptItem` as the optional `toolCallId` of `SessionTranscriptCustomMessage`.

## 4. The box

- [ ] 4.1 Add the four `--event-*-bg` tokens to `deriveThemeTokens`.
- [ ] 4.2 Add the function that maps an item to its kind, label, preview and failure (design.md decisions 2, 3 and 5).
- [ ] 4.3 Add `EventBox` and its styles. Move thread messages, decisions, question records, notes and the seven tool calls onto it. Remove the styles that are no longer used.
- [ ] 4.4 Keep one set of expanded ids in `conversation-timeline.tsx`.
- [ ] 4.5 Drop an `answer_subtask_question` call that an entry names, in the timeline rows only.
- [ ] 4.6 Update `estimateRowHeight` for collapsed boxes and for a box with a failure text, and `sameRowContent` when an item's drawn content depends on a new field.

## 5. Finish

- [ ] 5.1 Fix other desktop tests that read a decision, a note or one of the seven tool rows without a click. Check `extension-custom-messages`, `extension-cards`, `merge-card`, `merge-queue`, `sidebar-quick-answers`, `start-thread-tool`, `sub-thread-cards`, `task-kind-chip`, `thread-pause`, `runtime-process`, `tool-progress` and `production/ios-app`.
- [ ] 5.2 Run every "Verified by" command of this change, then the repository's lint, format and type checks.
- [ ] 5.3 Use the app with a real workflow thread. Take one light and one dark screenshot for the pull request.

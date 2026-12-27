## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Read `max` of `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs`. It should be 14. If it is 15 or more, use the next free number for every "15" of this change (specs, design, tests) and tell the lead. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree. It has no `node_modules` yet.

## 1. The decision type (design decision 7)

- [x] 1.1 In `apps/desktop/tests/unit/lead-decision-settings.spec.ts`, change "a thread follows the project default until the user pins a type" to expect 12 types, 11 of them "ask", and `DECISION_DEFAULTS.subthread_card` "ask". Run it and see it fail.
- [x] 1.2 Add `subthread_card` ("Sub-thread cards", default "ask") after `subtask_question` in `apps/desktop/contracts/lead-decisions.ts` and in `plugins/lifecycle/src/decisions.ts`.
- [x] 1.3 Run the scenario's `Verified by` command and `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts`. Commit with `openspec/changes/sub-thread-cards-reach-entry-point/` and push. Open the draft pull request.

## 2. Routing and drawn cards (design decisions 1, 2, 3 and 4)

- [x] 2.1 Write `apps/desktop/tests/unit/sub-thread-cards.spec.ts` with "a sub-thread card shows at its entry point". Build the state like `apps/desktop/tests/unit/workflow-cards.spec.ts`; put T, R and H in a workspace with `kind: "worktree"` and `usesOpenSpec: true`, and use `buildThreadSidebarModel` for the waiting mark. Run it and see it fail.
- [x] 2.2 Move `workflowLeadOf` to `apps/desktop/contracts/task-threads.ts` and update its importers. Add `CardRoute` and `cardRoute`, widen `CardState`, add `ThreadCard.from`, and change `threadCards` as decision 4 says.
- [x] 2.3 Draw `from` in `question-card.tsx` and `extension-session-ui.tsx` with the test id `question-card-from`.
- [x] 2.4 Run the scenario command, the whole `apps/desktop/tests/unit/workflow-cards.spec.ts`, `apps/desktop/tests/unit/thread-groups.spec.ts` and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 3. Main: relay, records and answers (design decisions 5 and 6)

- [x] 3.1 In `apps/desktop/tests/unit/sub-thread-cards.spec.ts`, write "sub-thread cards are relayed once and answered only from their entry point". Give the fake host `openDialogThreads` and `cardRoute`; its `cardRoute` calls the contract `cardRoute` with a fake state that holds the scenario's threads, links, workflow and settings. Run it and see it fail.
- [x] 3.2 Add `from` to the question records in `packages/session-driver` and `packages/pi-sdk-driver`, and draw it in `question-record.tsx` with the test id `question-record-from`.
- [x] 3.3 Change `WorkflowOwnerHost`, `relayQuestions`, `mirrorQuestions`, `mirrorOutcome` and `answerQuestion` in `app-store-workflows.ts`, add `subThreadCardNotice`, and wire the host in `app-store.ts`. Change `answerRecord`, the reply and the description in `workflow-runtime.ts`.
- [x] 3.4 Update the fake hosts in `apps/desktop/tests/unit/workflow-questions.spec.ts` to the new host (no `workflowDecisions`; `openDialogThreads` and `cardRoute` instead) and the renamed functions. Do not change any scenario's text or `Verified by` command.
- [x] 3.5 Run the scenario command, the whole `apps/desktop/tests/unit/workflow-questions.spec.ts`, `apps/desktop/tests/unit/workflow-agent.spec.ts` and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 4. The real desktop app (decisions 1 to 8)

- [x] 4.1 Write `apps/desktop/tests/core/sub-thread-cards.spec.ts` with "a worker's forced git card is answered in the lead thread", "on lead decides the task lead answers a worker's forced git card" and "a worker's card open at a restart shows in the lead again". Use the rig of `apps/desktop/tests/core/task-pills.spec.ts` (`startStopWorkRig`, a project with OpenSpec, `startTaskThread`, `child`). The reviewer's scripted reply is the tool call `bash` with `{ "command": "git add -f notes.md && echo staged-notes" }`; in the first scenario, after that tool result, it calls `bash` with `{ "command": "git add -f other.md && echo staged-other" }`. Write `notes.md` and `other.md` in the reviewer's worktree first. Set the project default through the store function the Settings page uses. For the restart, close the harness and start a new rig with the same `userDataDir`. Run them and see them fail.
- [x] 4.2 In `apps/desktop/tests/core/epic-workflow.spec.ts`, write "a helper's forced git card in an epic is answered in the workflow thread". Create the implementer and the helper with `create_child_thread` through `runOrchestrationRuntimeTool`, and extend the scripted server so the helper's brief gets the `bash` tool call. Run it and see it fail.
- [x] 4.3 Make the four tests pass. Then run these existing tests: in `epic-workflow.spec.ts` "a lead's question is answered through the workflow thread", "a lead's cards are answered in the workflow thread" and "a lead thread shows no card and no waiting mark"; in `task-pills.spec.ts` "a worker's question card is answerable from its pill"; in `runtime-process.spec.ts` "an agent's forced git command asks the user and runs only after Allow once"; and `reask-after-restart.spec.ts`. Check the lead thread's copy and its label in the running app. Commit and push.

## 5. Protocol version 15 (design decision 9)

- [x] 5.1 Write `crates/pi-remote-protocol/tests/subthread_cards.rs` with `subthread_cards_and_the_raising_thread_label_have_the_documented_json`. Change the last asserts of `merge_queue_and_its_actions_have_the_documented_json` as its reworded scenario says. Run the new test and see it fail.
- [x] 5.2 Add the version, the constant, the `SubthreadCard` variant and the two `from` fields. Update the version asserts in `tests/versions.rs` and `tests/decisions.rs`, and the README's version list. Regenerate `generated/` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [x] 5.3 Run both scenario commands of `specs/remote-protocol/spec.md` and `cargo test -p pi-remote-protocol`. Commit and push.

## 6. Desktop side of the phone (design decision 9)

- [x] 6.1 In `apps/desktop/tests/unit/phone-decisions.spec.ts`, write "a phone from version 15 gets the sub-thread cards type, and an older phone does not". Run it and see it fail.
- [x] 6.2 Add the version gate and the `version` parameters in `phone-projection.ts`, `phone-decisions.ts` and `phone-view.ts`, and `from` in `phone-questions.ts`.
- [x] 6.3 Run the three scenario commands of `specs/desktop-remote-api/spec.md` and the whole `apps/desktop/tests/unit/phone-view.spec.ts` and `phone-projection.spec.ts`. Commit and push.

## 7. Phone core and iOS (design decision 9)

- [x] 7.1 In `crates/pi-remote-core/tests/cards.rs`, write `a_sub_thread_card_and_its_record_show_the_raising_threads_label`. Run it and see it fail.
- [x] 7.2 Add `from` to `CardView` and the `Question` item, and copy it in `app.rs` and `items.rs`. Regenerate the Swift shell types. Update the core tests that build these views, and the core's `pairing` test whose incompatible desktop range is 15 (it becomes 16). Run the scenario command, `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift` and `cargo test -p pi-remote-core`. Commit and push.
- [x] 7.3 In `apps/desktop/tests/production/ios-app.spec.ts`, write "the simulator app answers a worker's card in its lead and shows the worker's label", following "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark". Run it and see it fail.
- [x] 7.4 Draw `from` in `CardBar.swift` and `QuestionView.swift`, and pass it in `ThreadScreen.swift`. Run the scenario command and `node apps/ios/scripts/ios.mjs build`. Commit and push.

## 8. Close

- [x] 8.1 Run every `Verified by` command of this change, `pnpm --dir apps/desktop run typecheck`, `pnpm --dir plugins/lifecycle test` and the repository's lint. Review the diff for unused code and duplicate paths. Commit and push.

## Review fix round 1

- [x] R1.1 Ratchet raised (rule 5: `apps/desktop/AGENTS.md` says "Do not raise a count in `scripts/client-core-ratchet.json`"). Accepted. Each of the three files now has one more decision than on `jk`: one new `from ? ... : null`. Fix: move the choice of label lines into a contract function, and draw the lines with a plain `map`. Each file then has one decision fewer than on `jk`, so the ratchet goes down, not up.
  - In `apps/desktop/contracts/question-dialogs.ts`, add:
    ```ts
    export interface QuestionLabelLine {
      readonly kind: "subtask" | "from";
      readonly text: string;
    }
    /** The label lines over a card or a question record: the subtask, then the raising thread. */
    export function questionLabelLines(
      subtask: { readonly taskId: string; readonly title: string } | undefined,
      from: string | undefined,
    ): QuestionLabelLine[]
    ```
    It returns `{ kind: "subtask", text: "<taskId> <title>" }` when `subtask` is set, then `{ kind: "from", text: from }` when `from` is a non-empty string, in that order.
  - In `question-card.tsx` (`QuestionCard`) and `extension-session-ui.tsx` (`ExtensionDialog`), replace both the `{subtask ? (...) : null}` block and the `{from ? (...) : null}` block with:
    `{questionLabelLines(subtask, from).map((line) => (<div key={line.kind} className={`question-card__${line.kind}`} data-testid={`question-card-${line.kind}`}>{line.text}</div>))}`
  - In `question-record.tsx`, replace `subtaskLine` and `fromLine` with one `const labelLines = questionLabelLines(subtask, from).map((line) => (<div key={line.kind} className={`question-record__${line.kind}`} data-testid={`question-record-${line.kind}`}>{line.text}</div>));`, and render `{labelLines}` where both lines were, in the open and in the closed form.
  - In `scripts/client-core-ratchet.json`, set the three entries to exactly what the guard counts. A spike on a copy of `question-card.tsx` gave 16 decisions (17 on `jk`). Expected: `question-record.tsx` 6, `question-card.tsx` 16, `extension-session-ui.tsx` 55. Edit only those three numbers; do not run `--write`, which rewrites every entry.
  - Proof: `node scripts/check-client-core-owner.mjs --area ratchet` exits 0, and `git diff origin/jk -- scripts/client-core-ratchet.json` shows only those three numbers, each lower than on `jk`. Today the diff shows three raised numbers, which breaks the rule. Then run the unit scenario "a sub-thread card shows at its entry point", the e2e scenarios "a worker's forced git card is answered in the lead thread" and "a helper's forced git card in an epic is answered in the workflow thread", and the existing "a lead's cards are answered in the workflow thread". They check the `question-card-subtask`, `question-card-from`, `question-record-subtask` and `question-record-from` test ids, which keep their names and their order.
- [x] R1.2 Lag fixtures reformatted (rule 1: a failing test). Accepted. Commit d63dcc38e ran the formatter over `apps/desktop/tests/fixtures/lag-compare/compare.expected.md` and `apps/desktop/tests/fixtures/lag-probe/session.expected.md`. Both are byte-for-byte expected output and are already listed in `.prettierignore` (lines 74 and 77), so no tool needs them changed. Fix: `git checkout origin/jk -- apps/desktop/tests/fixtures/lag-compare/compare.expected.md apps/desktop/tests/fixtures/lag-probe/session.expected.md`. Do not run a formatter on explicit file lists that include them. Proof: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts apps/desktop/tests/unit/lag-report.spec.ts` exits 0; it exits 1 with three failures today. `git diff origin/jk -- apps/desktop/tests/fixtures/` is empty.
- [x] R1.3 Version 15 JSON check misses `from: null` on `QuestionEntry` (rule 3). Accepted. The reviewer removed `skip_serializing_if` from `QuestionEntry.from` and the check still passed, while the scenario says an entry without `from` has no `from` key. Fix in `crates/pi-remote-protocol/tests/subthread_cards.rs`, test `subthread_cards_and_the_raising_thread_label_have_the_documented_json`: serialize exactly the values the scenario names and compare the exact strings with `json(...)`:
  - `DecisionType::SubthreadCard` -> `"subthread_card"`;
  - the row with the value `DecisionValue::Ask` -> `{"decision_type":"subthread_card","label":"Sub-thread cards","value":"ask"}`;
  - the card with thread `"w:r"`, no subtask, from "Reviewer" -> `{"id":"q1","thread":"w:r","from":"Reviewer","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}`;
  - the entry with id "q1", from "Reviewer", outcome "Allow once" -> `{"id":"q1","from":"Reviewer","outcome":"Allow once"}`;
  - the same card with `from: None` -> the card string without `"from":"Reviewer",`;
  - the same entry with `from: None` -> `{"id":"q1","outcome":"Allow once"}` (new; this line fails when `skip_serializing_if` is removed).
  Keep the version asserts. Drop the parse-only `old` check, which the round trip in `json` covers. Proof: run the scenario command; then, in a scratch copy only, remove `skip_serializing_if` from `QuestionEntry.from` and see it fail, and restore it.
- [x] R1.4 Scenario wording (the lead's decision on a review note). In `specs/sub-thread-cards/spec.md`, the scenario "A worker's forced git card is answered in the lead thread" now says the user ticks "Refuse" on R's card, which answers it at once, because R is read-only and has no send button. Its name and `Verified by` command are unchanged. The test already does this (`apps/desktop/tests/core/sub-thread-cards.spec.ts` line 204), so no code changes. Commit the spec edit with R1.1.

Refuted:
- Settings switch does not re-route an open card (`apps/desktop/contracts/workflow-cards.ts:179`, rule 2). The claimed consequence, "an otherwise idle task lead never gets the question id", is not reachable. `initializeInternal` in `apps/desktop/electron/application/app-store.ts` starts `this.workflowTimer = setInterval(() => this.tickWorkflowsInBackground(), 60_000)` whatever workflows exist. `tickOnce` in `app-store-workflows.ts` (line 607) runs `relayQuestions()` and `mirrorQuestions()` after its workflow loop, also with no workflows, and both now walk every thread with open dialogs. So after a switch to Lead decides, the open card reaches the idle lead within 60 seconds, and after a switch back its record is written within 60 seconds. What remains is a delay of up to 60 seconds after a settings change. That is not a broken invariant with a material consequence, and it is the same delay a subtask lead's card has today after a workflow thread's settings change. Rule 2 needs a material consequence; this finding has none. At most it is a NOTE.

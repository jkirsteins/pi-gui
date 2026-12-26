## 0. Base

- [x] 0.1 Merge `origin/jk` into the branch (no rebase). Read `max` of `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs`. It should be 11. If it is 13 or more, use the next free number for every "12" of this change (specs, design, tests) and tell the lead.
- [x] 0.2 Run `pnpm install` in the worktree.

## 1. Types, storage and resolution (design decisions 1 and 2)

- [x] 1.1 Write `apps/desktop/tests/unit/lead-decision-settings.spec.ts` with "a thread follows the project default until the user pins a type". Run it and see it fail.
- [x] 1.2 Add `apps/desktop/contracts/lead-decisions.ts` (ids, labels, defaults, `resolveDecisions`), the two ui-state maps (type, decode, known keys), `leadDecisions` in `DesktopAppState`, and the store functions `setLeadDecisionDefault` and `setThreadLeadDecision` with their IPC.
- [x] 1.3 Run the scenario command and `pnpm --dir apps/desktop run typecheck`. Commit with `openspec/changes/lead-autonomous-decisions/` and push. Open a draft pull request with `--base jk`.

## 2. Plugin: policy, Ask me and Lead decides (design decisions 3 to 6)

- [x] 2.1 Write `plugins/lifecycle/test/lead-decisions.test.ts` with the four plugin scenarios of `lead-decisions`. Run them and see them fail.
- [x] 2.2 Add `plugins/lifecycle/src/decisions.ts` (ids, `askPolicy` over the bus, `leadDecision`, `decisionEntry`), the `pi-gui:decision-policy` handler and the `decisionPolicy` bridge call in `orchestration-runtime.ts` and `runtime-bridges.ts`, and main's answer.
- [x] 2.3 In `extensions/lifecycle.ts`: the `lead_decisions` parameter on `ask_user`, `set_stage`, `amend_contract`, `switch_worker_model`, `switch_task_kind` and `waive_checks`; `topic` on `ask_user`; the up-front checks; the skipped cards; `decisionType` on every covered card; the merge path in `settleMonitor`; `mergeApproval.by`; `checksWaived.by` "lead"; the Task state line.
- [x] 2.4 Add `decisionType` to the session driver's confirm and select requests and the dialog records.
- [x] 2.5 Update `prompts/lead.md`, `prompts/out-of-scope.md` and `prompts/out-of-scope-no-backlog.md`.
- [x] 2.6 Run the four scenario commands and `pnpm --dir plugins/lifecycle test`. Commit and push.

## 3. Desktop controls and entry (design decisions 2 and 6)

- [x] 3.1 Write `apps/desktop/tests/core/lead-decisions.spec.ts` with "settings set the project defaults and a thread pins and resets a type" and "a lead's own decision shows as a decision entry and no card". Run them and see them fail.
- [x] 3.2 Add the Lead decisions settings page (`needsWorkspace: true`), the Decisions control in `chat-header-actions.tsx`, the `decision` field in `customMessageTranscriptItem`, and `decision-entry.tsx` with its CSS.
- [x] 3.3 Run both scenario commands and `pnpm --dir apps/desktop run typecheck`. Check the Settings page, the control and the entry in the running app. Commit and push.

## 4. Epic routing and who decided (design decision 10)

- [x] 4.1 Write the test "a lead's card goes to the workflow lead only when the workflow thread lets it decide" in `apps/desktop/tests/unit/workflow-questions.spec.ts`, and change the tests of the reworded scenarios ("a lead's question is answered through the workflow thread" in `epic-workflow.spec.ts`, "the workflow agent instructions load only in workflow threads" in `workflow-agent.spec.ts`). Give the fake hosts of the copied scenarios the default settings. Run the new and changed tests and see them fail.
- [x] 4.2 Add `goesToWorkflowLead`, use it in `leadCardsForUser`, `notificationTarget` and `relayQuestions`, add `cardNotice`, the confirm answers, `cost` and `impact` on `answer_subtask_question`, the decision entries and the notes (`appendThreadNote` with `details`), and the instruction changes in `workflow-agent-prompt.ts` and `prompts/workflow-lead.md`.
- [x] 4.3 Run every scenario command of the `epic-workflow` delta. Commit and push.

## 5. Protocol version 13 (design decision 7)

- [x] 5.1 Write `crates/pi-remote-protocol/tests/decisions.rs` with `decision_messages_have_the_documented_json`, using the JSON of decision 7. Run it and see it fail to compile.
- [x] 5.2 Add the types, `DECISIONS_SINCE_VERSION` and `SUPPORTED_VERSIONS` max 13. Move the version numbers in the existing version tests up by one. Regenerate the TypeScript and Swift types. Update the README.
- [x] 5.3 Run the scenario command and `cargo test -p pi-remote-protocol`. Commit and push.

## 6. Desktop side of the phone (design decision 8)

- [x] 6.1 Write `apps/desktop/tests/unit/phone-decisions.spec.ts` with both `desktop-remote-api` scenarios. Run them and see them fail.
- [x] 6.2 Add the version-gated projection, the two requests in `phone-view.ts` and the two commands in `phone-commands.ts`.
- [x] 6.3 Run both scenario commands and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 7. Phone core and iOS (design decision 9)

- [x] 7.1 Write `apps/ios/PiUITests/DemoTests+Decisions.swift` with `testDecisionEntryStandsOut` and `testDecisionSettingsPinResetAndDefaults`. Run them and see them fail.
- [x] 7.2 Add the core's decision item, `DecisionsView`, the four events and the demo data and handling.
- [x] 7.3 Add `DecisionEntryView`, the `thread-decisions` button, the `project-decisions-<id>` header action and `DecisionsSheet`.
- [x] 7.4 Run both scenario commands, `node apps/ios/scripts/ios.mjs guardrails`, `pnpm check:ios` and `pnpm check:rust`. Commit and push.

## Review fix round 1

Each accepted finding names the blocking rule it meets. Run every test the fix names, see it fail before the fix and pass after.

- [x] R1.1 (finding 1, rule 2: a subtask lead decides itself after it starts a nested workflow) In `plugins/lifecycle/extensions/lifecycle.ts`, function `decider`, change `decides` to `!workflowLead() && ((assignment.kind === "role" && assignment.role === "lead") || policy.workflowThread)`. The workflow flag is set only by pi-gui, so a subtask lead never decides, whatever main says about workflows. Change nothing in the workflow runtime or app store. Test: in `plugins/lifecycle/test/lead-decisions.test.ts`, test "only a task lead outside an epic or a workflow thread decides", add a case after `inEpic`: `harness({ decisions: { all: "lead", workflowThread: true }, flags: { "pi-gui-workflow-lead": "wf-1" } })`, call `ask_user` with `question`, and assert one card shown and no decision entry. It fails before the fix, because `policy.workflowThread` makes that lead decide. This is a contract change: the requirement "Only one lead decides" and its scenario are reworded (the new case is in the scenario text). Commit the spec edit in `openspec/changes/lead-autonomous-decisions/specs/lead-decisions/spec.md` with this fix.

- [x] R1.2 (finding 2, rule 2: a saved lead approval resends `merge-approved` without `reviewClear`) A lead's merge approval is not a standing approval; only a user's is. In `settleMonitor`, change the branch condition `latest?.mergeApproval?.pr === number` to `latest?.mergeApproval?.pr === number && latest.mergeApproval.by !== "lead"`, and make its message always the user text (remove the `by === "lead"` ternary and its use of `leadMergeText` there). A saved lead approval then falls through to the existing `lead?.decides && merge === "lead"` branch, which checks `autoMergeSent` and `reviewClear` again and posts a new entry, or to the merge card when `merge` is now "ask". Test: new test "a lead's merge approval is checked again after the pull request was not ready" in `lead-decisions.test.ts`, with `monitor({ decisions: { values: { merge: "lead" } } })`: settle (one approval sent); make the fake `gh` report a check in progress and settle (`autoMergeSent` cleared); write `- [ ] BLOCKING: broken\n` to the review log, make `gh` ready again and settle: assert still exactly one `merge-approved` message and one decision entry. Then mark the finding `[x]` and settle: assert two `merge-approved` messages and two entries. It fails before the fix, because the third settle resends through the saved approval.

- [x] R1.3 (finding 3, rule 2: the policy read lets a stale refresh act after a newer one) In `settleMonitor`, move `const lead = workflowLead() ? undefined : await decider(ctx);` up to right after the `if (state.stage !== "monitor" || !state.taskName) return;` line, before `const run = runs;` and `const refresh = ++refreshes;`. Delete the `if (run !== runs) return;` line that followed the old read. After `refreshMergeReady`, the code from `if (!current()) return;` to the end then runs with no `await`, so the newest refresh always wins. Test: new test "a refresh that is overtaken while it reads the settings sends no merge approval" in `lead-decisions.test.ts`. Extend the `monitor()` helper (around line 619) to keep the handlers given to `registerCommand` by name, and let its fake decision host hold the first `pi-gui:decision-policy` reply until the test calls `release()` (every later reply answers at once). Steps: `gh` ready; start `t.settle()` without awaiting it; switch the fake `gh` to one failed check; run the `lifecycle-merge-check` command handler with an idle ctx and await it; call `release()` and await the first settle. Assert no `merge-approved` message, no decision entry and no `mergeApproval` in the state. It fails before the fix: the first settle read "ready" before its policy wait and then sends the approval.

- [x] R1.4 (finding 4, rule 2: the Done explanation is checked after the close and merge gates, and a stale user approval skips the check) In `setStage`, move the decision preflight before every gate. Concretely: (a) split the `if (closing)` block so its synchronous checks (outcome value, `target === "done"`, reason) stay where they are, and the `await closable(...)` call and what follows it move to after the preflight; (b) in the `else` block, keep `transitionError` where it is, and move the `await merged(...)` call and the `skip && !mergedEarly` return to after the preflight; (c) move the computation of `forward`, `leavingDiscuss`, `understanding` and its refusal, and the whole preflight (from `const lead = await decider(ctx);` through the `!ctx.hasUI` understanding refusal) up to right after those synchronous checks. Compute `doneEnding` there as `closing ? input.outcome : "merged"`. (d) In `mayShowDoneCard`, remove the exception for a saved user merge approval: it becomes `target === "done" && doneBefore !== doneEnding`. The PR number is known only after the merged gate, so the preflight cannot tell whether a saved approval covers this PR. With Done on "lead" the lead must pass a `done` entry; when the user's merge card approval covers the PR, the entry is not used and no decision entry is posted. Leave the Done branch after the gates unchanged. Test: new test "a Done decision is checked before the close and merge gates" in `lead-decisions.test.ts`, with Done on "lead", no `lead_decisions`, and a fake exec that records every call: (1) at monitor, `set_stage` done with `outcome: "closed"`, a reason and a summary; (2) at review, `set_stage` done with a summary; (3) at monitor with a saved `mergeApproval: { pr: 7, archive: false }`, `set_stage` done with a summary. Each returns a refusal that contains `lead_decisions.done`, shows no card, records no `gh` or `git` call and leaves the state unchanged. It fails before the fix: (1) runs `closable`, (2) runs `merged`, (3) skips the preflight and runs `merged`.

- [x] R1.5 (finding 5, rule 1: reformatted fixtures break the exact-output tests) Restore both fixtures from the base branch: `git checkout origin/jk -- apps/desktop/tests/fixtures/lag-compare/compare.expected.md apps/desktop/tests/fixtures/lag-probe/session.expected.md`. Both are already in `.prettierignore`, so `pnpm format` leaves them alone. Do not run a formatter on paths outside this change's files. Test: the existing tests `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts apps/desktop/tests/unit/lag-report.spec.ts` (they compare the output byte for byte and fail on the PR head). Also check `git diff origin/jk...HEAD -- apps/desktop/tests/fixtures` prints nothing.

- [x] R1.6 Run the four new or changed tests above, every scenario command of the `lead-decisions` delta, `pnpm --dir plugins/lifecycle test` and `pnpm format:check`. Commit with the spec edit from R1.1 and push.

No finding was refuted.

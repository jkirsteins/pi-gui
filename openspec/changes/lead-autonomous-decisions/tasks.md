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

- [ ] 4.1 Write the test "a lead's card goes to the workflow lead only when the workflow thread lets it decide" in `apps/desktop/tests/unit/workflow-questions.spec.ts`, and change the tests of the reworded scenarios ("a lead's question is answered through the workflow thread" in `epic-workflow.spec.ts`, "the workflow agent instructions load only in workflow threads" in `workflow-agent.spec.ts`). Give the fake hosts of the copied scenarios the default settings. Run the new and changed tests and see them fail.
- [ ] 4.2 Add `goesToWorkflowLead`, use it in `leadCardsForUser`, `notificationTarget` and `relayQuestions`, add `cardNotice`, the confirm answers, `cost` and `impact` on `answer_subtask_question`, the decision entries and the notes (`appendThreadNote` with `details`), and the instruction changes in `workflow-agent-prompt.ts` and `prompts/workflow-lead.md`.
- [ ] 4.3 Run every scenario command of the `epic-workflow` delta. Commit and push.

## 5. Protocol version 13 (design decision 7)

- [ ] 5.1 Write `crates/pi-remote-protocol/tests/decisions.rs` with `decision_messages_have_the_documented_json`, using the JSON of decision 7. Run it and see it fail to compile.
- [ ] 5.2 Add the types, `DECISIONS_SINCE_VERSION` and `SUPPORTED_VERSIONS` max 13. Move the version numbers in the existing version tests up by one. Regenerate the TypeScript and Swift types. Update the README.
- [ ] 5.3 Run the scenario command and `cargo test -p pi-remote-protocol`. Commit and push.

## 6. Desktop side of the phone (design decision 8)

- [ ] 6.1 Write `apps/desktop/tests/unit/phone-decisions.spec.ts` with both `desktop-remote-api` scenarios. Run them and see them fail.
- [ ] 6.2 Add the version-gated projection, the two requests in `phone-view.ts` and the two commands in `phone-commands.ts`.
- [ ] 6.3 Run both scenario commands and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 7. Phone core and iOS (design decision 9)

- [ ] 7.1 Write `apps/ios/PiUITests/DemoTests+Decisions.swift` with `testDecisionEntryStandsOut` and `testDecisionSettingsPinResetAndDefaults`. Run them and see them fail.
- [ ] 7.2 Add the core's decision item, `DecisionsView`, the four events and the demo data and handling.
- [ ] 7.3 Add `DecisionEntryView`, the `thread-decisions` button, the `project-decisions-<id>` header action and `DecisionsSheet`.
- [ ] 7.4 Run both scenario commands, `node apps/ios/scripts/ios.mjs guardrails`, `pnpm check:ios` and `pnpm check:rust`. Commit and push.

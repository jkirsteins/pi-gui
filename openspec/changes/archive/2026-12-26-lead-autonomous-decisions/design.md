## Context

Every decision of a task lead today is a card. The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) raises each card with `ctx.ui.select` or `ctx.ui.confirm`:

| Card | Where |
| --- | --- |
| `ask_user` question, also out-of-scope findings | `ask_user` tool |
| "File a backlog task for ...?" | `setStage`, discuss -> design |
| "Does this capture what you want?" | `setStage`, discuss -> design |
| "Approve design: ..." and "Execute this plan: ...?" | `setStage`, -> build |
| contract amendment | `amendContract` |
| worker model switch | `switchWorkerModel` |
| task kind switch | `switchTaskKind` |
| "Stop running tests locally ...?" | `waiveChecks` |
| "PR #N is ready. Merge it?" | `offerMerge`, from `settleMonitor` |
| Done card | `setStage`, -> done |

In an epic, pi-gui's workflow owner (`apps/desktop/electron/workflows/app-store-workflows.ts`) sends a subtask lead's `ask_user` questions (marked `askUser`) to the workflow thread as messages, and the workflow agent answers them with `answer_subtask_question`. Every other card of a subtask lead shows to the user in the workflow thread (`leadCardsForUser` in `apps/desktop/contracts/workflow-cards.ts`). A subtask's merge already runs on a standing approval with no card.

pi sessions and extensions run in a runtime process, not in main (`runtime-processes` spec). The plugin reaches main only through the bus and the orchestration runtime extension, which calls main with `callMain` (`apps/desktop/electron/runtime/runtime-bridges.ts`).

## Goals / Non-Goals

Goals:
- One switch per decision type, "Ask me" or "Lead decides", with project defaults in Settings and thread pins.
- With the defaults, every lead behaves as today, with the same cards.
- Exactly one decider: the task lead outside an epic, the workflow thread in an epic.
- Every self-made decision is a distinct, explained transcript entry, on desktop and phone.
- TASK-438: in an epic, self-made answers stand out from passed-on answers, and the subtask thread says who decided.

Non-goals:
- Overrule windows, countdowns and confidence rules.
- Subtask leads deciding by the workflow's settings.
- Any change to a card when its type is on "Ask me".
- Lead decisions for the workflow thread's own plan cards (`propose_epic_plan`, `update_epic_plan`) and for cards no type covers (setup offers, recovery questions, extension cards).

## Decisions

### 1. Decision types

One list, in this order, in a new shared module `apps/desktop/contracts/lead-decisions.ts` (ids, labels, defaults). The lifecycle plugin keeps its own copy of the ids in `plugins/lifecycle/src/decisions.ts`, like `WORKER_ROLE_LABELS` mirrors `roles.ts`.

| Id | Label | Default | Cards |
| --- | --- | --- | --- |
| `question` | Questions | ask | `ask_user` with `topic` `question` (the default) |
| `backlog` | Backlog and out-of-scope findings | ask | the "File a backlog task" card; `ask_user` with `topic` `out-of-scope` |
| `understanding` | Understanding | ask | "Does this capture what you want?" |
| `design` | Design and plan approval | ask | the design approval card, the plan approval card |
| `amendment` | Contract changes | ask | `amend_contract` |
| `worker_model` | Worker model switch | ask | `switch_worker_model` |
| `task_kind` | Task kind switch | ask | `switch_task_kind` |
| `waive_checks` | Skip local tests | ask | `waive_checks` |
| `merge` | Merge | ask | the merge card |
| `done` | Done | ask | the Done card, also "Change how ... ended?" and "Mark done" |
| `subtask_question` | Subtask questions | lead | a subtask lead's `ask_user` question, in the workflow thread |

`subtask_question` starts at "lead" because the workflow agent answers subtask questions today. The user confirmed this default, so with the defaults epics work exactly as today.

The `merge` type has no effect in an epic: a subtask's merge keeps its standing approval.

### 2. Storage and resolution

- ui-state (`apps/desktop/electron/persistence/app-store-persistence.ts`) gets two maps, added to `PersistedUiState`, `decodePersistedUiState` and the known keys of `validateUiState`:
  - `leadDecisionDefaultsByWorkspace: Record<rootWorkspaceId, Partial<Record<DecisionType, "ask" | "lead">>>`
  - `leadDecisionPinsBySession: Record<"<workspaceId>:<sessionId>", Partial<Record<DecisionType, "ask" | "lead">>>`
- A pure function `resolveDecisions(input, ref)` in `apps/desktop/contracts/lead-decisions.ts` returns, per type, `{ value, pinned }`. The value is the pin, else the root project's default (the workspace's `rootWorkspaceId`, or its own id), else the type's default.
- `DesktopAppState` gets `leadDecisions: { defaultsByWorkspace, pinsBySession }` so the renderer draws the controls with the same function.
- The app store gets two functions, used by the window's IPC and by the phone: `setLeadDecisionDefault(workspaceId, type, value)` and `setThreadLeadDecision(ref, type, value | "default")`. `"default"` removes the pin. Both save ui-state and publish the state.
- Archiving a thread does not remove its pins; they are small and an unarchived thread keeps them.

### 3. The plugin asks main for the thread's settings over the bus

- The plugin emits `pi-gui:decision-policy` with `{ sessionId, reply }`. The orchestration runtime extension handles it for its own session, like `pi-gui:archive-task`, and calls `reply(promise)` at once. The promise comes from a new bridge method `decisionPolicy(ctx)`, which calls main with `orchestration.decisionPolicy`. Main answers `{ values: Record<DecisionType, "ask" | "lead">, workflowThread: boolean }`.
- When nobody calls `reply` during `emit` (plain pi, or a test with no host), every type is "ask". Spike 1 shows that this works with pi's event bus.
- The plugin asks once per tool call that may raise a card, and once in `before_agent_start` for the Task state. It never caches across calls, so a Settings change reaches the next call.
- The plugin decides only when `decides()` is true: `(assignment is the lead && !workflowLead()) || policy.workflowThread`. Otherwise every type counts as "ask". Workers and helpers keep their refusals, which come first.

### 4. The lead's decision goes in the tool call

- Every tool that raises a covered card gets one optional parameter, `lead_decisions`: an object keyed by decision type. Each entry has `choice` (required for a card with options), `why`, `cost` and `impact`, all strings. One shape for every tool keeps the prompt short; `set_stage` from discuss to design may need two entries (`backlog` and `understanding`).
- `ask_user` gets an optional `topic`: `"question"` (default) or `"out-of-scope"`. The out-of-scope prompts (`prompts/out-of-scope.md`, `prompts/out-of-scope-no-backlog.md`) tell the lead to pass `topic: "out-of-scope"`.
- One helper in `plugins/lifecycle/src/decisions.ts`, `leadDecision(type, policy, input, options?)`, returns one of:
  - `{ ask: true }` when the type is "ask" or `decides()` is false;
  - `{ decision }` with the checked entry when the type is "lead";
  - `{ refusal }` when the type is "lead" and the entry is missing, has an empty `why`, `cost` or `impact`, or a `choice` that is not one of `options`. The refusal names `lead_decisions.<type>` and the fields.
- Each tool computes every decision it will need before it runs any gate, and returns the first refusal. In `set_stage`: `backlog` when the backlog card would show (same condition as today), `understanding` when leaving discuss, `design` when entering build, `done` when the Done card would show (same conditions as today). Before the gates the merged PR number is not known, and no local source tells it reliably (the app's pushed pull request list can be stale). So when a user's merge card approval is saved, the check skips `done` and the read-only merged gate runs first; the Done branch after it compares the approval with the merged PR and refuses a missing `done` entry when they differ, with nothing written. Without a saved user approval, a missing `done` entry is refused before any gate.
- On `{ decision }` the tool skips only `ctx.ui.select` or `ctx.ui.confirm` and goes on as if the user had picked `choice` (or confirmed). Gates, the independent design and amendment checks, the scenario checks and the "changed while the card was open" checks stay. The waiver is recorded with `by: "lead"` (`checksWaived.by` becomes `"user" | "lead"`). The `ask_user` reply becomes `You decided "<question>" with: <choice>. The decision is in the transcript.`; `armReply` is not called, because no user replied.
- Every card a type covers passes `decisionType: <type>` in its dialog options. The session driver copies it into the confirm and select requests and the dialog records: `packages/session-driver/src/types.ts` (`HostUiRequest`), `packages/pi-sdk-driver/src/session-supervisor.ts` (where `askUser` is copied today) and the desktop's `SessionExtensionDialogRecord`.
- The Task state block gets one line when `decides()` and at least one type is "lead": `- You decide (the user set these to Lead decides; pass lead_decisions with why, cost and impact, and do not ask in prose): <labels>`.
- `prompts/lead.md` gets a short section "Decisions you make": what `lead_decisions` holds, that the texts are short simplified technical English, and that a refusal means the setting changed.

### 5. Merge on Lead decides

- In `settleMonitor`, for a lead that is not a workflow lead, when the pull request is ready and `reviewClear(root).ok`, and the `merge` type is "lead": write `mergeApproval: { pr, archive: false, by: "lead" }` and `autoMergeSent: pr`, post the decision entry, and send `merge-approved` with `triggerTurn: true` and the text `Merging is yours to decide, and PR #<n> is safe: open, ready, no conflicts, not behind, every check passed, no open blocking finding. Merge it now with the Merge section's steps.` `autoMergeSent` keeps it to one message, as for workflow leads.
- The plugin writes this entry's texts: why = the safe-state line above, cost = "The user does not review the final diff before the merge.", impact = "The work lands on <base>."
- In `setStage` to done, a `mergeApproval` with `by: "lead"` does not count as Done approved on the merge card. The `done` type decides.

### 6. The decision entry

- A visible custom message, `customType: "pi-gui.decision"`, `display: true`, with `details: { type, label, decidedBy: "lead" | "workflow-lead", subtask?: { taskId, title }, what, why, cost, impact }`.
- Its text, which the model also reads:

  ```
  **Decided by the lead** - Questions
  - What: Picked "Disk" on "Which store?"
  - Why: The spec names disk.
  - Cost: None.
  - Impact: Data survives a restart.
  ```

- The plugin writes `what` from the card and the choice: `Picked "<choice>" on "<question>"` for a card with options, `Approved: <card title>` for a confirmation. The lead cannot change it.
- `customMessageTranscriptItem` (`packages/pi-sdk-driver/src/session-supervisor-utils.ts`) reads the details into a new optional `decision` field of `SessionTranscriptCustomMessage`, like `threadMessage`.
- The timeline draws an item with `decision` as `DecisionEntry` (`apps/desktop/src/features/conversation/decision-entry.tsx`): `<article data-testid="timeline-decision" data-decided-by="...">` with the header "Decided by the lead" or "Decided by the workflow lead", the label, the subtask chip, and the four lines. It has its own background and a left accent border (`timeline-item--decision` in the timeline CSS).

### 7. Protocol version 13

`SUPPORTED_VERSIONS` max 13, `DECISIONS_SINCE_VERSION = 13`. Regenerate the TypeScript and Swift types and update the README. All types go in `crates/pi-remote-protocol/src/envelope.rs` with `#[typeshare]`, and are exported from `lib.rs`.

New types (every enum `#[serde(rename_all = "snake_case")]`):

- `EntryKind` gets the variant `Decision`.
- `DecisionType`: `Question`, `Backlog`, `Understanding`, `Design`, `Amendment`, `WorkerModel`, `TaskKind`, `WaiveChecks`, `Merge`, `Done`, `SubtaskQuestion`.
- `DecidedBy`: `Lead`, `WorkflowLead`.
- `DecisionValue`: `Ask`, `Lead`. `DecisionPick`: `Ask`, `Lead`, `Default`.
- `DecisionEntry { decision_type, label, decided_by, subtask: Option<String>, what, why, cost, impact }`, with `subtask` `#[serde(default, skip_serializing_if = "Option::is_none")]`.
- `TranscriptEntry` gets `decision: Option<DecisionEntry>` with `#[serde(default, skip_serializing_if = "Option::is_none")]`, after `worked_ms`.
- `DecisionRow { decision_type, label, value: DecisionValue, pinned: bool }`, with `pinned` `#[serde(default, skip_serializing_if = "is_false")]`.
- `Message` gets `ThreadDecisionsRequest { thread }`, `ThreadDecisions { thread, rows: Vec<DecisionRow> }`, `ProjectDecisionsRequest { project }` and `ProjectDecisions { project, rows: Vec<DecisionRow> }`; `rows` has `#[serde(default, skip_serializing_if = "Vec::is_empty")]`.
- The existing `Command { id, thread, action: ThreadAction }` gets a new `ThreadAction` variant, `SetDecision { decision_type: DecisionType, value: DecisionPick }`.
- The existing `ProjectCommand { id, project, action: ProjectAction }` gets a new `ProjectAction` variant, `SetDecisionDefault { decision_type: DecisionType, value: DecisionValue }`.

The JSON, confirmed by spike 7. The test `decision_messages_have_the_documented_json` checks each string exactly and parses each back equal:

1. A lead's decision entry: `{"index":3,"kind":"decision","text":"Picked \"Disk\" on \"Which store?\"","streaming":false,"decision":{"decision_type":"question","label":"Questions","decided_by":"lead","what":"Picked \"Disk\" on \"Which store?\"","why":"The spec names disk.","cost":"None.","impact":"Data survives a restart."}}`
2. A workflow lead's `DecisionEntry` on its own: `{"decision_type":"design","label":"Design and plan approval","decided_by":"workflow_lead","subtask":"TASK-1.2 Second","what":"Approved: Approve design: A","why":"It matches the epic.","cost":"None.","impact":"TASK-1.2 starts its build."}`
3. `{"type":"thread_decisions_request","content":{"thread":"w:s"}}`
4. `{"type":"thread_decisions","content":{"thread":"w:s","rows":[{"decision_type":"question","label":"Questions","value":"ask"},{"decision_type":"done","label":"Done","value":"lead","pinned":true}]}}`
5. `{"type":"project_decisions_request","content":{"project":"p"}}`
6. `{"type":"project_decisions","content":{"project":"p","rows":[{"decision_type":"question","label":"Questions","value":"lead"}]}}`
7. `{"type":"command","content":{"id":"c1","thread":"w:s","action":{"type":"set_decision","content":{"decision_type":"done","value":"default"}}}}`
8. `{"type":"project_command","content":{"id":"c2","project":"p","action":{"type":"set_decision_default","content":{"decision_type":"merge","value":"lead"}}}}`

The type names with two words serialize as `worker_model`, `task_kind`, `waive_checks` and `subtask_question`.

### 8. Desktop side of the phone

- `projectTranscript` (`apps/desktop/electron/remote/phone-projection.ts`) gets the phone's session version. From 13 it keeps custom items with `decision` as `EntryKind.Decision`; below 13 it leaves them out. Plain custom messages stay left out, as today.
- `phone-view.ts` answers `thread_decisions_request` and `project_decisions_request` with `resolveDecisions`. `phone-commands.ts` handles `set_decision` and `set_decision_default` by calling the store functions of decision 2. A thread has a Decisions control when it is a task lead (`taskLeadOf(state, ref)` is the thread itself and it is not a workflow subtask lead) or runs a workflow.
- After a pick, the phone asks again; there is no push of decision settings.

### 9. Phone core and iOS

- The core (`crates/pi-remote-core`) gets a decision view item (who decided, label, subtask, four lines), a `DecisionsView` for the open thread and for a project, events `OpenThreadDecisions`, `OpenProjectDecisions`, `SetDecision` and `SetDecisionDefault`, and demo data: a decision entry in the demo task lead thread, one decided by the workflow lead in the demo workflow thread, and demo handling of the four events with the same resolution rule.
- iOS: `DecisionEntryView` in the transcript (identifier `decision-entry`), a `thread-decisions` button on the thread screen of a task lead or workflow thread, a project header action `project-decisions-<project id>`, and one `DecisionsSheet` for both, with rows `decision-row-<type>`.

### 10. Epic routing

- One shared function in `apps/desktop/contracts/workflow-cards.ts`: `goesToWorkflowLead(dialog, workflowValues)`. The type is `subtask_question` for every `ask_user` card (`dialog.askUser`, whatever its topic, so a subtask's out-of-scope question still goes to the workflow agent as today), and `dialog.decisionType` for every other card. It returns true only when that type is "lead" in the workflow thread's resolved values. A card with no type never goes to the workflow lead.
- `leadCardsForUser`, `notificationTarget` and the owner's `relayQuestions` use it in place of `isWorkflowQuestion`. `CardState` gets `leadDecisions`.
- The relay sends a `select` card with today's `questionNotice`, and a confirm card with a new `cardNotice`: `Card: <title>`, the subtask, the message (cut to fit like today's context), `Answers: Confirm | Decline`, `Question id: <id>`, and how to answer.
- `answer_subtask_question` gets `cost` and `impact`, required with `decided_by` "workflow". `answerQuestion` answers a relayed `select` with `{ value }` and a relayed confirm with `{ confirmed: answer === "Confirm" }`; any other confirm answer is refused. A card that does not go to the workflow lead is refused as today.
- After an accepted answer:
  - `decided_by` "workflow": the workflow thread gets a `pi-gui.decision` entry with `decidedBy: "workflow-lead"` and the subtask; the lead's thread gets the same entry through `appendThreadNote`, which gains an optional `details`.
  - `decided_by` "user": the workflow thread keeps today's `workflow-answer` message; the lead's thread gets a `workflow-answer` note `Decided by the user, passed on by the workflow thread: <answer>`.
  - pi appends a note sent during a run after that turn's tool results (spike 4), so the note lands right after the lead's `ask_user` result.
- `workflowAgentInstructions(workflow, values)` lists the types the workflow thread decides and drops "You never approve a design, a plan or a merge" for the types it decides. `prompts/workflow-lead.md` says its cards are answered in the workflow thread by the user or, for a type the workflow thread decides, by the workflow lead.

## Spikes

1. Bus reply. `/tmp/lad-spike/bus.mjs` with pi's `createEventBus` from the installed `@earendil-works/pi-coding-agent`: a handler that calls `data.reply(promise)` gives the emitter the promise during `emit`, and the awaited value arrives. With no handler, `reply` is never called and the emitter falls back to "every type ask". Result: works as decision 3 needs.
2. Card options. `packages/pi-sdk-driver/src/session-supervisor.ts` copies only known option fields (`askUser`, `quickAnswer`, `tabs`) into the host request. So `decisionType` needs a driver change; it does not pass through by itself. Read, not run.
3. Runtime boundary. pi runs in a runtime process (`runtime-processes` spec); `runtime-bridges.ts` shows that every orchestration call to main is an async `callMain`. So the policy answer must be a promise, which spike 1 covers.
4. Notes during a run. In pi's `AgentSession.sendCustomMessage`, a message with `triggerTurn: false` sent while the session streams is queued and appended "once the current turn's tool results are in agent state". So a note sent to a subtask lead while its `ask_user` waits lands right after the tool result.
5. Commands. `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a chosen option is reported back in the user's name"` passed, and with a test name that does not exist it exits 1. `node scripts/check-cargo-test.mjs pi-remote-core new_project the_new_project_part_shows_the_desktops_folders_with_the_default_first` passed (78 s). `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testQuietMarksShowOnRowsAndPills` built the app and passed on this machine (Xcode 27.0); `ios.mjs` fails when xcodebuild runs no test.
6. ui-state. `validateUiState` refuses unknown keys, so the two new maps must be added to its known keys, like every earlier field.
7. Protocol JSON. `/tmp/lad-spike/serde` is a throwaway crate that depends on `crates/pi-remote-protocol` by path. It serialized the real `Message::Command` (`{"type":"command","content":{"id":"c1","thread":"w:s","action":{"type":"stop"}}}`) and the real `Message::ProjectCommand` (`{"type":"project_command","content":{"id":"c2","project":"p","action":{"type":"hide_icon"}}}`). Copies of those types with the same serde attributes gave the same strings. It added the new types of decision 7 with the planned attributes, and printed the eight strings of decision 7 exactly. Each parsed back equal. No existing type in `envelope.rs` has a name with `Decision`, so nothing clashes.

## Review bar

The checks prove:
- the resolution rule (pin, project default, type default) and its save and reload;
- the Settings page and the thread Decisions control on the real Electron app, with a restart;
- who decides: task lead outside an epic and workflow thread only;
- on Ask me, every covered card shows as today and carries its type; on Lead decides, every covered tool skips its card, keeps its other steps, applies the decision, posts one entry, and refuses a missing or empty explanation;
- the merge path on Lead decides, and that it does not approve Done;
- the desktop decision entry on the real app, distinct from a plain custom message;
- the epic routing rule in the shared function, the relay and the answers, and on the real app the workflow-lead and passed-on answers with the notes in the subtask thread;
- the version 13 JSON, the phone projection and version gate, the phone commands through the store functions, and the iOS entry and sheets against the demo host.

They leave out (accepted risk):
- the quality of the lead's why, cost and impact texts; the tool checks only that they are not empty;
- the relay of a confirm card on the real Electron app; the unit test covers it, and it uses the same send and respond paths as today's relayed questions and today's confirm answers;
- the iOS views against a real desktop through the relay; the demo host stands in, as for earlier phone features;
- the core's decision views on their own; the iOS tests drive them through the demo;
- exact pixel styling of the decision entry beyond "a different background".

## Size

The change has 20 scenarios, more than 12. Five of them are existing epic-workflow scenarios copied unchanged into MODIFIED requirements, because their requirement texts change. 13 scenarios are new and 2 are reworded.

The user chose one change, not an epic. Reasons to keep it whole: every part shares one list of types (decision 1), one settings store (decision 2) and one entry format (decision 6). Splitting would define these once and then reshape them for the epic and phone parts. The tasks are ordered so each section ends with passing checks and a push: desktop settings, plugin, desktop controls and entry, epic routing, protocol, desktop side of the phone, phone core and iOS.

## Risks / Trade-offs

- A Settings change during a lead's run reaches the next tool call, but the lead's Task state updates only at the next run. A tool call that does not match then gets a refusal or a card. Both are safe.
- `lead_decisions` adds one parameter to six tools. The models must learn it; the refusal text says exactly what to pass.
- An older app version that reads a ui-state with the new keys refuses the file, as for every earlier new field.

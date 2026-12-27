## Context

A card is an open dialog of one thread: a choice (`select`), a confirmation (`confirm`) or a text prompt (`input`, `editor`). Main keeps each thread's open dialogs in `sessionState.extensionUiBySession`. The window gets them as `sessionExtensionUiBySession`.

Today:
- `threadCards` in `apps/desktop/contracts/workflow-cards.ts` decides which cards a thread's view draws. A workflow thread draws its own cards and its subtask leads' cards for the user. A subtask lead draws none. Every other thread draws only its own.
- `apps/desktop/electron/workflows/app-store-workflows.ts` sends a lead's card to the workflow agent (`relayQuestions`), records a lead's card for the user in the workflow thread's transcript (`mirrorLeadQuestions`, `mirrorLeadOutcome`), and lets the workflow agent answer (`answerQuestion`). All three read `host.pendingDialogs(lead)` for subtask leads only.
- `goesToWorkflowLead(dialog, workflowValues)` picks the route of a lead's card by its decision type and the workflow thread's settings.
- `readOnlyEntryOf` in `apps/desktop/contracts/task-threads.ts` already names, for any thread, the thread the user chats with instead: the workflow thread for a subtask lead and every thread under it, the task lead for every other thread under a task lead, and nothing for a thread outside a task or workflow.

So a worker's or a helper's card stays in its own thread. That is the bug.

## Goals / Non-Goals

Goals:
- Every card of a thread under a task lead reaches that thread's entry point, at any depth.
- One new decision type, "Sub-thread cards", lets the entry point's agent answer such cards.
- One answer, wherever it is given, answers the card once.
- A card open at a restart reaches the entry point again.

Non-Goals:
- Letting workers call `ask_user`.
- Changing the forced-git guard.
- Cards in threads that belong to no task or workflow.
- Notifications. They keep naming the thread that raised the card.
- The workflow board. A subtask whose worker waits on a card does not change its board status.
- MCP sign-in cards. They are not dialogs.

## Decisions

### 1. The entry point is `readOnlyEntryOf`

A thread's entry point is `readOnlyEntryOf(state, ref)?.thread`. It already covers every case:
- It walks the child links to the top thread (`topThreadOf`), so a helper of a worker is covered at any depth.
- If the top thread leads a workflow node, the entry point is the workflow thread.
- Else, in a task worktree, it is the task lead, for every thread other than the lead.
- Else there is none, so a plain thread's child keeps its cards.

Main has the links it needs. `state.childThreadLinks` comes from the orchestration children, which `restorePersistedUiState` in `app-store.ts` restores at start, before `reaskCutOffQuestions` runs (spike 2).

A thread with an entry point is a "sub-thread" in this design, except a subtask lead. A subtask lead keeps today's rules.

To avoid an import cycle, move `workflowLeadOf` from `workflow-cards.ts` to `task-threads.ts`, and import it from there in `workflow-cards.ts`, `decisions-control.ts`, `thread-notifier.ts` and `app-store.ts`. `workflow-cards.ts` then imports from `task-threads.ts`, and not the other way round.

### 2. One routing function

Add to `apps/desktop/contracts/workflow-cards.ts`:

```ts
export interface CardRoute {
  /** The thread that shows the copy, or whose agent answers. */
  readonly entry: ThreadRef;
  /** The entry point's agent answers it; the user sees no copy. */
  readonly toAgent: boolean;
  /** Set in an epic. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
  /** The raising thread's label. Set for a sub-thread card, not for a subtask lead's card. */
  readonly from?: string;
}

export function cardRoute(
  state: CardState,
  owner: ThreadRef,
  dialog: SessionExtensionDialogRecord | HostUiRequest,
): CardRoute | undefined;
```

`CardState` gains `workspaces` and `childThreadLinks` from `DesktopAppState`. Callers already pass the full state, except `workflow-progress.ts`, which calls only `leadCardsForUser`; `leadCardsForUser` keeps a narrow parameter type.

Rules, in order:
1. The owner leads a workflow node (`workflowLeadOf`): `entry` is the workflow thread, `subtask` is the node, `toAgent` is `goesToWorkflowLead(dialog, workflowDecisionValues(state, workflow))`. No `from`. This is today's rule, unchanged.
2. The owner has no entry point (decision 1): return `undefined`.
3. Else the owner is a sub-thread:
   - `from` is the label `taskThreadsOf(state, owner)` gives the owner: the role label for a worker ("Reviewer", "Implementer", "Designer", "PR Babysitter"), the thread title for a helper.
   - In an epic (`readOnlyEntryOf` kind "workflow"), `subtask` is the node whose lead is `topThreadOf(owner)`.
   - `toAgent` is true only when the dialog is a `select` or a `confirm` and the entry point's `subthread_card` value is "lead" (decision 3). A text prompt never goes to an agent.

`goesToWorkflowLead` stays for rule 1 and for `notificationTarget`, which does not change.

### 3. Where the setting is read

The setting is read once, at the entry point. There is no hop in between.
- In an epic, every card is read against the workflow thread's settings: a subtask lead's card by its own type (today), a sub-thread card by `subthread_card`. Use `workflowDecisionValues(state, workflow)`.
- In a plain task, a sub-thread card is read against the task lead's settings: `resolvedValues(state.leadDecisions, { rootWorkspaceId: workspace.rootWorkspaceId ?? entry.workspaceId, sessionKey: "<workspaceId>:<sessionId>" })`, the same rule `decisionPolicyOf` uses in `app-store.ts`.
- A subtask lead's settings are never read for cards. This matches "Only one lead decides": a subtask lead never decides.

### 4. The drawn cards

`ThreadCard` gains `from?: string`.

`threadCards(state, ref)`:
1. If `ref` leads a workflow node, return `[]` (today).
2. Start with every own card of `ref`, owned by `ref`, as today. The raising thread always shows its own card, also on "Lead decides".
3. Only when `ref` runs a workflow or is a task lead (`taskLeadOf(state, ref)` is `ref`): append the cards of every other thread whose `cardRoute(...).entry` is `ref` and whose route has `toAgent` false, owned by that thread, with the route's `subtask` and `from`. Visit the threads in this order:
   - For a workflow thread: for each node in node order, the node's lead, then the lead's descendants.
   - For any other thread: its descendants.
   - Descendants come from the existing `descendantThreads(state.childThreadLinks, ref)` in `apps/desktop/contracts/archive-family.ts`, breadth first, in link order.
   - Within a thread, cards keep their order.

`openQuestionIds`, `shownCards`, the sidebar waiting mark in `thread-groups.ts`, the phone's `threadCards` uses and the quick-answer rule all follow from `threadCards`, with no further change. So the entry point's row has the waiting mark while a copy is open.

The renderer draws `from`:
- `question-card.tsx`: next to the subtask line, a `<div className="question-card__from" data-testid="question-card-from">{from}</div>` when `from` is set.
- `extension-session-ui.tsx`: the same line for a text prompt, with the same test id.
- Style `.question-card__from` like `.question-card__subtask`.

The user answers a copy the way the workflow thread's copies are answered today: the card's `owner` gets the response. So the answer reaches the raising thread, its dialog closes, and every copy goes with it, because there is only one dialog.

### 5. Records carry the raising thread's label

A choice or a confirmation for the user is also recorded in the entry point's transcript, as the workflow thread does for lead cards today.

- `packages/session-driver/src/transcript.ts`: the asked half of `QuestionRecordWrite` and `SessionTranscriptQuestion` gain `readonly from?: string`.
- `packages/pi-sdk-driver/src/session-supervisor.ts`: `appendQuestionRecord` and `recordQuestion` write `from` in the `pi-gui.question` entry and the live `transcriptItemAppended` item, next to `subtask`. The outcome half reads `from` from the asked entry, like `subtask`.
- `packages/pi-sdk-driver/src/session-supervisor-utils.ts`: `transcriptFromSources` reads `from` when it is a non-empty string.
- `apps/desktop/src/features/conversation/question-record.tsx`: a line `<div className="question-record__from" data-testid="question-record-from">{from}</div>` after the subtask line, in both the open and the closed form.

### 6. Main: relay, records and answers for every routed card

`WorkflowOwnerHost` changes:
- Remove `workflowDecisions`.
- Add `openDialogThreads(): readonly SessionRef[]`: every thread with at least one open dialog in `sessionState.extensionUiBySession`. In `app-store.ts`, walk `this.state.workspaces` and their `sessions`, and keep each ref whose `sessionKey` has open dialogs; do not parse keys.
- Add `cardRoute(owner: SessionRef, dialog: SessionExtensionDialogRecord): CardRoute | undefined`. In `app-store.ts` it calls the contract `cardRoute` with `{ ...this.state, workflows: this.workflowOwner.views(), sessionExtensionUiBySession: <built from sessionState.extensionUiBySession> }`. `views()` holds the leads that are still starting, as `withStarting` does today.
- Keep `pendingDialogs(ref)`.

`relayQuestions()`: for each `ref` of `openDialogThreads()`, for each `dialog` of `pendingDialogs(ref)` that is a `select` or a `confirm`, with `route = host.cardRoute(ref, dialog)`, `route?.toAgent` true and the id not yet relayed: send one message to `route.entry`.
- A subtask lead's card (no `route.from`): today's `questionNotice` or `cardNotice`, with today's sender.
- A sub-thread card: the new `subThreadCardNotice(route, dialog, parentTask?)`, with `thread: ref` as the sender thread. The app sender is `{ kind: "workflow", parentTask, subtask: route.subtask.taskId }` in an epic, and `{ kind: "pi-gui" }` in a plain task.

`subThreadCardNotice` text, one line each:
```
Card: <heading>
The <from> thread of <"this task" | "subtask <taskId> (<title>) of the epic workflow for <parentTask>"> shows this card. It waits for the answer.
Context:                                  (only when there is context)
<context of a select: splitQuestionTitle(title).context; of a confirm: message; cut to 1500 characters plus " ..." like cardNotice>
Options: <a> | <b>                        (select)
Answers: Confirm | Decline                (confirm)
Question id: <requestId>
Answer it with answer_subtask_question. Decide yourself only when what you know makes the answer clear: decided_by workflow, with a reason, a cost and an impact. Otherwise ask the user with ask_user first, then pass on their answer with decided_by user.
```

Rename `mirrorLeadQuestions` to `mirrorQuestions` and `mirrorLeadOutcome` to `mirrorOutcome`, and update their callers in `app-store.ts` and the tests. `mirrorQuestions()`: for each open dialog of `openDialogThreads()` that `isQuestionDialog` accepts, with a route whose `toAgent` is false, write the asked record once into `route.entry` with `subtask` and `from` when set. `mirrorOutcome` stays keyed by request id.

`answerQuestion(caller, questionId, answer, decision)`:
- Find the dialog with `questionId` among `openDialogThreads()`. Take it only when `route.entry` is `caller`. If none, refuse: `No open card sent to this thread has the id <id>. Use the question id from the message. Nothing was answered.` The check "This thread runs no workflow." goes away; the route decides.
- `toAgent` false, or a text prompt: today's refusal "This card waits for the user, not for you. ...".
- The confirm-answer check, the reason, cost and impact check, the `answering` set and the respond call stay as today, with the card's owner in place of the lead.
- The decision type is `subthread_card` for a sub-thread card (the route has `from`), else today's type.
- `decidedBy` of the entry is "workflow-lead" when `caller` runs a workflow, else "lead".
- `what` for a sub-thread card adds ` from the <from> thread` after today's text, for example `Picked "Allow once" on "Allow a forced git command?" from the Reviewer thread`.
- The note goes to the card's owner: the same decision entry, or, for `decided_by` user, `Decided by the user, passed on by the <"workflow thread" | "task lead">: <answer>`.
- `AnswerResult` when answered: `taskId` and `title` become optional (absent in a plain task), and `from?: string` is added.

`workflow-runtime.ts`:
- `answerRecord` writes `Answered a card from the <from> thread[ of <taskId> (<title>)]: <question>` when `from` is set, else today's text.
- The tool reply is `The answer went to the <from> thread. It is shown in this thread.` when `from` is set, else today's text.
- The tool description adds: it also answers a card of a worker or helper thread under this thread that pi-gui sent as a message, when Sub-thread cards is set to Lead decides. The name and the parameters do not change. `decided_by` "workflow" keeps meaning "you decided".

### 7. The decision type

- `apps/desktop/contracts/lead-decisions.ts`: add `subthread_card` after `subtask_question` in `DECISION_TYPES`, label "Sub-thread cards", default "ask".
- `plugins/lifecycle/src/decisions.ts`: the same id and label in its mirrored lists. No lifecycle tool covers it, so the plugin shows no new card.
- The Settings page and the Decisions control list every type, so the row shows with no UI change. `workflowAgentInstructions` and the plugin's "You decide" line list it when it is "lead", because they loop over every type.

### 8. Restart

No new code. A card cannot survive a restart: its promise lives in the runtime that stopped. Today:
- The driver marks every open choice or confirmation open in the catalog (`questionRecorder` with `markOpen: true`), guard cards included (spike 3).
- At start, `reaskCutOffQuestions` sends the raising thread a notice to ask again ("If a tool call of yours asked it, call that tool again").
- The re-asked card has a new id, so `relayQuestions` and `mirrorQuestions` route it like a new card.
- The old copy in the entry point is not marked open (`appendQuestionRecord` uses `markOpen: false`). So on reload it shows as "Not answered", like every closed record.

### 9. Phone parity at protocol version 15

The phone's protocol enum `DecisionType` has no `subthread_card`, and serde refuses an unknown variant (spike 1). One such value would make an older phone drop the whole message. An unknown field, by contrast, is ignored (spike 7). So the type needs a version bump, and the label does not.

Protocol (`crates/pi-remote-protocol`):
- `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 15 }`. Add `pub const SUBTHREAD_CARDS_SINCE_VERSION: u16 = 15;` after `MERGE_QUEUE_SINCE_VERSION`, with the doc line "The first protocol version that has the Sub-thread cards decision type."
- `DecisionType` gains `SubthreadCard` after `SubtaskQuestion`, doc "The cards of a task's workers and helpers. Needs protocol version 15."
- `Card` and `QuestionEntry` gain `from: Option<String>` with `#[serde(default, skip_serializing_if = "Option::is_none")]`, after `subtask`, doc "The label of the worker or helper thread that raised the card, when it is not the thread itself."
- New test file `tests/subthread_cards.rs`. Update the version asserts in `tests/versions.rs`, `tests/decisions.rs` and `tests/merge_queue.rs`, the README's version list (its test `tests/readme.rs` checks it), and regenerate `generated/` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.

Desktop (`apps/desktop/electron/remote`):
- `phone-projection.ts`: add `export const SUBTHREAD_CARDS_SINCE_VERSION = 15;` next to `DECISIONS_SINCE_VERSION`. A custom item whose `decision.type` is `subthread_card` is left out when `version < SUBTHREAD_CARDS_SINCE_VERSION`.
- `phone-decisions.ts`: `threadDecisionsMessage` and `projectDecisionsMessage` gain a last parameter `version: number`. `rowsOf` leaves out the `subthread_card` row when `version < SUBTHREAD_CARDS_SINCE_VERSION`. `phone-view.ts` passes `this.host.phoneVersion ?? DECISIONS_SINCE_VERSION`, the same default the transcript uses, so a host with no version still gets eleven rows.
- `set_decision` and `set_decision_default` need no change: they accept every known type.
- `phone-questions.ts`: `phoneCard` sets `from` from `ThreadCard.from`, and `questionContent` returns `from` from `SessionTranscriptQuestion.from`, each cut with `cutChars(..., LABEL_MAX_CHARS)`. `projectTranscript` puts it on the question entry. The label goes to every version.

Phone core (`crates/pi-remote-core`):
- `CardView` gains `from: Option<String>` after `subtask`; `app.rs` copies `card.from`.
- The `Question` item of `view.rs` gains `from: Option<String>` after `subtask`; `items.rs` copies `question.from`.
- The Decisions sheet needs no change: it shows the desktop's rows and labels, and parses the type with the protocol enum, which now knows `subthread_card`.
- Regenerate the Swift shell types (the `typegen` test, `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift`).

iOS (`apps/ios/Pi/Views`):
- `CardBar.swift`: after the subtask line, `if let from = card.from { Text(verbatim: from) ... .accessibilityIdentifier("card-from") }`, styled like the subtask line.
- `QuestionView.swift`: a `from: String?` property, drawn after the subtask line with the identifier `question-from-\(index)`. `ThreadScreen.swift` passes it from the `.question` item.
- `DecisionsSheet.swift` and `DecisionEntryView.swift` need no change: they draw rows and entries from the core's strings.

## Spikes

1. Unknown decision type on the phone. A throwaway crate in `/tmp/spike-subthread/proto` depends on `crates/pi-remote-protocol` by path. It parsed `{"decision_type":"subtask_question",...}` as a `DecisionRow`, and refused `{"decision_type":"subthread_card",...}` with "unknown variant `subthread_card`". So decision 9 is needed.
2. Parent links in main. Read, not run. `ChildThreadLink` holds parent and child refs and the worker role (`desktop-state.ts`). Main derives the links from the orchestration children (`orchestrationChildrenState`). `initializeInternal` calls `restorePersistedUiState` (line 4223), which restores them, before `reaskCutOffQuestions` (line 4470). `readOnlyEntryOf` gives the workflow thread for a lead's worker and for a helper of that worker, and the task lead for a plain task's worker (existing scenario "each kind of thread gets its read-only entry").
3. Guard cards. Read, not run. `git-force-guard.ts` calls `ctx.ui.select(title, ["Allow once", "Refuse"], { signal })`. The request has no `decisionType` and no `askUser`. `questionOf` accepts it, so `createDialogPromise` in `session-supervisor.ts` records it and marks it open. So a guard card is a question card, has no decision type of its own, and is re-asked after a restart.
4. Answers to a copy. Read. The existing scenario "a worker's question card is answerable from its pill" shows that an answer goes to the card's owner as `respondToHostUiRequest(owner, { requestId, value })`. The workflow thread's lead cards use the same `ThreadCard.owner` path.
5. Who gets the tool. `answer_subtask_question` is registered by the workflow runtime extension in every thread, task leads included; this designer thread has it in its tool list.
6. Check commands. In the primary checkout (the worktree has no `node_modules` yet), `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-cards.spec.ts -g "a thread outside a workflow keeps its own cards and waiting mark"` passed. The same command with a test name that does not exist exited 1, and with a test file that does not exist exited 1.

7. Unknown fields on the phone. The same crate parsed a `Card` and a `QuestionEntry` that carry an extra `"from":"Reviewer"` key with today's types: both parsed, and the key was ignored. So the label can go to every phone version.
8. iOS check commands. This machine has Xcode 27.0 and the iOS 27.0 simulator runtime. Earlier iOS UI scenarios run in `apps/desktop/tests/production/ios-app.spec.ts` against a real desktop through a local relay, on a simulator, so they need no device.

## Review bar

The checks prove:
- the routing rule in the shared function: entry point, labels, depth 2 in a plain task and in an epic, a subtask lead's thread shows none, a plain thread's child is not lifted, "Lead decides" removes the copy but not the raising thread's own card, a text prompt always goes to the user, and the entry point's waiting mark;
- the relay, the records and the answers in main: one message per card, sent to the entry point only; the epic reads the workflow thread's setting and not the lead's; only the entry point may answer; the decision entry, its type and who decided; the note in the raising thread; records with the label;
- on the real Electron app: a plain task reviewer's forced-git card answered in the lead thread unblocks the reviewer and closes the reviewer's own card; the same for a helper of an implementer in an epic, answered in the workflow thread; on "Lead decides", the task lead's agent answers with a reason, the decision entry shows, and no card or record shows in the lead; after a restart, the card shows in the lead again and the old copy reads "Not answered";
- the twelve decision types and their defaults;
- the version 15 JSON of the type and the label; the desktop's gate for a phone at version 15 and 14, the row, the set command, the entries and the label; the core's card and question views with and without the label; and on a simulator against a real desktop, the label on the card bar and the question record and the answer reaching the worker.

They leave out (accepted risk):
- notifications, which do not change;
- the iOS Decisions sheet with the new row, and the iOS decision entry of the new type; neither has new iOS code, and the core and desktop checks cover the data;
- an older phone build on a real device; the version 14 desktop check and spike 7 stand in;
- text prompts from a sub-thread on the real app; the unit check covers their route;
- a confirmation from a sub-thread on the real app; the unit checks cover its relay and answer, and it uses the same paths as a lead's confirmation;
- the quality of the agent's reason, cost and impact; only that they are not empty;
- the plugin's mirrored type list beyond the existing label check;
- pixel styling of the label.

## Size

The change has 15 scenarios, more than 12:
- 10 are new: 6 in `sub-thread-cards`, and one each in `desktop-remote-api`, `remote-protocol`, `remote-client-core` and `ios-app`.
- 4 are existing scenarios copied unchanged, because their requirement texts change (`lead-decisions`, `epic-workflow`, and two in `desktop-remote-api`).
- 1 is reworded: the merge queue protocol scenario no longer says the highest version is 14.

Decision: the user chose to keep one change. The phone part uses the decision type and the `from` label that the desktop part defines. In one change they are defined once. Only 10 scenarios are new.

Not chosen: a split into two subtasks, one for the desktop with a temporary phone guard and one for phone parity. It would build the guard and remove it again, and needs a second review round.

## Risks / Trade-offs

- An entry point that waits on its own card cannot read a relayed message until the user answers its own card. On "Lead decides", the worker waits that long. This is the same today for a workflow thread.
- A worker's own card still shows in its own thread on "Lead decides". The user may answer it there first. The `answering` set and the single dialog make sure only one answer counts.
- `answer_subtask_question` keeps its name and `decided_by` values in a plain task, where "workflow" reads oddly. The message says exactly what to pass. One tool for one job is simpler than two.
- `threadCards` now walks descendants for every sidebar row. `descendantThreads` scans the link list once per visited thread. Task trees are small (a lead, up to four workers, a few helpers), so this stays cheap.

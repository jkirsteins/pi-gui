## Context

An epic workflow has one workflow thread and one lead thread per started subtask. Each lead is a normal lifecycle lead. Its cards come from `ctx.ui.confirm` and `ctx.ui.select` calls in the lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`):

| Card                                            | Call                                                        | Who must answer                                 |
| ----------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------- |
| `ask_user` question                             | `ctx.ui.select(questionTitle(q, context), options)`         | workflow agent first                            |
| design approval "Approve design: <task>"        | `ctx.ui.confirm` with tabs, in `setStage`                   | user                                            |
| plan approval "Execute this plan: <task>?"      | `ctx.ui.confirm`, in `setStage`                             | user                                            |
| merge card "PR #<n> is ready. Merge it?"        | `ctx.ui.select(..., ["Merge", "Not yet"])`, in `offerMerge` | nobody: replaced by the standing approval (D12) |
| switch kind, backlog setup, lifecycle setup     | `ctx.ui.confirm`                                            | user                                            |
| archive offer "Task done. Archive this thread?" | `ctx.ui.select`                                             | nobody: replaced by the automatic archive (D13) |

How a card travels today:

1. pi calls pi-gui's `ExtensionUIContext` in `packages/pi-sdk-driver/src/session-supervisor.ts` (`createExtensionUiContext`). It emits a `hostUiRequest` event with a `requestId` and keeps the promise in `record.pendingHostUiRequests`.
2. Main's `DesktopAppStore.applyHostUiRequest` (`apps/desktop/electron/application/app-store.ts`) adds the request to `extensionUiBySession[<lead key>].pendingDialogs`. The window gets it as `sessionExtensionUiBySession`.
3. `App.tsx` draws the selected thread's `pendingDialogs` with `PendingQuestionCard` and `ModalPrompt`, and answers with `respondToHostUiRequest(selected thread, response)`.
4. `respondToHostUiRequest` resolves the promise in the lead's runtime. The lead's tool call continues.

The board (`workflow-board.tsx`) already reads each lead's `pendingDialogs` for "Needs you" and for the "Approve N designs" batch, and answers lead cards with the lead's own ref. So a lead's card can be answered from anywhere if the answer carries the lead's ref and the `requestId`.

## Goals / Non-Goals

**Goals**

- The user answers everything in the workflow thread. Lead threads show no card and no waiting mark.
- A lead's `ask_user` question goes to the workflow agent. The agent answers it or asks the user first, and every answer is recorded in the workflow thread.
- The workflow agent has written instructions for that role.
- Design and plan approvals always come from the user, on the lead's own card, shown in the workflow thread.
- A workflow lead's pull request is merged without a card once it is safe. A finished lead is archived without a card.
- Threads that are not workflow leads do not change.

**Non-Goals**

- Scheduling and starting subtasks (apart from one flag on the new lead).
- Moving or copying cards between sessions in main's state.
- Deleting anything: history, transcripts and worktrees stay.

## Decisions

### D1. Cards stay with the lead. Only where they are drawn changes.

A lead's card stays in the lead's `pendingDialogs`, and it is always answered with the lead's ref. One pure module decides where a card is drawn. The window, the sidebar, the board and the notification manager all use it. Nothing is copied, so there is nothing to keep in sync, and the existing batch approval keeps working unchanged.

New file `apps/desktop/contracts/workflow-cards.ts`:

```ts
import type { HostUiRequest } from "@pi-gui/session-driver";
import type { DesktopAppState, SessionExtensionDialogRecord } from "./desktop-state";
import type { WorkflowNodeView, WorkflowView } from "./workflows";

export interface ThreadRef {
  readonly workspaceId: string;
  readonly sessionId: string;
}
export type CardState = Pick<DesktopAppState, "workflows" | "sessionExtensionUiBySession">;

export interface ThreadCard {
  /** The thread whose card it is; answers go to it. */
  readonly owner: ThreadRef;
  readonly dialog: SessionExtensionDialogRecord;
  /** Set when a lead's card is drawn in its workflow thread. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
}

/** The lifecycle's ask_user question. In a workflow lead it goes to the workflow agent, not the user. */
export function isWorkflowQuestion(dialog: SessionExtensionDialogRecord | HostUiRequest): boolean;
//   dialog.kind === "select" && dialog.askUser === true

/** The workflow and subtask a thread leads, or undefined. Any node whose lead is `ref` counts, whatever its status. */
export function workflowLeadOf(
  workflows: readonly WorkflowView[],
  ref: ThreadRef,
): { readonly workflow: WorkflowView; readonly node: WorkflowNodeView } | undefined;

/** A lead's open cards that wait for the user: every card except its ask_user questions. */
export function leadCardsForUser(state: CardState, lead: ThreadRef): SessionExtensionDialogRecord[];

/** The cards drawn in a thread's view, in order. */
export function threadCards(state: CardState, ref: ThreadRef): ThreadCard[];
//   - ref is a workflow lead -> []
//   - otherwise its own pendingDialogs (owner ref, no subtask), then, when ref is a workflow
//     thread, for each node in board order that has a lead: leadCardsForUser(lead) with
//     owner = lead and subtask = { taskId, title }.

/** The thread a desktop notification for this request names and opens, or undefined for none. */
export function notificationTarget(
  state: CardState,
  ref: ThreadRef,
  request: HostUiRequest,
): ThreadRef | undefined;
//   - ref is a workflow lead and isWorkflowQuestion(request) -> undefined
//   - ref is a workflow lead -> the workflow thread's ref
//   - otherwise -> ref
```

The session key is `${workspaceId}:${sessionId}`, as everywhere else.

### D2. The window draws `threadCards` and answers each card through its owner.

- `apps/desktop/src/features/extensions/question-card.tsx`: `PendingDialogsProps` becomes `{ cards: readonly ThreadCard[]; onRespond: (card: ThreadCard, response: HostUiResponse) => void; canReply?: boolean }`. `PendingQuestionCard` draws the first card whose dialog `isQuestionDialog`. `ModalPrompt` draws the first card whose dialog is not. `QuestionCard` gets an optional prop `subtask`. When set, it draws `<div className="question-card__subtask" data-testid="question-card-subtask">{taskId} {title}</div>` as the first child of the card, above the heading. `ExtensionDialog` in `extension-session-ui.tsx` gets the same optional prop and draws the same element inside the dialog, above its title, outside the element that labels the dialog (so its accessible name stays the title).
- `apps/desktop/src/app/App.tsx`: build `cards = threadCards(snapshot, selected ref)` (empty when nothing is selected). `onRespond(card, response)` calls `api.respondToHostUiRequest(card.owner.workspaceId, card.owner.sessionId, response)`, then focuses the composer as today. `canReply` is true only when the first question card's owner is the selected thread and the selected thread is running. So "or type a reply below" never shows on a lead's card.
- A reply typed in the workflow thread's composer goes to the workflow agent. It does not close a lead's card. This needs no code: `hasPendingQuestion` and `closePendingQuestions` already use only the thread's own `pendingDialogs`.
- Add a small style for `.question-card__subtask` in the stylesheet that holds `.question-card` (muted, small text).

### D3. Sidebar, board and notifications use the same module.

- `apps/desktop/src/features/threads/thread-groups.ts`, `buildThreadSidebarModel`: `awaiting = threadCards(state, { workspaceId: entry.workspaceId, sessionId: entry.session.id }).length > 0`. A lead is never awaiting. A workflow thread is awaiting while one of its leads has a card for the user.
- `apps/desktop/src/features/workflows/workflow-board.tsx`, `nodeStatusLabel`: "Needs you" when `node.lead` has at least one dialog for which `isWorkflowQuestion` is false (use `leadUi(ui, node.lead).filter((d) => !isWorkflowQuestion(d))`). `designApprovals` does not change.
- `apps/desktop/electron/platform/notification-manager.ts`, `handleEvent`: for a `hostUiRequest` event, compute `target = this.latestState ? notificationTarget(this.latestState, event.sessionRef, event.request) : event.sessionRef`. If `target` is undefined, send nothing. Otherwise use `target` instead of `event.sessionRef` for `isMuted`, for `shouldNotify` (the actively viewed check), for `titleForSession` and for `showNotification`. `runFailed` events keep using their own ref. To do this, pass the target ref into `shouldNotify` as a second parameter that defaults to `event.sessionRef`.

### D4. `ask_user` marks its card with `askUser`.

pi passes `ctx.ui.select` options to the host as they are (`pi-coding-agent/dist/core/extensions/runner.js`, lines 369 to 376: `withUIPrompt("select", title, () => ui.select(title, options, opts))`). The design tabs already travel this way on `confirm`.

- `plugins/lifecycle/extensions/lifecycle.ts`, `ask_user`: call `ctx.ui.select(title, labels, { signal, askUser: true } as ExtensionUIDialogOptions)`. In every thread. The mark changes nothing outside a workflow.
- `packages/session-driver/src/types.ts`: the `select` member of `HostUiRequest` gets `/** The lifecycle's ask_user question. */ readonly askUser?: boolean;`.
- `packages/pi-sdk-driver/src/session-supervisor.ts`, `select` in `createExtensionUiContext`: add `...((opts as { askUser?: unknown } | undefined)?.askUser === true ? { askUser: true } : {})` to the request it builds.

The mark is a plain field. Main stores the whole request object as the dialog, and the runtime process sends events as JSON, so it reaches the window with no other change.

### D5. Main relays a lead's question to the workflow thread, once.

In `apps/desktop/electron/workflows/app-store-workflows.ts`:

- `WorkflowOwnerHost` gets two members:

  ```ts
  /** A thread's open cards, oldest first. */
  pendingDialogs(ref: SessionRef): readonly SessionExtensionDialogRecord[];
  /** Answers a thread's open card, as the user's click does. */
  respond(ref: SessionRef, response: HostUiResponse): Promise<void>;
  ```

  `DesktopAppStore` implements them as `this.sessionState.extensionUiBySession.get(sessionKey(ref))?.pendingDialogs ?? []` and `this.respondToHostUiRequest(ref, response).then(() => undefined)`.

- One send path for the workflow thread. Add `let sends: Promise<void> = Promise.resolve()` and `function send(ref: SessionRef, text: string): Promise<void>`, which chains `host.deliver(ref, text)` after the previous send and returns the new link. Errors reject the returned promise but do not break the chain (`sends = next.catch(() => undefined)`). `tell` uses `send` instead of `host.deliver`. So every message to a workflow thread goes one at a time, as the existing requirement says.

- A set `relayed = new Set<string>()` of request ids already sent.

- `async function relayQuestions(): Promise<void>`: for every workflow, for every node with a `lead`, for every dialog in `host.pendingDialogs(lead)` with `isWorkflowQuestion(dialog)` and `!relayed.has(dialog.requestId)`: add the id to `relayed`, then `await send(workflow thread ref, questionNotice(workflow, node, dialog))`. On a failed send, delete the id from `relayed` and log `[workflows] could not relay a lead's question`, so a later call tries again.

- `relayQuestions` runs at the end of `tickOnce`, and is returned on the owner as `relayQuestions()`. `DesktopAppStore.applyHostUiRequest` calls `this.workflowOwner.relayQuestions()` (not awaited, errors logged) after it added a dialog (the `default` branch, when `isExtensionUiDialogRequest`). The tick call covers the short time after a lead starts and before its `lead` link is saved.

- The message text, exported for tests:

  ```ts
  export function questionNotice(
    workflow: WorkflowRecord,
    node: WorkflowNode,
    dialog: Extract<SessionExtensionDialogRecord, { kind: "select" }>,
  ): string {
    const { heading, context } = splitQuestionTitle(dialog.title);
    return [
      `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} asks a question with ask_user. Its lead waits for the answer.`,
      `Question: ${heading}`,
      ...(context ? ["Context:", context] : []),
      `Options: ${dialog.options.join(" | ")}`,
      `Question id: ${dialog.requestId}`,
      "Answer it with answer_subtask_question when the epic and what you know make the answer clear. Otherwise ask the user with ask_user first, then pass on their answer with answer_subtask_question. The answer can be one of the options or your own text.",
    ].join("\n");
  }
  ```

  `splitQuestionTitle` comes from `apps/desktop/contracts/question-dialogs.ts`.

### D6. The workflow agent answers with `answer_subtask_question`, and every answer is recorded.

- Owner method, in `createWorkflowOwner`:

  ```ts
  export type AnswerResult =
    | { readonly answered: true; readonly taskId: string; readonly title: string; readonly question: string }
    | { readonly answered: false; readonly reason: string };
  answerQuestion(caller: SessionRef, questionId: string, answer: string): Promise<AnswerResult>;
  ```

  Steps: find the workflow whose thread is `caller`, else `{ answered: false, reason: "This thread runs no workflow." }`. Look through `host.pendingDialogs(lead)` of each node with a lead for a dialog with `requestId === questionId`. None found: `reason: "No open question of a lead of this workflow has the id <id>. Use the question id from the workflow's message."`. Found but `!isWorkflowQuestion(dialog)`: `reason: "This card waits for the user, not for you. The user answers it in this thread. Nothing was answered."`. Otherwise `await host.respond(lead, { requestId: questionId, value: answer })` and return `{ answered: true, taskId: node.taskId, title: node.title, question: splitQuestionTitle(dialog.title).heading }`.

- `WorkflowRuntimeBridge` (`workflow-runtime.ts`) gets `answerQuestion(caller: SessionRef, input: { questionId: string; answer: string }, ctx: ExtensionContext): Promise<AnswerResult>`. `runtime-bridges.ts`: `createRuntimeWorkflowBridge` adds `answerQuestion: (_caller, input, ctx) => callMain("workflows.answerQuestion", [callerThreadOf(ctx), input])`, and `createWorkflowHostHandlers` adds `"workflows.answerQuestion": ([caller, input]) => { const [ref, ctx] = resolve(caller); return bridge.answerQuestion(ref, input as never, ctx); }`. `main.ts` adds `answerQuestion: (caller, input) => store.answerWorkflowQuestion(caller, input.questionId, input.answer)`. `DesktopAppStore.answerWorkflowQuestion` awaits `initialize()` and calls `this.workflowOwner.answerQuestion`.

- Tool, `createAnswerSubtaskQuestionTool(deps, record)` in `workflow-runtime.ts`, where `record: (text: string) => void` posts the record. `createWorkflowRuntimeExtension` registers it next to the two plan tools and passes `(text) => pi.sendMessage({ customType: "workflow-answer", content: text, display: true })`. Name `answer_subtask_question`, label "Answer subtask question".
  - description: "Answer a question that a subtask lead of the epic workflow this thread runs asked with ask_user. pi-gui sends each such question to this thread as a message with its question id. Answer it yourself only when the epic and what you know make the answer clear. Otherwise ask the user with ask_user first and pass on their answer. Every answer is shown in this thread with your reason. Design approvals, plan approvals and other cards wait for the user, who answers them in this thread; this tool cannot answer them."
  - promptSnippet: "answer_subtask_question: answer a subtask lead's ask_user question, with who decided and why."
  - parameters, all required: `question_id` (string, "The question id from the workflow's message."), `answer` (string, "The answer: one of the options, or your own text."), `decided_by` (string, enum `["workflow", "user"]`, "workflow when you decided, user when you pass on the user's answer."), `reason` (string, "Why, in one line.").
  - execute: no caller -> "This thread cannot answer a subtask question."; empty `question_id`, `answer` or `reason` after trim, or `decided_by` not one of the two -> "Give the question id, the answer, decided_by (workflow or user) and a one-line reason. Nothing was answered."; refused -> the reason, and no record; answered -> call `record(answerRecord(result, answer, decidedBy, reason))`, then reply `The answer went to the lead of ${taskId}. It is shown in this thread.`
  - The record text, exported for tests:

    ```ts
    export function answerRecord(
      result: { taskId: string; title: string; question: string },
      answer: string,
      decidedBy: "workflow" | "user",
      reason: string,
    ): string {
      return [
        `Answered a question from ${result.taskId} (${result.title}): ${result.question}`,
        `Answer: ${answer}`,
        `Decided by: ${decidedBy === "workflow" ? "the workflow agent" : "the user"}`,
        `Reason: ${oneLine(reason)}`,
      ].join("\n");
    }
    ```

    `oneLine` collapses white space to single spaces (write it in the same file: `text.trim().replace(/\s+/g, " ")`).

  - Why a custom message: pi draws a displayed custom message in the thread with its `customType` as the label (`timeline-item.tsx`), and keeps it in the transcript. Called while the tool runs, `pi.sendMessage` without options queues it as a steer, delivered before the next model call (pi docs, `pi.sendMessage`), so it needs no extra turn. A tool result alone is easy to miss in the timeline.

### D7. A lead knows it belongs to a workflow through the app-owned flag `pi-gui-workflow-lead`.

The first message (the brief) already names the workflow, but parsing it would tie the plugin to pi-gui's wording. A flag is how pi-gui already tells the plugin a thread's parent (`pi-gui-parent-session`) and task kind (`pi-gui-task-kind`). Saved flags are stored per session and passed again when the session opens after a restart (`recordExtensionFlags`, `sessionFlags` -> `flagsForOpening`).

- `apps/desktop/contracts/extension-flags.ts`: `export const WORKFLOW_LEAD_FLAG = "pi-gui-workflow-lead";`.
- `apps/desktop/electron/workspace/app-store-worktree.ts`: `startWorktreeThread`'s input and `ThreadSessionInput` get `readonly appFlags?: ExtensionFlagValues`. In `createThreadSession`, resolve them separately: `const app = input.appFlags ? await store.resolveExtensionFlags(input.rootWorkspaceId, input.appFlags) : undefined;` and use `applied = { ...extensionFlags.applied, ...app?.applied }` for both `extensionFlagValues` and the first argument of `recordExtensionFlags`. The workspace-defaults argument stays exactly as today. Reason: passing the flag through `extensionFlags` would make `recordExtensionFlags` replace the project's remembered flag choices with `{}` (`app-store.ts`, `recordExtensionFlags`: `workspaceDefaults` with empty `chosen` deletes the defaults). `resolveExtensionFlags` drops the flag when no enabled extension registered it, so with the lifecycle built-in off nothing is sent.
- `WorkflowOwnerHost.startLead` input gets `workflowSessionId: string`. `startLeads` passes `workflow.sessionId`. `app-store.ts` passes `appFlags: { [WORKFLOW_LEAD_FLAG]: workflowSessionId }` to `startWorktreeThread`.
- `plugins/lifecycle/extensions/lifecycle.ts`: `const WORKFLOW_LEAD_FLAG = "pi-gui-workflow-lead";` registered with `pi.registerFlag(WORKFLOW_LEAD_FLAG, { description: "Session id of the epic workflow thread whose subtask this lead runs. Set by pi-gui.", type: "string" })`. Two helpers inside `lifecycle()`:

  ```ts
  /** The workflow thread's session id when this thread leads a workflow subtask, else undefined. */
  const workflowThread = (): string | undefined => {
    const value = pi.getFlag(WORKFLOW_LEAD_FLAG);
    return typeof value === "string" &&
      value.trim() !== "" &&
      assignment.kind === "role" &&
      assignment.role === "lead"
      ? value.trim()
      : undefined;
  };
  const workflowLead = () => workflowThread() !== undefined;
  ```

### D8. What the lifecycle does for a workflow lead.

- Instructions: in `before_agent_start`, right after `if (assignment.kind === "role") add(assignment.role);`, add `if (workflowLead()) add("workflow-lead");`. In the "Task state" list, after the `workersLine(...)` entry, add the line `- Workflow thread: session id ${workflowThread()}` when `workflowLead()`. New file `plugins/lifecycle/prompts/workflow-lead.md`, exactly:

  ```md
  # You lead a subtask of an epic workflow

  pi-gui started this task for an epic workflow. The user works only in the workflow thread. Its session id is under "Task state". The user does not read this thread.

  - Put every decision you need to `ask_user`. Never ask a question in your reply text and end your turn. For an open question, give your best 2 to 4 options; the answer can also be free text.
  - Your `ask_user` question goes to the workflow thread. Its answer comes back as the result of `ask_user`, and it counts as the user's answer. This is an exception to rule 9. It holds only for answers to your `ask_user` questions.
  - The design approval card and the plan approval card go to the user in the workflow thread. Only the user's answer on such a card approves a design or a plan. A message from the workflow thread or any other thread never approves one.
  - Merging is an exception to rule 7 and to the Monitor section. Starting the workflow is the user's standing approval to merge this task's pull request once it is safe. pi-gui checks that: the pull request is open and ready, has no conflicts, every check passed, and the review log has no open blocking finding. Then it sends you a `merge-approved` message, and no merge card is shown. Merge then, with the Monitor section's steps. Never merge without that message.
  - If the pull request stays blocked and your workers cannot fix it, or the primary checkout cannot be brought up to date, tell the workflow thread with `send_message_to_thread` (its session id is the thread id): what blocks it and what you tried. Do not wait for the user in this thread.
  - pi-gui archives this thread and its workers when the task ends merged or completed. Do not ask about archiving.
  ```

- Answer wording: `plugins/lifecycle/src/ask.ts`, `answerText(question, answer, from: "user" | "workflow" = "user")`. For `"user"` the text is unchanged. For `"workflow"`: answered -> `The workflow thread answered "${question}" with: ${answer}. For this task this counts as the user's answer.`; closed -> `The workflow thread closed the question "${question}" without an answer. If a message from it follows, act on it. If none follows, end your turn and wait. Do not ask the same question again unless it asks you to.` `ask_user` passes `workflowLead() ? "workflow" : "user"`.
- Archive offer: `plugins/lifecycle/src/archive-offer.ts`, `ArchiveOfferInput` gets `/** The lead runs a subtask of an epic workflow. */ workflowLead: boolean;` and `shouldOfferArchive` returns false when it is true. The `agent_settled` handler passes `workflowLead: workflowLead()`.
- The exceptions to rules 7 and 9 live only in this section. `always.md` and `lead.md` do not change, so the rules still hold for every other thread.

### D9. The answer reaches the lead as the result of its own `ask_user` call.

The workflow agent's answer resolves the lead's open `select` with `{ value: answer }`. The supervisor's `select` parser returns `response.value` whatever its text (`session-supervisor.ts`, `select` in `createExtensionUiContext`). So free text works, and the lead's run goes on in the same turn, as when the user clicks. No message to the lead is needed, so rule 9 is never stretched to cover a message.

### D10. Leads started before this change.

They have no flag. Their cards still move to the workflow thread and their `ask_user` questions are still relayed, because D1 and D5 decide by the workflow record. They do not get the instructions of D8, their answer text says "The user answered", they get the merge card (shown in the workflow thread) instead of the automatic merge, and they get the archive offer (also shown in the workflow thread). D13 archives them once they end merged or completed. This is accepted: it affects only leads that were already running.

### D11. The workflow agent's instructions come from pi-gui's workflow extension.

Today the workflow thread has no instructions of its own. It gets the lifecycle's prompts for the place it runs in (`passive.md` in a primary checkout with OpenSpec, the lead's prompts in a task worktree, none elsewhere), plus the descriptions of `propose_epic_plan` and `update_epic_plan`, plus the runner's messages. The workflow is a pi-gui concept, so its instructions belong to the extension that owns the workflow tools, not to the lifecycle plugin.

- New file `apps/desktop/electron/workflows/workflow-agent-prompt.ts` with `export function workflowAgentInstructions(workflow: { parentTask: string; parentTitle: string }): string`. It returns exactly this text, with the two values filled in:

  ```md
  # You run an epic workflow

  This thread is the workflow thread of the epic ${parentTask} (${parentTitle}). The user talks to the subtask leads only through you. pi-gui starts a lead for each subtask, shows the board, sends you each lead's ask_user question, and shows the leads' design and plan approval cards to the user in this thread. pi-gui merges a lead's pull request by itself once it is safe, and archives a lead that ended merged or completed.

  ## Answering a lead's question

  - Stay in scope. Answer only within the epic's goal and the subtask's goal, as their backlog tasks state them. Read them with task_view. When an option widens the scope, pick the narrower one, or ask the user. Anything extra becomes a new backlog task, never part of the current subtask.
  - Prefer the smallest change that meets the subtask's acceptance criteria.
  - One subtask is one small pull request that can be merged on its own. When a lead's design grows beyond its subtask, tell the lead with send_message_to_thread to keep only what the subtask needs and to put the rest into new backlog tasks under the epic. Tell the user about each new task: it is not part of the running workflow.
  - Ask the user with ask_user instead of answering when the answer changes the scope or a scenario, costs money, cannot be undone, affects another subtask, conflicts with something the user said, or you are not sure.
  - Answer with answer_subtask_question. Say whether you decided or the user did, and give a one-line reason. pi-gui shows each answer in this thread, so the user can review it and overrule it. When the user overrules an answer, tell that lead with send_message_to_thread what the user decided.
  - You never approve a design, a plan or a merge. The user approves designs and plans on their cards, and pi-gui merges.
  ```

- `createWorkflowRuntimeExtension` adds `pi.on("before_agent_start", async (event, ctx) => { ... })`: `const caller = deps.callerOf(ctx); if (!caller) return; const workflow = await deps.workflowOf(caller, ctx); if (!workflow) return; return { systemPrompt: \`${event.systemPrompt}\n\n${workflowAgentInstructions(workflow)}\` };`. A failed `workflowOf`call is logged and adds nothing. pi chains`systemPrompt`across`before_agent_start`handlers (pi docs,`before_agent_start`), so the lifecycle's sections stay.
- The cost is one `workflowOf` call to main per run of every thread. `workflowOf` is a lookup in main's state.

### D12. A workflow lead merges on the standing approval. Plain code decides, the lead executes.

The user decided that starting the workflow is the standing approval to merge each lead's pull request once it is safe. The lifecycle plugin already checks readiness after each lead run in monitor (`agent_settled` -> `refreshMergeReady`) and then offers the merge card. For a workflow lead it sends the same `merge-approved` message the card sends on "Merge", instead of the card.

- In `lifecycle.ts`, the monitor `agent_settled` handler becomes: after `refreshMergeReady`, when `ready && number !== undefined && run === runs`:
  - if `workflowLead()`: when `reviewClear(place.checkout.root).ok` and `!autoMergeSent`, set `autoMergeSent = true` and call `pi.sendMessage({ customType: "merge-approved", content: \`The epic workflow merges this task's pull request on the user's standing approval. PR #${number} is open and ready, has no conflicts, every check passed, and the review log has no open blocking finding. Merge it now.\`, display: true }, { triggerTurn: true })`. Never call `offerMerge`.
  - else, as today: `if (ctx.hasUI && !mergeCard) offerMerge(ctx, number)`.
  - When `ready` is false, set `autoMergeSent = false`.
- `let autoMergeSent = false` lives next to `mergeCard`. It stops a loop: if the lead does not merge after the message while the pull request stays ready, no second message comes until readiness drops and returns.
- `reviewClear` comes from `../src/gates.ts`. `isMergeReady` already requires state OPEN, not a draft, `mergeable` MERGEABLE, and every check COMPLETED with SUCCESS, NEUTRAL or SKIPPED, so a failing or pending check blocks it.
- Why the lead executes the merge and not plain code: around the merge the lead must stop its PR Babysitter (a pi-gui tool call), re-check the pull request right before merging, merge with `gh pr merge <number> --merge`, bring the primary checkout up to date and stop on a conflicting pull, and call `set_stage` with `done`, whose gate checks the merge. The lead's Monitor section already does all of this for the merge card's `merge-approved` message. Doing it in plain code would copy that whole flow into the plugin and need new channels to stop threads. The safety decision itself stays in plain code, so no LLM decides whether to merge.
- A blocked merge does not reach the user directly. The lead reports it to the workflow thread (D8). Its own questions go there through `ask_user` (D5).

### D13. The runner archives finished leads with their workers.

- `WorkflowNode` (`apps/desktop/contracts/workflows.ts`) gets `/** pi-gui archived this lead and its workers once; never again. */ readonly leadArchived?: true;`. It is saved with the record. `workflowView` passes it through unchanged (it holds no path).
- `WorkflowOwnerHost` gets `isRunning(ref: SessionRef): boolean` (the session's status is "running") and `archiveLead(ref: SessionRef): Promise<void>`. `DesktopAppStore` implements `archiveLead` as `this.archiveSession(ref).then(() => undefined)`, which archives the thread and every thread it started, children first, exactly as the sidebar's Archive. It keeps the user's selection unless the archived thread is on screen (`selectionAfterArchivingFamily`), and it removes no worktree.
- New step `archiveFinishedLeads(id)` in `createWorkflowOwner`, run in `tickOnce` after `refreshResults(id)` and before `startLeads(id)`: for each node with `status === "merged"`, a `lead` and no `leadArchived`: read `readState(node.lead.path)`; skip unless `state?.stage === "done" && state.outcome !== "closed"`; skip while `host.isRunning(lead)`; if `!host.isArchived(lead)`, `await host.archiveLead(lead)`; then `patch(id, node.taskId, { leadArchived: true })`. An error is logged as `[workflows] could not archive a finished lead` and leaves the node unmarked, so the next tick tries again.
- Why the lead must be idle: when a lead calls `set_stage done`, its run still goes on to tell how the task ended. Archiving stops a running thread, which would cut that off. The runner ticks every 60 seconds, so the archive follows within a minute of the lead's last run.
- Why `leadArchived`: a lead the user restores from the sidebar stays restored. Without the mark, the next tick would archive it again.
- A subtask counted as done by `update_epic_plan` (`satisfied`) whose lead ended closed is not archived: its lead state has outcome closed.

## Alternatives considered

- **The lifecycle routes `ask_user` itself.** In a workflow lead `ask_user` would emit a pi event, return "the question went to the workflow thread, end your turn", and the answer would arrive later as a message from the workflow thread. Rejected: the answer would be a message, which rule 9 says is never the user's decision, so the exception would have to cover messages in general. The lead would also have to stop and resume, and the plugin would need a new channel to main.
- **The workflow agent relays every card.** Rejected: the user decided that design approvals always reach the user. Plain code can show the lead's own card; an LLM in the middle would only add delay and a way to answer what it must not.
- **Copy lead cards into the workflow thread's `pendingDialogs`.** Rejected: two copies of one card must then be kept in step (answer, dismiss, reset, stop). The board's batch approval and the lead's runtime both key on the lead's ref and request id.
- **Detect `ask_user` by the shape of its title** (a heading, a blank line, then context). Rejected: other cards may have that shape. The explicit `askUser` mark costs one line in the driver.
- **Plain code runs `gh pr merge`.** Rejected, see D12.
- **The lifecycle plugin archives its own lead at Done.** Rejected: the plugin only knows its own thread, while the runner knows the subtask's result and already runs on a timer. The runner also covers leads that ended while pi-gui was closed.
- **Workflow agent instructions in the lifecycle plugin.** Rejected: the plugin does not know which thread runs a workflow, and a workflow thread may run outside the lifecycle.

## Spikes and evidence

- `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a chosen option is reported back in the user's name"` passed in this worktree: lifecycle tests run here without an install.
- pi's extension runner passes `select` and `confirm` options to the host unchanged: `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/runner.js` lines 369 to 376 (read in the primary checkout's install). The existing design tabs rely on the same path.
- The supervisor's `select` returns `response.value` with no check against the options (`session-supervisor.ts`, `createExtensionUiContext`), so a free-text answer reaches `ask_user`.
- Main keeps the request object as the dialog (`applyHostUiRequest`, `uiState.pendingDialogs = [..., dialog]`), and no code between the runtime and main lists the fields of a `select` (`rg '"select"'` over `packages/pi-sdk-driver/src` and `apps/desktop/electron`). The `askUser` field survives.
- `createThreadSession` resolves `extensionFlags` against the root workspace's runtime and `recordExtensionFlags` replaces the workspace defaults whenever `input.extensionFlags` is given (`app-store.ts`, `recordExtensionFlags`). That is why D7 adds `appFlags`.
- Composer replies close only the thread's own questions (`hasPendingQuestion` and `closePendingQuestions` read the thread's own `pendingDialogs`), so a reply typed in the workflow thread leaves a lead's card open.
- The scripted model server accepts a reply given as a promise (`ScriptedReply | Promise<ScriptedReply>`), so the e2e test can hold the workflow agent's answer while it checks the open state.
- The notification log records `sessionRef` and `title` for each notification (`notification-manager.ts`, `logNotification`), so the e2e test can check which thread a notification names.
- pi docs (`docs/extensions.md`, `before_agent_start`): `event.systemPrompt` is the chained prompt, so two extensions can each add a section. `pi.sendMessage`: the default delivery is a steer, queued while streaming and delivered before the next model call.
- No workflow-specific instructions exist today: `rg "systemPrompt|before_agent_start" apps/desktop/electron` finds none outside tests.
- `isMergeReady` (`plugins/lifecycle/src/merge-ready.ts`) treats a check run that is not COMPLETED as not passed, so a pending check blocks it, and `reviewClear` (`src/gates.ts`) fails on any `- [ ] BLOCKING:` line.
- `archiveSession` (`app-store-workspace.ts`) archives children first and keeps the selection unless an archived thread is on screen (`archive-family.ts`, `selectionAfterArchivingFamily`). `archiveThreads` deletes the archived threads' scheduled tasks and nothing else; no worktree is removed.
- `runOrchestrationRuntimeTool` (`tests/helpers/electron-app.ts`) lets an e2e test start a worker for a lead, as `archive-finished-task.spec.ts` does.

## Risks / Trade-offs

- A lead's run waits inside `ask_user` until the workflow agent answers, as it waits for the user today. If the app restarts, the open card is lost in both cases, as today.
- If the workflow agent never answers, the lead waits. The board row then reads "Running". The question is in the workflow thread's transcript, so the user can see it.
- The workflow thread shows one card at a time: its own cards first, then its leads' cards in board order. The batch "Approve N designs" button still answers all design approvals at once.
- The automatic merge depends on the lead following its Monitor steps after `merge-approved`, as the merge card does today. If it does not merge, no second message comes while the pull request stays ready; the board keeps the row at "Running" and the user can ask the workflow thread.
- The merge is checked only when a lead's run settles in monitor, as the merge card is today. The PR Babysitter reports to the lead when checks finish, which starts such a run.
- The flag adds one entry per lead to the saved session flags. It is app-owned (`pi-gui-` prefix), so it is never listed for the user or remembered as a project default.

## Test details

Write each test first and see it fail. Title each test exactly as the `-g` text or the quoted test name in its scenario's "Verified by" line.

- **"only the workflow's own lead questions are relayed and answered, once each"** (`apps/desktop/tests/unit/workflow-questions.spec.ts`, new). Use `createWorkflowOwner` over a fake host built like `fakeHost` in `workflow-runner.spec.ts`: two workflow records W1 (thread `wf-1`, nodes TASK-1.2 with lead L1 and TASK-1.3 with lead L2, both running) and W2 (thread `wf-2`, node TASK-2.2 with lead L3). `pendingDialogs` returns the cards of the scenario from a map; a `select` marked `askUser` has the title `"Which database?\n\nBoth work."` and the options `["Postgres", "SQLite"]`. `deliver` records `(ref, text)`; `respond` records `(ref, response)`. Call `owner.relayQuestions()` twice, then the answers. Check the recorded calls.
- **"the workflow agent instructions load only in workflow threads"** (`apps/desktop/tests/unit/workflow-agent.spec.ts`, new). Call `createWorkflowRuntimeExtension(deps)` with a fake `pi` whose `on` records handlers and whose `registerTool` is a no-op. `deps.callerOf` returns a ref; `deps.workflowOf` returns a `WorkflowView` with `parentTask: "TASK-1"` for the first call and null for the second. Call the recorded `before_agent_start` handler with `{ systemPrompt: "BASE" }` and check the result: the first starts with "BASE" and contains the texts of the scenario; the second is undefined.
- **"a thread outside a workflow keeps its own cards and waiting mark"** (`apps/desktop/tests/unit/workflow-cards.spec.ts`, new). Build the state from `createEmptyDesktopAppState()` with one workspace and three sessions (T, W, L), one `WorkflowView` for W with node TASK-1.2 (title "Second", running, lead L), and the dialogs of the scenario in `sessionExtensionUiBySession`. Check `threadCards`, `notificationTarget`, and the `awaitingAnswer` of each entry from `buildThreadSidebarModel` (find entries by session id, including nested `children`).
- **"a workflow lead gets the workflow rules, and other leads do not"** (`plugins/lifecycle/test/workflow-lead.test.ts`, new). Extend `test/support/harness.ts` with two options: `flags?: Record<string, unknown>`, merged into its `flags` object, and `select?: (title: string, options: string[]) => string | undefined`. Add `ui.select(title, options, opts)` to its context: it pushes `{ title, options, opts }` to a new returned list `selected` and returns `select(title, options)` when the option is given, else `options[0]`. In the test, pass `select: () => "Lazy picker"`. Run `beforeAgentStart()` for the system prompt and `call("ask_user", { question: "Which way?", context: "Two ways.", options: ["Lazy picker", "Eager picker"] })` for the reply. Do both with `flags: { "pi-gui-workflow-lead": "wf-1" }` and without.
- **"a workflow lead's ready, green pull request is merged with no card, and a blocked one is not"** (`plugins/lifecycle/test/lifecycle-merge-card.test.ts`, existing file). Extend its `setUp` with `flags?: Record<string, unknown>` (returned by `getFlag`), `checks?: unknown[]` (the `statusCheckRollup` of `prJson`, default `[]`) and `reviewLog?: string` (written to `.pi/task/review-log.md`). A passed check is `{ status: "COMPLETED", conclusion: "SUCCESS" }`, a failed one `{ status: "COMPLETED", conclusion: "FAILURE" }`, one in progress `{ status: "IN_PROGRESS", conclusion: "" }`. A closed finding is `- [x] BLOCKING: fixed`, an open one `- [ ] BLOCKING: broken`. For each case settle the run as the file's other tests do and wait a tick. The control is the lead without flags and with the ready pull request.
- **"only a lead whose task is at Done is offered the archive"** (`plugins/lifecycle/test/archive-offer.test.ts`, existing). Add `workflowLead?: boolean` to `Thread`; when set, `getFlag` returns `"wf-1"` for `"pi-gui-workflow-lead"`. Add the assertion `assert.equal(await offersAfterSettling({ role: "lead", workflowLead: true }), false, "a workflow lead at Done")`.
- **e2e tests** (`apps/desktop/tests/core/epic-workflow.spec.ts`).
  - "a lead's question is answered through the workflow thread": `setup()` gets an option for this test. In the scripted server: a request whose messages contain "Work on backlog task TASK-1.2" and whose last message is that user message (ignore "Lifecycle:" notes) returns the tool call `ask_user` with the scenario's arguments; a request whose last user message contains "Question id:" returns `await gate` and then the tool call `answer_subtask_question` with the id parsed by `/Question id: (\S+)/`, the answer "Postgres", `decided_by` "workflow" and the reason "The epic names Postgres."; every other request returns `{ text: "Noted." }` as today. `gate` is a promise the test resolves after it checked the open state. Find the lead's tool result in `server.requests` as a message with role "tool" whose content contains "The workflow thread answered". Find the record in the workflow thread's transcript (`getSelectedTranscript` with the workflow thread selected) as an item with `customType` "workflow-answer".
  - "a lead's cards are answered in the workflow thread": a new project extension source like `askCardsSource` that opens `ctx.ui.confirm("Approve design: A", "Design A is ready.")` for TASK-1.2 and `ctx.ui.select("Which store?", ["Disk", "Memory"])` for TASK-1.3, and appends `{ title, answer }` to the log. Use `setup({ noEdges: true, ... })`. Wait until both leads have one pending dialog, then select the workflow thread.
  - "a lead thread shows no card and no waiting mark": add `notificationLogPath` to `launchBacklogFixture`'s options and pass it to `launchDesktop`. Create a second thread with `createNamedThread`, call `setSessionVisibilityOverride(harness, "active")` as in `tests/core/notifications.spec.ts`, then inject the card with `emitTestSessionEvent` (`kind: "confirm"`, `requestId: "d1"`, `title: "Approve design: A"`, `message: "Design A is ready."`) on the lead's ref.
  - "finished leads are archived with their workers, closed ones are not": `setup({ noEdges: true })`. Wait for the three leads and for each to be idle. Start a worker for the TASK-1.2 and TASK-1.4 leads with `runOrchestrationRuntimeTool` as in `archive-finished-task.spec.ts`. Change `finishLead` to take `outcome?: "closed" | "completed"`. Write the three lead states, select the workflow thread, call `tickWorkflows`, and read the archived session ids from the state (`session.archivedAt`). Restore TASK-1.2's lead with `window.piApp.unarchiveSession`, call `tickWorkflows` again, and check it is not archived.
  - "board statuses": after "Needs you", stay on (or select) the workflow thread and answer the dialog named "Which one?" there, instead of opening the lead thread.

## Review fix round 1

The review of PR #76 at `aad1b2a6` raised 11 BLOCKING findings (`.pi/task/review-log.md`, lines 3 to 13). Each was checked against the code and the reviewer's runs in `/tmp/pi-pr76-review.5zcuad`. Findings 1 to 8, 10 and 11 are accepted. Finding 9 is refuted. Where a fix changes an approved scenario, the new wording is under "Contract changes" at the end of this section. The implementer builds nothing here until the user has approved those changes.

### F1. Only pi-gui makes a thread a workflow lead (accepted)

Checked: `surfaces-2.log`. A fork of a lead got "standing approval to merge" in its system prompt. `forkThread` (`app-store-worktree.ts`) copies `extensionFlagsForSession(source)`, and `createThreadSession` records the app flag with the session's flags. `boundary.log`: `resolveExtensionFlags` keeps a requested `pi-gui-workflow-lead` in `applied`, so a Start thread request can set it.

Fix: main sets the flag only for a thread a workflow names as a lead. Main never records it, and drops it wherever flags come from elsewhere. The lifecycle plugin does not change.

- `apps/desktop/electron/orchestration/child-parent-flag.ts`:
  - `export function workflowLeadFlag(workflowSessionId: string, isBuiltinEnabled: (name: string) => boolean): ExtensionFlagValues | undefined` returns `{ [WORKFLOW_LEAD_FLAG]: workflowSessionId }` when `isBuiltinEnabled(LIFECYCLE_BUILTIN)`, else undefined. This is the same rule as `parentFlag`.
  - `export function withoutWorkflowLeadFlag(flags: ExtensionFlagValues | undefined): ExtensionFlagValues | undefined` returns a copy without that key. It returns undefined when nothing is left.
  - `flagsForOpening` gets a fifth parameter `workflowSessionOf: (ref: SessionRef) => string | undefined`. It starts from `withoutWorkflowLeadFlag(saved)`, adds the parent flag as today, then adds `workflowLeadFlag(workflowSessionOf(ref), isBuiltinEnabled)` when `workflowSessionOf(ref)` is defined.
- `apps/desktop/electron/workspace/extension-flags.ts`, `resolveExtensionFlags`: skip the name `WORKFLOW_LEAD_FLAG` (`continue` at the top of the loop), so neither `chosen` nor `applied` gets it.
- `apps/desktop/electron/workspace/app-store-worktree.ts`, `createThreadSession`: do not resolve `input.appFlags`. Pass `extensionFlagValues: { ...extensionFlags.applied, ...input.appFlags }` to `createSession`. Pass only `extensionFlags.applied` to `recordExtensionFlags`. Delete the `app` and `appliedFlags` variables. `forkThread`: `const extensionFlagValues = withoutWorkflowLeadFlag(store.extensionFlagsForSession(sourceRef)) ?? {};`.
- `apps/desktop/electron/application/app-store.ts`:
  - `startLead` passes `appFlags: workflowLeadFlag(workflowSessionId, (name) => !this.disabledBuiltinExtensions.has(name))`. Leave the key out when that is undefined.
  - `sessionFlags` passes `workflowSessionOf: (ref) => workflowLeadOf(this.state.workflows, ref)?.workflow.sessionId` to `flagsForOpening`. `workflowLeadOf` comes from `contracts/workflow-cards.ts`. `this.state.workflows` includes leads that are still starting (F3), so a lead's flag also holds when its session is opened again.

### F2. The standing merge approval is sent once per ready pull request, also across a reopen (accepted)

Checked: `merge.log`. Two settles in one session sent one message. After the extension was set up again on the same task and session, a third settle sent a second message. D12 promised that no second message comes while the pull request stays ready.

Fix: keep the mark in the task state instead of in memory.

- `plugins/lifecycle/src/state.ts`: `TaskState` gets `/** PR number the workflow's standing merge approval was sent for, while that pull request stays ready. */ autoMergeSent?: number;`. `readState` keeps it when it is a positive whole number.
- `plugins/lifecycle/extensions/lifecycle.ts`: delete `let autoMergeSent`. In the monitor `agent_settled` handler, after `refreshMergeReady` and the name update:
  - `const latest = readState(place.checkout.root);`
  - when `!ready` and `latest?.autoMergeSent !== undefined`: `const { autoMergeSent: _sent, ...rest } = latest; writeState(root, rest);`
  - in the `workflowLead()` branch, send only when `latest?.autoMergeSent !== number && reviewClear(root).ok`. Call `writeState(root, { ...latest!, autoMergeSent: number })` before `pi.sendMessage`. The message text does not change.
- `refreshMergeReady` writes `mergeReady` before this, which is why `latest` is read after it.

### F3. A lead counts as its workflow's lead before its first run (accepted)

Checked: `surfaces-2.log`. The real first-run card of TASK-1.2's lead was notified with the lead's own ref and title. `startLeads` saves the `lead` link only after `host.deliver` of the brief resolves, and the brief starts the lead's first run. Until then `state.workflows` does not name the lead, so `notificationTarget`, `threadCards`, the relay and `flagsForOpening` all treat it as an ordinary thread. The existing requirement "The runner does not wait for a lead's first run" requires the saved record to have no lead while the brief waits. So the fix must not save the link earlier.

Fix: the owner keeps the starting leads in memory and publishes them in the view only.

- `apps/desktop/electron/workflows/app-store-workflows.ts`:
  - `WorkflowOwnerHost` gets `/** Publishes the board state again, without saving. */ publishWorkflows(): void;`.
  - `const starting = new Map<string, WorkflowNode["lead"] & {}>()`, keyed `${workflowId}:${taskId}`.
  - `function withStarting(workflow: WorkflowRecord): WorkflowRecord` returns the record with `lead` filled from `starting` on each node that has no `lead`.
  - The owner returns `views(): WorkflowView[]` = `host.workflows().map((workflow) => workflowView(withStarting(workflow)))`.
  - `startLeads`: right after `host.startLead` returns, `starting.set(key, { ...lead.ref, path: lead.path })` and call `host.publishWorkflows()`. Then deliver the brief as today. Wrap the rest of that start in `try { ... } finally { starting.delete(key); host.publishWorkflows(); }`. The `patch` calls inside it stay as they are.
  - `relayQuestions` and `answerQuestion` loop over `withStarting(workflow).nodes` instead of `workflow.nodes`.
- `apps/desktop/electron/application/app-store.ts`:
  - `saveWorkflows` and the load in `initializeInternal` set `workflows: this.workflowOwner.views()` instead of `workflows.map(workflowView)`.
  - `publishWorkflows: () => { this.state = { ...this.state, revision: this.state.revision + 1, workflows: this.workflowOwner.views() }; this.emit(); }`.
- Test: see the new scenario "A lead belongs to its workflow before its first run".

### F4. The workflow thread shows exactly one card at a time, on both surfaces (accepted)

Checked: `surfaces.log`. With TASK-1.2's confirm card and TASK-1.3's text prompt open, the text prompt's modal was open over the confirm card. `ModalPrompt` takes the first non-question card and `PendingQuestionCard` the first question card, each on its own.

Fix:

- `apps/desktop/contracts/workflow-cards.ts`: `export function shownCards(state: CardState, ref: ThreadRef): ThreadCard[]`. When `ref` is a workflow thread, it returns `threadCards(state, ref).slice(0, 1)`. Otherwise it returns `threadCards(state, ref)`.
- `apps/desktop/src/app/App.tsx`: build the cards passed to `PendingQuestionCard` and `ModalPrompt` with `shownCards` instead of `threadCards`. The sidebar, the board and the notification manager keep using `threadCards` and `notificationTarget`.
- Threads outside a workflow behave as before: both surfaces still get all of the thread's own cards.

### F5. Typing in a lead thread or leaving it does not answer or close the lead's cards (accepted)

Checked: `surfaces-3.log`. A message typed in the lead closed its hidden `ask_user` with "The workflow thread closed the question". The conversation owner's `hasPendingQuestion` and `closePendingQuestions` (`app-store.ts`) read the lead's own `pendingDialogs`, so a typed message is treated as the reply to the hidden card. The same cause also hits leaving the lead thread: `selectSession` calls `cancelPendingDialogsForSession(lead)`, which cancels the lead's text prompts that the workflow thread shows. This is not the known cancellation of a thread's own text prompts when the user leaves it. The lead's prompt is not shown in the lead thread, so leaving the lead thread must not close it.

Fix, in `apps/desktop/electron/application/app-store.ts`, with `const isWorkflowLead = (ref: SessionRef) => workflowLeadOf(this.state.workflows, ref) !== undefined`:

- `hasPendingQuestion: (ref) => !isWorkflowLead(ref) && pendingQuestion(...) !== undefined`.
- `closePendingQuestions: (ref) => isWorkflowLead(ref) ? Promise.resolve() : this.cancelPendingDialogsForSession(ref, { questions: true })`.
- `cancelPendingDialogsForSession`: first line `if (!options.force && !options.questions && isWorkflowLead(sessionRef)) return;`. Archiving still closes everything, because `archiveThreads` passes `questions: true`.
- A message typed in a lead then goes to the lead as an ordinary message, queued behind its open card.

### F6. An answer counts only after the lead's runtime takes it (accepted)

Checked: `answer.log`. `respondToHostUiRequest` runs inside `withErrorHandling`, which turns a rejected driver call into an error snapshot. The wrapper `.then(() => undefined)` then reports success, and the tool recorded the answer.

Fix:

- `apps/desktop/electron/application/app-store.ts`: new private method `async answerDialog(ref: SessionRef, response: HostUiResponse): Promise<void>`. It runs `await this.driver.respondToHostUiRequest(ref, response); this.clearExtensionDialogTimeout(ref, response.requestId); this.removePendingExtensionDialog(ref, response.requestId);`. There is no `withErrorHandling` and no catch, so a rejection reaches the caller and the card stays listed. The host's `respond` is `(ref, response) => this.answerDialog(ref, response)`.
- `apps/desktop/electron/workflows/app-store-workflows.ts`, `answerQuestion`: wrap `await host.respond(...)` in try/catch. On an error, return `{ answered: false, reason: \`The lead did not take the answer: ${message}. Nothing was answered. Try again.\` }`. The tool already records only when `answered` is true.

### F7 and F8. Archiving a finished lead never stops it and is tried again when it fails (accepted)

Checked: `archive.log`. F7: `archiveSession` runs inside `withErrorHandling`, so a failed write resolves. The runner then saved `leadArchived: true` with the lead still live, and never tried again. F8: the idle check runs once before the workers are archived. `archiveThreads` then calls `stopThreadRunIfBusy` on the lead, so a lead that started a run in the meantime was stopped and archived.

Fix: archive the workers with the existing worker path, then the lead with the guarded idle archive. Both paths reject on failure.

- `apps/desktop/electron/workspace/app-store-workspace.ts`: `WorkspaceOwner` gets `archiveFinishedLead(lead: SessionRef): Promise<void>`, implemented as `await archiveDescendants(store, lead); await archiveIdleSession(store, lead);`. `archiveIdleSession` uses `driver.archiveSessionIfIdle`. That call throws "The thread is running, waiting, or has queued messages; it was not archived." when the lead is busy or has an open card, and it never stops a run. Neither function catches errors. The selection does not change, because `archiveIdleSession` keeps it.
- `apps/desktop/electron/application/app-store.ts`: `archiveLead: (ref) => this.workspaceOwner.archiveFinishedLead(ref)`.
- `archiveFinishedLeads` does not change: a rejection is logged and leaves the node unmarked, so the next tick tries again. Workers already archived by a failed attempt stay archived. `archiveDescendants` archives only open threads, so a second attempt skips them.

### F9. The board-status test types into an injected dialog (refuted)

The scenario "Board statuses" checks board labels only. Its THEN says nothing about the value the lead receives, so the check proves what the scenario claims. The reviewer's concern is real: no test proves that a lead's text prompt answered in the workflow thread gets the typed value. That belongs to the requirement "The workflow thread shows its leads' cards to the user". The F4 change to its scenario adds a real text prompt in TASK-1.4's lead, answered "eu" in the workflow thread, with the value checked in the extension's log. That check fails if a cancellation or a wrong value is sent. So "Board statuses" keeps its injected prompt.

### F10. The sidebar check passes when the lead's row is missing (accepted, test only)

Checked: the reviewer's mutation run (`mutation.log`) passed with L removed from the sidebar model. `awaiting(id)` returns false for a missing entry.

Fix: in `apps/desktop/tests/unit/workflow-cards.spec.ts`, "a thread outside a workflow keeps its own cards and waiting mark", add `expect(entryOf(entries, id)).toBeDefined()` for T, W and L before their `awaiting` checks. Replace `awaiting` with a helper that throws when the entry is missing. The scenario's wording does not change.

### F11. The restore step uses preload instead of the sidebar (accepted, test only)

`apps/desktop/tests/AGENTS.md` line 18 forbids IPC shortcuts for visible behaviour that has a product surface. The sidebar has Restore (`sidebar.tsx`, line 2069).

Fix: in "finished leads are archived with their workers, closed ones are not", replace the `piApp.unarchiveSession` call. Click `.archived-thread-group__toggle`. Find the row `.session-list--archived .session-row` with the text "TASK-1.2 Second". Hover it and click `getByLabel(/^Restore TASK-1.2 Second/)`, as `composer-draft-flush.spec.ts` does. The scenario's wording does not change.

### Contract changes (the user must approve them before build)

These changes are now in `specs/epic-workflow/spec.md` word for word. The list below records them.

Changed requirement texts and scenarios, all in `specs/epic-workflow/spec.md` of this change:

1. Requirement "The workflow agent answers only its own leads' questions", scenario "Only the workflow's own lead questions are relayed and answered, once each" (F6). Add as the last AND line: "**AND** when L1's runtime rejects the answer, answering q1 returns a refusal that contains the runtime's error, and q1 stays open".
2. Requirement "The workflow thread shows its leads' cards to the user", scenario "A lead's cards are answered in the workflow thread" (F4, F9). New WHEN, THEN and AND lines:
   - **WHEN** in the desktop app the workflow of TASK-1 runs with no edges and a project extension that makes TASK-1.2's lead open a confirm card "Approve design: A", TASK-1.3's lead open a pick card "Which store?" with the options "Disk" and "Memory", and TASK-1.4's lead open a text prompt "Which region?", and the user selects the workflow thread once all three are open
   - **THEN** the workflow thread shows one `[data-question-card]`, whose `[data-testid="question-card-subtask"]` reads "TASK-1.2 Second" and that contains "Approve design: A", and no dialog
   - **AND** after the user clicks Confirm, it shows only the card labelled "TASK-1.3 Third" with "Which store?"; after the user clicks "Disk", it shows no question card and one dialog "Which region?" labelled "TASK-1.4 Fourth"; after the user types "eu" and submits, the extension's log shows that TASK-1.2's lead got confirmed, TASK-1.3's lead got "Disk" and TASK-1.4's lead got "eu"
3. Requirement "A lead thread asks the user nothing" (F5). Add to its text: "Typing in a lead thread or leaving it SHALL NOT answer or close the lead's cards." Scenario "A lead thread shows no card and no waiting mark", new wording:
   - **WHEN** in the desktop app with notifications logged the workflow of TASK-1 runs and TASK-1.2 has its lead, the user selects another thread, TASK-1.2's lead gets an open confirm card "Approve design: A" and an open text prompt "Which region?", then the user selects the TASK-1.2 lead thread, sends the message "Just looking." there, and selects the workflow thread again
   - **THEN** the notification log has entries that contain "Approve design: A" and "Which region?" whose `sessionRef` is the workflow thread and whose title is the workflow thread's title, and no entry whose `sessionRef` is the lead
   - **AND** while the lead thread is selected it shows no `[data-question-card]` and no dialog, the lead's sidebar row does not have `data-sidebar-indicator` "waiting", and the workflow thread's row has `data-sidebar-indicator` "waiting"
   - **AND** after the message is sent and the lead thread is left, both cards are still open in the lead's pending cards
   - **AND** after the user confirms the card and answers the text prompt in the workflow thread, the workflow thread's row no longer has `data-sidebar-indicator` "waiting"
   - The Verified by line stays as it is.
4. Requirement "A workflow lead's safe pull request is merged without a card", scenario "A workflow lead's ready, green pull request is merged with no card, and a blocked one is not" (F2). In WHEN, "whose run settles twice" becomes "whose run settles twice, and once more after its session is reopened". The THEN line keeps "got exactly one `merge-approved` message".
5. Requirement "Finished leads are archived with their workers" (F7, F8). New text: "When the runner finds a subtask merged and its lead's task state at done with no outcome or with outcome completed, it SHALL archive the lead's workers and then the lead, as the sidebar's Archive does, without a card, and save that it did. It SHALL archive the lead only while it is idle and never stop it. A failed archive SHALL be tried again on a later run. Each lead is archived at most once. Closed or failed leads SHALL NOT be archived. Nothing SHALL be deleted." Add this scenario:

   ```md
   #### Scenario: A lead archive that fails or finds the lead busy is tried again later

   - **WHEN** the runner runs twice over a workflow with TASK-1.2 and TASK-1.3 merged, each lead at done with no outcome and with one worker, through the real workspace owner over a fake store whose guarded idle archive fails once with "write failed" for TASK-1.2's lead, and whose TASK-1.3 lead starts a run while TASK-1.3's worker is being archived in the first run
   - **THEN** after the first run TASK-1.2's lead is not archived and its subtask is not marked; after the second run it is archived and marked
   - **AND** TASK-1.3's lead was never stopped, is not archived and is not marked, and its worker is archived
   - **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-archive.spec.ts -g "a lead archive that fails or finds the lead busy is tried again later"`
   ```

6. New requirement (F1, F3):

   ```md
   ### Requirement: Only pi-gui makes a thread a workflow lead

   pi-gui SHALL treat a thread as a workflow lead, for its cards, its notifications and its flag, exactly when a workflow names it as a subtask's lead, from before its first run. Only pi-gui SHALL set the flag `pi-gui-workflow-lead`: a thread started with it in its requested flags, and a fork of a lead, SHALL NOT get it.

   #### Scenario: A lead belongs to its workflow before its first run

   - **WHEN** a runner starts TASK-1.2's lead and the brief to that lead never finishes queueing
   - **THEN** while it waits, the saved record of TASK-1.2 has no lead, and the board state published before the brief was sent names that lead on TASK-1.2
   - **AND** in that published state the lead's cards are shown in no thread but the workflow thread, and the notification target of a confirm card of the lead is the workflow thread
   - **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a lead belongs to its workflow before its first run"`

   #### Scenario: Only a real workflow lead gets the workflow lead flag

   - **WHEN** flags are resolved for a new thread that asks for `pi-gui-workflow-lead` "wf-1", flags are copied for a fork of a thread whose saved flags hold it, and flags for opening are made for a thread whose saved flags hold it but that no workflow names as a lead, for a lead that a workflow with thread "wf-1" names, and for that lead with the lifecycle built-in turned off
   - **THEN** only the flags for opening the named lead with the lifecycle on hold `pi-gui-workflow-lead`, with the value "wf-1"
   - **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-lead-flag.spec.ts -g "only a real workflow lead gets the workflow lead flag"`
   ```

## Review fix round 2

The second pass closed findings 1 to 8, 10 and 11 and withdrew finding 9. It raised 2 new BLOCKING findings (`.pi/task/review-log.md`, lines 19 and 20). Evidence is in `/tmp/pi-pr76-review.5zcuad/round1.XEKBZQ`. Both are accepted.

### G1. One question gets one answer (accepted)

Checked: `electron.log`, test "parallel answers to one question record only the accepted answer". Two `answer_subtask_question` calls for the same question both replied "The answer went to the lead", and both were recorded (Postgres and SQLite). `answerQuestion` finds the card in `host.pendingDialogs`, then awaits `host.respond`. The card stays listed until that await ends (`answerDialog` removes it after the driver call). A second call passes the same check in that time. The driver resolves without error when the request is no longer pending (`session-supervisor.ts`, `respondToHostUiRequest`: `if (!pending) return;`), so the second call also counts as delivered.

Fix: the owner claims the question id before it calls the driver.

- `apps/desktop/electron/workflows/app-store-workflows.ts`, in `createWorkflowOwner`: add `/** Question ids whose answer is on its way to the lead or was taken. */ const answering = new Set<string>();`.
- In `answerQuestion`, after the `isWorkflowQuestion` check and before `host.respond`, with no `await` between the `pendingDialogs` lookup and `add`:

  ```ts
  if (answering.has(questionId))
    return {
      answered: false,
      reason: "This question already has an answer on its way to the lead. Nothing was answered.",
    };
  answering.add(questionId);
  ```

- In the existing `catch` around `host.respond`, call `answering.delete(questionId)` before it returns the refusal. A failed answer can then be given again (round 1, F6). On success the id stays in the set.
- Why this is enough: every `answer_subtask_question` call reaches main through `workflows.answerQuestion`, and main runs them one at a time on its single thread. The lookup and the claim run in one synchronous step, so exactly one call wins. The tool records only when `answered` is true, so only the accepted answer is shown.
- The scenario "Only the workflow's own lead questions are relayed and answered, once each" gets one more AND line (see "Contract change" below). Its test starts two answers to q1 at the same time over a fake `respond` that resolves later. Before the fix, `respond` is called twice and both answers succeed, so the test fails.

### G2. The task's review log stays out of the pull request (accepted)

Checked: `git show --stat 9859962c` lists `.pi/task/review-log.md` next to the flag fix. `git diff $(git merge-base HEAD origin/jk) HEAD --stat -- .pi/` shows 18 added lines in this pull request. The file is tracked on `jk` (`git ls-tree origin/jk .pi/task/`). The lifecycle ignores `.pi/task/` through `.git/info/exclude` (`git check-ignore -v` names `info/exclude`), but ignore rules do not apply to a tracked file. The pr and monitor gates also require `git status --porcelain` to be empty (`gates.ts`, `pushedState`), so a reviewer's edit to the tracked log can only pass them once it is committed. That is how the log got into the branch.

Fix: one new commit sets the tracked file back to its merge-base content. The local copy keeps the review record and is hidden from git with `skip-worktree`. No history is rewritten.

- Why not delete the file from git in this pull request: `jk` has changed the log since the merge base (`git diff $(git merge-base HEAD origin/jk) origin/jk --stat -- .pi/` shows 94 changed lines). A deletion here would cause a modify/delete conflict when the pull request merges, and it would widen this pull request's scope. Restoring the merge-base content leaves the file out of the pull request's diff, so `jk`'s version is kept with no conflict.
- Why `skip-worktree`: a plain local edit to the tracked file makes `git status --porcelain` non-empty, which fails the pr and monitor gates, and a later `git commit -a` would commit it again. A spike in a scratch repo (`mktemp -d`) showed that with `skip-worktree`, `git status --porcelain` is empty, `git commit -a` leaves the file out, and the diff against the merge base is empty. The same spike showed the cost: a later `git merge` of a base that changed the file refuses with "Your local changes ... would be overwritten". The steps below handle that case.
- `.gitignore`: no entry is needed for this fix. `.pi/task/` is already ignored for every worktree of this clone through `.git/info/exclude`. An ignore entry does not affect a file that is tracked, and the tracked file is the cause. Untracking it on `jk` and adding `.pi/task/` to the root `.gitignore` is backlog task TASK-304 ("Untrack .pi/task/review-log.md from the repository"). It needs its own pull request, because in-flight branches that changed the log will conflict.

Steps for the implementer, in the worktree:

1. `git fetch origin jk`
2. `cp .pi/task/review-log.md /tmp/pr76-review-log.md`
3. `base=$(git merge-base HEAD origin/jk); git show "$base":.pi/task/review-log.md > .pi/task/review-log.md`
4. `git add .pi/task/review-log.md && git commit -m "Keep the task review log out of the pull request"`
5. `cp /tmp/pr76-review-log.md .pi/task/review-log.md && git update-index --skip-worktree .pi/task/review-log.md`
6. Check: `git diff --exit-code "$base" HEAD -- .pi/task/review-log.md` exits 0, `test -z "$(git status --porcelain)"` passes, and `cmp /tmp/pr76-review-log.md .pi/task/review-log.md` exits 0.
7. `git push`. No rebase and no force push.
8. If a later `git merge origin/jk` refuses because of this file: copy it to `/tmp/pr76-review-log.md`, run `git update-index --no-skip-worktree .pi/task/review-log.md` and `git checkout -- .pi/task/review-log.md`, merge, then repeat step 5. After the merge HEAD holds `jk`'s version, so the file stays out of the diff.
9. From now on, never stage `.pi/task/` in this worktree. Stage files by path.

No scenario covers this. It is a rule about the branch, and step 6 checks it.

### Contract change (the user must approve it before build)

This line is now in `specs/epic-workflow/spec.md` word for word.

Requirement "The workflow agent answers only its own leads' questions", scenario "Only the workflow's own lead questions are relayed and answered, once each". Add this as the last AND line, before the Verified by line, which stays as it is:

- **AND** when two answers to q1, "Postgres" and "SQLite", are started at the same time, exactly one is accepted, the other returns a refusal, L1's card q1 is answered once, and that answer is the accepted one

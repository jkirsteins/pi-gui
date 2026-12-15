## Context

Thread tools are defined in `apps/desktop/electron/orchestration/orchestration-runtime.ts`. They run in the runtime process and call main through `OrchestrationRuntimeBridge`. `apps/desktop/electron/runtime/runtime-bridges.ts` forwards each call (`createRuntimeOrchestrationBridge`, `createOrchestrationHostHandlers`). `createStoreBackedOrchestrationRuntimeBridge` in `apps/desktop/electron/main.ts` answers it with a method of the app store. The main-side work for the thread tools is in `apps/desktop/electron/orchestration/app-store-orchestration.ts`.

Main can already start a thread without the renderer. `startWorktreeThread` in `apps/desktop/electron/workspace/app-store-worktree.ts` creates a worktree and a session, sets the title and app flags, and does not select the thread. The epic workflow uses it to start subtask leads (`startLead` in `apps/desktop/electron/application/app-store.ts`). The New thread surface uses `startThread` in the same file, which also selects the thread.

`send_message_to_thread` (`sendMessageToThreadToolResult`) already writes the origin header `[Message from project "<p>" in thread "<ws>:<sid>" titled "<title>"]`, refuses a message that starts with one, refuses a leading `!`, and delivers in the background. The receiver's timeline shows "From thread <title>".

The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) builds every thread's extra system prompt in `before_agent_start`, also outside active tasks and in folders that are not git repositories (`locate` always returns a place). It owns `ask_user` and backlog detection (`place.hasBacklog`). `mayAskUser` says which threads may ask the user. The flag `pi-gui-parent-session` marks child threads while the lifecycle built-in is on.

## Goals / Non-Goals

Goals: an agent can start an independent thread for out-of-scope work after the user chose it, and every thread that talks to the user offers that choice next to filing a backlog task.

Non-goals: linking the new thread to a backlog task, filing and starting in one action, changing `create_child_thread`, cross-project starts, a custom timeline label, instructions for installs with the lifecycle built-in disabled.

## Decisions

### 1. The tool

In `orchestration-runtime.ts`, add `startThreadToolName = "start_thread"` and `startThreadAction = "pi_gui_start_thread"`, and add the name to `orchestrationToolNames`. Add to `OrchestrationRuntimeBridge`:

```ts
readonly startThread: (
  ctx: ExtensionContext,
  input: { readonly title: string; readonly prompt: string; readonly kind?: "spec" | "plan" },
) => Promise<AgentToolResult<StartThreadToolDetails>>;
```

```ts
export interface StartThreadToolDetails {
  readonly action: typeof startThreadAction;
  readonly title: string;
  readonly prompt: string;
  readonly threadId?: string; // "<workspaceId>:<sessionId>"
  readonly workspaceId?: string;
  readonly sessionId?: string;
  readonly environment?: "worktree" | "local";
  readonly deliveryStatus?: "queued" | "sent" | "waiting";
  readonly error?: string;
}
```

Add it to the `OrchestrationToolDetails` union. Register `createStartThreadTool(bridge)` in `createOrchestrationRuntimeTools`, after `create_child_thread`:

- `label`: "Start thread"
- `description`: "Start a new, independent pi-gui thread in this project, as if the user clicked New thread: in a new git worktree (in the folder itself when the project is not a git repository). It is not a child: it runs on its own and does not report back. Child threads cannot use it."
- `promptSnippet`: "start_thread: start an independent new thread in this project for separate work."
- `promptGuidelines`:
  - "Use start_thread only when the user chose to start a new thread for a piece of work, for example on an out-of-scope card."
  - "Write the prompt so the new thread can work without this one: what you found, where (files, commands, errors), why it matters, and what is out of scope. The app adds a line that names this thread."
- `parameters`: `title` (string, "Short thread title, shown in the sidebar."), `prompt` (string, "What the new thread should do, with all the context it needs."), `kind` (string, enum `["spec", "plan"]`, "Task kind in a project that uses the task lifecycle. Default spec."). Required: `title`, `prompt`.
- `execute`: trim `title` and `prompt` with `stringParam`. When either is empty, return the error result "start_thread requires a title and a prompt." When `kind` is present and is not `spec` or `plan`, return the error result "kind must be spec or plan.". Otherwise call `bridge.startThread(ctx, { title, prompt, ...(kind ? { kind } : {}) })`. An error result has `content: [{ type: "text", text: error }]` and `details: { action, title, prompt, error }`, as the other tools do.

In `runtime-bridges.ts`, add `startThread: call("startThread")` and `"orchestration.startThread": run(bridge.startThread)`. In `main.ts`, add `startThread` to `createStoreBackedOrchestrationRuntimeBridge`, like `createChildThread`, calling `store.startThreadToolResult(sessionRefFromExtensionContext(ctx), input)`. Add `startThreadToolResult` to the app store and the orchestration owner, like `createChildThreadToolResult`.

### 2. The main-side work

New function `startThreadToolResult(store, callerRef, input)` in `app-store-orchestration.ts`. In this order:

1. If `hasOrchestrationChildSession(store.orchestrationChildren(), callerRef)` (the existing function in the same file): error "A child thread cannot start threads. Report the finding to your parent thread with send_message_to_thread." This covers lifecycle workers, helpers and children of plain threads, with or without the lifecycle.
2. If `parseThreadMessage(input.prompt)` is not null: error "The prompt cannot start with a [Message from project ...] header; the app adds it."
3. If `shellDraftMode(input.prompt.trim()) !== undefined`: error `SHELL_FROM_AGENT_ERROR`, as `send_message_to_thread` does.
4. `const project = projectOf(store.orchestrationState().workspaces, callerRef.workspaceId)`. If there is none: error "Unknown project for this thread.". `environment = project.isGitRepository ? "worktree" : "local"`.
5. `const started = await store.startThread({ rootWorkspaceId: project.id, environment, title: input.title, ...(input.kind === "plan" ? { kind: "plan" } : {}) })` (new host method, decision 3). On a throw: error with the message.
6. Deliver: `const sent = await sendMessageToThreadToolResult(store, callerRef, { threadId: sessionKey(started.ref), message: input.prompt })`. This reuses the header, the background delivery and the wait for the run to start. If `sent.details.error` is set, return the error "The thread <threadId> started, but its prompt was not delivered: <error>" with `threadId`, `workspaceId` and `sessionId` in the details.
7. Success text: `Started thread "<title>" (<threadId>) in <a new worktree | this folder>. It runs on its own and does not report back.` Details: every field of `StartThreadToolDetails`, `deliveryStatus` from `sent.details.status`.

Steps 1 to 3 run before anything is created, so a refused call leaves no worktree and no session.

### 3. Starting the thread

Add to `OrchestrationOwnerHost`:

```ts
startThread(input: {
  readonly rootWorkspaceId: string;
  readonly environment: "worktree" | "local";
  readonly title: string;
  readonly kind?: "plan";
}): Promise<{ readonly ref: SessionRef }>;
```

In `app-store.ts`, wire it to `this.workspaceOwner.startWorktreeThread({ rootWorkspaceId, environment, title, ...(appFlags ? { appFlags } : {}) })`, where `appFlags = input.kind === "plan" ? taskKindFlag((name) => !this.disabledBuiltinExtensions.has(name)) : undefined`.

In `child-parent-flag.ts`, add `taskKindFlag(isBuiltinEnabled)` next to `workflowLeadFlag`: it returns `{ [TASK_KIND_FLAG]: "plan" }` when `LIFECYCLE_BUILTIN` is enabled, else `undefined`. `TASK_KIND_FLAG` comes from `contracts/extension-flags.ts`.

In `app-store-worktree.ts`, change `startWorktreeThread`'s input: add `environment?: "worktree" | "local"` (default `"worktree"`) and make `startPoint` optional. Pass `environment` to `createThreadSession`. Pass `startPoint` only when it is set; `buildWorktreeOptions` then uses `HEAD` of the root checkout, as New thread does. Call `refreshState({ refreshWorktrees: environment === "worktree" })`. Update the type in `app-store-workspace.ts`. The epic workflow call is unchanged.

`createThreadSession` already uses the project's default model and effort (`buildCreateSessionOptions`), does not select the thread, and uses the title as the worktree folder hint. The thread is not recorded as a child, so the sidebar shows it as its own thread and the lifecycle sees no parent flag.

### 4. Not selected

The new thread is not selected. The user just answered a card in the calling thread, which goes on working. The sidebar shows the new thread running. This differs from New thread, which selects; New thread is a user action on its own surface.

### 5. Folders that are not git repositories

The tool starts a Local thread in the folder. New thread offers only Local there, so this is "as if the user clicked New thread". Refusing would make the offer useless in such folders. Two threads then share the folder, which is the same when the user starts one by hand.

### 6. The instructions

They live in the lifecycle plugin, not in the tool's prompt guidelines, because they need `ask_user` and backlog detection, which the plugin owns, and they must vary by backlog and role. The plugin builds a prompt for every thread, also outside active tasks. Installs with the lifecycle built-in disabled have no `ask_user` card, so they get no offer; the tool still works when the user asks for it.

In `before_agent_start` of `lifecycle.ts`, after the existing sections are added and before `if (setupNotice)`, add:

```ts
const parent = pi.getFlag(PARENT_FLAG);
const isChild = typeof parent === "string" && parent !== "";
if (ctx.hasUI && !isChild && mayAskUser(place.active, assignment))
  add(place.hasBacklog ? "out-of-scope" : "out-of-scope-no-backlog");
```

This gives the offer to leads and to threads with no parent outside an active task. `mayAskUser` already excludes workers, helpers and blocked threads.

New file `plugins/lifecycle/prompts/out-of-scope.md`, exactly:

```markdown
# Out-of-scope findings

When you find a bug or a possible improvement that is outside the work you are doing, or a thread you started reports one, do not fix it here and do not drop it. Offer it to the user when you find it, with one card per finding.

- Call `ask_user`. In the context, say what you found, where, and why it is outside this work. Give the options "File a backlog task" and "Start a new thread".
- On "File a backlog task", create it with `task_create`, with enough context to start it later and the task or pull request it came from. Tell the user its ID.
- On "Start a new thread", call `start_thread` with a short title and a prompt the new thread can work from without this thread: what you found, where (files, commands, errors), why it matters, and what is out of scope. Tell the user the new thread's title.
- Do neither before the user picks. If the user closes the card, do nothing more for that finding.
```

New file `plugins/lifecycle/prompts/out-of-scope-no-backlog.md`, exactly:

```markdown
# Out-of-scope findings

When you find a bug or a possible improvement that is outside the work you are doing, or a thread you started reports one, do not fix it here and do not drop it. Offer it to the user when you find it, with one card per finding.

- Call `ask_user`. In the context, say what you found, where, and why it is outside this work. Give the options "Start a new thread" and "Not now".
- On "Start a new thread", call `start_thread` with a short title and a prompt the new thread can work from without this thread: what you found, where (files, commands, errors), why it matters, and what is out of scope. Tell the user the new thread's title.
- On "Not now", or if the user closes the card, do nothing more for that finding.
```

In `plugins/lifecycle/prompts/lead-backlog.md`, replace the line that starts with "- When you or a worker find an issue that is out of scope" with:

```markdown
- When you or a worker find an issue that is out of scope, offer it to the user as the Out-of-scope findings section says. Review NOTE findings become backlog tasks without that card, as the Review section says.
```

In `plugins/lifecycle/prompts/babysitter.md`, replace the line `   - out of scope: create a backlog task.` with:

```markdown
   - out of scope: report it to the lead with `send_message_to_thread`, which offers it to the user.
```

The babysitter is a worker and never asks the user, so the lead makes the offer.

### 7. The first message and the lifecycle

The prompt reaches the new thread behind the origin header. The lifecycle reads a thread's first user message for a `Role:` brief. The header comes first, so the new thread always becomes the lead of its task, even when an agent writes a brief into the prompt. Rule 9 of the shared rules then treats the message as information, not as the user's approval, which fits: the new lead discusses the work with the user.

## Spikes

1. Role of a thread whose first message has the header. Script `/tmp/start-thread-spike/assign.mts`, run with Node 26 against this worktree's `plugins/lifecycle/src/assign.ts` and `apps/desktop/contracts/thread-message.ts`. `nextAssignment({ kind: "none" }, formatThreadMessage(origin, body), table)` returned `{"kind":"role","role":"lead"}` for the body "Fix the parser crash in src/parse.ts." and also for the body "Role: designer | Effort: high | Task: Sneaky". A bare "Role: designer | Effort: high | Task: X" returned a designer. Result: the header makes the new thread a lead (decision 7).
2. Starting a thread from main without the renderer. Read in code: `startWorktreeThread` creates the worktree and session without selecting and without the renderer, and the epic workflow starts leads through it (`apps/desktop/tests/core/epic-workflow.spec.ts` covers that path). Result: the tool can reuse it (decision 3).
3. How flags reach a new session. Read in code: `createThreadSession` passes `{ ...extensionFlags.applied, ...input.appFlags }` as `extensionFlagValues` to `driver.createSession`, and the lifecycle reads `pi-gui-task-kind` when it first assigns the lead (`assignRole`). `workflowLeadFlag` already gates an app flag on the lifecycle built-in. Result: `taskKindFlag` follows the same pattern (decision 3).
4. Delivery to a thread in another worktree. Read in code: `resolveThreadTarget` accepts `<workspaceId>:<sessionId>` for every listed thread, including threads in other worktrees of the project and in the caller's own folder. `startWorktreeThread` refreshes the state before it returns, so the new thread is listed. Result: step 6 of decision 2 can call `sendMessageToThreadToolResult`.
5. Per-role tool control today. Read in code: workers get `ask_user` but it refuses them (`mayAskUser`); helpers get `create_child_thread` but a `tool_call` hook blocks them. Nothing hides tools per role. Result: `start_thread` follows the same refuse-on-call pattern, in main, keyed on the child list (decision 2, step 1).

The worktree has no `node_modules`, so no desktop build or e2e test ran in the spikes.

## Review bar

The scenario checks prove, on the real Electron app with scripted models: that a model can call `start_thread`; that the new thread is in a new worktree of the project made from the primary checkout's HEAD, is not a child, is not selected and shows in the sidebar; that its first message is the prompt behind the caller's origin header and its timeline shows the sender; that the new thread gets the project's default model and thinking level, not the caller's; that the prompt starts at once when every turn slot is taken; that a user message sent in the new thread, also before the prompt is delivered, comes after it; that a forged header and a child caller are refused and create nothing; that `kind: "plan"` gives a Plan task and no kind a Spec task; and that a plain folder gets a Local thread. Through the plugin harness they prove which threads get which out-of-scope instructions and the instruction texts, the lead's backlog line and the babysitter's line.

They do not prove: that a real model follows the instructions (offers at the right time, writes a good prompt, picks one card per finding); the look of the sidebar row; the behaviour with the lifecycle built-in disabled; the error path when the prompt cannot be delivered after the thread started. These are accepted risks.

## Size

The change has 15 scenarios. Keep it as one change. It was at 10 when the design was approved. The review added the scenarios about the turn gate and early sends, and round 4 added the epic-workflow requirement, whose old scenario it restates. Every scenario checks one part of one tool, its instructions, or who becomes a lead from its first message. The pull request is already open and in review. A slice without the instructions, or the tool without its first-message guarantees, would not be usable on its own.

## Risks / Trade-offs

- The tool is visible to child threads, which it refuses. Hiding it per role would need a second mechanism; the description says children cannot use it.
- If delivery fails after the thread started, the thread stays without a prompt. The error names it, so the agent can tell the user or message it.
- The new thread can reply to the caller through the header's thread id. Nothing tells it to.

## Review fix round 1

The fix plans are in `tasks.md`, section "Review fix round 1". These decisions replace the parts of decisions 2, 3 and 7 and of spike 1 that turned out wrong.

- Decision 7 and spike 1 were wrong about how the prompt arrives. `send_message_to_thread` delivers it as a `pi-gui.thread-message` custom message, so the lifecycle's `input` hook never runs. Spike 1 tested `nextAssignment` on the text, not the delivery path. The implementer therefore assigned the lead in `before_agent_start` from any thread message, and that also promoted ordinary messages (finding 1). New rule: pi-gui sets the app flag `pi-gui-started-by` (the caller's thread id) on a thread that `start_thread` starts. The lifecycle takes the lead from a thread message only when that flag is set and the thread has no role yet.
- App flags are saved with the session, not only passed to the first runtime. A reopened thread then keeps `pi-gui-task-kind` and `pi-gui-started-by` (finding 3).
- The start point is the primary checkout's HEAD commit, read from `git worktree list --porcelain`. The new worktree belongs to the primary checkout's folder when the app has it open (finding 4). This also covers a linked worktree that the user opened as its own folder.
- The prompt skips the turn gate, as a user's start does (finding 2; the user chose this). It always starts at once, so it is the first message, and the tool result has no `deliveryStatus`. `deliverBackgroundInstruction` takes `startedBy: "user"` for this, and only `startThreadToolResult` passes it. The turn-slots requirement names the exception. The load pause never held this start, because it holds only scheduled runs and reviewer or babysitter children. The user accepted the risk that agents can start threads past the slot limit.
- A user send to the new thread before the prompt is handed over waits in main until it is. `start_thread` registers the hold before the thread is published and ends it once the prompt's turn runs, or once the delivery fails (RF1.8). The waiting send then finds the thread running and queues behind the prompt.

## Review fix round 2

The fix plans are in `tasks.md`, section "Review fix round 2". No scenario changes.

- The starting prompt is delivered with one explicit option, `startingPrompt: true`, on the internal `sendMessageToThreadToolResult`. It has three effects: the prompt skips the turn gate, it skips the starting-prompt hold, and its header and timeline label always carry the caller's title. The title rule fixes finding 1. A caller in a linked worktree that the user opened as its own folder is a separate project in the app, but it is in the same git project as the new thread, which now sits under the primary checkout. `start_thread` never starts a thread in another project, so the cross-project form (no title) never applies to it.
- The starting-prompt hold covers every `send_message_to_thread`, not only the user's composer (finding 2). A message from another thread that arrives before the prompt is delivered waits, then queues behind the running prompt turn. Scheduled tasks, child notices and workflow messages need no hold, because none of them can target the new thread in that moment.

## Review fix round 3

The fix plan is in `tasks.md`, section "Review fix round 3". No scenario changes. Main counts the `send_message_to_thread` calls that wait on a thread's starting prompt, through `waitForStartingPrompt` and the test hook `startingPromptWaits`. The regression test for a thread message sent before the prompt is delivered waits until either that count is above 0 or the send settled. It then requires that the send has not settled. Both are events in the app, not deadlines, so a slow app cannot pass by timing (rule in `apps/desktop/tests/AGENTS.md`). A broken app that skips the hold settles the send, so the test fails clearly instead of hanging. The composer's wait goes through the same `waitForStartingPrompt` and counter. Its regression test waits until either the count is above 0 or the user's message reached the model, then requires that it has not reached the model (RF3.2).

## Review fix round 4

The fix plan is in `tasks.md`, section "Review fix round 4". The contract changes: a MODIFIED delta for `epic-workflow`.

- Merging `jk` brought the requirement "A lead started by a thread message leads its task" (from the change `transcript-only-thread-messages`, its decision D9). It assigns a role on every run that starts on a thread message in a thread with no role. That made the round 1 fix for review finding 1 void: a worktree thread that only ran a shell command became a permanent lead on any message from another thread. The merge also dropped the round 1 test for it.
- Decision (the user's): a thread message assigns a role only when pi-gui started the thread for a task. pi-gui marks those threads with app flags it sets at creation: `pi-gui-workflow-lead` on epic workflow subtask leads (`workflowLeadFlag` in `startLead`, and again in `flagsForOpening` on reopen) and `pi-gui-started-by` on threads that `start_thread` starts (saved with the session since RF1.3). A thread with neither flag keeps its first message as information and gets no role from it.
- Children are not affected. Their `create_child_thread` brief is still a user message (design of `transcript-only-thread-messages`, "Scheduled task instructions and the `create_child_thread` brief stay user messages"), so the `input` path assigns their role.
- Spike, in a scratch copy of the plugin at `/tmp/r4-spike/lc` (head e0be63d8): a test where a run starts on the thread message "FYI: the other thread is done." in a thread with no role and no flag failed on the current code ("# Your role: task lead" in the system prompt). After adding the flag condition to the `before_agent_start` block, it passed, and so did the same run with `pi-gui-workflow-lead` set (lead, stage discuss), `lifecycle-task-kind.test.ts` (start_thread flag) and `workflow-lead.test.ts`. `lifecycle-thread-message-lead.test.ts` as it is on `jk` failed, because it sets no flag. Its reworded scenario sets the workflow flag. The other plugin tests that failed in the scratch copy failed only because packages outside the repository could not be resolved (`ERR_MODULE_NOT_FOUND`).
- Main specs checked before the next archive: the base text of each MODIFIED requirement (`role-instructions` "The lead keeps the backlog in step with the task", `turn-slots` "An agent start over the limit waits visibly at the gate", `epic-workflow` "A lead started by a thread message leads its task") equals the current text in `openspec/specs/` apart from this change's own edits, so archiving reverts nothing `jk` added. No ADDED requirement name exists in the main specs, and `openspec/specs/start-thread-tool/` does not exist.

## Review fix round 5

The fix plan is in `tasks.md`, section "Review fix round 5". No scenario changes. A window's state no longer carries child records (`withoutChildRecords`), so tests check `childThreadLinks`, which main derives from `orchestrationChildren`. The scenario's words "not in `orchestrationChildren`" stay true: they describe main's record, and the links are its projection to the window.

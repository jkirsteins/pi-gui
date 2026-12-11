## Context

`set_stage` stores the linked backlog task as `backlogTask` in `.pi/task/state.json`. Today it is used only for titles. The backlog lives in the primary checkout (`place.checkout.primary`). It is set up with `autoCommit: true` and `remoteOperations: false` (`setUpBacklog` in `plugins/lifecycle/src/backlog.ts`).

`registerBacklog` in `plugins/lifecycle/extensions/lifecycle.ts` registers the MCP server `backlog` for every lifecycle thread whose primary checkout has a backlog. The server exposure is `deferred`, and `task_create`, `task_list`, `task_search`, `task_view` and `task_edit` are `direct`. In pi-gui the server is the app's shared one (the `pi-gui:shared-mcp-server` offer, registered by url). In plain pi it is a local `backlog mcp start` with `BACKLOG_CWD` set to the primary checkout. Either way the tools are named `mcp__backlog__<tool>`.

The user rejected a first design that ran the `backlog` command line from the plugin. They want the plugin to use the same backlog channel as the lead: the MCP tools.

## Spikes

### Nested MCP calls from a tool

Setup: pi-coding-agent 1.8.0 (the version the repository uses), an SDK session with `createMcpExtension()`, `createToolSearchExtension()` and `createCodemodeExtension()`, and a scripted faux model that calls one tool, `probe`. The MCP server is a real `backlog mcp start` (backlog 1.57.4) with `BACKLOG_CWD` set to a throwaway git repository under `/tmp`, set up like `setUpBacklog` does. `probe.execute` reads `ctx.tools` and calls `ctx.executeTool`. The spike ran twice: with the `toolExposure` that `registerBacklog` uses, and with no `toolExposure` (every tool `deferred`).

Results:

- `ctx.executeTool("mcp__backlog__task_view", { id: "TASK-1" })` works from inside a tool's `execute`. Names in `ctx.tools` are the full `mcp__backlog__<tool>` names.
- With `registerBacklog`'s exposure, the five `direct` tools are active, and `ctx.tools` holds all 24 backlog tools. With every tool `deferred`, none is active and all 24 are still callable. pi's rule (`_getCallableTools` in `agent-session.js`): callable means active `direct` tools plus every registered `codemode` or `deferred` tool. So `task_view` and `task_edit` are callable in a lead thread as long as the lead's active tools include them, which is the default.
- The outcome shape is `{ toolCall, result: { content: [{ type: "text", text }], details: { server: "backlog", tool }, structuredContent? }, isError, durationMs }`. Read `isError` from the outcome, and the text from `result.content`.
- `task_view` returns plain text only, no structured fields. It contains a line `Status: <marker> <status>`, where the marker is one non-letter character (a circle for "To Do", a half circle for "In Progress", a check mark for "Done"). Notes are under "Implementation Notes:", and the final summary under "Final Summary:".
- A missing task: `isError: true`, text "Task TASK-99 not found.".
- An unknown tool name: `isError: true`, text "Tool mcp__nope__x not found". This is what a thread without the backlog server gets.
- `task_edit` with `{ id, status: "Done", finalSummary, notesAppend: ["..."] }` works: `notesAppend` is an array of strings, notes are appended after a blank line, and the summary is set. The server's auto-commit made one commit "Update task TASK-1" in the throwaway repository.

### Backlog behaviour (from the first design, still valid)

- A final summary is replaced, not appended. Appending the same note twice writes it twice, so the plugin needs a guard.
- Subtask IDs such as TASK-1.1 work. A task with an unchecked Definition of Done item can be set to Done.

## Decisions

### 1. One function in `src/backlog.ts`

```ts
export type TaskEnding = "merged" | "completed" | "closed";
/** The part of pi's ExtensionToolContext that the update uses. */
export interface ToolCaller {
  readonly tools: readonly { name: string }[];
  executeTool(
    name: string,
    args: unknown,
    options?: { signal?: AbortSignal },
  ): Promise<{ isError: boolean; result: { content: { type: string; text?: string }[] } }>;
}
export interface BacklogFinish {
  backlogDir: string; // the primary checkout
  worktree: string; // the task worktree, where gh finds the pull request
  id: string; // e.g. "TASK-77"
  ending: TaskEnding;
  reason?: string; // set for completed and closed
  taskName: string;
}
export async function finishBacklogTask(
  finish: BacklogFinish,
  caller: ToolCaller,
  exec: Exec,
  signal?: AbortSignal,
): Promise<string>;
```

`exec` is used only for `gh`. No `backlog` process is started. The function returns one report line and never throws. `text(outcome)` below means the `text` of every `result.content` item of type "text", joined with "\n". `last(outcome)` means the last non-empty line of `text(outcome)`. Steps, in order:

1. If `caller.tools` has no tool named `mcp__backlog__task_view` or none named `mcp__backlog__task_edit`: return `Backlog task <id>: skipped, this project has no backlog.` when `hasBacklog(backlogDir)` is false, and `Backlog task <id>: skipped, the backlog tools are not connected in this thread.` otherwise.
2. `view = await caller.executeTool("mcp__backlog__task_view", { id }, { signal })`. If `view.isError`: return `Backlog task <id>: skipped, it could not be read: <last(view)>`.
3. Find the status with `/^Status:[^\p{L}\n]*(.+?)\s*$/mu` on `text(view)`. With no match: return `Backlog task <id>: skipped, its status could not be read.`
4. If the status is "Done": return `Backlog task <id>: already Done, left unchanged.`
5. For `closed`: the note is `Lifecycle task "<taskName>" was dropped: <reason>`. If `text(view)` contains the note: return `Backlog task <id>: left open, the drop note is already there, left unchanged.` Otherwise call `mcp__backlog__task_edit` with `{ id, notesAppend: [note] }` and return `Backlog task <id>: left open, note added.`
6. For `merged`: run `exec("gh", ["pr", "view", "--json", "number,url"], { cwd: worktree })`. When it exits 0 and its JSON has a number `number` and a string `url`, the summary is `Merged in pull request #<number>: <url>`. Otherwise (bad exit, bad JSON, missing fields) it is `Merged in this task's pull request.` For `completed` the summary is `Completed without a merge: <reason>`. Call `mcp__backlog__task_edit` with `{ id, status: "Done", finalSummary: summary }` and return `Backlog task <id>: set to Done with a final summary.`
7. When the edit in step 5 or 6 returns `isError`: return `Backlog task <id>: skipped, task_edit failed: <last(edit)>`.

Every `executeTool` call passes `{ signal }`. There is no fallback to the `backlog` command line.

### 2. Repeat calls

`set_stage` done can be called again to relabel an ended task (`reopensAsMerged`, or another outcome). A backlog task that is already Done is never touched again, whatever the ending. A drop note is added only when the view text does not contain it yet. So a task first closed and then completed gets one note and then Done. A task first completed and then relabelled merged keeps its "Completed without a merge" summary. That loses the pull request link in this rare case, but it never overwrites a summary the user or the lead wrote by hand.

The status "Done" is hard-coded. It is Backlog.md's default last status and the one this project uses. If a backlog has no such status, `task_edit` fails and step 7 reports it.

### 3. Wiring in `setStage`

In `plugins/lifecycle/extensions/lifecycle.ts`:

- Import `ExtensionToolContext` from `@earendil-works/pi-coding-agent` and change the `ctx` parameter of `setStage` from `ExtensionContext` to `ExtensionToolContext`. The `set_stage` tool's `execute` already passes the tool context.
- Inside `setStage`, after `report.push(\`Stage is now ${target}.\`)` and the `endingReason` line, and before the `signalsTaskDone` block, add:

```ts
if (target === "done") {
  report.push(
    next.backlogTask
      ? await finishBacklogTask(
          {
            backlogDir: place.checkout.primary,
            worktree: root,
            id: next.backlogTask,
            ending: next.outcome ?? "merged",
            reason: endingReason,
            taskName: next.taskName,
          },
          ctx,
          nodeExec,
          signal,
        )
      : "No backlog task is linked, so no backlog task was changed.",
  );
}
```

It runs after `writeState`, so it cannot stop the move. `gh` goes through `nodeExec`, like the gates, so tests use a fake `gh` on PATH. `next.outcome` is `"closed" | "completed" | undefined` in `TaskState` (`src/state.ts`); `undefined` means merged. `next.taskName` is set here, because `setStage` returns early when it is missing.

### 4. Tests

- `plugins/lifecycle/test/backlog.test.ts`: four new tests for `finishBacklogTask`. A fake `ToolCaller` lists the tool names it was given in `tools`, records every `executeTool(name, args)` call, and answers from a map by tool name with `{ isError, result: { content: [{ type: "text", text }] } }`. The `task_view` text copies the real view: a `File:` line, `Task TASK-77 - Thing`, then `Status: <marker> <status>` with the real marker characters, and an "Implementation Notes:" section. A fake `Exec` answers `gh pr view` with `{"number":65,"url":"https://example.invalid/pull/65"}`. `backlogDir` is a temp folder with `backlog/config.yml`, except in the "no backlog" case.
- `plugins/lifecycle/test/lifecycle-backlog-close.test.ts` (new): copy the setup of `lifecycle-close.test.ts`: a git repository with a worktree, a fake `gh` on PATH that prints `{"state":"MERGED"}`, and the extension loaded with a lead role entry. Write `backlog/config.yml` in the primary checkout. The state starts at stage `monitor`, task name "drop it", with or without `backlogTask: "TASK-77"`. Add `tools` and `executeTool` to the ctx passed to `set_stage`'s `execute`: `tools` lists `mcp__backlog__task_view` and `mcp__backlog__task_edit`; `executeTool` records each call, answers `task_view` with a "To Do" view and `task_edit` with `isError: true` and the text "edit failed". The second test asserts that the recorded calls are empty.
- `plugins/lifecycle/test/prompts.test.ts`: one test reading the Done section of `lead.md` with the existing `section` helper.

## Risks

- A lead whose active tools were narrowed so that `task_view` or `task_edit` is not active cannot call them, because `direct` tools are callable only while active. The update is then skipped with "the backlog tools are not connected in this thread". The lead can still do it by hand.
- The view text format is not a stable API. If Backlog.md changes the `Status:` line, step 3 reports "its status could not be read" and nothing is changed. The stage change stands.
- Nested calls go through the `tool_call` hooks, so pi-gui's edit and permission hooks see them like the lead's own calls.

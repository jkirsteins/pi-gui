## Context

The window applies an action's `optimistic` patch to every state that main pushes, until the action settles (`desktop-app-state.ts`). The patch comes from the shared core: `change_of(action)` gives a `Change` at the click, and `edit(change, live)` says what it does to one pushed state. Today `change_of` gives nothing for mark read, fork and the two removals. Script runs and scheduled tasks are not in the core.

A New thread start already answers at once. `beginThreadStart` puts a `ThreadStartRecord` in the state, runs the setup in the background and then hands over to the windows that show it.

The phone core hides an archived thread at once (`PendingArchive` in `archive.rs`), but waits for the desktop for project commands.

## Goals / Non-Goals

**Goals:** every action in the proposal shows its result within 150 ms; a failure brings the old state back with the error; the rules are in Rust once.

**Non-Goals:** faster work in main, Stop, new actions, and early results on the phone for icon, run or decision commands.

## Decisions

### 1. The core gets five new results

`Action` gets `ArchiveRun { run, archived }`, `PauseTask(id)`, `ResumeTask(id)` and `DeleteTask(id)`. `Change` gets `item: Option<String>` for a run or task id. `Field` and `Set` get:

| Result | Used by | What the window sets |
| --- | --- | --- |
| `Read` | mark read | `hasUnseenUpdate: false` |
| `Removed` | remove project, remove worktree | drops the workspaces named in the change |
| `RunArchived { archived }` | script run | `archivedAt` to the click's time, or none |
| `TaskStatus { active }` | pause, resume | `status`, and `nextRunAt` to none |
| `TaskGone` | delete task | drops the task |

`edit` returns nothing when the target is gone, except for `ArchivePending` (as today) and `Removed`. Those two still move the selection. TypeScript only maps a result to a field, in the table that `state-patches.ts` has now. `change_of` still gives nothing for fork and Stop.

*Resume shows no next run until main answers.* The time comes from main's schedule code, which knows time zones. The row shows its schedule ("Daily at 09:00") and then adds the next run. Moving the schedule code to Rust is not worth it for that moment. If main refuses the resume, the row shows "Paused" again with the error.

### 2. A removal is worked out once, at the click

This is how archive does it. A new core function `removal(kind, folder, folders, selection)` answers with the folders to drop and the next selection. The change keeps both, so each later push costs one small call, whatever the number of threads. The rules follow main:

- **Project:** drops the project and its folders with `worktreeRemoved`. Main hides those once the project is gone (`isHiddenRemovedWorktree`). Its other worktrees stay and become their own rows. The sidebar does that already for a worktree that is not under a listed project. The selection always goes to the first folder that is left, with its first thread, also when another project was selected. Main does this today (`fallbackSelectionAfterWorkspaceRemoval`). An early state that differed would jump at the answer.
- **Worktree:** the menu offers this only on a worktree whose project is not in the app. It drops the folder, and moves the selection only when that folder was selected. When the project is listed, the core gives nothing, because main then keeps the folder and its threads under the project.

The existing `Follow::Move` rule applies: the selection stays where the user moved it after the click.

### 3. No spinner is a flag on the request

`runStateAction` gets `quiet: true`. The tracker then never makes the indicator visible. The action still counts as pending, so it runs once and its menu item is disabled. Its error shows as before. Errors are stored by action key, not by row, so an error shows when the row is back. Pin and rename keep their text, so the flag is not tied to `optimistic`.

`ScriptRunRow` gets the shared `ActionErrorAlert` for its run key.

### 4. A fork is a thread start with another setup

`beginThreadStart` is split. A shared runner makes the record, times the steps, writes the log line, keeps a failure in the record, publishes and hands over. A start and a fork give it their own setup, and a start also gives it what to do after publishing (first message, auto title). The part of `createThreadSession` that creates, loads and rolls back a worktree becomes one function for both.

- **Steps of a fork:** "Reading thread" (new, runs `validateForkSession`), "Creating worktree" and "Loading worktree" for a worktree, "Starting pi", "Opening thread". A bad fork point is found in the first step, before any worktree exists, and shows in the starting thread.
- **Record:** gets an optional `title`, the source thread's title. The row, the view, the list order and the phone use it instead of "New thread". The prompt is empty, and the view and the phone leave an empty prompt out.
- **Id:** the record's id must be the thread's id, because the hand-over depends on it. `ForkSessionOptions` gets `sessionId`. pi's `createBranchedSession` always makes its own id. So the driver writes the branched file again under the chosen id (same entries, new header id and file name, flag `wx`), removes the first file and opens the new one. An empty fork passes the id to `newSession`. A spike tried this in the same folder and in another folder, after an assistant and after a user message. Each time the reopened session had the chosen id, history, parent, folder and label, with no extra file left.
- **Queue:** the setup runs in `runSlowStep` on the source folder's lane, as today, so it does not overlap a runtime reload there. It starts through `runWithoutLease`, because the action that began it has already answered.
- **Before publishing:** `noteSessionCreated`, `updateSessionConfig`, `recordExtensionFlags`, `recordWorktree` and `reloadTranscriptFromDriver`, as today. `setActiveSession` goes away, because the hand-over selects. For a fork before a user message, the message text is saved as the new thread's draft before the hand-over.
- **Dialog:** closes when `forkThread` succeeds, which is now at once. If main refuses before it lists the fork (unknown project), the dialog stays open with the error, as today. The composer gets focus when the hand-over reaches a window that shows the starting fork.

*Alternative: keep the fork call long and show an early row only in the window.* Rejected. The window would need its own record, steps and failure state, and other windows and the phone would not see the fork.

### 5. The phone keeps an early change per project command

`PendingArchive` becomes a general early change: the command id, the core's `Change`, the project, whether the desktop took it, and for a rename the new name and the name at the click. A rename or removal still goes through `send_project_command`, so a project has at most one command. `ProjectView.pending` leaves these commands out, so Swift needs no change.

- **Shown:** one function gives the projects as shown. It applies the new names and leaves out removed projects. The project list, the New thread projects and the Run menu use it. The backlog has its own project list and stays as it is.
- **Refused:** the change goes, and the error shows on the header.
- **Accepted:** the change stays until the desktop's list has changed: the project is gone, or its name is no longer the name at the click. The answer and the list can come in either order.
- **Fresh snapshot:** drops accepted changes. A lost session drops all, with no error. Both are as for archive.

## Risks / Trade-offs

- [A fork no longer pulls the window back when the user went elsewhere] → Same as New thread. The fork is in the list.
- [Dismiss of a failed fork shows New thread, not the source thread] → Kept as it is for every start. The source thread is one click away.
- [`piApp.forkThread` answers with a start] → The dialog is its only caller in the app. Three tests get a wait for the finished fork.
- [An early removal could differ from main's result] → The end-to-end test compares the folder rows and selection just before and after the release.
- [The phone renames silently while a second command for that project is refused] → Only until the desktop answers. The rule of one command per project does not change.

## Review bar

The scenario checks prove:

- In the real app, with main's answer held: mark as read, remove project, remove worktree, run archive and restore, and task pause, resume and delete show their result within 150 ms, with no spinner, and stay right after the release.
- In the real app, with a forced failure: the old row and the old selection come back, with the error under the row. This covers mark as read, both removals, run archive and restore, and task pause, resume and delete. A failed run stop shows its error under the row.
- A fork into a slowed worktree: the dialog closes and the starting row shows within 150 ms, the step shows, and the fork opens with the right history, id, title and folder. No message goes to the model.
- A window that moved on during a fork: it stays on the thread the user selected, and the finished fork is in the list and opens with its history.
- A fork whose setup fails: the error and Dismiss in the starting thread, and no worktree, branch or folder left. A fork that main refuses first keeps its dialog open.
- A fork answers while its slow step is held, and other queued actions still run.
- The phone core: a rename and both removals show at once; a refusal of each; acceptance, a later change from the desktop, and a lost connection.
- The core rules: what each action shows early, the next selection of a removal, and no early result for fork and Stop.

They leave out:

- A second desktop window that shows the starting fork. New thread's hand-over tests cover that shared code.
- A fork before a user message through the new path, which saves the text as a draft. The dialog forks after a reply.
- The early result on a real iPhone. The checks run on the phone core, and Swift does not change.
- The look of the starting fork and of the run row's error.

These are accepted risks.

## Size

The deltas hold 22 scenarios, but 10 are copied unchanged, because a changed requirement must repeat all its scenarios. The other 12 are 5 new, 3 replaced and 4 changed.

Keep it as one change. The actions share one table in the core, one flag in the window and one test method. A split by action would edit the same files several times.

If the user wants smaller parts, the clean cut is three backlog subtasks: the desktop list actions (tasks 1 and 2), the fork (task 3), and the phone (task 4, after the first). The fork is the largest part and does not depend on the others.

## Migration Plan

Nothing saved changes, and starting threads are not saved. Reverting the change is enough.

## Open Questions

None.

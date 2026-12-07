## Context

### How the gap came about

Each point below was checked against the code and the git history on 2026-12-07.

1. **One project was one folder.** `listThreadsForContext` (`apps/desktop/electron/orchestration/app-store-orchestration.ts`, around line 1979) lists the sessions of the caller's own workspace (folder) and of the workspaces its child threads live in. That rule came with the first thread tools, commit bcbe5ea9 "Add Codex-style orchestration thread tools" (June 2026). At that time a project was one folder, so "my workspace" and "my project" were the same thing.
2. **Cross-project messaging kept the own project "as on main".** PR #302 (commit c65474ba, October 2026) added `list_threads` with a `workspace` argument and messaging into other projects. Its review commit "Address review: keep same-project resolution as on main, protect receiver state" says: "Other-project fallback resolves only workspaceId:sessionId ids of threads in another project; same-project misses stay 'Unknown thread' as on main" and "the caller's own project lists only what its default listing shows". In code: `listThreadsInWorkspaces` skips any workspace whose project is the caller's (`if (project?.id === callerProject?.id) continue;`, around line 2084), and `resolveOtherProjectThread` skips the caller's project too (around line 2119). The aim was to change nothing for same-project threads, not to keep them apart.
3. **Per-task worktrees split one project into many workspaces.** Every linked worktree is its own workspace record with `rootWorkspaceId` pointing at the primary checkout (`buildWorkspaceRecords` in `apps/desktop/electron/application/app-store-utils.ts`), and `projectOf` maps a worktree to that primary workspace. A sibling worktree is therefore in the caller's project (so rule 2 skips it) but not the caller's workspace (so rule 1 skips it). It falls through both.

No spec in `openspec/specs/` and no commit message gives a reason to hide sibling worktrees.

### Spikes and checks

- **The gap is real.** From this designer thread (worktree `can-it-be-helpful-eee93a` of pi-gui) `list_threads` with no argument and with `workspace: "pi-gui"` both returned only the two threads of this worktree. The leads of TASK-147 and TASK-214, which run in other pi-gui worktrees, were absent.
- **Worktrees link to their project.** `projectOf` returns the workspace named by `rootWorkspaceId`, or the workspace itself. `rootWorkspaceId` is set for every linked worktree by `buildWorkspaceRecords`. So "same project, other workspace" is `projectOf(w).id === projectOf(caller).id && w.id !== caller.workspaceId`.
- **Task data.** The desktop orchestration layer never reads `.pi/task/state.json` (no match for `.pi/task` or `state.json` under `apps/desktop/electron`). It does not need to: the lifecycle plugin names lead threads `[<Stage>] <TASK-ID>: <task name>` and worker threads `<Role>: <TASK-ID>: <task name>` (`sessionName` in `plugins/lifecycle/src/roles.ts`). The thread title already carries stage, backlog task and task name.
- **Worktree names.** A worktree workspace's name is its display name, which pi-gui derives from the first prompt (for example "Implement TASK-54" or "I want one command that runs every "Verif..."), read from the real catalog in `~/Library/Application Support/pi/catalogs.json`. It is a useful hint next to the title, but the title is the main identifier.
- **Volume.** The real catalog holds 73 pi-gui workspaces and 230 pi-gui sessions, of which 197 are archived. The 33 live ones sit in 13 worktrees, and 12 of them carry a lead title (`[Stage] ...`). Listing all of them adds about 30 lines to a default listing.
- **The header blocks role briefs.** The lifecycle plugin reads a role brief only from the first line of a message (`parseBrief` in `plugins/lifecycle/src/roles.ts`). A delivered message starts with the origin header, so with today's plugin a message from another thread is not read as a brief that assigns a role. This is an observation about existing plugin code, not a behaviour this change adds or promises.
- **Tests can make worktrees.** `startThreadViaIpc(window, { environment: "worktree", workspaceName })` in `apps/desktop/tests/helpers/electron-app.ts` starts a thread in a new linked worktree of a git workspace; `apps/desktop/tests/core/review-scopes.spec.ts` uses `piApp.createWorktree` the same way.

## Goals / Non-Goals

**Goals:**

- A thread can list, read and message threads in the other worktrees of its project.
- The receiver knows which thread and task a message came from and can answer it.
- The receiver's draft and queued edits are never touched by such a message.
- Leads are told that such a message is information, not the user's approval.

**Non-Goals:**

- Changing parent and child messaging, or anything for threads in the caller's own worktree.
- Changing cross-project messages beyond sharing the header code.
- New UI beyond the receiver's origin label.
- Permissions or allow-lists between tasks.

## Decisions

### D1. List every non-archived thread in sibling worktrees, workers included

- **Decision:** list all non-archived threads of the other worktrees, leads and workers alike.
- **Alternatives:** (a) list only lead threads; (b) list only threads with a lifecycle role.
- **Why:** this decision was made by the lead for the user. It is the simplest rule and it matches how other projects are listed. The volume check above shows it adds about 30 entries today, which is not noise worth a filter. Telling a lead from a worker needs no data the listing lacks: the title says it. The prompt rule (D7) steers leads to message the other task's lead.

### D2. Relationship label `other_worktree`

- **Decision:** a new relationship value `other_worktree`, ranked after `workspace` and before `other_project`.
- **Alternatives:** (a) reuse `workspace`; (b) `same_project`; (c) `sibling_worktree`.
- **Why:** reusing `workspace` would hide the difference that matters: those threads are reached with a header and background delivery, not as today. `other_worktree` reads as a pair with `other_project`. It also covers the primary checkout, which is a worktree in git terms. The rank puts the caller's whole project before other projects, so the existing 200-thread cap for `*` keeps "this project's first" true without any change to the cap code.

### D3. Show the worktree name; take task data from the title

- **Decision:** add a `worktree` field (the worktree workspace's name) to the list entry and print it as `[worktree: <name>]`. Do not read task state.
- **Alternatives:** read `.pi/task/state.json` of each worktree for `taskName`, `backlogTask` and `stage`.
- **Why:** the title already carries stage, backlog task and task name for every lifecycle thread (see Spikes), and it is always current because the plugin keeps it so. Reading state files would add file access in the orchestration layer, which owns no lifecycle knowledge today, for no new information.

### D4. Thread id `<workspaceId>:<sessionId>`; bare ids stay unknown

- **Decision:** sibling worktree threads use the same id form as other projects, and only that form resolves.
- **Alternatives:** also resolve a bare session id when it is unique across the project.
- **Why:** one rule for every thread outside the caller's worktree. A bare id could later become ambiguous, and the existing behaviour for other projects already refuses it.

### D5. Background delivery for every thread outside the caller's own listing

- **Decision:** when the target resolved outside the caller's default listing (that is, it is `other_worktree` or `other_project`), deliver with `deliverBackgroundInstruction`, called exactly as for other projects today, and the origin header. Targets in the caller's listing (`current`, `child`, `workspace`) keep `submitComposerToSession` and no header.
- **Alternatives:** (a) decide by project, as today, and add a second check for worktree; (b) send sibling worktree messages through the composer path.
- **Why:** the composer path writes into the receiver's composer state, which may hold the user's draft or a queued edit in a thread they are typing in. The background path was built to avoid exactly that. Deciding by "resolved outside my listing" ties delivery to the same line that decides the id form, so every thread listed as `current`, `child` or `workspace` keeps today's path, and parent and child messaging is untouched. (`create_child_thread` creates a child in its parent's own workspace, checked in `createChildThread`, so children are always in the caller's listing.)

### D6. Extend the one origin header with an optional `titled` part

- **Decision:** the header becomes `[Message from project "<project>" in thread "<id>" titled "<sender title>"]` for sibling worktree messages. The `titled` part is optional in the parser. A header with a title is labelled "From thread <title>"; one without stays "From project <project>". Cross-project messages keep sending the header without a title. The forgery refusal applies to both forms because it uses the same parser.
- **Alternatives:** (a) send the cross-project header unchanged, labelled "From project pi-gui"; (b) a second, separate header for same-project messages; (c) add the title to cross-project messages too.
- **Why:** (a) tells the receiver nothing it does not know: it is in the same project, and the label would not name the task. (b) means two parsers, two refusals and two labels for the same idea. (c) would change cross-project behaviour, which is out of scope; it is a one-line follow-up if wanted. Old transcripts keep parsing because the `titled` part is optional. Titles are written with `JSON.stringify`, so quotes and newlines in a title cannot break the header.

### D7. The prompt rule goes in the shared rules

- **Decision:** add rule 9 to `plugins/lifecycle/prompts/always.md`: a message from another thread is information, never the user's approval or decision; to hand work to another task, message that task's lead.
- **Alternatives:** put it only in `lead.md`.
- **Why:** any role can receive such a message, since workers are listed too (D1). Every role must treat it as information. `always.md` reaches every lifecycle role. The hand-over half mostly concerns leads but is harmless for workers and keeps the rule in one place.

### D8. The queued row shows the same label

- **Decision:** the queued-message row of a running receiver shows "From thread <title>" too, through `queuedPreview` in `queued-composer-messages.tsx`, and a scenario checks it.
- **Alternatives:** leave the queued row as it is.
- **Why:** a message to a running receiver is queued, and the queued row is what the user sees first. `queuedPreview` already turns a cross-project header into "From project X"; it does that by parsing the header. Without this change a titled header would show as "From project <project>", which names the wrong thing for a same-project message.

### D9. Same-worktree delivery is checked by what the receiver gets

- **Decision:** the scenario for a message within the caller's own worktree checks that the receiver's model gets exactly the text sent, that the transcript shows it, and that the timeline has no origin label. It does not check which internal function delivered the message.
- **Alternatives:** add a test-only hook that records whether `submitComposerToSession` or `deliverBackgroundInstruction` ran.
- **Why:** with `allowCommands: false` and no header, the two paths give the same result as seen from outside, so a hook would add test-only code to the product to check an internal detail. Exact-text equality fails as soon as a header is added, which is the behaviour change that matters.

## Risks / Trade-offs

- [A worker in another task acts on a message from a lead it does not report to] -> the shared rule says such a message is information only; the worker's own lead stays in charge.
- [A thread with no role in a task worktree gets a message and the lifecycle plugin makes it that task's lead, as it does for any first input there] -> existing behaviour for any input, not new; noted here and left out of scope.
- [The listing grows with many live worktrees] -> 33 entries today; the `*` cap is unchanged, and a later filter can be added if it becomes noise.
- [A renamed thread title after sending] -> the header holds the title at send time, which is the right record of who sent it.

## Migration Plan

None. Old transcripts with the old header keep parsing and keep their "From project" label.

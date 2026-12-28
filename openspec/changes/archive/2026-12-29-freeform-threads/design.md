## Context

Today a Worktree thread in a project with OpenSpec always runs the full task lifecycle. A Local thread in such a project gets the "Primary checkout" prompt (`plugins/lifecycle/prompts/passive.md`), which forbids code changes. A worktree task is a Spec or a Plan, chosen on New thread through the flag `pi-gui-task-kind`.

The user confirmed this model:

- **Lifecycle** is the full workflow, exactly what a Spec task is today. It is offered only where it can run: a worktree, in a project that is set up, with the lifecycle on.
- **Freeform** is a normal thread. pi-gui adds no roles, stages, gates or rules about code changes, commits or pull requests.
- Local is always Freeform. With the lifecycle off, or in a project that is not set up, every thread is Freeform and no choice shows.
- A child thread runs in its parent's folder and has its parent's process. Children of a Freeform thread are normal threads.
- Defaults are Worktree and Lifecycle, on desktop and phone. Nothing is remembered.
- Plan is removed everywhere, not hidden.

## Goals / Non-Goals

**Goals:** one rule for "does this thread run Lifecycle", read the same way by the plugin and by the app; the choice on desktop, phone and `start_thread`; Freeform that survives a restart; Plan removed.

**Non-Goals:** switching a running thread between Lifecycle and Freeform; a location setting for child threads; an enforced plan approval in Freeform; any change to how a Lifecycle task runs.

## Decisions

### 1. The process is a mark on the worktree, not a flag on the thread

A worktree is Freeform when its own git folder (`<repo>/.git/worktrees/<name>/`) holds an empty file `pi-gui-freeform`. No file means Lifecycle, so every existing worktree thread keeps the lifecycle.

Why a mark on the worktree:

- Child threads run in the parent's worktree, so they get the parent's process with no new code.
- Both readers only know the folder: the plugin's `locate(ctx.cwd)` and the app's `buildWorkspaceRecords`. A per-thread flag would not reach the app's sidebar rules or a child.
- It survives a restart, and `git worktree remove` deletes it, so nothing is left to clean up.
- It is outside the working tree, so `git status` stays clean.

A second thread opened in the same worktree has the same process. This follows from "a child has its parent's process" and keeps one rule per folder.

A shared helper `plugins/lifecycle/src/freeform.ts` exports `FREEFORM_MARK = "pi-gui-freeform"`, `isFreeform(root)` and `markFreeform(root)`. `isFreeform` reads `<root>/.git`. When it is a file with a `gitdir:` line, it resolves that path against `root` and checks the mark with `existsSync`. When `.git` is a folder or is missing, it returns false. `markFreeform` writes the empty file and throws when it cannot. The app imports the helper, as it already imports `readState` and `parseBrief` from the plugin.

Rejected: a saved session flag (does not reach the app's rules or children by itself, and adds a migration); a field in `tracked-worktrees.json` (covers only app-made worktrees and the plugin cannot read it); git config (needs a git call per refresh).

### 2. One rule in the plugin

`locate` in `plugins/lifecycle/extensions/lifecycle.ts` becomes:

`active = checkout.isTaskWorktree && hasOpenSpec(checkout.root) && !isFreeform(checkout.root)`

The plugin runs only while the built-in is on, so "lifecycle on" is part of the rule already. The `add("passive")` branch and `prompts/passive.md` are deleted. A thread that is not active then gets only the prompts every non-lifecycle thread gets today: Asking the user, Backlog or No backlog, and Out-of-scope findings. The spike (below) shows these two edits are enough: roles, stages, the edit guard, the role guard, task state, status, cards and the setup offer all key off `active` or `noOpenSpec`.

`noOpenSpec` is unchanged. So the setup offer in a worktree of a project without OpenSpec stays as today.

### 3. One rule in the app

`WorkspaceRecord` gets `freeform?: true`. `buildWorkspaceRecords` sets it on a linked worktree record (`kind: "worktree"`) when `isFreeform(path)` is true or the `pi-gui-lifecycle` built-in is off. It takes a new argument `lifecycleOn: boolean`, which the store passes from `isBuiltinExtensionEnabled(LIFECYCLE_BUILTIN)`. Turning the built-in on or off already refreshes the state, so the records follow.

`isTaskWorkspace` in `contracts/task-threads.ts` becomes `kind === "worktree" && usesOpenSpec === true && freeform !== true`. These places repeat the old condition and switch to `isTaskWorkspace`:

- `isTaskCheckout` in `electron/main.ts` (task changes);
- `deriveTaskSummary` in `src/features/task-summary/task-summary-model.ts`.

`taskLeadOf`, `readOnlyEntryOf`, `taskThreadsOf`, the sidebar's task member marks, the phone projection and the task state watcher already go through `isTaskWorkspace`.

Worker labels come from `link.role`. `childThreadLinksOf(children, previous, roleOf)` changes `roleOf` to take the child (`OrchestrationChildThread`) instead of its goal. The store passes a `roleOf` that returns `workerRoleOfBrief(child.goal)` only when the child's workspace is a task workspace, else undefined. The store recomputes the links each time it rebuilds the workspace records, so a toggle of the built-in or a new mark updates the labels. `childThreadLinksOf` still returns `previous` when nothing changed.

The field is optional and only removes task status. Every existing test fixture with `kind: "worktree"` and `usesOpenSpec: true` keeps its meaning, so the scenarios in `epic-workflow`, `sidebar-child-activity` and the active change `worker-pills` (which name `isTaskWorkspace` and those two fields) stay true.

### 4. The New thread choice

`contracts/new-thread.ts`:

- `TaskKind` and `showsTaskKindChoice` are replaced by `showsProcessChoice({ environment, usesOpenSpec, runtime })`. It is true for Worktree, `usesOpenSpec`, and an enabled runtime extension that registers `pi-gui-started-by` (`STARTED_BY_FLAG`). Only the lifecycle registers that flag, so it replaces the `pi-gui-task-kind` check as the sign that the lifecycle is on.
- `newThreadStartInput` takes `freeform: boolean` instead of `plan`, and returns `freeform: true` on `StartThreadInput` when it is set. It sets no flag.

The controller keeps `process: "lifecycle" | "freeform"`, set to `"lifecycle"` whenever the surface opens, the project changes or a thread starts, as `taskKind` is today. The view draws two buttons, "Lifecycle" and "Freeform", with `aria-pressed`, where the Spec and Plan buttons are.

`createThreadSession` in `electron/workspace/app-store-worktree.ts` calls `markFreeform(created.path)` right after `createWorktree`, inside the same rollback guard as the "load" step, when `input.freeform` is true and the environment is Worktree. That is before the session exists, so the plugin's first `locate` sees the mark. A Local start ignores `freeform`.

### 5. `start_thread`

The tool loses `kind` and gets `process` (`enum: ["lifecycle", "freeform"]`). Its description: "Process in a project that uses the task lifecycle. Default lifecycle. Choose freeform only when the user asked for a Freeform thread." Any other value returns "process must be lifecycle or freeform." before anything is created. `process: "freeform"` reaches `store.startThread` as `freeform: true`, then `startWorktreeThread`, then `createThreadSession`. In a folder that is not a git repository the thread is Local and so Freeform anyway.

An agent that needs work in another place starts an independent thread, as today. The epic workflow is unchanged: each subtask lead starts in a new worktree with no mark, so it runs Lifecycle, also when the workflow thread is a Local (Freeform) thread.

### 6. Phone and protocol

`crates/pi-remote-protocol/src/envelope.rs`:

- `StartKind` becomes `Lifecycle` (wire name `spec`), `Freeform` (`freeform`) and `#[serde(other)] Unknown`. Without `Unknown`, a start with `plan` would fail to decode in `Session::decrypt` and be dropped with no answer.
- `Project.offers_task_kind` is replaced by `offers_process` (`#[serde(default, skip_serializing_if = "is_false")]`).
- `DecisionType::TaskKind` stays, so old transcript entries of type `task_kind` still decode on every phone. This follows the `subthread_card` precedent.

No protocol version change is needed:

| Phone | Desktop | Result |
|---|---|---|
| old | new | No `offers_task_kind`, so no Plan choice; the phone sends `spec`, which starts Lifecycle where it can run. |
| new | old | No `offers_process`, so no choice; the phone sends `spec`, which the old desktop starts as Spec. It never sends `freeform`. |
| new | new | The choice shows where it can run; the desktop checks it. |

`crates/pi-remote-core`: `NewThreadProjectView.task_kind` becomes `process`; `start_thread(.., freeform: bool, ..)` sends `Freeform` only when `freeform`, Worktree and `offers_process` all hold, else `Lifecycle`. iOS `NewThreadSheet.swift` shows a "Process" picker with "Lifecycle" and "Freeform" in place of the Kind picker.

Desktop: `expectPhoneStartThread` accepts `spec` and `freeform` and else throws "kind must be spec or freeform". `handlePhoneStart` refuses `freeform` when `showsProcessChoice` is false, with "Freeform is offered only for a worktree thread of an OpenSpec project with the lifecycle on". `phone-projection.ts` sends `offers_process` from `showsProcessChoice`.

### 7. Plan removal

Removed: the `pi-gui-task-kind` flag (plugin and app), `TaskState.kind`, `kindLabel` and the "kind ..." part of the lifecycle message, the `- Kind:` and `- Plan file:` lines of Task state, `planPath`, `planToBuild`, the plan approval card, the plan path of `amend_contract` (`approvedPlanPath`, `planDiff`, `planChangesTab`, `saveApprovedPlan`), the `kind` argument of `editAllowed`, `switch_task_kind` and `switchTaskKind`, the `task_kind` decision type in `plugins/lifecycle/src/decisions.ts` and `apps/desktop/contracts/lead-decisions.ts`, `taskKindFlag`, `TASK_KIND_FLAG`, and the Plan lines in `always.md`, `lead.md`, `designer.md`, `implementer.md`, `reviewer.md`, `babysitter.md`, `backlog.md`, `lead-backlog.md` and `workflow-lead.md`. The gate in `set_stage` for `change` only applies to the one kind. `progress.ts` drops its `kind === "plan"` test.

The `design` label "Design and plan approval" stays, because it also covers the epic workflow's plan. Its subtitle and the `amendment` subtitle lose "or a plan".

Saved data still loads:

- `readState` ignores `kind`, so the one done Plan task on this machine reads as a normal task. The scenario "A done Plan task loads as a normal task" in `thread-process` checks it.
- A saved `task_kind` default or pin is dropped on read, by the existing rule in `lead-decisions`.
- `decodePersistedUiState` drops `pi-gui-task-kind` from each thread's saved flags. Without this, pi would report an unregistered flag as a notice when one of the 6 old Plan threads opens.

### 8. Spec structure

- `task-kind`, `plan-gates` and `new-thread-task-kind` lose every requirement, so `.openspec.yaml` has `retire_capabilities: true`. The app-owned flags requirement moves to `thread-process`, with `pi-gui-started-by` in its unit scenario and "Freeform pressed" in its app scenario.
- OpenSpec refuses a MODIFIED requirement that drops a scenario. So `edit-guard`'s "The designer edits only the spec" is REMOVED, and "The designer edits only openspec/ and files outside the worktree" is ADDED with its three other scenarios word for word.
- Existing specs that only say "Spec task" in prose, with no Plan behaviour (`check-waiver`, `design-gate`, `contract-amendments`, `task-progress`, `review-gate`'s other requirement), are left as they are. "Spec task" there now means a Lifecycle task.

### 9. Tests that change with the contract

- Deleted: `plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts`, `lifecycle-task-kind.test.ts`, `lifecycle-plan-approval.test.ts`, `apps/desktop/tests/core/task-kind-chip.spec.ts`, `apps/desktop/tests/unit/task-kind-choice.spec.ts`, and the Plan tests in `gates.test.ts`, `guard.test.ts`, `role-guard.test.ts`, `lifecycle-amend.test.ts`, `state.test.ts`, `prompts.test.ts`.
- `task-kind-chip.spec.ts` "New thread starts on Spec again when the app returns to it after archiving a finished task" is in no spec. It moves to `new-thread-process.spec.ts` and checks "Lifecycle".
- `start-thread-tool.spec.ts` "a thread that start_thread started keeps its app flags after a restart" is in no spec. Its recorder drops `pi-gui-task-kind` and its call drops `kind`; it still checks `pi-gui-started-by`.
- `persisted-data.spec.ts` "app-owned flags saved in workspace defaults are dropped on read, but kept for a thread" uses `pi-gui-parent-session` for the thread instead of `pi-gui-task-kind`.
- The harness `plugins/lifecycle/test/support/harness.ts` loses `flag` and `plan` and gets `freeform?: boolean`, which writes the mark in the worktree's git folder.
- Fixtures that register `TASK_KIND_FLAG` (`phone-start`, `phone-projection`, `extension-flags`) register `STARTED_BY_FLAG` instead.

## Spikes

All spikes ran in the scratch folder, outside the worktree.

1. **The mark in git.** In a real repository with a linked worktree, `pi-gui-freeform` in `.git/worktrees/<name>/` left `git status` clean. It survived `git clean -fdxq`, `git gc --prune=now`, `git worktree prune`, `git worktree repair` and `git worktree move`. `git worktree remove --force` deleted it. Reading it without git (parse `gitdir:`, then `existsSync`) took 2.303 ms per refresh for 52 real worktrees.
2. **The mark in the plugin.** A copy of the plugin with `&& !isFreeform(checkout.root)` in `locate` and without the `passive` branch, run through the test harness with no saved role in a project with OpenSpec:
   - Worktree without the mark: unchanged. "Task lifecycle (always in force)" and "Your role: task lead", stage discuss, one task state. `write` and `edit` blocked ("The lead edits no files."), `create_child_thread` without a brief blocked.
   - Worktree with the mark: only "Asking the user", "Backlog (not set up in this project)" and "Out-of-scope findings". No lifecycle message, state, status, task state or card. `write`, `edit` and `create_child_thread` allowed. `set_stage` answers "The task lifecycle is not active in this folder."
   - Primary checkout: the same headings and no message, state, status or card; `write` and `edit` allowed.
   - The plugin blocked `git push --force origin main` in neither worktree case. The force guard is the app extension `git-force-guard.ts`, so it is not a lifecycle rule and stays.
3. **The protocol.** In a copy of `pi-remote-protocol`: `spec` decodes to `Lifecycle` and encodes back to `spec`; `freeform` round-trips; `plan` decodes to `Unknown`. A project with the old `offers_task_kind: true` decodes with `offers_process` false. The generated types test passed after `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`; Swift gets `case lifecycle = "spec"`, `case freeform`, `case unknown`.
4. **Retiring capabilities.** Without `retire_capabilities: true`, `openspec archive` aborts on a spec with no requirement, although `openspec validate --strict` passes. With the flag, an archive of this change in a scratch copy of `openspec/` succeeded: "Totals: + 8, ~ 25, - 24", `task-kind`, `plan-gates` and `new-thread-task-kind` were deleted, `thread-process` was created, and the only `task_kind` / `offers_task_kind` / `switch_task_kind` words left are the intended "no such row" and "parses old JSON" lines.
5. **Dropping a scenario.** A MODIFIED `edit-guard` requirement without its two Plan scenarios failed both `validate --strict` and `archive` with "omits scenario(s)". Hence decision 8.
6. **Unregistered flags.** pi's `applyExtensionFlagValues` returns diagnostics for flags no extension registers, and `reportLoadDiagnostics` in `packages/pi-sdk-driver/src/session-supervisor.ts` shows each as a notice. Hence the drop on read in decision 7.
7. **Saved data on this machine.** One `state.json` with `kind: "plan"` (stage done, no running Plan task). 6 threads with a saved `pi-gui-task-kind`, 3 projects with a saved `task_kind` default, no pins. No linked worktree outside the app's worktree folder among 435 workspaces.
8. **The new base commit.** `origin/jk` gained `e43bad23b` ("Tasks start from the problem ...") during design. The worktree was fast-forwarded to it before the deltas were written. It added two Plan rules to the prompts: "A task whose result is judged by eye is a Plan" (`lead.md` and `designer.md`) and "(in a Plan task, a line in the plan)" in the side-remark line. This change removes both. It also made a discuss question's type `understanding`; that is kept, and the modified `lead-decisions` scenarios keep its cards.

## Size

The change has 45 scenarios in its deltas. 11 are new behaviour: 8 in `thread-process` (2 of them moved from `new-thread-task-kind`), 1 in `start-thread-tool`, 1 in `role-instructions` and 1 in `lifecycle-setup`. The other 34 are existing scenarios whose text loses Plan, `task_kind` or `offers_task_kind`; their tests already exist and change a few lines each.

Rough size: about 45 product files and 25 test files. Most of the diff is deletion: about 700 lines of Plan-only tests and roughly 400 lines of Plan code in `lifecycle.ts` and `src/`. New code is small: the mark helper, the choice, the `freeform` field, `process` on `start_thread`, and the protocol values.

Recommendation: keep one change. The Freeform choice replaces the Spec and Plan choice in the same places: the New thread view, `newThreadStartInput`, the phone protocol field and value, the core's `start_thread`, the iOS picker and the same tests. Two changes would edit each of them twice and ship one release where the phone protocol drops Plan with nothing in its place.

If the user wants smaller pull requests, the cut that ships something usable on its own is:

1. **Remove Plan** (`task-kind`, `plan-gates`, `contract-amendments`, `edit-guard`, `review-gate`, `role-models`, `task-stages`, `lead-decisions`, `role-instructions`, the Spec and Plan buttons, `kind: "plan"` on the wire). Usable: one kind of lifecycle task.
2. **Freeform threads** (`thread-process`, `start-thread-tool`, the phone choice). Usable: the light path. Needs 1 first.

## Review bar

The scenario checks prove logic and state:

- the plugin's prompt, tools, guards, task state and status in a marked worktree, an unmarked worktree and the primary checkout, also after a plugin restart;
- the choice rule, the `freeform` field on records with the lifecycle on and off, and the task, read-only and worker-label rules that follow;
- in the real app: the Lifecycle and Freeform buttons and where they show, the mark on a Freeform worktree, a Freeform thread writing a file unblocked with no lifecycle message or stage badge, and the next thread starting on Lifecycle;
- in the real app: `start_thread` with and without `process: "freeform"`, and its refusal of other values;
- the phone: the JSON of the start message and project, the core's message for each pick, and the desktop's acceptance and refusal of phone starts;
- the decision type lists, saved data that drops the Plan flag and the `task_kind` value, the prompt texts, and the AGENTS.md section text.

They leave out, as accepted risks:

- The iOS picker. No check draws `NewThreadSheet.swift`; only the core it calls is checked.
- The look and layout of the two buttons on the desktop.
- That a real model in a Freeform thread behaves as a normal agent. The checks prove only which instructions it gets and that no tool is blocked.
- A full app restart with a Freeform thread. The plugin restart in `freeform.test.ts` and the mark on disk stand in for it.
- A Lifecycle task's later stages. They are unchanged and keep their own checks.

## Decisions the user made during design

1. **The AGENTS.md section (option b).** The lifecycle setup writes into a project's root `AGENTS.md`: "Behaviour changes start as an OpenSpec change ... This holds for every agent and tool, inside or outside the task lifecycle." A Freeform agent would read that and might refuse to change code directly. `LIFECYCLE_SECTION` in `plugins/lifecycle/src/setup.ts` changes to:

   ```
   ## OpenSpec

   - These rules hold only in a pi-gui Lifecycle task. A Freeform thread changes code directly.
   - Behaviour changes start as an OpenSpec change in `openspec/changes/` and are built only after the change is approved.
   - The living specs are in `openspec/specs/`. Read the spec for an area before changing it, and keep its scenarios and their checks in step with the code.
   ```

   New setups get it, and a later setup run replaces an old section between its markers as today. Projects that already have the old text (`ragetetris`, `kirsteins.me`, `webometer`, `songster`) keep it. There is no migration. pi-gui's own `AGENTS.md` has no section. The scenario is in `lifecycle-setup`.
2. **The "judged by eye" rule.** The rule from today's commit goes away with Plan, and nothing replaces it.

## Risks / Trade-offs

- A worktree made outside pi-gui and opened as a project folder runs Lifecycle as today. Only pi-gui writes the mark. Mitigation: none needed; the counts above show no such worktree in use.
- Turning the lifecycle off and on again makes unmarked worktrees Lifecycle again. That is today's behaviour, and the rule stays the same.
- A forked thread in a new worktree gets no mark, so it runs Lifecycle where it can run. The understanding does not cover forks; this keeps today's behaviour.

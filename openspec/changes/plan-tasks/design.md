## Context

See proposal.md - Why. The lifecycle plugin (`plugins/lifecycle`) keeps each task's state in the task folder (`taskDir()` in `src/state.ts`), reads it on every hook, and builds each run's system prompt fresh in `before_agent_start`. The desktop app already passes extension flags to a new thread's pi session: the new-thread surface sends `extensionFlags` in `StartThreadInput`, main checks them against the flags enabled extensions registered (`resolveExtensionFlags`), passes the applied ones to `createSession`, remembers them per session, and remembers the user's choices as the project's defaults. The lifecycle already reads one app-set flag this way, `pi-gui-parent-session`.

## Goals / Non-Goals

**Goals:**

- A Plan kind that runs the full lifecycle against a plan file, with the same "Verified by" discipline.
- A way to pick the kind at thread start that adds no IPC surface.
- No soft-lock for tasks that exist today and are not past design.

**Non-Goals:**

- Switching a task's kind after design approval (build onwards).
- Moving or renaming the task folder (change `untrack-junk-files`).
- A `/no-spec` slash command.
- Telling the user or agents whether a Plan "should" have been a Spec.

## Decisions

### 1. The kind travels as an extension flag, `pi-gui-task-kind`

The lifecycle registers a string flag `pi-gui-task-kind`. The composer choice adds `"pi-gui-task-kind": "plan"` to the `extensionFlags` it already sends with `startThread`. Main validates it like any other flag (registered name, string type) and pi applies it to the session.

Alternatives:

- A new `taskKind` field in `StartThreadInput` that main turns into the flag. Adds a contract field and IPC validation for no gain: the flag path already validates names and types.
- Main writes the kind into the task folder before the session starts. Main would have to know the plugin's folder layout, which is about to move (decision 10), and a second writer of task state appears.

The plugin reads the flag only when a lead creates the task state (the `input` hook, where `writeState({ stage: "discuss" })` happens today). After that the task state is the only source. So a reopened session, which gets its saved flags again, cannot change an existing task, and neither can a thread that the user starts later in the same worktree.

### 2. App-owned flags (`pi-gui-*`) are hidden and never remembered

Without this the remembered defaults would make the next new thread start as Plan (the user wants Spec every time), and the generic Flags menu would show a text box for `--pi-gui-task-kind` next to the chip, and already shows one for `--pi-gui-parent-session`. One rule covers both: `resolveExtensionFlags` leaves names starting with `pi-gui-` out of `chosen`, and the Flags menu and the session flags badge skip them. They are still applied and still saved per session, so a reopened session keeps them.

### 3. When the choice is shown

Shown when all hold: environment Worktree; the selected project has `openspec/config.yaml`; an enabled extension in the project's runtime registers `pi-gui-task-kind`. The last condition hides the choice when the lifecycle built-in is switched off and needs no extra state. The second needs a new `WorkspaceRecord.usesOpenSpec`, computed in main where `isGitRepository` is computed (one `existsSync` per workspace per refresh). The rule lives in one pure renderer helper so it can be unit-tested. Local threads never show it: a Local thread in the primary checkout is not a task.

The control is two buttons, "Spec" and "Plan", with `aria-pressed`, in the composer footer after the model selector, styled like the Local / Worktree pair. Its state is in `useNewThreadController` and resets to Spec in `resetSurface`, `selectWorkspace` and after a successful start. The flag is sent only when the choice is shown and Plan is pressed.

### 4. Kind in the task state

`TaskState.kind?: "plan"`. Only `"plan"` is written; anything else reads as Spec, so every existing state file is a Spec task with no migration. A Plan task also carries `approvedPlan?: string` (the plan fingerprint), kept apart from `approvedSpec` so neither gate can be satisfied by the other's approval. Going back to discuss or design drops both.

### 5. `switch_task_kind`

One lead tool for both directions, with a required `kind` (`"spec"` or `"plan"`) and a required `reason`. A separate tool, not a `set_stage` parameter, because it changes no stage and has its own card. Rules, in order: lifecycle active; caller is the lead; `kind` is `spec` or `plan`; the task does not already have that kind; stage is discuss or design; `ctx.hasUI` (without a UI pi's `confirm` returns false, which would look like a refusal by the user). Then `ctx.ui.confirm(title, message, { signal })` with the title "Switch this task to a Plan?" or "Switch this task to a Spec?". The message is markdown: the lead's reason and what the new kind means.

- **To Plan:** the message says nothing goes to `openspec/specs` and, when the state has a change, that `openspec/changes/<change>/` will be folded into the plan and deleted. On confirm the state is written as `{ ...state, kind: "plan" }` without `change`, `approvedSpec` and `approvedPlan`. The reply gives the plan file's path and says the existing designer writes the plan and deletes the draft.
- **To Spec:** the message says the work will get an OpenSpec change whose specs are merged into `openspec/specs`, and that the plan file stays as input only. On confirm the state is written without `kind`, `approvedSpec` and `approvedPlan` (it has no `change`, since a Plan task cannot hold one). The reply says to call `set_stage` at the current stage with a `change` name, then send the switch to the existing designer, which writes the change from the plan.

In both directions: the state is read again after the card (it can stay open for a while) and written only if still before build and still of the old kind; stage, task name, backlog task and `workers.json` are kept; the reply names the existing designer's session id when one is recorded and says not to start a second designer. The tool runs in the same queue as `set_stage`, so a parallel batch cannot interleave them. On decline nothing is written and the reply says the kind stays as it was and not to ask again unless the user asks.

**Left-over plan file after a switch to Spec: kept and ignored.** The plugin does not delete it. Spec gates, the approval card and the Task state section never read it, and the designer's edit guard refuses it in a Spec task, so it cannot change. Kept because it is the designer's best input for writing the change, and it is local and never committed (the task folder is out of git). If the task later switches back to Plan, the designer updates it and the user approves it again (the switch drops any approval). Deleting it was the alternative; it would throw away the designer's input for no gain.

### 6. Plan file format

`plan.md` in the task folder (`planPath(root) = join(taskDir(root), "plan.md")`, never a literal path). Free-form markdown. The plugin parses only the section under a line `## Checks` up to the next `## ` heading:

- a line matching the existing `VERIFIED_BY` pattern from `src/spec.ts` is a check, with its line number;
- any other line that starts a list item (`-`, `*` or `+` after optional spaces) is a failure, so "verified manually" cannot slip in as a bullet;
- other text (explanations) is ignored.

Checks outside that section are not read, so there is one place to look.

### 7. Plan gates

- **design -> build, script part** (`planToBuild`): plan file exists; at least one check; no non-check list items in Checks; `git status --porcelain --untracked-files=all -- openspec` is empty. No `openspec validate`. The `openspec/` condition catches a Spec draft left behind after a switch; it was never committed (designers do not commit), so it would otherwise end up in the pull request. Spike: an untracked `openspec/changes/draft/proposal.md` shows as `?? openspec/changes/` without `--untracked-files=all`, so the flag is needed to name the file.
- **design -> build, independent check**: a new gate kind `plan` with its own checklist: each check could fail if the goal were not reached; each runs without a human; the plan states goal, steps and out of scope; every part of the goal is covered by a check; no assumption left untested. It deliberately has no item asking whether the work changes product behaviour: the user chose Plan, and the gate must not push back.
- **Approval card**: `confirm("Approve plan: <task>", planSummary, { signal, tabs: [{ label: "Plan", markdown }] })`. The summary is the Goal section (cut like the proposal today) and every check as code, then the plan path relative to the worktree. The fingerprint is taken before the gate model runs and compared after the card, as for specs.
- **build -> pr** (`planBuildToPr`): `pushedState`; plan exists with checks; fingerprint equals `approvedPlan`; every check run with `bash -lc` and a 30 minute timeout, each distinct command once. Failures name the command and its line in the plan.
- **Scope check**: a gate kind `plan-scope` whose checklist reads like `scope` with "plan" for "proposal", given the plan file and `git diff --stat`.
- Review, monitor and done gates do not depend on the kind and are unchanged.

The fingerprint is sha256 of the plan text with all whitespace runs collapsed, the same normalisation as `specFingerprint`. Ticking a step's checkbox changes it, so the implementer is told never to edit the plan.

### 8. Kind in the prompts

The Task state section gains `- Kind: Spec` or `- Kind: Plan`. A Plan task shows `- Plan file: <absolute path>` instead of the OpenSpec change line. The lifecycle's first message adds `kind <Kind>`. Role prompts describe both kinds in place ("In a Spec task ... In a Plan task ..."), so a thread does not need a different prompt file per kind and an older thread picks up the right rules from Task state. Prompts refer to "the plan file named under Task state", never to a path.

### 9. No soft-lock for existing tasks

Checked every place that could block a design-stage task switching either way: a Spec task such as TASK-232 ("Green desktop core suite": stage design, change set, draft on disk, designer running) going to Plan, and a Plan task (plan written, designer running) going to Spec.

| Blocker                                            | Resolution                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `changeLockError`                                  | Applies only from build; the switch is only allowed before build. The switch also clears `change`.                                                                                                                                                                                                                            |
| `change` already set in state                      | Cleared by the switch to Plan. `set_stage` with `change` in a Plan task is refused with a clear message instead of reviving it. After a switch to Spec there is no change; `set_stage` at the current stage records one, as for any Spec task in design.                                                                      |
| Gates require `openspec/changes/<change>`          | `scriptGate`, `check_gate` and the `set_stage` build/pr steps branch on the kind first; the Plan path never reads the change folder.                                                                                                                                                                                          |
| `needChange()` ("No OpenSpec change is set")       | Only on the Spec path.                                                                                                                                                                                                                                                                                                        |
| One designer per task                              | `workers.json` is kept, the switch reply names the existing designer, and the lead prompt says to reuse it.                                                                                                                                                                                                                   |
| Designer edit guard                                | Allows the plan file when the kind is Plan, and `openspec/` always; the kind is read at each tool call, so it follows a switch either way.                                                                                                                                                                                    |
| Plan approval or plan file after a switch to Spec  | The switch drops `approvedPlan`. The Spec gates, card and Task state never read the plan file.                                                                                                                                                                                                                                |
| Prompts saying an OpenSpec change is mandatory     | `always.md` rule 1, `designer.md`, `implementer.md`, `reviewer.md`, `babysitter.md`, `backlog.md` and `lead.md` are reworded; tests pin the new wording.                                                                                                                                                                      |
| The draft change on disk                           | The designer deletes it; the plan design gate fails while anything under `openspec/` is uncommitted, naming the files.                                                                                                                                                                                                        |
| Sessions started before the update                 | The lifecycle caches only where it runs (`place`) and the role assignment. Kind, change and approvals are read from the task state on every hook, and the system prompt is rebuilt every run. Pi-gui loads the plugin when a session starts, so after the app update and restart every thread, old or new, runs the new code. |
| The designer's original brief names the other kind | The lead's switch message to the same designer overrides it; the designer prompt tells it to follow the kind under Task state.                                                                                                                                                                                                |

Declining a switch writes nothing, so the task keeps working as the kind it was.

### 10. Overlap with `untrack-junk-files`

That change (another task, in design, not merged; worktree `remove-pi-task-rev-648ff3`) renames the task folder from `.pi/task/` to `.pi-gui/bundled-plugins/lifecycle/` and moves old folders. This change never spells the folder: code uses `taskDir()` and a new `planPath()`, the Task state section prints the absolute plan path, and prompts say "the plan file named under Task state". The existing `.pi/task/` mentions in prompts, guard messages and specs are left as they are. Both changes edit `always.md`, `reviewer.md`, `guard.ts`, `lifecycle.ts`, `state.ts` and the `edit-guard` spec. Whichever merges second merges `jk` into its branch and resolves the conflicts by keeping both edits; the `edit-guard` requirement "The designer edits only the spec" will then name the new folder in its first sentence and keep this change's plan-file sentence.

## Spikes

All run outside the worktree, in `/tmp/spike-task-kind/`.

1. **A string flag reaches an inline built-in extension.** Script using pi's SDK from the primary checkout (`createAgentSessionServices` with `extensionFactories: [factory]` and `extensionFlagValues: new Map([["pi-gui-task-kind", "plan"]])`, then `createAgentSessionFromServices` and `bindExtensions`). The factory registers `pi-gui-task-kind` as a string flag and reads it in `session_start`. Result: `getFlag` returned `"plan"`; with no flag values it returned `undefined`; no diagnostics. Pi's `applyExtensionFlagValues` matches flags by name across all loaded extensions, so the lifecycle built-in (loaded as an extension factory by `session-supervisor.ts`) gets it the same way. An unregistered name produces an "Unknown option" diagnostic, which main's `resolveExtensionFlags` already prevents by dropping unregistered names.
2. **Confirm options.** Read pi's runner (`dist/core/extensions/runner.js`): `confirm(title, message, opts)` passes `opts` through to the host unchanged; the no-UI context's `confirm` returns `false`. The existing test `set_stage asks to approve the design with the change as tabs` already proves `signal` and `tabs` reach the card in pi-gui, so the plan card reuses that path.
3. **Untracked files under `openspec/`.** In a scratch repo, `git status --porcelain -- openspec` printed `?? openspec/changes/` for a new draft; `--untracked-files=all` is needed to list the file itself.
4. **Plugin tests run in this worktree without installing dependencies.** `node --test test/gates.test.ts test/lifecycle-approval.test.ts` passed (26 tests), and `bin/check.mjs` ran a named guard test, so every plugin check command above can run here.

## Risks / Trade-offs

- [The lead never offers `switch_task_kind` for a task that fits] -> The user can ask for it at any time before approval; the prompt says to call it when the user asks.
- [A plan file kept after a switch to Spec confuses a later reader] -> Nothing shows it: the Task state section of a Spec task has no plan line, and it lives in the uncommitted task folder.
- [A Plan is used for work that does change behaviour, so no spec records it] -> Accepted: the user chooses. The plan is kept in the pull request description.
- [The plan's checks run with `bash -lc` from the worktree, as scenario checks do] -> Same trust model as today's scenario checks; the user approves the commands on the card.
- [`usesOpenSpec` is read from the primary checkout, while a new worktree is created from its HEAD] -> If `openspec/config.yaml` exists but is uncommitted, the chip shows while the new worktree has no lifecycle; the plugin then ignores the flag (it only acts in active places). Harmless.
- [Old app builds] -> A thread started from an app without this change gets no chip and no switch tool; its tasks stay Spec and keep working.

## Migration Plan

None. Existing state files read as Spec. Rollback is reverting the change; Plan tasks would then read as Spec with no change set and stop at the build gate until a change is named.

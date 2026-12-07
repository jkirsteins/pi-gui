## Context

See proposal.md - Why. The lifecycle plugin (`plugins/lifecycle`) keeps each task's state in the task folder (`taskDir()` in `src/state.ts`), reads it on every hook, and builds each run's system prompt fresh in `before_agent_start`. The desktop app already passes extension flags to a new thread's pi session: the new-thread surface sends `extensionFlags` in `StartThreadInput`, main checks them against the flags enabled extensions registered (`resolveExtensionFlags`), passes the applied ones to `createSession`, remembers them per session, and remembers the user's choices as the project's defaults. The lifecycle already reads one app-set flag this way, `pi-gui-parent-session`.

## Goals / Non-Goals

**Goals:**

- A Plan kind that behaves like an ordinary agent plan mode: explore read-only, write a plan, the user approves, build.
- Picking the kind at thread start without new IPC surface.
- No soft-lock for tasks that exist today and are not past design, in either direction.

**Non-Goals:**

- Any structure, parsing or validation of the plan; any check run from the plan; pinning the approved plan.
- Switching a task's kind after design approval (build onwards).
- Moving or renaming the task folder (change `untrack-junk-files`).
- A `/no-spec` slash command.

## Decisions

### 1. Plan mode, modelled on existing ones

pi's `examples/extensions/plan-mode` (read-only tools, a plan, "Execute the plan?" prompt, then full tools), Claude Code's plan mode (ExitPlanMode asks the user to approve the plan), Codex CLI's plan template and Cline's plan mode all share one shape: explore without changing anything, write a decision-complete plan, one approval question, then execute. The lifecycle already supplies the read-only part: before build the edit guard lets the designer edit only `openspec/` and, in a Plan task, the plan file. So a Plan task only needs a plan file, one approval card, and prompts that describe the mode. The plan's shape (Context, Approach, Key changes, Verification, Assumptions) is guidance in `designer.md`, never checked.

### 2. The kind travels as an extension flag, `pi-gui-task-kind`

The lifecycle registers a string flag `pi-gui-task-kind`. The composer choice adds `"pi-gui-task-kind": "plan"` to the `extensionFlags` it already sends with `startThread`. Main validates it like any other flag and pi applies it to the session. The plugin reads it only when a lead creates the task state (the `input` hook, where `writeState({ stage: "discuss" })` happens today); after that the task state is the only source, so a reopened session or a later thread in the same worktree cannot change the kind.

Alternatives: a `taskKind` field in `StartThreadInput` (more contract and validation for no gain), or main writing the task folder (main would have to know the plugin's folder layout, which is about to move).

### 3. App-owned flags (`pi-gui-*`) are hidden and never remembered

Otherwise the remembered defaults would start the next thread as Plan, and the Flags menu would show text boxes for `--pi-gui-task-kind` and `--pi-gui-parent-session`. `resolveExtensionFlags` leaves `pi-gui-*` names out of `chosen`; the Flags menu and the session badge skip them. They are still applied and saved per session.

### 4. When the choice is shown

Environment Worktree; the selected project has `openspec/config.yaml` (new `WorkspaceRecord.usesOpenSpec`, computed in main next to `isGitRepository`); and an enabled extension registers `pi-gui-task-kind` (hides it when the lifecycle built-in is off). One pure renderer helper holds the rule. The control is two buttons "Spec" and "Plan" with `aria-pressed`, after the model selector, styled like Local / Worktree. State lives in `useNewThreadController` and resets to Spec on a new surface, a project change and after a start. The flag is sent only when the choice is shown and Plan is pressed.

### 5. Kind in the task state

`TaskState.kind?: "plan"`. Only `"plan"` is written; anything else reads as Spec, so every existing state file is a Spec task with no migration. The plan file is `planPath(root) = join(taskDir(root), "plan.md")`, never a literal path.

### 6. Plan gates

- **design -> build** (`planToBuild`): fails only when the plan file is missing or holds only whitespace. Runs no command. Then `confirm("Execute this plan: <task>?", <plan file text>, { signal })`. A confirm card with a message and no tabs shows the message as markdown in a scrolling box (`question-card.tsx`, `.question-card__body` has `max-height: min(45vh, 480px); overflow-y: auto`), so the whole plan fits however long it is. No gate-model check. Nothing is stored on approval; editing the plan afterwards does nothing; going back to design and forward again asks again.
- **build -> pr**: `pushedState` only (clean tree, branch pushed, open pull request). No checks, no scope check.
- Review, monitor and done gates do not depend on the kind.
- `set_stage` with `change` in a Plan task is refused ("A Plan task has no OpenSpec change"). The Spec path is unchanged.

### 7. `switch_task_kind`

One lead tool, `kind` (`"spec"` or `"plan"`) and `reason` required. A separate tool because it changes no stage and has its own card. Rules in order: lifecycle active; caller is the lead; `kind` valid; task does not already have that kind; stage is discuss or design; `ctx.hasUI` (without a UI pi's `confirm` returns false, which would look like the user refusing). Card title "Switch this task to a Plan?" or "Switch this task to a Spec?"; message: the reason and what the new kind means.

- **To Plan:** state written as `{ ...state, kind: "plan" }` without `change` and `approvedSpec`. Reply: the plan file's path; the existing designer writes the plan.
- **To Spec:** state written without `kind` (no `change` exists in a Plan task). Reply: call `set_stage` at the current stage with a `change` name, then send the switch to the existing designer, which writes the change.

In both: the state is read again after the card and written only if still before build and still of the old kind; stage, task name, backlog task and `workers.json` are kept; the reply names the designer's session id when one is recorded and says not to start a second designer. Runs in the `set_stage` queue. On decline nothing is written.

**Left-overs:** an OpenSpec draft after a switch to Plan, or the plan file after a switch to Spec, is never read by a gate of the new kind and never blocks. The plan file is kept (local, never committed; useful input for the change) and the designer can no longer edit it in a Spec task. The designer prompt says to delete a draft change after a switch to Plan, because the implementer's pushed-state gate needs a clean tree anyway.

### 8. Prompts

Task state gains `- Kind: Spec|Plan`; a Plan task shows `- Plan file: <absolute path>` instead of the OpenSpec change line; the first lifecycle message adds `kind <Kind>`. Role prompts describe both kinds in place, so older threads pick up the right rules from Task state on their next run. The designer's Plan part, in our plain style:

1. Explore read-only: read, search, run commands that change nothing (tests or builds that only write caches are fine). Write only the plan file. If an action is doing the work rather than planning the work, do not do it.
2. Explore first, ask second. Never ask what the repository can answer. Ask the lead only about preferences or tradeoffs, as 2 to 4 options with a recommended default; if unanswered, take the default and list it under Assumptions.
3. The plan is decision complete: the implementer makes no further decisions.
4. Suggested shape: Context (why, intended outcome), Approach (only the recommended one), Key changes (grouped by behaviour, critical files and existing functions to reuse, not every file), Verification (how to test end to end), Assumptions. Concise and scannable.
5. Do not ask whether to proceed or whether the plan is OK; the approval card asks that. A revised plan replaces the old one in full.

The lead's Task kind section describes this in one paragraph.

### 9. No soft-lock for existing tasks

| Blocker                                          | Resolution                                                                                                                                          |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `changeLockError`                                | Applies only from build; switching only before build.                                                                                               |
| `change` set in state                            | Cleared by the switch to Plan; refused in a Plan task. After a switch to Spec, `set_stage` records one as for any Spec task.                        |
| Gates require `openspec/changes/<change>`        | `scriptGate`, `check_gate` and `set_stage` branch on the kind first; the Plan path never reads it.                                                  |
| Left-over draft or plan file                     | No gate of the other kind reads it.                                                                                                                 |
| One designer per task                            | `workers.json` kept; the reply names the designer; the lead prompt says reuse it.                                                                   |
| Designer edit guard                              | Reads the kind at each tool call, so it follows a switch either way.                                                                                |
| Prompts saying OpenSpec is mandatory             | Reworded; tests pin the wording.                                                                                                                    |
| Sessions started before the update or the switch | Kind and change are read from task state on every hook and the prompt is rebuilt every run; after the app restart every thread runs the new plugin. |
| The designer's brief names the other kind        | The lead's switch message to the same designer overrides it; the designer prompt says to follow the kind under Task state.                          |

### 10. Overlap with `untrack-junk-files`

That change (another task, in design, not merged; worktree `remove-pi-task-rev-648ff3`) renames the task folder from `.pi/task/` to `.pi-gui/bundled-plugins/lifecycle/`. This change never spells the folder: code uses `taskDir()` and `planPath()`, Task state prints the absolute plan path, prompts say "the plan file named under Task state". Both changes edit `always.md`, `reviewer.md`, `guard.ts`, `lifecycle.ts`, `state.ts` and the `edit-guard` spec. Whichever merges second merges `jk` and keeps both edits.

## Spikes

Run outside the worktree, in `/tmp/spike-task-kind/`.

1. **A string flag reaches an inline built-in extension.** pi SDK from the primary checkout: `createAgentSessionServices` with `extensionFactories: [factory]` and `extensionFlagValues: new Map([["pi-gui-task-kind", "plan"]])`. The factory's `getFlag` in `session_start` returned `"plan"`; with no flag values `undefined`; no diagnostics.
2. **Confirm options and no-UI confirm.** pi's runner passes `confirm(title, message, opts)` options through; without a UI `confirm` returns false.
3. **The card holds a long plan.** `question-card.tsx` renders a confirm's message as markdown in `.question-card__body`, which scrolls (`overflow-y: auto`, `max-height: min(45vh, 480px)`), when the card has no tabs.
4. **Plugin tests run in this worktree** without installing dependencies (26 tests passed, `bin/check.mjs` ran a named test).

## Risks / Trade-offs

- [A plan is edited after approval] -> Accepted, as in other plan modes; the pull request description and review show what was built.
- [A Plan task has no acceptance checks in its gates] -> The implementer runs the repository's checks, CI runs on the pull request, and review covers the diff against the plan.
- [A Plan is used for work that changes behaviour] -> The user chooses; the plan is kept in the pull request description.
- [`usesOpenSpec` reads the primary checkout] -> An uncommitted `openspec/config.yaml` shows the chip while the new worktree has no lifecycle; the plugin ignores the flag outside active places. Harmless.

## Migration Plan

None. Existing state files read as Spec. Rolling back makes Plan tasks read as Spec with no change set; they stop at the build gate until a change is named.

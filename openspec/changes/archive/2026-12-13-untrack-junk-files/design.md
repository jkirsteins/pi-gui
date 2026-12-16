## Context

This change is written against `origin/jk` at eb1d5db9. Build starts by merging `origin/jk` into this branch. The specs state behaviour. Concrete paths appear only in the checks and in this design.

Today the task folder is `<worktree>/.pi/task/`. The new folder is `<worktree>/.pi-gui/bundled-plugins/lifecycle/`, chosen by the user. Almost every path already goes through `taskDir(root)` in `plugins/lifecycle/src/state.ts`. These places name the old folder on their own: `state.ts` (`taskDir()`, `IGNORE_LINE`), `guard.ts`, `extensions/lifecycle.ts` (protected-file checks and the refusal message), `gates.ts` (the "No review log" message), the prompts `always.md`, `lead.md` and `reviewer.md`, and `apps/desktop/electron/pull-requests/units.ts`.

## Decisions

### Task folder

- **One helper.** `state.ts` exports two constants. `TASK_FOLDER = ".pi-gui/bundled-plugins/lifecycle/"` is the exclude line and the form used in messages. `TASK_DIR = join(".pi-gui", "bundled-plugins", "lifecycle")` is the same folder with this platform's separators. `taskDir(root)` returns `join(root, TASK_DIR)`, and every place listed above uses these exports. Only the prompts, the tests and the move code name the path as text.
- **The move lives in `taskDir()`.** When the new folder does not exist and `<root>/.pi/task/state.json` does, `taskDir()` creates `.pi-gui/bundled-plugins/`, renames `.pi/task` to the new folder, and calls `keepOutOfGit(root)`. A `.pi/task/` folder without `state.json` is left alone. The desktop's `isTaskFolder()` also calls `taskDir()`, after its `.git`-is-a-file check, so old task worktrees keep being tracked.
- **The exclude line names only the plugin's folder**, not all of `.pi-gui/`. The old `.pi/task/` line in existing clones stays, because it is harmless.
- **Only `task-state` is modified.** It owns the location. Its 4 scenarios are copied: 3 unchanged, and 1 reworded with a new check.

### Git force guard

- **Where it lives: a new pi-gui built-in extension, `pi-gui-git-safety`.** `apps/desktop/electron/runtime/runtime-builtins.ts` builds the built-ins that every session of every thread loads: orchestration, scheduled tasks, workflows, lifecycle and the Claude bridge. pi runs each built-in's factory in every session. The lifecycle's own `tool_call` hook is the wrong home, because it returns early outside active task worktrees. No other app code intercepts tool calls. Like every built-in, the guard is on by default and listed in Settings, where the user can switch it off. That switch stays as it is.
- **The guard is a `tool_call` hook on the `bash` tool.** pi waits for the hook before it runs the tool. A spike showed that codemode's `tools.*` calls go through the same `tool_call` hooks, so a codemode script cannot get around the guard. The user's own terminal and composer shell commands are not agent tool calls, so they are not affected.
- **Ask each time, refuse when nobody can answer** (the user chose this).
  - When a command forces git and `ctx.hasUI` is true, the hook awaits `ctx.ui.select(title, ["Allow once", "Refuse"], { signal: ctx.signal })`. The title's first line is the card heading, "Allow a forced git command?". The lines after it render as markdown and show the exact command in a code block and the folder (`ctx.cwd`). This is how the question card splits a title (`splitQuestionTitle`).
  - On "Allow once", the hook returns nothing and the command runs. Nothing is remembered, so the next forced command asks again.
  - Any other answer returns `{ block: true, reason: USER_REFUSED }`. That covers "Refuse", and also a card closed because the run was stopped (`select` then resolves undefined). The reason tells the agent the user refused, and not to retry or find another way.
  - When `ctx.hasUI` is false, the hook returns `{ block: true, reason: NO_USER }` without asking, and the reason tells the agent to ask the user to run the command in their own terminal.
  - No env var, flag or marker lets an agent approve its own command. The card answer is the only approval.
- **Which threads can ask.** Every pi-gui thread binds a UI context in `SessionSupervisor` (`session.bindExtensions({ uiContext })`), and pi's `hasUI` is true whenever a UI context is bound. Normal threads, child threads and scheduled-task threads all start through `driver.createSession`. A workflow lead's cards show in its workflow thread. The spikes below confirm each kind. `hasUI` is false only for contexts with no bound UI, for example the plugin running in pi's print mode, or a test context.
- **One shell parser.** `shellWords()` and the `cd`/`-C` tracking move from `plugins/lifecycle/src/push-guard.ts` into a new `plugins/lifecycle/src/git-commands.ts`. It exports `shellWords()` and `gitCalls(command, cwd)`, which lists every git call with its folder and the words after git's global options. `pushTargets()` is then built on `gitCalls()`, and the guard uses it too. The desktop already imports plugin modules this way (`state`, `factories`, `approval-title`). The parser stays in the plugin because the plugin also ships as a standalone pi package and cannot import app code.
- **What counts as forcing.** It applies to a git call whose subcommand is `add` or `push`. Before a `--` word, any of these counts: `--force`, `--force-with-lease` (with or without `=...`), `--force-if-includes`, or a short-option group such as `-f` or `-uf` that contains `f`. For `push`, a word that starts with `+` also counts. A git call is found anywhere in a chained command, in a subshell, through a full path to git, and after git's `-C` and `-c` options.
- **Known gaps, accepted.** Like the push guard, the parser finds `git` anywhere in a command, so `echo git push --force` asks the user. That is harmless. Git aliases and a command hidden inside `bash -c "..."` are not found. Nobody asked for those cases.
- **No prompt rule.** A plain `git add` of an ignored path already fails with "paths are ignored ... Use -f" (spike). With the task folder ignored and nothing tracked in it, `-f` is the only way to commit task files, and the guard asks the user first. A prompt rule would add a second mechanism and nothing more.

## Specs reworded to neutral terms

The user chose to fix every main spec whose prose names a lifecycle path or task file, so that a future move needs no spec change. Each requirement below is copied whole from `origin/jk`. Only the path wording changes, to "the task state", "the worker record", "the check ledger", "the review log", "the approved copy", "the plan file" or "the lifecycle's task folder". Every scenario, every test name and every `Verified by` line stays exactly as it is. Their tests keep passing, because the fixtures switch to the new folder (tasks.md 1.5).

| Spec / requirement                                                    | Scenarios |
| --------------------------------------------------------------------- | --------- |
| backlog-task-close / The backlog update never blocks the stage change | 3         |
| backlog-task-link / The lead records the backlog task                 | 5         |
| build-gate / Check runs are recorded on clean code                    | 1         |
| design-gate / Each approval keeps a copy of the approved specs        | 4         |
| edit-guard / No code edits before approval                            | 3         |
| edit-guard / The task state file is protected                         | 3         |
| edit-guard / The lead edits nothing                                   | 2         |
| edit-guard / The designer edits only the spec                         | 5         |
| epic-workflow / Each started subtask runs as a normal task lead       | 2         |
| plan-gates / A Plan task needs a written plan before build            | 2         |
| review-gate / Review is clear when no blocking finding is open        | 1         |
| role-instructions / The reviewer reviews one commit and only reports  | 1         |
| task-kind / The kind is shown to agents and to the user               | 1         |
| task-pull-requests / Only lifecycle tasks are tracked                 | 1         |
| task-workers / The worker record survives restarts and compaction     | 2         |

`plan-gates` and `task-kind` name the file `plan.md` in the task folder, so the same rule covers them. After this change, no requirement prose in the change names `.pi/task` or the new folder; the paths appear only in `Verified by` lines. No requirement on `origin/jk` that this change leaves untouched names a lifecycle path or task file. The only `.json` names left in main specs are `ui-state.json` and its backups in `ui-state-persistence`, which are app files.

`runtime-processes` says the built-in list "holds" four named built-ins. That is still true with the guard added, so that spec is not modified. Only its test's exact list changes.

## Size

The change has 47 scenarios. Only 8 of them carry a new check. The other 39 are copied whole inside MODIFIED blocks: 36 that only change path wording to neutral terms, and 3 in `task-state`. OpenSpec replaces a requirement as a whole, so a wording fix must carry all of its scenarios. Keep it as one change: the folder move and the wording fix describe the same move, and the user asked for both in this change.

## Spikes

All spikes ran in `/tmp/ujf`, in scratch checkouts of `origin/jk`. The ones for the guard ran at eb1d5db9.

1. **Exclude line.** With only `.pi-gui/bundled-plugins/lifecycle/` in `.git/info/exclude`, `git status` and `git add -A` show nothing, in both the primary checkout and a linked worktree. A sibling `.pi-gui/other/f` still shows.
2. **Move.** One rename moves every task file and `approved/`, and keeps `.pi/extensions`. A `.pi/task/notes.md` with no `state.json` stays. Without `keepOutOfGit()`, the moved files showed as `?? .pi-gui/...`.
3. **Whole rename.** With the planned code and every fixture switched, all lifecycle plugin tests and all 16 `pull-request-owner.spec.ts` tests pass.
4. **Task-state checks.** The two new `state.test.ts` tests and the `git ls-files` check exit 1 on `origin/jk`, and exit 0 with the planned change.
5. **Codemode goes through the hooks.** In this task's thread, an `edit` of the protected state file was refused with the edit guard's reason. The same edit through codemode's `tools.edit` was refused with the same reason.
6. **Ignored paths.** In a repository whose exclude covers the new folder, `git add .pi-gui/bundled-plugins/lifecycle/state.json` exits 1 with "The following paths are ignored ... Use -f", and `git add -A .pi-gui/bundled-plugins` stages nothing.
7. **Shared parser.** After `gitCalls()` moved into `git-commands.ts` and `pushTargets()` was rebuilt on it, `push-guard.test.ts` and `lifecycle-push-guard.test.ts` pass (6 tests). The whole lifecycle suite passes: 395 tests.
8. **Guard, unit.** With the built-in in `runtime-builtins.ts`, all three tests in `git-force-guard.spec.ts` pass: no user to ask, ordinary commands, and forced forms. A fake `ctx.ui.select` records each question. Without the built-in, all three fail. `eslint` is clean once the test awaits the factory. `tsc --noEmit` for `apps/desktop` reports nothing for the new or changed files, and both `scripts/check-host-boundary.mjs` and `scripts/check-renderer-boundary.mjs` pass. `runtime-entry.spec.ts` "the runtime builds pi-gui's built-ins from its configuration" fails until its list gains `pi-gui-git-safety`.
9. **Guard, real app.** After `electron-vite build`, both core e2e tests passed. In each, a scripted model in a plain git project calls `bash`, and the test clicks the card's button, the way existing e2e tests answer cards.
   - "an agent's forced git command asks the user and runs only after Allow once" (3.6 s): the card showed the heading, the command and the workspace path, and nothing was staged while it was open. After "Allow once", `a.md` was staged and the reply showed `staged-a`. A second forced command showed a new card, and `b.md` stayed unstaged.
   - "a refused forced git command does not run" (3.5 s): after "Refuse", the reply showed "The user refused this forced git command", no reply contained `staged`, and nothing was staged.
   - After a rebuild without the built-in, both failed.
10. **Thread kinds with UI.** These ran in the same build as throwaway spike tests, not as contract tests.

- Normal thread: the card shows. This is test 9.
- Child thread: `create_child_thread` with the prompt `tool bash {"command":"git add -f child.md"}` put a pending dialog "Allow a forced git command?" on the child session.
- Scheduled-task thread: a new-thread scheduled task whose instruction calls `bash` with `git add -f sched.md`, fired with the `fireDueScheduledTasks` test hook, put the same pending dialog on its new session. The hook waits for the run, so the spike fires it without awaiting.
- Workflow lead: the existing test "a lead's cards are answered in the workflow thread" passed on this build. It shows that a lead's select and confirm cards from an extension appear in the workflow thread, so a lead's guard card is answered there.
- No thread kind lacks a UI, so a refusal with no one to ask happens only outside pi-gui's threads (scenario 3 covers it with `hasUI: false`).

11. **No regressions in runtime-process.spec.** With the guard, 41 tests passed and 2 failed. "queued messages go back to the composer after a crash and are not sent" also fails on plain `jk` in this scratch setup. "a family runtime crash leaves shared MCP servers and other families' calls working" failed 3 of 4 times on plain `jk` and 2 of 3 times with the guard, so it is flaky either way.
12. **Who uses force today.** `git grep` on `jk` finds no `git add -f`, `push --force`, `--force-with-lease` or `+refspec` outside the archive and backlog. The user's global `~/.agents/skills/ship-it/SKILL.md` uses `git push --force-with-lease`, which agents in pi-gui can now run only after the user allows it on a card.

## Risks

- This task runs under the installed app, which still reads `.pi/task/`. After the merge, the local `.pi/task/review-log.md` holds `jk`'s copy: another task's log with no open BLOCKING line. The implementer moves it to `/tmp` after untracking it.
- Once the guard ships, each force-with-lease step of the `ship-it` skill asks the user inside pi-gui. That skill is meant to run unattended.

## Review fix round 1

The fix plan for the review of PR #122 at 080d4c7c is in `tasks.md`, section "Review fix round 1". All 11 BLOCKING findings were accepted. One changes the contract: the repo-checks check now fails when `git ls-files` fails. The migration fix changes how the move fails, not what it does. When the exclude file or the new folder cannot be written, or another process moved the folder first, `taskDir()` keeps using the old folder, or the already-moved one, instead of throwing or exposing files. It moves only a `.pi/task/` folder whose `state.json` has a lifecycle stage.

## Review fix round 2

The fix plan for the second review of PR #122, at 74edd804, is in `tasks.md`, section "Review fix round 2". All 3 BLOCKING findings were accepted, and none changes the contract.

- While a task still uses the old folder, the edit guard protects the same three files there.
- In `git push`, a short-option group that ends in `o` takes the next word as its value.
- A push whose repository is named by `--git-dir` or `--work-tree` is skipped by the push guard, in line with its fail-open rule, instead of being judged by the current checkout.

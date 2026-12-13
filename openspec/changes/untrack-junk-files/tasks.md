## 0. Bring the branch up to date

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Resolve conflicts in favour of `origin/jk` and commit the merge. Commit this change folder with the first scenario.

## 1. Tests first (each fails before sections 2 and 3)

- [ ] 1.1 In `plugins/lifecycle/test/state.test.ts`, replace "task state is kept out of git, and the ignore rule is added once" with "task state is written to .pi-gui/bundled-plugins/lifecycle/state.json and kept out of git without a .gitignore". Call `writeState` twice on `repo()`. Then assert all of these:
  - the literal `join(dir, ".pi-gui", "bundled-plugins", "lifecycle", "state.json")` holds the last stage;
  - `join(dir, ".pi")` does not exist;
  - `.git/info/exclude` has exactly one line `.pi-gui/bundled-plugins/lifecycle/`;
  - `git status --porcelain --untracked-files=all` is empty;
  - `join(dir, ".gitignore")` does not exist.
- [ ] 1.2 In the same file, add "task files in the old .pi/task folder are moved to .pi-gui/bundled-plugins/lifecycle and kept out of git".
  - In one `repo()`, overwrite `.git/info/exclude` with `.pi/task/\n`. Write `.pi/task/state.json` as `{"stage":"review","taskName":"t"}`, plus `workers.json`, `review-log.md` and `approved/c/a.md`.
  - Assert that `readState(dir)` deep-equals `{ stage: "review", taskName: "t" }`, that the four files exist under `.pi-gui/bundled-plugins/lifecycle/`, that `.pi/task` does not exist, and that `git status --porcelain --untracked-files=all` is empty.
  - In a second `repo()` with only `.pi/task/notes.md`, assert that `readState` is undefined, that `notes.md` is still there, and that `.pi-gui` does not exist.
- [ ] 1.3 New file `apps/desktop/tests/unit/git-force-guard.spec.ts`.
  - Load `buildRuntimeBuiltins` with jiti, exactly as `runtime-entry.spec.ts` does.
  - Add a helper `async function agentShell(options: { hasUI: boolean; answer?: string })`:
    - It finds the built-in named `pi-gui-git-safety` in `buildRuntimeBuiltins({ claudeBridgeBundled: false, lifecycleRoot: "/tmp/lifecycle" }, { callMain: () => Promise.reject(new Error("unused")), notifyMain: () => undefined })`, and runs `await builtin!.factory!({ on: (_, h) => handlers.push(h) } as never)`.
    - Its ctx is `{ cwd: <mkdtemp folder>, hasUI: options.hasUI, signal: undefined, ui: { select: async (title) => { asked.push(title); return options.answer; } } }`.
    - It returns `{ run, asked }`, where `run(command)` awaits `handlers[0]!({ type: "tool_call", toolName: "bash", toolCallId: "t", input: { command } }, ctx)`.
  - Test "a forced git command is refused when there is no user to ask": with `hasUI: false`, `run("git push --force origin main")` returns `block: true`, its reason matches `/cannot ask the user/` and `/run the command in their own terminal/`, and `asked` stays empty.
  - Test "ordinary git add, commit and push commands neither ask nor are refused": with `hasUI: true, answer: "Refuse"`, each of `git add -A`, `git add src/file-f.ts`, `git commit -m "drop the -f flag"`, `git push -u origin HEAD`, `git push origin main`, `git log --format=%f` and `git fetch --force` returns undefined, and `asked` stays empty.
  - Test "forced git commands in chains, subshells or with -C ask the user": with `hasUI: true, answer: "Refuse"`, each of `git add -f notes.md`, `git push --force origin main`, `cd repo && git -C sub add --force notes.md`, `git status; /usr/bin/git push origin +main`, `git -c core.x=y push --force-with-lease`, `(git push -uf origin topic)` and `git fetch && git push --force-if-includes origin topic` returns `block: true`. `asked` then has one title per command, and title `i` contains command `i`.
- [ ] 1.4 Append two tests to `apps/desktop/tests/core/runtime-process.spec.ts`, each with `test.setTimeout(150_000)`, `setUp({ git: true })`, `createNamedThread(rig.window, "Plain thread")` and `tearDown(rig)` in `finally`. Add a helper `staged(cwd)`, which returns the output of `git diff --cached --name-only` in `cwd`. Answer cards with `rig.window.getByRole("button", { name: ... }).click()`.
  - "an agent's forced git command asks the user and runs only after Allow once":
    - Write `a.md` and `b.md` in the workspace. Send `` `tool bash ${JSON.stringify({ command: "git add -f a.md && echo staged-a" })}` ``.
    - Expect `[data-question-card]` to contain "Allow a forced git command?", the command and `rig.workspacePath`, and expect `staged()` to be "".
    - Click "Allow once". Expect `reply(rig.window, "staged-a")` to be visible and `staged()` to be "a.md\n".
    - Send `tool bash` with `git add --force b.md`. Expect the card to contain "git add --force b.md", and `staged()` to still be "a.md\n".
  - "a refused forced git command does not run":
    - Write `notes.md`. Send `tool bash` with `git add -f notes.md && echo staged`, then click "Refuse".
    - Expect `reply(rig.window, "The user refused this forced git command")` to be visible, `reply(rig.window, "staged")` to have count 0, and `staged()` to be "".
- [ ] 1.5 Switch the fixtures in every test file that names the old folder to the new literal folder: `".pi-gui", "bundled-plugins", "lifecycle"` in `join` calls, and `.pi-gui/bundled-plugins/lifecycle` in strings and regexes. Do not rename these tests. The files are:
  - `apps/desktop/tests/core/{archive-finished-task,epic-workflow,merge-card,quiet-notifications,sidebar-quick-answers,task-done-stand-down,task-summary}.spec.ts`
  - `apps/desktop/tests/helpers/stop-work-rig.ts`
  - `apps/desktop/tests/unit/{pull-request-owner,workflow-archive,workflow-runner}.spec.ts`
  - `plugins/lifecycle/test/{archive-offer,backlog-offer,backlog-task,design-changes,gates,guard,lifecycle-amend,lifecycle-merge-card,lifecycle-monitor,lifecycle-rework,lifecycle-role-recovery,lifecycle-workers,prompts}.test.ts`
  
  In `apps/desktop/tests/unit/runtime-entry.spec.ts`, add `"pi-gui-git-safety"` after `"pi-gui-lifecycle"` in both expected lists.

## 2. Move the task folder

- [ ] 2.1 `plugins/lifecycle/src/state.ts`:
  - Add `renameSync` to the `node:fs` import.
  - Replace `IGNORE_LINE` with the exports `TASK_FOLDER = ".pi-gui/bundled-plugins/lifecycle/"` and `TASK_DIR = join(".pi-gui", "bundled-plugins", "lifecycle")`, and use `TASK_FOLDER` in `keepOutOfGit()`.
  - Replace `taskDir()` with:
    ```ts
    export function taskDir(root: string): string {
      const dir = join(root, TASK_DIR);
      const old = join(root, ".pi", "task");
      if (!existsSync(dir) && existsSync(join(old, "state.json"))) {
        mkdirSync(dirname(dir), { recursive: true });
        renameSync(old, dir);
        keepOutOfGit(root);
      }
      return dir;
    }
    ```
  - Update the `writeState` doc comment to name the new folder.
- [ ] 2.2 `plugins/lifecycle/src/guard.ts`: import `TASK_DIR` and `join`. Set `ALWAYS_EDITABLE = ["openspec", "backlog", TASK_DIR]` and `PROTECTED_FILES = ["state.json", "workers.json", "checks.json"].map((file) => join(TASK_DIR, file))`.
- [ ] 2.3 `plugins/lifecycle/extensions/lifecycle.ts`: import `TASK_DIR` and `TASK_FOLDER`.
  - Compare `rel` with `join(TASK_DIR, "state.json")`, `join(TASK_DIR, "checks.json")` and `join(TASK_DIR, "workers.json")`.
  - The last refusal becomes `` `Stage is ${stage}: only openspec/, backlog/ and ${TASK_FOLDER} can be edited before the design is approved. Finish the design, then call set_stage with stage "build".` ``
- [ ] 2.4 `plugins/lifecycle/src/gates.ts`: import `TASK_FOLDER`. The message becomes `` `No review log at ${TASK_FOLDER}review-log.md, so no review has been recorded.` ``
- [ ] 2.5 Prompts: in `always.md` rule 4, in `lead.md` and in `reviewer.md`, replace `.pi/task/` with `.pi-gui/bundled-plugins/lifecycle/`. Add no other prompt text.
- [ ] 2.6 `apps/desktop/electron/pull-requests/units.ts`: import `taskDir` from `../../../../plugins/lifecycle/src/state`. After the `.git` check, `isTaskFolder()` checks `isFile(join(taskDir(path), "state.json"))`. Update the doc comment.
- [ ] 2.7 `git grep -nE '\.pi/task|"\.pi", "task"|\.pi\$\{sep\}task' -- plugins/lifecycle/src plugins/lifecycle/extensions plugins/lifecycle/prompts apps/desktop/electron apps/desktop/src packages` prints only the `old` line in `state.ts`.

## 3. Git force guard

- [ ] 3.1 New file `plugins/lifecycle/src/git-commands.ts`.
  - Move `SEPARATORS`, `shellWords()` (now exported) and `expandHome()` out of `push-guard.ts` into it, unchanged.
  - Add the following. Each segment's `cd` handling and its git-word search are the code `pushTargets()` has today.
    ```ts
    export interface GitCall { readonly dir: string; readonly args: readonly string[] }
    /** The `git` calls in a shell command. Each runs in its `-C` folder, else the folder of the last `cd` before it, else `cwd`. */
    export function gitCalls(command: string, cwd: string): GitCall[]
    ```
  - For each segment, after `gitAt`: walk the words after git. `-C <dir>` resolves the target folder, `-c <x>` skips its value, and any other word starting with `-` is skipped. Stop at the first other word, then push `{ dir: target, args: words.slice(i) }`.
- [ ] 3.2 `plugins/lifecycle/src/push-guard.ts`: delete the moved code and `gitPushDir()`. Import `gitCalls`. `pushTargets(command, cwd)` returns the unique `call.dir` of every call whose `args[0] === "push"`. Keep its doc comment's last sentence about refspecs.
- [ ] 3.3 New file `apps/desktop/electron/extensions/git-force-guard.ts`:
  - Export the constants:
    - `ALLOW_ONCE = "Allow once"` and `REFUSE = "Refuse"`.
    - `USER_REFUSED = "The user refused this forced git command. Nothing ran. Do not run it again and do not look for another way to force git; carry on without it, or ask the user what to do."`
    - `NO_USER = "Refused: a forced git command needs the user's approval, and this thread cannot ask the user. Nothing ran. Ask the user to run the command in their own terminal."`
  - Add a private `forces(args)`. It returns false unless `args[0]` is `add` or `push`. It then walks the remaining words and returns false at `--`. It returns true for `--force`, for a word starting with `--force-with-lease`, for `--force-if-includes`, for a word matching `/^-[A-Za-z]+$/` that contains `f`, and, for `push` only, for a word starting with `+`.
  - Export `isForcedGit(command, cwd)`, which is `gitCalls(command, cwd).some((call) => forces(call.args))`.
  - Export `async forcedGitVerdict(command, ctx: Pick<ExtensionContext, "cwd" | "hasUI" | "ui" | "signal">): Promise<string | undefined>`:
    - It returns undefined when the command is not forced, and `NO_USER` when `!ctx.hasUI`.
    - Otherwise it awaits ``ctx.ui.select(`Allow a forced git command?\n\nAn agent wants to run this command:\n\n\`\`\`\n${command}\n\`\`\`\n\nFolder: \`${ctx.cwd}\``, [ALLOW_ONCE, REFUSE], { signal: ctx.signal })``.
    - It returns undefined when the answer is `ALLOW_ONCE`, and `USER_REFUSED` otherwise.
  - Export `createGitForceGuardBuiltin(): BuiltinExtension` with `name: "pi-gui-git-safety"`, `displayName: "Git safety"` and `description: "Asks the user before an agent runs a forced git add or a forced push"`. Its factory registers `pi.on("tool_call", async (event, ctx) => ...)`. For a `bash` call whose `input.command` is a string, it awaits `forcedGitVerdict(command, ctx)` and returns `{ block: true, reason }` when there is a reason. Otherwise it returns undefined.
  - Add no other way to approve. There is no env var, flag or marker.
- [ ] 3.4 `apps/desktop/electron/runtime/runtime-builtins.ts`: import `createGitForceGuardBuiltin`, and add `createGitForceGuardBuiltin()` right after the lifecycle entry.

## 4. Clean up git

- [ ] 4.1 `git rm --cached .pi/task/review-log.md plans/phase-1-codex-parity/plan.md plans/pi-app-mvp/plan.md plans/sidebar-unseen-notification-consistency/plan.md`
- [ ] 4.2 Move the stale local copy away, so this task's review gate cannot pass on it: `mv .pi/task/review-log.md /tmp/untrack-junk-files-stale-review-log.md`.
- [ ] 4.3 `git rm f1 video/public/captures/debug-fresh-app.png video/public/captures/debug-pre-slash.png docs/pr-63/question-record-collapsed.png docs/pr-63/question-record-expanded.png`

## 5. Verify

- [ ] 5.1 Run every scenario's `Verified by` command in this change. All exit 0.
- [ ] 5.2 Run `pnpm -C plugins/lifecycle test`.
- [ ] 5.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts apps/desktop/tests/unit/workflow-archive.spec.ts apps/desktop/tests/unit/workflow-runner.spec.ts apps/desktop/tests/unit/runtime-entry.spec.ts`.
- [ ] 5.4 Run these core e2e specs with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <spec>`: archive-finished-task, epic-workflow, merge-card, quiet-notifications, sidebar-quick-answers, task-done-stand-down, task-summary, task-pull-requests, thread-archive-stops-work, stop-child-thread, archived-schedules-removed, slow-main-walkthrough, lag-probe and runtime-process.
- [ ] 5.5 Run `pnpm check`.

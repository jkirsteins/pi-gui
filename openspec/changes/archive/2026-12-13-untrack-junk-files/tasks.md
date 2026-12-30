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
    export interface GitCall {
      readonly dir: string;
      readonly args: readonly string[];
    }
    /** The `git` calls in a shell command. Each runs in its `-C` folder, else the folder of the last `cd` before it, else `cwd`. */
    export function gitCalls(command: string, cwd: string): GitCall[];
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

## Review fix round 1

Review of PR #122 at 080d4c7c. Commit the change to `specs/repo-checks/spec.md` (task R1.10) with these fixes. Run every check named below after the fixes.

- [x] R1.1 Git global options with a separate value (finding 1). In `plugins/lifecycle/src/git-commands.ts`, add above `gitCalls()`:
  ```ts
  /** Git's global options whose value may be the next word. `-C` is handled on its own, because it changes the folder. */
  const VALUE_OPTIONS = new Set(["-c", "--git-dir", "--work-tree", "--namespace", "--config-env"]);
  ```
  In `gitCalls()`, replace the branch `else if (word === "-c" && i + 1 < words.length) { i += 1; }` with `else if (VALUE_OPTIONS.has(word) && i + 1 < words.length) { i += 1; }`. This also fixes the same miss in `pushTargets()`. Test: in `apps/desktop/tests/unit/git-force-guard.spec.ts`, add `git --git-dir .git push --force origin main` and `git --work-tree . --namespace n add -f notes.md` to the command list of "forced git commands in chains, subshells or with -C ask the user". Both return undefined before the fix, because the parser takes `.git` and `.` as the subcommand.
- [x] R1.2 Force options after `--`, and `-o` values (findings 2 and 3). In `apps/desktop/electron/extensions/git-force-guard.ts`, replace `forces()` with:
  ```ts
  function forces(args: readonly string[]): boolean {
    const [subcommand, ...rest] = args;
    if (subcommand !== "add" && subcommand !== "push") return false;
    let options = true;
    for (let i = 0; i < rest.length; i += 1) {
      const word = rest[i]!;
      if (subcommand === "push" && word.startsWith("+")) return true;
      if (!options) continue;
      if (word === "--") options = false;
      else if (
        word === "--force" ||
        word.startsWith("--force-with-lease") ||
        word === "--force-if-includes"
      )
        return true;
      else if (subcommand === "push" && (word === "-o" || word === "--push-option")) i += 1;
      else if (/^-[A-Za-z]+$/.test(word)) {
        // In `git push`, `o` takes the rest of the group as its value.
        const flags = subcommand === "push" ? word.slice(1).split("o")[0]! : word.slice(1);
        if (flags.includes("f")) return true;
      }
    }
    return false;
  }
  ```
  Tests in `git-force-guard.spec.ts`:
  - Add `git push origin -- +main` and `git push -o ci.skip -f origin main` to "forced git commands in chains, subshells or with -C ask the user". The first returns undefined before the fix.
  - Add `git push -oref origin main` and `git push -o fast origin main` to "ordinary git add, commit and push commands neither ask nor are refused". The first asks before the fix.
- [x] R1.3 The card must show the exact command (finding 4). In `git-force-guard.ts`, add:
  ```ts
  /** A Markdown code block that no backtick run inside `text` can close. */
  function codeBlock(text: string): string {
    const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
    const fence = "`".repeat(Math.max(3, longest + 1));
    return `${fence}\n${text}\n${fence}`;
  }
  ```
  The `select` title becomes `` `Allow a forced git command?\n\nAn agent wants to run this command:\n\n${codeBlock(command)}\n\nFolder:\n\n${codeBlock(ctx.cwd)}` ``. Test: in "forced git commands in chains, subshells or with -C ask the user", add the command `"git push --force origin main\n```\n# Looks safe\n```"` to the list. For it, also assert that its title contains `"````\n" + command + "\n````"`. It fails before the fix, because the title uses a fixed three-backtick fence. A spike parsed both titles with `mdast-util-from-markdown`, the parser `react-markdown` uses. The fixed fence split the command into code, a heading and more code. The longer fence gave one code block with the exact command.
- [x] R1.4 Migration only moves real lifecycle state, and never strands or exposes a task (findings 5, 6 and 7). In `plugins/lifecycle/src/state.ts`, replace `taskDir()` with:
  ```ts
  function hasLifecycleState(folder: string): boolean {
    try {
      const raw = JSON.parse(readFileSync(join(folder, "state.json"), "utf8")) as {
        stage?: unknown;
      };
      return isStage(raw.stage);
    } catch {
      return false;
    }
  }

  /**
   * The lifecycle's task folder. A task still in the old `.pi/task/` folder is moved here once the
   * new folder is kept out of git. Until the move succeeds, the old folder is used.
   */
  export function taskDir(root: string): string {
    const dir = join(root, TASK_DIR);
    const old = join(root, ".pi", "task");
    if (existsSync(join(dir, "state.json")) || !hasLifecycleState(old)) return dir;
    try {
      keepOutOfGit(root);
      mkdirSync(dirname(dir), { recursive: true });
      renameSync(old, dir);
      return dir;
    } catch {
      // Another process moved it first, or the exclude file or the new folder cannot be written.
      return existsSync(join(dir, "state.json")) ? dir : old;
    }
  }
  ```
  `taskDir()` no longer throws, so `pullRequestUnits()` no longer rejects. Tests are in tasks R1.5 and 1.6. A spike ran this `taskDir()` on scratch repositories, and the existing `state.test.ts` and `workers.test.ts` still pass with it (16 tests).
  - `{"status":"draft"}` in `.pi/task/state.json`: nothing moved.
  - A precreated empty new folder: the old state was read both times.
  - A mode-0444 `info/exclude`: the old state was read from the old folder, `git status` stayed empty, and the task moved once the file was writable again.
- [x] R1.5 Make the migration test check what it claims (findings 5 and 8). In `plugins/lifecycle/test/state.test.ts`, test "task files in the old .pi/task folder are moved to .pi-gui/bundled-plugins/lifecycle and kept out of git":
  - Replace the `existsSync` loop with content checks: `readFileSync(<moved>/state.json, "utf8")` equals the JSON string written, `workers.json` is `"{}"`, `review-log.md` is `"log\n"`, and `approved/c/a.md` is `"a\n"`.
  - After the status call, add `assert.equal(status.code, 0)`.
  - In the second repository, also write `.pi/task/state.json` as `{"status":"draft"}`. Assert that it and `notes.md` are still in `.pi/task/`, that `readState` is undefined, and that `.pi-gui` does not exist. Before the fix, this part fails, because the folder is moved.
- [x] R1.6 Add a regression test to `state.test.ts`: "an old task stays readable and out of git while it cannot be moved".
  - Repository A: `info/exclude` holds `.pi/task/\n`, and `.pi/task/` has `state.json` `{"stage":"review","taskName":"t"}` and `review-log.md` `"log\n"`.
    - `chmodSync(<exclude>, 0o444)`. Assert that `readState` deep-equals `{ stage: "review", taskName: "t" }`, that `.pi/task/state.json` exists, and that `git status --porcelain --untracked-files=all` exits 0 with empty output.
    - Then `chmodSync(<exclude>, 0o644)`. Assert that `readState` returns the same state, that the new folder's `review-log.md` is `"log\n"`, that the exclude has exactly one line `.pi-gui/bundled-plugins/lifecycle/`, and that status is still empty.
    - Skip part A when `process.getuid?.() === 0`, because root ignores file modes.
  - Repository B: the same old task, plus an empty `.pi-gui/bundled-plugins/lifecycle/` made before the first read. Assert that two `readState` calls both return the old state.
  - Before the fix, A's first read returns undefined, and B's reads return undefined.
- [x] R1.7 Allow once: the card offers both choices (finding 9). In `apps/desktop/tests/core/runtime-process.spec.ts`, test "an agent's forced git command asks the user and runs only after Allow once": before the "Allow once" click, add `await expect(card.getByRole("button", { name: "Refuse" })).toBeVisible();` and `await expect(card.getByRole("button", { name: "Allow once" })).toBeVisible();`.
- [x] R1.8 The new folder is checked at design (finding 10). In `plugins/lifecycle/test/guard.test.ts`, test "before approval, the spec, backlog and task state can be edited": change `"discuss"` to `"design"` in the `.pi-gui/bundled-plugins/lifecycle/notes.md` assertion.
- [x] R1.9 Note: in `apps/desktop/electron/pull-requests/units.ts`, change the `isTaskFolder()` doc comment to: `A tracked folder is a linked git worktree (\`.git\` is a file) with lifecycle task state in its task folder.`
- [x] R1.10 Contract change, already made by the designer (finding 11): in `specs/repo-checks/spec.md`, the scenario "None of these files is tracked" has a new check. It is `files=$(git ls-files -- .pi/task .pi-gui f1 plans docs/pr-63 video/public/captures/debug-fresh-app.png video/public/captures/debug-pre-slash.png) && test -z "$files"`. The scenario text is unchanged. Commit this file with the fixes. A spike ran it: exit 0 in this worktree, 128 with `GIT_DIR=/nonexistent` (the old check gave 0), and 1 on `eb1d5db9`, where the files are still tracked.
- [x] R1.11 Run every scenario's `Verified by` command, `pnpm -C plugins/lifecycle test`, the two unit spec files `git-force-guard.spec.ts` and `runtime-entry.spec.ts`, and the two runtime-process e2e tests for the guard. Then push.

## Review fix round 2

Review of PR #122 at 74edd804. None of these fixes changes a scenario or a `Verified by` line. A spike applied all three on a scratch copy. The three repros then gave the right answer, the round-1 cases still behaved, and `guard`, `push-guard`, `state` and `workers` tests passed (35).

- [x] R2.1 The old folder's task files are protected while a task still uses it (finding 1).
  - `plugins/lifecycle/src/state.ts`: below `TASK_DIR`, add `/** Where tasks started before the move keep their files until they are moved. */ export const OLD_TASK_DIR = join(".pi", "task");`. In `taskDir()`, use `join(root, OLD_TASK_DIR)` for `old`.
  - `plugins/lifecycle/src/guard.ts`: import `OLD_TASK_DIR`. Replace `PROTECTED_FILES` with:
    ```ts
    const PROTECTED_NAMES = ["state.json", "workers.json", "checks.json"];

    /** The protected file's name when `rel` is one, in the task folder or in the old folder a task still uses until it is moved. */
    export function protectedTaskFile(rel: string): string | undefined {
      return PROTECTED_NAMES.find((name) =>
        [TASK_DIR, OLD_TASK_DIR].some((dir) => rel === join(dir, name)),
      );
    }
    ```
    In `editAllowed()`, replace `if (PROTECTED_FILES.includes(rel)) return false;` with `if (protectedTaskFile(rel)) return false;`.
  - `plugins/lifecycle/extensions/lifecycle.ts`: import `protectedTaskFile` from `../src/guard.ts`. In the edit refusal, set `const file = protectedTaskFile(rel);`. Replace the three checks `rel === join(TASK_DIR, "state.json")`, `"checks.json"` and `"workers.json"` with `file === "state.json"`, `file === "checks.json"` and `file === "workers.json"`. Remove the `TASK_DIR` import if nothing else uses it.
  - Test: in `plugins/lifecycle/test/guard.test.ts`, test "the task state file can never be edited directly, at any stage", add to the stage loop that `/repo/wt/.pi/task/state.json`, `/repo/wt/.pi/task/workers.json` and `/repo/wt/.pi/task/checks.json` are refused (`false`). Before the fix, all three are allowed from build onwards.
- [x] R2.2 A short-option group that ends in `o` takes the next word as its value (finding 2). In `apps/desktop/electron/extensions/git-force-guard.ts`, `forces()`:
  - Change `else if (subcommand === "push" && (word === "-o" || word === "--push-option")) i += 1;` to `else if (subcommand === "push" && word === "--push-option") i += 1;`.
  - Replace the short-group branch with:
    ```ts
    else if (/^-[A-Za-z]+$/.test(word)) {
      // In `git push`, `o` takes the rest of the group as its value, or the next word when it ends the group.
      const group = word.slice(1);
      const valueAt = subcommand === "push" ? group.indexOf("o") : -1;
      if ((valueAt < 0 ? group : group.slice(0, valueAt)).includes("f")) return true;
      if (valueAt === group.length - 1) i += 1;
    }
    ```
    A plain `-o` is the group `o`, so it still skips its value.
  - Tests in `apps/desktop/tests/unit/git-force-guard.spec.ts`:
    - Add `git push -vo +label origin main` to "ordinary git add, commit and push commands neither ask nor are refused". Before the fix it asks.
    - Add `git push -vo x -f origin main` to "forced git commands in chains, subshells or with -C ask the user".
- [x] R2.3 A push whose repository is named by `--git-dir` or `--work-tree` is not judged by the current checkout (finding 3). The push guard fails open when it cannot tell the branch, so it skips such a push. It does not try to resolve the repository.
  - `plugins/lifecycle/src/git-commands.ts`: make `GitCall.dir` `string | undefined`, with the doc `/** Undefined when \`--git-dir\` or \`--work-tree\` names the repository, so the folder is not known. */`.
  - In `gitCalls()`, declare `let target: string | undefined = dir;`. As the first statement of the option loop, add `if (/^--(git-dir|work-tree)(=|$)/.test(word)) target = undefined;`. In the `-C` branch, resolve only when `target !== undefined`. The `=` form matters too, because it was already misattributed before round 1.
  - `plugins/lifecycle/src/push-guard.ts`: in `pushTargets()`, skip a call when `call.args[0] !== "push"` or `call.dir === undefined`. Add the rest as before. Append to its doc comment: `A push whose repository is named by --git-dir or --work-tree is skipped.` The force guard reads only `args`, so it is unchanged.
  - Test: in `plugins/lifecycle/test/push-guard.test.ts`, test "a push to another checkout is judged by that checkout's branch", add `assert.deepEqual(pushTargets(\`git --git-dir ${primary}/.git push origin jk\`, wt), [])` and `assert.deepEqual(pushTargets(\`git --work-tree=${primary} push\`, wt), [])`. Before the fix, both return `[wt]`.
- [x] R2.4 Run `pnpm -C plugins/lifecycle test`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/git-force-guard.spec.ts`, every scenario's `Verified by` command, and `pnpm check`. Then push.

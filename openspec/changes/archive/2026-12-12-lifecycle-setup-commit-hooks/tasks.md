## 1. Prettier-clean section

- [x] 1.1 In `plugins/lifecycle/test/lifecycle-setup.test.ts`, write the test "the generated AGENTS.md passes prettier check, new and appended". Import `* as prettier from "prettier"`. Run the setup in `repo()` and in `repo({ "AGENTS.md": "# Rules\n\nSome text.\n\n- a\n- b\n" })`. First assert that the second file's starting text passes `prettier.check(text, { parser: "markdown" })`. Then assert that each committed root `AGENTS.md` passes the same check. Run `pnpm install` in the worktree first if `prettier` does not resolve. See it fail.
- [x] 1.2 In `plugins/lifecycle/src/setup.ts`, add a blank line before `${SECTION_END}` in `LIFECYCLE_SECTION`. Run the test and the whole `lifecycle-setup.test.ts`. Commit with this change folder and push. Open a draft pull request with `--base jk`.

## 2. Rollback after a failed commit

- [x] 2.1 In `lifecycle-setup.test.ts`, write the test "a commit rejected by a hook undoes the setup so a retry works", following its scenario in `specs/lifecycle-setup/spec.md`:
  - Build the repo with `repo({ "AGENTS.md": "# Rules\n\nOwn text.\n", "CLAUDE.md": "# Claude\n\nOther text.\n", "openspec/specs/a/spec.md": "keep\n" })`, then stage an unrelated new file.
  - Write `.git/hooks/pre-commit` as `#!/bin/sh\necho "hook says no" >&2\nexit 1\n` with mode 0755.
  - Use `standIn` so `openspec init` runs.
  - Before the setup, record `git rev-parse HEAD`, `git status --porcelain --untracked-files=all`, and the three files' content.
  - Assert that `ok` is false and `report` contains "hook says no". Assert the same HEAD, the same status and the same contents. Assert `lstatSync(CLAUDE.md).isFile()` and that `openspec/config.yaml` does not exist.
  - Remove the hook, run the setup again, and assert that `ok` is true and HEAD moved.

  See the test fail.

- [x] 2.2 In `setUpLifecycle`, when the commit exits non-zero, run `git restore --source=HEAD --staged --worktree -- <changed>`, then `git clean -fdq -- <changed>`. Return `{ ok: false, committed: [], rolledBack: true, report }`. The report reads `The setup commit failed, so the setup was undone and nothing changed.\n${output(commit)}${noteText}`. Add `rolledBack: boolean` to `SetupResult`; every other return sets it to `false`. Run the test and the whole file. Commit and push.

## 3. Setup texts and skipHooks

- [x] 3.1 In `setup.ts`, add `skipHooks?: boolean` to the `setup` parameter of `setUpLifecycle`. When it is true, put `--no-verify` before `-m` in the commit command.
- [x] 3.2 In `setup.ts`, add these, worded as in `design.md` decision 5:
  - `RETRY_OPTION = "Retry setup"`
  - `SKIP_HOOKS_OPTION = "Commit without hooks"`
  - `SETUP_FAILED_STATUS = "Lifecycle setup failed"`
  - `failedStatus(report: string): string`, which returns `${SETUP_FAILED_STATUS}: ${first non-empty line of report}`
  - `recoveryQuestion(report: string): string`
  - `setupFailedSection(report: string): string`, which starts with `# Lifecycle setup failed` and contains the words `Do not work on the user's request` and `lifecycle_setup`
  - `SETUP_FAILED_BLOCK`, the tool block reason: "The lifecycle setup failed. Do no task work: tell the user what failed and how to recover, then end your turn and wait for the user."

## 4. Recovery in the extension

- [x] 4.1 In `plugins/lifecycle/test/lifecycle-setup-offer.test.ts`, extend the fake `ctx` in `startThread`:
  - `abort` counts calls in an `aborts` counter returned by `startThread`.
  - Add `toolCall(toolName: string)`, which emits `tool_call` with `{ type: "tool_call", toolName, toolCallId: "t", input: {} }` and returns the result.
  - Add `failingHook(primary: string)`, which writes `.git/hooks/pre-commit` (mode 0755, prints "hook says no" to stderr, exits 1).
  - `tool(name)` must not await before cards can be answered. Callers start it, answer cards with `waitForCard`, then await it.
- [x] 4.2 Write the five offer tests named in the `Verified by` lines of the requirement "A failed setup holds the thread until the user recovers or opts out" (all except the Electron one). Assert each scenario's THEN exactly:
  - **Retry test.** Write an untracked `AGENTS.md` in `p.primary` before the first message. Check that the run is held with a flag set when `send()` resolves: it is still false while card 2 is open. Delete the file before answering "Retry setup". Assert as in "accepting the setup makes the same thread the lead in stage discuss".
  - **Closing test.** Answer card 2 with `undefined`. Assert that `aborts` is 1 when `send()` resolves. Assert that `toolCall("bash")` and `toolCall("edit")` return `{ block: true, terminate: true, ... }` and that `toolCall("lifecycle_setup")` returns `undefined`. Send a second message and assert that card 3 is the recovery card.
  - **Opt-out test.** Assert that the system prompt contains the `no-lifecycle` prompt heading, `aborts` is 0, `toolCall("bash")` returns `undefined` and the last status is `OFF_STATUS`.
  - **Failed-tool test.** Use `startThread(worktree, { hasUI: false })` for the case without a UI. After that tool call, run `send("next")` and check its system prompt.

  See each test fail.

- [x] 4.3 In `plugins/lifecycle/extensions/lifecycle.ts`, add `let setupFailure: SetupResult | undefined` next to `firstRunDone`. Add a helper `failSetup(ctx, result)`, which sets it and calls `showStatus(ctx, failedStatus(result.report))`. Add a helper `clearFailure()`.
- [x] 4.4 Add `async function recover(ctx: ExtensionContext, dir: string, failure: SetupResult, signal: AbortSignal | undefined): Promise<{ result?: SetupResult; optedOut: boolean }>` as in decision 5. Call `failSetup` with each new failed result, so the status line shows the latest failure.
- [x] 4.5 Change `offerSetup`:
  - After a failed `setUpLifecycle`, call `failSetup`, then `recover(ctx, p.checkout.primary, result, ctx.signal)`.
  - On a result: `clearFailure()` and run the existing success code with it. Move that code into `afterSetup(ctx, p, input, result)` so the later-run path reuses it.
  - On `optedOut`: `clearFailure()`, `showStatus(ctx, OFF_STATUS)`, and return `{ notice: "Lifecycle setup failed. The user chose to continue without the lifecycle." }`.
  - Otherwise: call `ctx.abort()` without awaiting it, and return `{ notice: \`Lifecycle setup failed:\n${report}\` }`.
  - Remove the old "Lifecycle setup failed" prompt section.
- [x] 4.6 In `before_agent_start`, inside `if (place.noOpenSpec)`, check `setupFailure` before the first-run offer:
  - With `ctx.hasUI` and a user prompt, call `recover` with the stored failure and handle the outcome exactly as in 4.5, by sharing one function `settleRecovery(ctx, p, input, outcome, report)`.
  - Without a UI, push `setupFailedSection(setupFailure.report)` and do not show `OFF_STATUS`.
- [x] 4.7 In the `tool_call` handler, as its first statement: `if (setupFailure && event.toolName !== "lifecycle_setup") return { block: true, terminate: true, reason: SETUP_FAILED_BLOCK };`.
- [x] 4.8 In the `lifecycle_setup` tool, after the confirm card, change the failure path:
  - Call `failSetup`.
  - With `ctx.hasUI`, call `recover(ctx, dir, result, signal)`. A result: `clearFailure()` and return today's success text. Opt-out: `clearFailure()` and return `The user chose to continue without the lifecycle. Do what they asked, without the lifecycle.`
  - Otherwise, and without a UI, return `setupFailedSection(setupFailure.report)`.
  - A successful first run also calls `clearFailure()`.
- [x] 4.9 Run the five new offer tests, then `node --test "plugins/lifecycle/test/**/*.test.ts"`. All pass. Commit and push.

## 5. Real app surface

- [x] 5.1 In `apps/desktop/tests/core/lifecycle-setup-offer.spec.ts`, write the test "a failed setup shows Lifecycle setup failed and holds the thread until the user opts out":
  - Let `launchUnsetProject` take an optional `prepare(repo)` callback, run before launch. Use it to write a failing `.git/hooks/pre-commit` in the primary `repo`.
  - Use the bundled-openspec setup of "setup from the card runs the bundled openspec", so `openspec init` succeeds and the commit is what fails.
  - Click the setup option. Wait for the recovery card, a `region` whose name starts with "Lifecycle setup failed". Assert its three option texts and that `extension-dock-summary` contains "Lifecycle setup failed: ". Assert that `.timeline-item--assistant` has count 0.
  - Press Stop. Assert that the card is gone, there is still no assistant item, and the dock still contains "Lifecycle setup failed: ".
  - Send "Go on." through the composer and assert that the recovery card is shown again with no assistant item.
  - Click "Continue without the lifecycle". Assert the text "Working without the lifecycle.", the dock text `OFF_STATUS`, and `head()` equals `primaryHead`.

  Run it with `pnpm --filter @pi-gui/desktop run test:core:lifecycle-setup-offer --grep "<name>"`, and run the whole spec file. Commit and push.

## 6. Close

- [x] 6.1 Run every `Verified by` command in `specs/lifecycle-setup/spec.md`. All must pass. Run `pnpm format:check` on the changed files. Review the diff for leftovers. Commit and push.

## Review fix round 1

No scenario text and no `Verified by` command changes. R1.1 to R1.5 add regression tests. R1.6 and R1.7 tighten the checks of existing scenarios.

- [x] R1.1 (findings 1 and 4) Undo only the files the setup staged, and turn exceptions into an undone failure. In `plugins/lifecycle/src/setup.ts`:
  - `writeRegular`: wrap `writeFileSync` + `renameSync` in `try`; in `catch`, `rmSync(temp, { force: true })` and rethrow.
  - `writeInstructions(dir, folders, ignored, changed: string[]): string[]`. It pushes each changed path into the caller's `changed` right after that write succeeds, and returns only the notes. This way a throw in a later folder still leaves the earlier paths in `changed`.
  - In `setUpLifecycle`, declare `const changed: string[] = []` and `let staged: string[] | undefined` before the preflight. Wrap everything from the preflight to the final `return` in `try { ... } catch (error) { ... }`.
  - Add `async function undo(run, files: string[]): Promise<ExecResult | undefined>`. If `files` is empty, it returns `undefined`. Otherwise it runs `git restore --source=HEAD --staged --worktree -- <files>` and returns the result when `code !== 0`, else `undefined`. There is no `git clean` anywhere in the undo.
  - Right after `git add -- <changed>`, set `staged = nulList((await run("git", ["diff", "--cached", "--name-only", "-z", "--", ...changed])).stdout)`. This is exactly what the setup staged. A file marked assume-unchanged is not staged. A file that appears after the add (for example from a hook) is not in the list.
  - Commit failure: `const failed = await undo(run, staged)`. If `failed` is undefined, return today's result (`rolledBack: true`, same report). Otherwise see R1.2.
  - `catch (error)`: if `changed` is empty, return `{ ok: false, committed: [], rolledBack: false, report: \`The setup failed before changing anything: ${String(error)}\` }`. Otherwise, if `staged` is undefined, run `git add -- <changed>` and compute `staged` as above. Then `undo(run, staged)`. If that works, return `rolledBack: false` with the report `The setup failed, so the setup was undone and nothing changed:\n${String(error)}`. If it fails, use the R1.2 report.
  - Leave the `openspec init` failure path as it is.
  - Tests in `plugins/lifecycle/test/lifecycle-setup.test.ts`:
    - "the undo leaves files the setup did not write". Use `repo({ "openspec/old.md": "old\n" })`. Run `git update-index --assume-unchanged openspec/old.md`, then write `LOCAL EDIT\n` to it. The hook is `#!/bin/sh\necho local > openspec/local-notes.md\necho "hook says no" >&2\nexit 1\n`, mode 0755. Use `standIn`. Assert: `ok` is false; `openspec/old.md` reads `LOCAL EDIT\n`; `openspec/local-notes.md` exists; `AGENTS.md` and `openspec/config.yaml` do not exist; `CLAUDE.md` does not exist. It fails today because restore puts back `old\n` and clean deletes `local-notes.md`. This is the reviewer's reproduction.
    - "an exception during setup is undone and returned as a failure". Use `repo({ "AGENTS.md/keep.txt": "x\n" })`, so the root `AGENTS.md` is a folder, with `standIn`. Record `git rev-parse HEAD` and `git status --porcelain --untracked-files=all`. Assert: the call resolves and does not throw; `ok` is false; `rolledBack` is false; the report contains `EISDIR`; `openspec/config.yaml` does not exist; HEAD and status are unchanged. It fails today because `setUpLifecycle` rejects with `EISDIR` and leaves `openspec/` behind.
- [x] R1.2 (finding 2) Report a failed undo honestly. When `undo` returns a failure, return `{ ok: false, committed: [], rolledBack: false, report }`. The report reads `The setup failed and could not be undone. These files are still written and staged; unstage and remove them, or commit them by hand:\n${staged.join("\n")}\n${<commit output or String(error)>}\n${output(failedUndo)}${noteText}`. `rolledBack: false` keeps "Commit without hooks" off the recovery card. Test in `lifecycle-setup.test.ts`: "a failed undo says the setup files are still staged". Make a temp dir with `git init -q -b main` and the same user config as `repo()`, but no commit. Add the failing hook from the existing hook test, and use `standIn`. Assert: `ok` is false; `rolledBack` is false; the report matches `/could not be undone/` and contains `AGENTS.md`; `git diff --cached --name-only` lists `AGENTS.md`. It fails today because the report says "undone and nothing changed" and `rolledBack` is true.
- [x] R1.3 (finding 3) Recovery does not depend on the first-run offer. In `before_agent_start` in `plugins/lifecycle/extensions/lifecycle.ts`:
  - Move the whole `if (setupFailure) { ... } else ...` block out of `if (place.noOpenSpec)` and put it before it. Keep the `ctx.hasUI && input !== undefined` branch (`recover` + `settleRecovery`) and the no-UI branch (`setupFailedSection`).
  - Inside `if (place.noOpenSpec)`, keep only `if (!setupFailure) showStatus(ctx, OFF_STATUS)` and the existing first-run offer, still guarded by `!setupFailure`.
  - In `settleRecovery`, the success branch becomes `if (!p.noOpenSpec) { clearFailure(ctx, p); return { notice: \`Lifecycle set up. ${outcome.result.report}\` }; } return afterSetup(ctx, p, input, outcome.result);`.
  - Test in `plugins/lifecycle/test/lifecycle-setup-offer.test.ts`: "a failed lifecycle_setup in the primary checkout asks again on the next message". Use `project()`, `failingHook(p.primary)` and `startThread(p.primary)`. Start `tool("lifecycle_setup")`, answer card 1 with `undefined`, and await the tool. Then `send("Go on.")`. Assert: card 2 exists and its question starts with `Lifecycle setup failed`. Answer it `undefined`, await the run, and assert `aborts` is 1 and `toolCall("bash")` is blocked with `terminate: true`. It fails today because there is no card 2.
- [x] R1.4 (finding 4, extension side) No extension change is needed beyond R1.1: `setUpLifecycle` no longer throws, so `offerSetup`, `recover` and the tool get a returned failure. Test in `lifecycle-setup-offer.test.ts`: "a setup that throws shows the recovery card and blocks tools". In `project()`, commit `AGENTS.md/keep.txt` in the primary checkout, then make a worktree. Answer the first-run card with `SETUP_OPTION`. Assert: card 2 is the recovery card and its question contains `EISDIR`. Answer it `undefined`. Assert `aborts` is 1 and `toolCall("bash")` is blocked. It fails today because `send()` rejects with `EISDIR`.
- [x] R1.5 (finding 5) Clearing the failure also clears the failed status.
  - Change `showStatus(ctx, status: string | undefined)`. `setDockStage` already accepts `undefined`.
  - Add `restingStatus(p: Place): string | undefined`. It returns `OFF_STATUS` when `p.noOpenSpec`, `Stage: ${stageLabel(stateOf(p).stage)}` when `p.active`, else `undefined`.
  - Add `clearFailure(ctx, p, status = restingStatus(p))`, which sets `setupFailure = undefined` and calls `showStatus(ctx, status)`. Replace every `setupFailure = undefined` with it:
    - `settleRecovery` opt-out: `clearFailure(ctx, p)`. It replaces the explicit `showStatus(ctx, OFF_STATUS)`.
    - `afterSetup`: `setupFailure = undefined` only, because it sets its own status right after.
    - The tool opt-out: `clearFailure(ctx, place)`.
    - The tool success: `clearFailure(ctx, place, place.noOpenSpec ? NEXT_THREAD_STATUS : restingStatus(place))`.
  - Test in `lifecycle-setup-offer.test.ts`: "a lifecycle_setup recovery that ends clears the failed status". There are three cases, each with `project()` and `failingHook(p.primary)`:
    1. `startThread(p.primary)`, tool, card answered `CONTINUE_OPTION`. Assert that `statuses.at(-1)` is `undefined` and `toolCall("bash")` is `undefined`. Then `send("Go on.")`, and assert no new card and no status starting with `Lifecycle setup failed` after the send.
    2. `startThread(p.primary)`, tool, card answered `SKIP_HOOKS_OPTION`. Assert that `statuses.at(-1)` is `undefined`.
    3. `startThread(p.worktree())`, tool, card answered `CONTINUE_OPTION`. Assert that `statuses.at(-1)` is `OFF_STATUS`.

    It fails today because the last status is still `Lifecycle setup failed: ...`.
- [x] R1.6 (finding 6) In the test "a failed setup holds the run on a recovery card and Retry setup recovers", replace `assert.match(thread.statuses.at(-1) ?? "", /^Lifecycle setup failed: /)` with `assert.equal(thread.statuses.at(-1), "Lifecycle setup failed: The setup stopped before changing anything: these files have uncommitted changes. Commit or discard them, then run the setup again.")`. This is the first line of the preflight report in `setUpLifecycle` (`stopBefore`). A constant status fails it.
- [x] R1.7 (finding 7) In the test "after a hook rejects the setup commit, Commit without hooks in the lifecycle_setup tool commits it", right after `const card = await waitForCard(thread);`, add `assert.deepEqual(thread.confirms, ["Set up OpenSpec and the task lifecycle?"], "the user confirmed before the recovery card");`. Without the confirm card, `confirms` is empty when the recovery card appears, so the test fails.
- [x] R1.8 Run the new and changed tests, `node --test "plugins/lifecycle/test/**/*.test.ts"`, and every `Verified by` command in `specs/lifecycle-setup/spec.md`. All must pass. Run `pnpm format:check` on the changed files. Commit this `tasks.md` with the fixes and push.

Refuted: none.

## Review fix round 2

No scenario text and no `Verified by` command changes. R2.1 to R2.3 change code and add regression tests. The round 1 tests stay and must still pass.

- [x] R2.1 (finding 1) The setup records exactly the files it wrote, and add, commit and undo use only that list. In `plugins/lifecycle/src/setup.ts`:
  - Add `function snapshot(root: string): { files: Map<string, string>; dirs: Set<string> }`. It walks `root` recursively with `readdirSync(..., { withFileTypes: true })`. It does not follow symlinks; a symlink counts as a file and its value is `link:` + `readlinkSync`. For each regular file the value is the sha256 hex of its content (`createHash` from `node:crypto`). Keys are paths relative to the repo `dir`, with `/` separators, for example `openspec/config.yaml`. `dirs` holds every folder path below `root`, relative to `dir` in the same way, and `root` itself when it exists. A missing `root` gives empty sets.
  - In the `!hasOpenSpec` branch, take `const before = snapshot(join(dir, "openspec"))` right before `openspec init`. After a successful init, take `after`. Push into `changed` every path that is in `after` but not in `before`, or in both with a different value, or in `before` but not in `after`. Sort them. Remove `changed.push("openspec")`. Keep `before.dirs` in a variable `dirsBefore` for the undo.
  - `changed` now holds only file paths: the openspec files from the snapshot diff, plus the exact instruction paths that `writeInstructions` pushes. A user file saved into `openspec/` after init is in neither list, so it is never added, committed or undone.
  - Remove `stagedFiles` and the `staged` variable. Before the commit, run `const added = await run("git", ["add", "--", ...changed])`. If `added.code !== 0`, undo (see below) and return the failure from R2.2 with the add output as the reason. The commit stays `git commit [--no-verify] -m ... -- <changed>`.
  - Replace `undo` with `async function undo(files: string[]): Promise<ExecResult | undefined>`. It returns the failing git result, or `undefined` when everything was put back:
    1. `const tree = await run("git", ["ls-tree", "-r", "-z", "--name-only", "HEAD", "--", ...files])`. If `tree.code !== 0`, return `tree`. Set `inHead = new Set(nulList(tree.stdout))`.
    2. `tracked = files.filter((f) => inHead.has(f))`. If it is not empty, run `git restore --source=HEAD --staged --worktree -- <tracked>`. If that fails, return its result.
    3. `fresh = files.filter((f) => !inHead.has(f))`. If it is not empty, run `git rm -q --cached --ignore-unmatch -- <fresh>`. If that fails, return its result. Only then `rmSync(join(dir, f), { force: true })` each one. For each removed file, walk up its parent folders while the folder is inside `dir`, is not in `dirsBefore` (an empty set when init did not run), and is empty: `rmdirSync` it.
    4. Return `undefined`.
  - The commit-failure path and the `catch` path both call `undo(changed)`. The catch no longer runs `git add`.
  - Test in `plugins/lifecycle/test/lifecycle-setup.test.ts`: "a user file saved into openspec during setup survives the undo". Use `repo()` with the failing hook from the existing hook test. Wrap `standIn` in an `Exec` that, when `cmd === "git" && args[0] === "add"`, first writes `openspec/local-notes.md` with `user\n`, then passes the call through. Assert: `ok` is false; `rolledBack` is true; `openspec/local-notes.md` still reads `user\n`; `git ls-files --stage openspec/local-notes.md` prints nothing (never staged); `AGENTS.md`, `CLAUDE.md` and `openspec/config.yaml` do not exist. It fails today because the broad `git add -- openspec` stages the file and the restore deletes it. This is the reviewer's reproduction.
- [x] R2.2 (finding 2) Check every git exit code in the undo path. Never report an undo that did not happen.
  - `rolledBack: true` is returned only when the commit ran, failed, and `undo(changed)` returned `undefined`.
  - When the add fails, or `undo` returns a result, return `notUndone(reason, failedUndo)`. Its report now lists `changed` instead of `staged`, and reads `The setup failed and could not be fully undone. Check these files and remove or commit them by hand:\n<changed>\n<reason>\n<output(failedUndo)><noteText>`. It returns `rolledBack: false`.
  - When the add fails and the undo then succeeds, return `stop(\`git add failed, so the setup was undone and nothing changed:\n${output(added)}\`)`. This also has `rolledBack: false`.
  - Keep the round 1 test "a failed undo says the setup files are still staged". Its regex `/could not be undone/` must change to `/could not be fully undone/`. That is a test fix, not a scenario change. Its `git diff --cached` assertion still holds, because the undo stops at `ls-tree` before anything is unstaged.
  - Test in `lifecycle-setup.test.ts`: "a git add that fails is reported, not claimed as undone". Use `repo()` and `standIn`, wrapped so that when `cmd === "git" && args[0] === "add"` it first creates an empty `.git/index.lock`, then passes the call through. Assert: `ok` is false; `rolledBack` is false; the report matches `/could not be fully undone/`, contains `AGENTS.md` and contains `index.lock`; HEAD is unchanged. Remove the lock at the end of the test. It fails today because the add error is ignored and the result says `rolledBack: true`. Spike: with a held `index.lock`, `git add`, `git rm --cached` and `git restore --staged` each exit 128.
- [x] R2.3 (finding 3) A dismissed recovery keeps the failed status in an active worktree. In `before_agent_start` in `plugins/lifecycle/extensions/lifecycle.ts`, in the `place.active` branch, replace `showStage(ctx, state.stage);` with `if (setupFailure) showStatus(ctx, failedStatus(setupFailure.report)); else showStage(ctx, state.stage);`. The `set_stage` tool's `showStage` cannot run while `setupFailure` is set, because the tool guard blocks it.
  - Test in `plugins/lifecycle/test/lifecycle-setup-offer.test.ts`: "a dismissed recovery in an active worktree keeps the failed status". Use `project()`, then answer the first-run card with `SETUP_OPTION` in a first thread, so the lifecycle is set up and the worktree is active. In the same thread, make the next setup fail: append a line to the now tracked `AGENTS.md` in `p.primary`, so the preflight stops on an uncommitted change. Then call `tool("lifecycle_setup")`. Answer the recovery card with `undefined` and await the tool. Then `send("Go on.")`, and answer the reopened recovery card with `undefined`. Assert: `aborts` is 1; `toolCall("bash")` is blocked with `terminate: true`; `statuses.at(-1)` starts with `Lifecycle setup failed: `. It fails today because the last status is `Stage: Discuss`.
- [x] R2.4 Run the new tests, the round 1 tests, `node --test "plugins/lifecycle/test/**/*.test.ts"`, and every `Verified by` command in `specs/lifecycle-setup/spec.md`. All must pass. Run `pnpm format:check` on the changed files. Commit this `tasks.md` with the fixes and push.

Refuted: none.

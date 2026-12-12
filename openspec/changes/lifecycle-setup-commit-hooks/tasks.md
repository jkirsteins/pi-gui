## 1. Prettier-clean section

- [ ] 1.1 In `plugins/lifecycle/test/lifecycle-setup.test.ts`, write the test "the generated AGENTS.md passes prettier check, new and appended". Import `* as prettier from "prettier"`. Run the setup in `repo()` and in `repo({ "AGENTS.md": "# Rules\n\nSome text.\n\n- a\n- b\n" })`. First assert that the second file's starting text passes `prettier.check(text, { parser: "markdown" })`. Then assert that each committed root `AGENTS.md` passes the same check. Run `pnpm install` in the worktree first if `prettier` does not resolve. See it fail.
- [ ] 1.2 In `plugins/lifecycle/src/setup.ts`, add a blank line before `${SECTION_END}` in `LIFECYCLE_SECTION`. Run the test and the whole `lifecycle-setup.test.ts`. Commit with this change folder and push. Open a draft pull request with `--base jk`.

## 2. Rollback after a failed commit

- [ ] 2.1 In `lifecycle-setup.test.ts`, write the test "a commit rejected by a hook undoes the setup so a retry works", following its scenario in `specs/lifecycle-setup/spec.md`:
  - Build the repo with `repo({ "AGENTS.md": "# Rules\n\nOwn text.\n", "CLAUDE.md": "# Claude\n\nOther text.\n", "openspec/specs/a/spec.md": "keep\n" })`, then stage an unrelated new file.
  - Write `.git/hooks/pre-commit` as `#!/bin/sh\necho "hook says no" >&2\nexit 1\n` with mode 0755.
  - Use `standIn` so `openspec init` runs.
  - Before the setup, record `git rev-parse HEAD`, `git status --porcelain --untracked-files=all`, and the three files' content.
  - Assert that `ok` is false and `report` contains "hook says no". Assert the same HEAD, the same status and the same contents. Assert `lstatSync(CLAUDE.md).isFile()` and that `openspec/config.yaml` does not exist.
  - Remove the hook, run the setup again, and assert that `ok` is true and HEAD moved.

  See the test fail.
- [ ] 2.2 In `setUpLifecycle`, when the commit exits non-zero, run `git restore --source=HEAD --staged --worktree -- <changed>`, then `git clean -fdq -- <changed>`. Return `{ ok: false, committed: [], rolledBack: true, report }`. The report reads `The setup commit failed, so the setup was undone and nothing changed.\n${output(commit)}${noteText}`. Add `rolledBack: boolean` to `SetupResult`; every other return sets it to `false`. Run the test and the whole file. Commit and push.

## 3. Setup texts and skipHooks

- [ ] 3.1 In `setup.ts`, add `skipHooks?: boolean` to the `setup` parameter of `setUpLifecycle`. When it is true, put `--no-verify` before `-m` in the commit command.
- [ ] 3.2 In `setup.ts`, add these, worded as in `design.md` decision 5:
  - `RETRY_OPTION = "Retry setup"`
  - `SKIP_HOOKS_OPTION = "Commit without hooks"`
  - `SETUP_FAILED_STATUS = "Lifecycle setup failed"`
  - `failedStatus(report: string): string`, which returns `${SETUP_FAILED_STATUS}: ${first non-empty line of report}`
  - `recoveryQuestion(report: string): string`
  - `setupFailedSection(report: string): string`, which starts with `# Lifecycle setup failed` and contains the words `Do not work on the user's request` and `lifecycle_setup`
  - `SETUP_FAILED_BLOCK`, the tool block reason: "The lifecycle setup failed. Do no task work: tell the user what failed and how to recover, then end your turn and wait for the user."

## 4. Recovery in the extension

- [ ] 4.1 In `plugins/lifecycle/test/lifecycle-setup-offer.test.ts`, extend the fake `ctx` in `startThread`:
  - `abort` counts calls in an `aborts` counter returned by `startThread`.
  - Add `toolCall(toolName: string)`, which emits `tool_call` with `{ type: "tool_call", toolName, toolCallId: "t", input: {} }` and returns the result.
  - Add `failingHook(primary: string)`, which writes `.git/hooks/pre-commit` (mode 0755, prints "hook says no" to stderr, exits 1).
  - `tool(name)` must not await before cards can be answered. Callers start it, answer cards with `waitForCard`, then await it.
- [ ] 4.2 Write the five offer tests named in the `Verified by` lines of the requirement "A failed setup holds the thread until the user recovers or opts out" (all except the Electron one). Assert each scenario's THEN exactly:
  - **Retry test.** Write an untracked `AGENTS.md` in `p.primary` before the first message. Check that the run is held with a flag set when `send()` resolves: it is still false while card 2 is open. Delete the file before answering "Retry setup". Assert as in "accepting the setup makes the same thread the lead in stage discuss".
  - **Closing test.** Answer card 2 with `undefined`. Assert that `aborts` is 1 when `send()` resolves. Assert that `toolCall("bash")` and `toolCall("edit")` return `{ block: true, terminate: true, ... }` and that `toolCall("lifecycle_setup")` returns `undefined`. Send a second message and assert that card 3 is the recovery card.
  - **Opt-out test.** Assert that the system prompt contains the `no-lifecycle` prompt heading, `aborts` is 0, `toolCall("bash")` returns `undefined` and the last status is `OFF_STATUS`.
  - **Failed-tool test.** Use `startThread(worktree, { hasUI: false })` for the case without a UI. After that tool call, run `send("next")` and check its system prompt.

  See each test fail.
- [ ] 4.3 In `plugins/lifecycle/extensions/lifecycle.ts`, add `let setupFailure: SetupResult | undefined` next to `firstRunDone`. Add a helper `failSetup(ctx, result)`, which sets it and calls `showStatus(ctx, failedStatus(result.report))`. Add a helper `clearFailure()`.
- [ ] 4.4 Add `async function recover(ctx: ExtensionContext, dir: string, failure: SetupResult, signal: AbortSignal | undefined): Promise<{ result?: SetupResult; optedOut: boolean }>` as in decision 5. Call `failSetup` with each new failed result, so the status line shows the latest failure.
- [ ] 4.5 Change `offerSetup`:
  - After a failed `setUpLifecycle`, call `failSetup`, then `recover(ctx, p.checkout.primary, result, ctx.signal)`.
  - On a result: `clearFailure()` and run the existing success code with it. Move that code into `afterSetup(ctx, p, input, result)` so the later-run path reuses it.
  - On `optedOut`: `clearFailure()`, `showStatus(ctx, OFF_STATUS)`, and return `{ notice: "Lifecycle setup failed. The user chose to continue without the lifecycle." }`.
  - Otherwise: call `ctx.abort()` without awaiting it, and return `{ notice: \`Lifecycle setup failed:\n${report}\` }`.
  - Remove the old "Lifecycle setup failed" prompt section.
- [ ] 4.6 In `before_agent_start`, inside `if (place.noOpenSpec)`, check `setupFailure` before the first-run offer:
  - With `ctx.hasUI` and a user prompt, call `recover` with the stored failure and handle the outcome exactly as in 4.5, by sharing one function `settleRecovery(ctx, p, input, outcome, report)`.
  - Without a UI, push `setupFailedSection(setupFailure.report)` and do not show `OFF_STATUS`.
- [ ] 4.7 In the `tool_call` handler, as its first statement: `if (setupFailure && event.toolName !== "lifecycle_setup") return { block: true, terminate: true, reason: SETUP_FAILED_BLOCK };`.
- [ ] 4.8 In the `lifecycle_setup` tool, after the confirm card, change the failure path:
  - Call `failSetup`.
  - With `ctx.hasUI`, call `recover(ctx, dir, result, signal)`. A result: `clearFailure()` and return today's success text. Opt-out: `clearFailure()` and return `The user chose to continue without the lifecycle. Do what they asked, without the lifecycle.`
  - Otherwise, and without a UI, return `setupFailedSection(setupFailure.report)`.
  - A successful first run also calls `clearFailure()`.
- [ ] 4.9 Run the five new offer tests, then `node --test "plugins/lifecycle/test/**/*.test.ts"`. All pass. Commit and push.

## 5. Real app surface

- [ ] 5.1 In `apps/desktop/tests/core/lifecycle-setup-offer.spec.ts`, write the test "a failed setup shows Lifecycle setup failed and holds the thread until the user opts out":
  - Let `launchUnsetProject` take an optional `prepare(repo)` callback, run before launch. Use it to write a failing `.git/hooks/pre-commit` in the primary `repo`.
  - Use the bundled-openspec setup of "setup from the card runs the bundled openspec", so `openspec init` succeeds and the commit is what fails.
  - Click the setup option. Wait for the recovery card, a `region` whose name starts with "Lifecycle setup failed". Assert its three option texts and that `extension-dock-summary` contains "Lifecycle setup failed: ". Assert that `.timeline-item--assistant` has count 0.
  - Press Stop. Assert that the card is gone, there is still no assistant item, and the dock still contains "Lifecycle setup failed: ".
  - Send "Go on." through the composer and assert that the recovery card is shown again with no assistant item.
  - Click "Continue without the lifecycle". Assert the text "Working without the lifecycle.", the dock text `OFF_STATUS`, and `head()` equals `primaryHead`.

  Run it with `pnpm --filter @pi-gui/desktop run test:core:lifecycle-setup-offer --grep "<name>"`, and run the whole spec file. Commit and push.

## 6. Close

- [ ] 6.1 Run every `Verified by` command in `specs/lifecycle-setup/spec.md`. All must pass. Run `pnpm format:check` on the changed files. Review the diff for leftovers. Commit and push.

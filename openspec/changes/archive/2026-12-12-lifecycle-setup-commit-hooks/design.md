## Context

`setUpLifecycle` in `plugins/lifecycle/src/setup.ts` runs a preflight, maybe `openspec init`, writes the instruction files, then runs `git add -- <changed>` and `git commit -m ... -- <changed>`. Two callers in `plugins/lifecycle/extensions/lifecycle.ts` run it:

- `offerSetup`, the first-run card (`ctx.ui.select`). It runs inside the `before_agent_start` handler, so the run waits while the card is open.
- The `lifecycle_setup` tool (`ctx.ui.confirm`, then the setup).

The preflight already makes sure that `openspec/`, every `AGENTS.md` and every `CLAUDE.md` are clean before anything changes. So after a failed commit, `HEAD` holds the exact state before the setup for every path in `changed`.

Today a failure in `offerSetup` only adds a prompt section that asks the agent to report it. The run then goes on, and the agent can start on the task.

## Decisions

### 1. Blank line before the end marker

`LIFECYCLE_SECTION` ends with `...code.\n\n<!-- lifecycle:end -->` instead of `...code.\n<!-- lifecycle:end -->`. Nothing else in the text changes. `withSection` stays as it is.

The test checks the generated `AGENTS.md` with the Prettier API (`import * as prettier from "prettier"`, `await prettier.check(text, { parser: "markdown" })`), with default options. Prettier 3.9.8 is a root dev dependency, so Node finds it from `plugins/lifecycle/test/` after `pnpm install`.

### 2. Rollback with one `git restore`

When `git commit` exits non-zero, the setup runs:

```
git restore --source=HEAD --staged --worktree -- <changed>
git clean -fdq -- <changed>
```

`restore` puts the index and work tree back to `HEAD` for every changed path. A path that is staged but not in `HEAD` (a new `AGENTS.md`, new `openspec/` files) is removed. A `CLAUDE.md` that became a symlink is a regular file again. `clean` removes untracked files a hook may have left in those paths. It has no `-x`, so ignored files stay.

`SetupResult` gets `rolledBack: boolean`. It is `true` only on this path. The report reads `The setup commit failed, so the setup was undone and nothing changed.`, then the commit's output (`output(commit)`, the last 8 lines), then any notes.

### 3. `skipHooks` input

`setUpLifecycle(setup: { dir: string; skipHooks?: boolean }, exec)`. With `skipHooks: true`, the commit runs as `git commit --no-verify -m ... -- <changed>`. `--no-verify` skips the `pre-commit` and `commit-msg` hooks.

### 4. The setup failure state

`lifecycle.ts` keeps one value per thread, in memory: `let setupFailure: SetupResult | undefined`. It is set when a setup failed and the user neither recovered nor opted out. It is cleared when a setup succeeds or the user opts out.

While `setupFailure` is set:

- **Status line.** `showStatus(ctx, failedStatus(setupFailure.report))`. `failedStatus(report)` returns `Lifecycle setup failed: <first line of report>`.
- **Tool block.** The `tool_call` handler, as its first check, returns `{ block: true, terminate: true, reason: SETUP_FAILED_BLOCK }` for every tool except `lifecycle_setup`. `SETUP_FAILED_BLOCK` says the lifecycle setup failed, and that the agent does no task work and waits for the user. `terminate: true` makes pi end the turn after the blocked batch.
- **Every later run.** In `before_agent_start`, before the first-run offer: with a UI, the run is held on the recovery card (decision 5). Without a UI, the run gets the section `setupFailedSection(report)` and the tools stay blocked.

### 5. One recovery helper

`async function recover(ctx, dir, failure: SetupResult, signal): Promise<{ result?: SetupResult; optedOut: boolean }>`. It loops:

1. Show `ctx.ui.select(recoveryQuestion(failure.report), options, { signal })`. The options are `RETRY_OPTION` ("Retry setup"), then `SKIP_HOOKS_OPTION` ("Commit without hooks") only when `failure.rolledBack`, then `CONTINUE_OPTION` ("Continue without the lifecycle", the existing constant). No `askUser`, so the card always goes to the user, never to a workflow agent.
2. `RETRY_OPTION`: run `setUpLifecycle({ dir }, exec)`. `SKIP_HOOKS_OPTION`: run `setUpLifecycle({ dir, skipHooks: true }, exec)`. If it is ok, return `{ result, optedOut: false }`. If not, set `failure` to the new result and go to step 1.
3. `CONTINUE_OPTION`: return `{ optedOut: true }`.
4. Any other answer (the card was closed, the run was stopped, or the user typed a reply): return `{ optedOut: false }`.

Its callers:

- **First run (`offerSetup`).** After a failed `setUpLifecycle`, set `setupFailure` and the status line, then call `recover`. Success: clear `setupFailure` and run the existing success path (fast-forward, assign the lead role, or "next thread"). Opt-out: clear `setupFailure`, show `OFF_STATUS`, and return a notice. The run goes on without the lifecycle. Neither, the user did not choose: keep `setupFailure` and call `ctx.abort()` without awaiting it, then return. The run ends before the model is called.
- **A later run with `setupFailure` set and a UI.** `before_agent_start` calls `recover` with the stored failure, then handles the result as on the first run.
- **The `lifecycle_setup` tool.** After the confirm card, run `setUpLifecycle`. On failure: set `setupFailure`, and with a UI call `recover`. Success: clear the state and return today's success text. Opt-out: clear the state and return `The user chose to continue without the lifecycle.` Otherwise, the tool returns `setupFailedSection(report)`: the failure, the order to stop and do no task work, and the recovery steps. The tool block ends the turn.

Opting out on the recovery card remembers no decline. The user wanted the setup, so the next thread offers it again.

Texts, in `setup.ts` next to the other card texts:

- `RETRY_OPTION = "Retry setup"`, `SKIP_HOOKS_OPTION = "Commit without hooks"`.
- `recoveryQuestion(report)` returns the heading `Lifecycle setup failed. The lifecycle stays off until you choose.`, a blank line, the report in a fenced code block, a blank line, then one line per option: "Retry setup" runs the setup again after you fixed the cause; "Commit without hooks" runs it again with `git commit --no-verify`; "Continue without the lifecycle" lets the agent work on your request without the lifecycle. The first line is the card heading. The rest is its context, as in `ask_user` cards.
- `setupFailedSection(report)` returns `# Lifecycle setup failed`, the report, and: do not work on the user's request; tell the user what failed and how to recover: fix the cause and ask for `lifecycle_setup` again, or open the thread in pi-gui and choose on the recovery card; then end the turn.

The recovery card shows after any failure: preflight, missing `openspec`, failed `openspec init`, or failed commit. It offers "Commit without hooks" only after a failed commit that was undone. Telling a hook failure from other commit failures would need hook discovery (`core.hooksPath`, Husky), and nobody asked for it.

### 6. Why abort, not only a prompt

`before_agent_start` cannot cancel a run (`BeforeAgentStartEventResult` has only `message` and `systemPrompt`). But pi supports an abort requested during `before_agent_start`. In `@earendil-works/pi-coding-agent` `dist/core/agent-session.js`, `abort()` sets `_agentRunAbortRequested` while the run is active (line 2112). `_handleAgentEvent` aborts the agent on `agent_start` when that flag is set, "awaited before the first request" (line 782). So the model gets no turn. `ctx.abort()` is `abort(): void` in the extension types, and the handler does not await it, so it cannot deadlock on `waitForIdle`.

The tool block covers the case where a run still reaches the model: tool calls after a failed `lifecycle_setup` in the same run, and runs without a UI.

## Spikes

All run in `/tmp/spike-hooks`, outside the worktree, with git 2.54.0, Node 26.4.0 and Prettier 3.9.8.

1. **Prettier on the generated text,** imported from `setup.ts`. With the current `LIFECYCLE_SECTION`, `prettier.check` returns `false` for a fresh file (`# Agent instructions\n\n<section>\n`) and for one appended to a clean file. With a blank line before the end marker, it returns `true` for both.
2. **Rollback.** The repo had a regular `CLAUDE.md`, a tracked `openspec/specs/a/spec.md`, and a pre-commit hook that prints a message and exits 1. Emulated the setup: new `openspec/config.yaml`, changed `spec.md`, new `AGENTS.md`, `CLAUDE.md` replaced by a symlink, `git add`, `git commit`. The commit failed with the hook message. Status showed `A AGENTS.md`, `T CLAUDE.md`, and `A`/`M` under `openspec/`. After `git restore --source=HEAD --staged --worktree -- openspec AGENTS.md CLAUDE.md`:
   - status was clean;
   - `AGENTS.md` was gone;
   - `CLAUDE.md` was a regular file with the old text;
   - `spec.md` had the old text;
   - there were no new `openspec/` files.

   An ignored `openspec/local.txt` survived both `restore` and `git clean -fdq -- <paths>`. `restore` exits 0 even though `AGENTS.md` is not in `HEAD`.

3. **`--no-verify`.** The same emulated setup, committed with `git commit --no-verify`, exits 0 past the failing hook.
4. **Repo with no commit.** `git restore --source=HEAD` exits 128 and leaves the files staged.
5. **Abort during `before_agent_start`.** Read the pi source cited in decision 6. Not run in a spike. The unit test proves that the extension calls `ctx.abort()`. The Electron test proves that no assistant reply appears while the recovery card is open and after it closes.

## Risks

- A hook that changes files outside the setup's paths is not undone. Hooks like lint-staged restore their own changes. Other files are out of scope.
- A repository with no commit yet has no `HEAD`, so the rollback fails there (spike 4). This change does not handle that case.
- `setupFailure` lives in memory. After the app restarts, the thread shows "Lifecycle off" again and is not blocked. Nobody asked for this to survive a restart.

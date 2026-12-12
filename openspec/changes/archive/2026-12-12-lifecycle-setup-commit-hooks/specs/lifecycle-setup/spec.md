## ADDED Requirements

### Requirement: The generated lifecycle section is Prettier-clean

The root `AGENTS.md` that the setup writes SHALL pass `prettier --check` with default options when the file is new, and when the section is appended to a file that passed before.

#### Scenario: Prettier accepts the generated AGENTS.md

- **WHEN** the setup runs in a project without `AGENTS.md`, and in a project whose root `AGENTS.md` passes `prettier --check`
- **THEN** in both projects the committed root `AGENTS.md` passes `prettier --check` with the markdown parser and default options
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "the generated AGENTS.md passes prettier check, new and appended"`

### Requirement: A failed setup commit is undone

When the setup's `git commit` fails, for example because a hook rejects it, the setup SHALL undo everything it wrote and staged, so the primary checkout is exactly as before the setup. The result SHALL say the commit failed and the setup was undone, and SHALL show the commit's output. Running the setup again SHALL work.

#### Scenario: A hook rejects the commit

- **WHEN** the primary checkout has a pre-commit hook that prints a message and exits 1, a root `AGENTS.md` with its own text, a regular `CLAUDE.md`, a tracked `openspec/` folder without `config.yaml`, and an unrelated staged file, and the setup runs
- **THEN** the result is not ok and contains the hook's message, `HEAD` is unchanged, `git status --porcelain --untracked-files=all` prints the same as before, `AGENTS.md`, `CLAUDE.md` (still a regular file) and every file under `openspec/` have their old content, and no new file exists under `openspec/`; after the hook is removed, running the setup again commits it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "a commit rejected by a hook undoes the setup so a retry works"`

### Requirement: A failed setup holds the thread until the user recovers or opts out

After any setup failure, the thread SHALL show "Lifecycle setup failed: " and what failed in its status line, and the agent SHALL NOT work on the user's request until a recovery succeeds or the user chooses "Continue without the lifecycle". With a UI, a recovery card SHALL hold the run and offer the recovery steps. Hooks SHALL be skipped only when the user chooses "Commit without hooks".

#### Scenario: Retry after fixing the cause

- **WHEN** the primary checkout has an untracked root `AGENTS.md`, the user chooses "Set up OpenSpec and the lifecycle (recommended)" on the first-run card, then deletes that file and chooses "Retry setup"
- **THEN** while the recovery card is open the run has not started, the status line reads "Lifecycle setup failed: " followed by the first line of the failure report, and the card's options are "Retry setup" then "Continue without the lifecycle" and its text names `AGENTS.md`; after "Retry setup" the primary checkout has a new setup commit and the thread continues as the task lead in stage discuss
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "a failed setup holds the run on a recovery card and Retry setup recovers"`

#### Scenario: Commit without hooks from the recovery card

- **WHEN** the primary checkout has a pre-commit hook that exits 1, the user chooses the setup on the first-run card, and then chooses "Commit without hooks"
- **THEN** the recovery card's options were "Retry setup", "Commit without hooks", "Continue without the lifecycle" and its text had the hook's message, the primary checkout has a new setup commit, and the thread continues as the task lead in stage discuss
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "after a hook rejects the setup commit, Commit without hooks on the recovery card commits it"`

#### Scenario: Closing the recovery card stops the agent

- **WHEN** the primary checkout has a pre-commit hook that exits 1, the user chooses the setup on the first-run card, and the recovery card closes without an answer, and then the user sends a second message
- **THEN** the first run called `ctx.abort()` before its `before_agent_start` finished, the status line still reads "Lifecycle setup failed: ", a `bash` or `edit` tool call is blocked with `terminate: true` while `lifecycle_setup` is not blocked, `HEAD` and `git status --porcelain --untracked-files=all` are unchanged, no decline is remembered, and the second message shows the recovery card again before its run starts
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "closing the recovery card aborts the run, blocks tools and asks again on the next message"`

#### Scenario: Continue without the lifecycle is an explicit opt-out

- **WHEN** the primary checkout has a pre-commit hook that exits 1, the user chooses the setup on the first-run card, and then chooses "Continue without the lifecycle" on the recovery card
- **THEN** the run goes on with the lifecycle-off section and without `ctx.abort()`, tool calls are not blocked, the status line reads "Lifecycle off: no OpenSpec in this project", `HEAD` and `git status --porcelain --untracked-files=all` are unchanged, and no decline is remembered
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "Continue without the lifecycle on the recovery card lets the run go on without skipping hooks"`

#### Scenario: Recovery from the lifecycle_setup tool

- **WHEN** the primary checkout has a pre-commit hook that exits 1, an agent calls `lifecycle_setup`, the user confirms, and then chooses "Commit without hooks" on the recovery card
- **THEN** the primary checkout has a new setup commit and the tool result names the committed files
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "after a hook rejects the setup commit, Commit without hooks in the lifecycle_setup tool commits it"`

#### Scenario: A failed lifecycle_setup tells the agent to stop

- **WHEN** the primary checkout has a pre-commit hook that exits 1, and `lifecycle_setup` runs once in a thread without a UI and once in a thread with a UI where the recovery card closes without an answer
- **THEN** in both threads no setup commit is made, `git status --porcelain --untracked-files=all` is unchanged, the tool result contains the hook's message, tells the agent not to work on the user's request and names `lifecycle_setup` as the way to retry, and a later `bash` tool call is blocked with `terminate: true`; the thread without a UI shows no card, and its next run's system prompt has the "Lifecycle setup failed" section
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "a failed lifecycle_setup tells the agent to stop and blocks its tools"`

#### Scenario: The failed state on the real app surface

- **WHEN** the desktop app opens a thread in a task worktree whose primary checkout has a pre-commit hook that exits 1, the user chooses the setup on the first-run card, presses Stop on the recovery card, sends a second message, and chooses "Continue without the lifecycle"
- **THEN** the recovery card shows "Retry setup", "Commit without hooks", "Continue without the lifecycle", the status dock reads "Lifecycle setup failed: " before the opt-out, no assistant reply appears before the opt-out, the second message shows the recovery card again, and after the opt-out the scripted reply appears, the dock reads "Lifecycle off: no OpenSpec in this project", and the primary checkout's `HEAD` is unchanged
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:lifecycle-setup-offer --grep "a failed setup shows Lifecycle setup failed and holds the thread until the user opts out"`

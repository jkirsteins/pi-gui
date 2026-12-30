## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once if the worktree has no `node_modules`. Open a draft pull request with `--base jk` at the first push.
- [x] 0.2 Read `design.md`. Change only the four test files it names and the two spec lines of task 2.5.

## 1. Repair the shared setup

- [x] 1.1 In `apps/desktop/tests/helpers/electron-app.ts`, end `seedAgentDir` with `await seedGpt5Model(agentDir);`. Keep `seedGpt5Model` exported and leave its existing callers alone.
- [x] 1.2 Run the first two `Verified by` commands of `specs/desktop-test-model/spec.md`. Both fail without 1.1.
- [x] 1.3 In `apps/desktop/tests/core/sidebar-model-mark.spec.ts`, add one line to the `models.json` that `launch()` writes, after the `anthropic` provider. Keep the rest of the list as it is:

  ```diff
             },
  +          openai: { models: [{ id: "gpt-5", name: "GPT-5" }] },
           },
  ```

  Run the `Verified by` command of "A test with its own model list defines the GPT-5 it needs" in `specs/desktop-test-model/spec.md`. It fails without this line.

## 2. Remove five tests and keep their checks

- [x] 2.1 In `apps/desktop/tests/core/composer-responsive-actions.spec.ts`, extend "a held send shows progress and a second send runs nothing". After the check that the composer shows "second message", and before the send handler is released, do this for `/tree ` (no slash menu shows) and then `/tree` (the slash menu shows): fill it, check the slash menu, press Enter, `ping(window)`, then check that `tree-modal` has count 0, the composer still shows the text, and main's send handler was called once. Then fill "second message" again.
- [x] 2.2 In the same file, extend "an older failed send and a newer rejected send". The alert does not contain "Error invoking remote method". At the end of the test, click the alert's Dismiss button and check that `actionErrors(window)` has count 0.
- [x] 2.3 In the same file, remove these four tests: "a pending send does not run a local /tree command", "a pending send does not run a command from the slash menu", "a rejected send keeps its text and shows the error under the composer", "a newer rejected send does not replace text the user retyped". Remove no other test.
- [x] 2.4 In `apps/desktop/tests/core/stop-running-prompt.spec.ts`, remove the `/tmp/notes.md summarise this file` entry of `pendingPrompts` and the comment above it.
- [x] 2.5 In `openspec/specs/composer-send/spec.md`, two `Verified by` lines still name removed tests. Change only these lines, because the archive comes after the checks: the line of "A rejected send keeps its text and shows the error under the composer" gets the command of the same scenario in this change's `specs/composer-send/spec.md`. The line of "A newer rejected send does not replace text the user retyped" gets the command of "A failed send does not replace text the user typed" there. Nothing to change: `jk` has since removed all `Verified by` lines from the main specs.
- [x] 2.6 Run every `Verified by` command of `specs/composer-send/spec.md`, and the one of "The five redundant send tests are gone and nothing points at them" in `specs/desktop-test-model/spec.md`.

## 3. Check

- [x] 3.1 Run these core test files: composer-responsive-actions, composer-draft-sync, composer-draft-flush, model-change-keeps-draft, extension-draft-actions, stop-running-prompt, composer-controls, enabled-model-globs, extensions, model-scope-toggle, tree-command, sidebar-model-mark. Run a failed test again alone before you call it a failure: a busy machine causes quit timeouts. One test may fail for TASK-473.35: tree-command "opens /tree from the composer, navigates branches, and blocks it on the new-thread surface". Every other test in these files must pass.
- [x] 3.2 Run the baseline checks in `docs/ci-baseline.md`. Look for imports and helpers that the removed tests leave unused. Commit and push.

## Context

- `seedAgentDir` in `apps/desktop/tests/helpers/electron-app.ts` writes `auth.json` and `settings.json`. It names `openai/gpt-5` as the default model and enables `openai/gpt-5` and `openai/gpt-4o`.
- `launchDesktop` calls it when a test passes no `agentDir`.
- Pi 1.12's own `openai` list has `gpt-4o`, but not `gpt-5`.
- `seedGpt5Model` in the same file writes a `models.json` that defines `openai/gpt-5`. Three test files call it today.
- `INHERITED_APP_ENV_VARS` in the same file already removes `PI_MODEL` and `PI_PROVIDER` from the test app's environment.

## Goals / Non-Goals

**Goals:**

- Every test on the default setup gets a model that can send.
- Remove exactly five tests, and lose no rule that the app must keep.

**Non-Goals:**

- App code, CI workflows and packaged-app tests.
- Core tests that fail for another cause.
- Removing the `seedGpt5Model` calls that tests already have. They are harmless, and #311 adds two more.

## Decisions

1. **`seedAgentDir` ends with `await seedGpt5Model(agentDir)`, for all options.** One line repairs all callers. `seedGpt5Model` stays exported.
   - Rejected: name a model that pi lists today, such as `gpt-6.2-sol`. The setup breaks again when pi drops it, and many tests look for "GPT-5".
   - Rejected: define `gpt-4o` too. Pi still lists it. Add it when that changes.
2. **A test's own model list wins.** Tests and helpers that need their own list write `models.json` after `seedAgentDir`, which replaces the file. No option is needed.
3. **No code for `PI_MODEL` and `PI_PROVIDER`.** The helper already removes them. One scenario runs a test with both set to a wrong model.
4. **The five removed tests, and what checks their rule afterwards:**

   | Removed test | Rule is checked by |
   | --- | --- |
   | `composer-responsive-actions`: "a pending send does not run a local /tree command" | "a held send shows progress and a second send runs nothing" (extended) |
   | `composer-responsive-actions`: "a pending send does not run a command from the slash menu" | the same test (extended) |
   | `composer-responsive-actions`: "a rejected send keeps its text and shows the error under the composer" | "an older failed send and a newer rejected send" (extended) |
   | `composer-responsive-actions`: "a newer rejected send does not replace text the user retyped" | Rust test `a_failed_send_is_kept_when_its_text_cannot_go_back` in `crates/pi-client-wasm/tests/client_core.rs` |
   | `stop-running-prompt`: the `/tmp/notes.md summarise this file` variant | `tests/unit/composer-submit-dispatch.spec.ts` |

5. **The prefix and Dismiss checks go into "an older failed send and a newer rejected send".** There the request to main really rejects, so Electron adds its prefix. In "a send that fails after the thread showed running still shows its error", main answers with a state that holds the error, so a prefix check there could never fail.
6. **A search checks that the five tests are gone.** It leaves out `openspec/changes`, where this change and archived ones name them. Its patterns are written so that they do not match themselves, because the scenario becomes part of `openspec/specs`. The accepted `composer-send` spec names two of the tests until the archive, so the implementer changes those two lines together with the removal. The archive then writes the final text.
7. **No scenario counts the tests in a file.** #311 adds a test to `composer-responsive-actions.spec.ts`.

## Risks / Trade-offs

- [A case loses its check] The user changes the text and types back exactly the text that an older failed send had put back. `may_restore` in `crates/pi-client-core/src/outgoing.rs` handles it with an edit count. The Rust test covers different typed text, not this case. The user chose this cut.
- [A core test that expected no GPT-5 changes] The spike ran the core tests on the shared setup with the repair. See "Spike results".
- [#311 merges first] Both change `composer-responsive-actions.spec.ts`. Merge `jk`, keep #311's new test and its setup call, and apply the same removals.

## Review bar

The scenario checks prove:

- A thread on the default test setup can send, in the running app.
- The default model is GPT-5 when the shell sets `PI_MODEL` and `PI_PROVIDER` to a model that does not exist.
- A held send blocks a second message, a typed `/tree` command and the slash menu.
- A rejected send keeps its text, shows its error without Electron's prefix, and the error can be dismissed.
- Text the user typed stays when a send fails. A Rust test checks this on the window's core, not in the running app.
- The five redundant tests are gone, and no tracked file outside `openspec/changes` names them. A search of the repository checks this, without the app.

The checks leave out:

- Text that the user retyped to equal an older failed send's text. See Risks.
- That no other test is removed. The reviewer reads this in the diff.
- The other core tests on the shared setup. No scenario covers them. The spike ran them with the repair, and the repair broke none (see "Spike results"). Task 3.1 runs the files that this cause broke again. The fork's CI does not run core tests.
- Core tests that fail for another cause.

## Spike results

Run on commit 79efa467f (`jk`), on a very busy machine. The repair, the removals and the added checks were in a copy. "Before" is an unchanged copy.

| Run | Before | After |
| --- | --- | --- |
| Ten files of task 3.1 (all but `tree-command`) | 23 of 57 tests fail | all 52 pass |
| `tree-command` | fails | passes |
| The composer-responsive-actions, composer-controls and model-change-keeps-draft files, with a wrong `PI_MODEL` and `PI_PROVIDER` | not run | all 13 pass |
| 77 more core files on the shared setup, all finished | only the failures were run | 402 of 405 tests pass |
| The other core files on the shared setup | only the failures were run | 12 tests fail |

- **The repair breaks no test.** 15 tests fail with it. All 15 also fail without it.
- `smoke` "boots an existing workspace and starts a new thread through the real UI" failed once with the repair, in the run with three workers, and passed alone. Without the repair it fails, because Start thread stays disabled.
- Under heavy load Electron can take minutes to quit (TASK-466). The test helper then throws while it closes the app, and that error hides the test's own result. For these results the copies logged a slow quit and did not throw, so every test ran to its own end. Earlier results that a slow quit had hidden were run again this way.

Tests that fail with the repair, for another cause:

| Test file | Test | What it shows |
| --- | --- | --- |
| `mentions-diff` | "shows workspace file mentions from the composer and inserts the selected file" | 10 menu items, 8 expected |
| `mentions-diff` | "toggles the diff panel from the keyboard shortcut and renders changed files on the right" | 2 top bar icons, 1 expected |
| `sidebar-nav` | "sidebar shows only new thread, scheduled and settings" | "New project" is second in the sidebar |
| `new-thread-process` | "New thread starts on Lifecycle again when the app returns to it after archiving a finished task" | no "Archive task" button |
| `new-thread-start` | "a held worktree start opens at once with its steps, then the thread opens and gets its reply" | the text "scripted-test:scripted" is missing |
| `real-auth-contract` | "default desktop launches keep real-auth mode disabled and seed fake auth in a temp agent dir" | `auth.json` has no OpenAI key after the start |
| `review-turns` | "Last turn captures actual tool edits and a response pins its own saved comparison" | the open thread's row shows "unseen" |
| `sidebar-child-activity` | "a parent names its running workers on its backlog line" | "1 helper", "Implementer, 2 helpers" expected |
| `sidebar-model-mark` | "a child thread's mark follows a model change" | no "OpenAI - GPT-5 - API key" button after the change |
| `quiet-notifications` (TASK-527) | "a worker's failed run sends nothing" | a notification is sent |
| `quiet-notifications` (TASK-527) | "a worker's dialog sends nothing but stays in the worker thread" | a notification is sent |
| `extension-custom-messages` (TASK-533) | "extension custom messages show like terminal pi, live and after relaunch" | the open thread's row shows "unseen" |
| `extension-continuation` (TASK-533) | "keeps no-tool continuation replies separate and completes only after settlement" | the open thread's row shows "unseen" |
| `extensions-dialogs` (TASK-533) | "renders extension dialogs in the Electron surface and routes responses back to the session" | the text "Approve this change." is missing |
| `sidebar-quick-answers` (TASK-533) | "merge from the sidebar joins the merge queue and closes the card" | no row in the merge queue |

- `extensions-dialogs` fails without the repair at an earlier step, because Send is disabled. With the default model set to `gpt-4o` and without the repair, it fails on the same missing text. So the repair does not cause it.
- The search for the five removed tests was run in a clone: it fails before the change (7 hits), passes after the removal and task 2.5, and passes after `openspec archive`.

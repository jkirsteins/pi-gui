## Context

- `seedAgentDir` in `apps/desktop/tests/helpers/electron-app.ts` writes `auth.json` and `settings.json`. It names `openai/gpt-5` as the default model and enables `openai/gpt-5` and `openai/gpt-4o`.
- `launchDesktop` calls it when a test passes no `agentDir`.
- Pi 1.12's own `openai` list has `gpt-4o`, but not `gpt-5`.
- `seedGpt5Model` in the same file writes a `models.json` that defines `openai/gpt-5`. Five test files call it today.
- `INHERITED_APP_ENV_VARS` in the same file already removes `PI_MODEL` and `PI_PROVIDER` from the test app's environment.

## Goals / Non-Goals

**Goals:**

- Every test on the default setup gets a model that can send.
- Remove exactly five tests, and lose no rule that the app must keep.

**Non-Goals:**

- App code, CI workflows and packaged-app tests.
- Core tests that fail for another cause.
- Removing the `seedGpt5Model` calls that tests already have. They are harmless.

## Decisions

1. **`seedAgentDir` ends with `await seedGpt5Model(agentDir)`, for all options.** One line repairs every caller that does not write its own model list. `seedGpt5Model` stays exported.
   - Rejected: name a model that pi lists today, such as `gpt-6.2-sol`. The setup breaks again when pi drops it, and many tests look for "GPT-5".
   - Rejected: define `gpt-4o` too. Pi still lists it. Add it when that changes.
2. **A test's own model list wins.** Tests and helpers that need their own list write `models.json` after `seedAgentDir`, which replaces the file. No option is needed. A test with its own list that needs GPT-5 defines GPT-5 in that list. `sidebar-model-mark` "a child thread's mark follows a model change" needs this and lacks it, so its list gets one line. The runs found no other such test: see the 39 files under "Spike results".
3. **No code for `PI_MODEL` and `PI_PROVIDER`.** The helper already removes them. One scenario runs a test with both set to a wrong model.
4. **The five removed tests, and what checks their rule afterwards:**

   | Removed test | Rule is checked by |
   | --- | --- |
   | `composer-responsive-actions`: "a pending send does not run a local /tree command" | "a held send shows progress and a second send runs nothing" (extended) |
   | `composer-responsive-actions`: "a pending send does not run a command from the slash menu" | the same test (extended) |
   | `composer-responsive-actions`: "a rejected send keeps its text and shows the error under the composer" | "an older failed send and a newer rejected send" (extended) |
   | `composer-responsive-actions`: "a newer rejected send does not replace text the user retyped" | Rust test `a_failed_send_is_kept_when_its_text_cannot_go_back` in `crates/pi-client-wasm/tests/client_core.rs` |
   | `stop-running-prompt`: the `/tmp/notes.md summarise this file` variant | `tests/unit/composer-submit-dispatch.spec.ts`, only for the function `composerSubmitNeedsSenderView`; not that main passes the thread's commands into it |

5. **The prefix and Dismiss checks go into "an older failed send and a newer rejected send".** There the request to main really rejects, so Electron adds its prefix. In "a send that fails after the thread showed running still shows its error", main answers with a state that holds the error, so a prefix check there could never fail.
6. **A search checks that the five tests are gone.** It leaves out `openspec/changes`, where this change and archived ones name them. Its patterns are written so that they do not match themselves, because the scenario becomes part of `openspec/specs`. The accepted `composer-send` spec no longer has commands that run any of the five, because `jk` has since removed its `Verified by` lines. Two of its scenario headings have nearly the same words as removed tests. "A rejected send keeps its text and shows the error under the composer" stays, because it describes what the app does. "A newer rejected send does not replace text the user retyped" goes at the archive.
7. **No scenario counts the tests in a file.** Other tasks add tests to `composer-responsive-actions.spec.ts`.

## Risks / Trade-offs

- [A case loses its check] The user changes the text and types back exactly the text that an older failed send had put back. `may_restore` in `crates/pi-client-core/src/outgoing.rs` handles it with an edit count. The Rust test covers different typed text, not this case. The user chose this cut.
- [No longer checked] Escape in the slash menu during a pending send. The old step would have passed even if Escape did nothing.
- [No longer checked] A send to an idle thread with an empty composer that main rejects, in the running app. A Rust test covers the text going back.
- [No longer checked] A prompt that starts with a file path, in the running app. The unit test checks only the function `composerSubmitNeedsSenderView`, not that main passes the thread's commands into it.
- [A core test that expected no GPT-5 changes] The spike ran the core tests that the repair reaches. See "Spike results".

## Review bar

The scenario checks prove:

- A thread on the default test setup can send, in the running app.
- The default model is GPT-5 when the shell sets `PI_MODEL` and `PI_PROVIDER` to a model that does not exist.
- A test with its own model list can switch a thread to the GPT-5 that the list defines.
- A held send blocks a second message, a typed `/tree` command and the slash menu.
- A rejected send keeps its text, shows its error without Electron's prefix, and the error can be dismissed.
- Text the user typed stays when a send fails. A Rust test checks this on the window's core, not in the running app.
- The five redundant tests are gone, and no tracked file outside `openspec/changes` names them. A search of the repository checks this, without the app.

The checks leave out:

- Text that the user retyped to equal an older failed send's text. See Risks.
- Escape in the slash menu during a pending send. The old step would have passed even if Escape did nothing.
- A send to an idle thread with an empty composer that main rejects, in the running app. A Rust test covers the text going back.
- A prompt that starts with a file path, in the running app. The unit test checks only the function `composerSubmitNeedsSenderView`, not that main passes the thread's commands into it.
- That no other test is removed. The reviewer reads this in the diff.
- The other core tests on the shared setup. No scenario covers them. The spike ran those that the repair reaches, and the repair broke none (see "Spike results"). Task 3.1 runs the files that this cause broke again. The fork's CI does not run core tests.
- Core tests that fail for another cause.

## Spike results

Run on commit 79efa467f (`jk`), on a very busy machine. The repair, the removals and the added checks were in a copy. "Before" is an unchanged copy.

| Run | Before | After |
| --- | --- | --- |
| Ten files of task 3.1 (all but `tree-command`) | 23 of 57 tests fail | all 52 pass |
| `tree-command` "opens /tree from the composer, navigates branches, and blocks it on the new-thread surface" | fails | passes in some runs, fails in others (TASK-473.35) |
| The composer-responsive-actions, composer-controls and model-change-keeps-draft files, with a wrong `PI_MODEL` and `PI_PROVIDER` | not run | all 13 pass |
| 77 more core files on the shared setup, all finished | only the failures were run | 402 of 405 tests pass |
| The other core files that the first runs covered | only the failures were run | 12 tests fail, `sidebar-model-mark` among them |
| `task-pills` | 4 of 10 tests fail | the same 4 fail |
| 39 more core files with their own model list or agent folder | only the failures were run | 276 of 291 tests pass, 15 fail; alone, 11 of the 15 fail every time |
| `sidebar-model-mark`, with GPT-5 also in its own list | "a child thread's mark follows a model change" fails | all 6 tests pass |

- **The shared repair breaks no test in these runs.** 30 tests fail with it. All 30 also fail without it. The line in `sidebar-model-mark` repairs one of them, so 29 remain. Two more tests fail in some runs: `tree-command` and one `runtime-process` test.
- `sidebar-model-mark` "a child thread's mark follows a model change" failed for the missing GPT-5, because its own list replaces the shared one. Four runs of the test: without the repair and the line it fails, with only the repair it fails, with only the line it passes, with both it passes.
- The 39 files: 38 replace `models.json` after the shared setup, and `session-lease` does not call `seedAgentDir`. All 291 tests ran, with the repair and the line in `sidebar-model-mark`, on two workers.
  - None of the 11 tests that fail every time lacks GPT-5. At the end of the test no thread was on GPT-5, and the app did not show "Selected model unavailable". With a usable GPT-5 added to each test's own list, all 11 still fail. For `session-lease`, which has no default model, GPT-5 was also made the default.
  - `child-completion-notice` "a follow-up sent in answer to the worker's report gets a notice", `disk-space` "a worktree start waits for disk space and goes on when space returns" and `thread-pause` "pause and quit waits for the step, and the tree comes back paused with its queue" failed in the parallel run and passed alone, with and without the repair.
  - `runtime-process` "a thread message held by Stop goes with the next run after a crash" failed in the parallel run and once alone, then passed 15 times with the repair. Without the repair it passed 16 of 16 times. The repair does not change what the app gets in this test: its setup writes the same `auth.json`, `models.json` and `settings.json` with and without it.
- `tree-command` "opens /tree from the composer, navigates branches, and blocks it on the new-thread surface" with the repair: in the trial copy it passed once, then failed 2 of 5 times. In the implementer's runs it failed 3 of 3 times on 79efa467f and 2 of 3 times on de7e6a931. The old branch's text stays on screen after `/tree`. TASK-473.35 tracks it.
- `smoke` "boots an existing workspace and starts a new thread through the real UI" failed once with the repair, in the run with three workers, and passed alone. Without the repair it fails, because Start thread stays disabled.
- Under heavy load Electron can take minutes to quit (TASK-466). The test helper then throws while it closes the app, and that error hides the test's own result. For these results the copies logged a slow quit and did not throw, so every test ran to its own end. Earlier results that a slow quit had hidden were run again this way.

With the repair and the line in `sidebar-model-mark`, 29 tests still fail and 2 fail in some runs. The missing GPT-5 is not what stops them:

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
| `task-pills` | "the pills follow the task's live threads" | the two helper pills are missing |
| `task-pills` (TASK-505) | "a running worker's pill shows the spinner" | the Lead pill shows "unseen", "none" expected |
| `task-pills` | "a worker and a helper are read-only, and chat with lead returns" | the helper pill is missing |
| `task-pills` | "pills show each thread's vendor mark" | the helper pill has no mark |
| `quiet-notifications` (TASK-527) | "a worker's failed run sends nothing" | a notification is sent |
| `quiet-notifications` (TASK-527) | "a worker's dialog sends nothing but stays in the worker thread" | a notification is sent |
| `extension-custom-messages` (TASK-533) | "extension custom messages show like terminal pi, live and after relaunch" | the open thread's row shows "unseen" |
| `extension-continuation` (TASK-533) | "keeps no-tool continuation replies separate and completes only after settlement" | the open thread's row shows "unseen" |
| `extensions-dialogs` (TASK-533) | "renders extension dialogs in the Electron surface and routes responses back to the session" | the text "Approve this change." is missing |
| `sidebar-quick-answers` (TASK-533) | "merge from the sidebar joins the merge queue and closes the card" | no row in the merge queue |
| `archived-schedules-removed` | "archive_child_threads deletes the archived child's schedules" | "Cannot bind a scheduled task to an archived thread." |
| `babysitter-merge-refresh` | "a babysitter wake-up makes the idle lead Ready and offers the merge card" | the title stays "[CI] Ship it", "[Ready] Ship it" expected |
| `lag-probe` | "a block during startup is attributed to its startup section" | 0 ms for `startup.store`, at least 300 expected |
| `epic-workflow` (TASK-522) | "a task worktree thread runs its project's epic as a workflow" | the card asks "Does this capture what you want?", not "Run TASK-1 as a workflow?" |
| `question-card-reply` | "a reply answers the question when the app shows the thread idle" | no "blue" button |
| `remote-api` | "a phone archives a thread with the thread it started and is refused an unknown or archived thread" | the window shows "threads", "new-thread" expected |
| `runtime-process` | "a family runtime crash leaves shared MCP servers and other families' calls working" | "No runtime process holds Shared A" |
| `session-lease` | "a thread's lease is held by its runtime process and blocks a second pi-gui" | no "This session is currently open in another pi instance" error |
| `shared-mcp-servers` | "a per-project server runs once per project with worktrees included" | no "Continue without the lifecycle" button |
| `shared-mcp-servers` | "a thread's backlog tools run the bundled backlog" | no result of the `task_list` tool reaches the model |
| `task-summary` | "unknown and none look different" | one task or stage row, none expected |
| `tree-command` (TASK-473.35), some runs | "opens /tree from the composer, navigates branches, and blocks it on the new-thread surface" | the old branch's text stays after `/tree` |
| `runtime-process`, some runs | "a thread message held by Stop goes with the next run after a crash" | the held message is not in the next request |

- TASK-364 tracks the failures in the table that name no other task.
- `new-thread-start` still fails with GPT-5 in the test's own list.
- `task-pills` already defines GPT-5 in its own list for the test that needs it. One more GPT-5 entry in its rig does not help.
- `extensions-dialogs` fails without the repair at an earlier step, because Send is disabled. With the default model set to `gpt-4o` and without the repair, it fails on the same missing text. So the repair does not cause it.
- The search for the five removed tests was run in a clone: it fails before the change (7 hits), passes after the removal and task 2.5, and passes after `openspec archive`.

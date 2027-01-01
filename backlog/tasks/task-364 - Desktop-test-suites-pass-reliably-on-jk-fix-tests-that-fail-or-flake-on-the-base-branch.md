---
id: TASK-364
title: >-
  Desktop test suites pass reliably on jk (fix tests that fail or flake on the
  base branch)
status: To Do
assignee: []
created_date: '2026-12-13T17:42:17Z'
updated_date: '2026-12-31T03:00:19Z'
labels:
  - desktop
  - testing
dependencies: []
priority: high
type: bug
ordinal: 437000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: tests that already fail or flake on jk make every task slower. Each lead, designer and babysitter has to prove "this was already broken on jk" before it can trust its own results, and gates and the merge card fail for reasons the task did not cause. This task merges the 17 separate reports filed between 2026-12-06 and 2026-12-13 (merged in the 2026-12-13 backlog trim; the full original text of each is in the notes below).

Fails on jk every time (when filed):
- TASK-123: two test:baseline guard tests ("public Electron helper loads through Playwright...", "Core shards cover each discovered test exactly once...")
- TASK-129: notifications "logs an attention-needed notification and blue dot for a focused different session"
- TASK-327: runtime-process.spec.ts "queued messages go back to the composer after a crash and are not sent"
- TASK-359: epic-workflow.spec.ts "a lead thread shows no card and no waiting mark"
- TASK-281.20: runtime-process.spec.ts "a family runtime crash leaves shared MCP servers and other families' calls working"
- TASK-281.21: workbench-tabs.spec.ts, Settings shortcut does nothing while the terminal has focus (2 tests)
- TASK-281.23: multi-window.spec.ts "projects sender state emissions from the in-flight selection"
- TASK-281.25: unit extension-view-owner.spec.ts "one failed disposer cannot retain another removed view or its connections"

Flaky:
- TASK-259: custom-endpoints "keep legacy managed entries separate from built-in overrides" (about 1 in 10-20)
- TASK-289: sidebar-hierarchy.spec.ts "hidden workers get no shortcut slot" (whole-file runs)
- TASK-281.22: new-thread-composer.spec.ts "new thread routes disabled-model recovery to settings models"
- TASK-78, TASK-111, TASK-190: the app sometimes takes over 30 s to quit in test teardown ("did not finish closing within 30 s"), worse under load. Check first whether quit-promptly-with-open-connections (TASK-62, PR #85) already fixed it.

Test infrastructure causes:
- TASK-281.3: perf:lag-workload --size full fails at startup when the thread list arrives late (sidebar rows 5, expected 8)
- TASK-281.13: helper selectSession returns before the composer accepts typing (since instant thread selection), a likely cause of several flakes
- TASK-358: the shared fake backlog CLI cannot serve "mcp start", so an "MCP servers need attention" card can block the first send. Only epic-workflow.spec.ts has a workaround (makeBacklogMcpHealthy, commit c3de4ba5); move it into tests/helpers/backlog-fixtures.ts.

Re-check each item on current jk first; some may already pass. Fix the cause, not the wait time: no added sleeps or longer timeouts (see TASK-240).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every test listed in the description passes 10 runs in a row on a clean jk checkout, or is removed or rewritten with the reason recorded in this task
- [ ] #2 pnpm check and pnpm test:baseline exit 0 on a clean jk checkout
- [ ] #3 The shared backlog test fixture serves backlog mcp start, so no core test needs its own workaround for the MCP card
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
### TASK-123: Two test:baseline guard tests fail on jk
Found 2026-12-06 by the TASK-116 implementer (PR #23): `pnpm test:baseline` fails two tests, and they fail the same way with the PR's changes stashed, so they are on jk itself: - "the public Electron helper loads through Playwright and the marketing script loader" - "Core shards cover each discovered test exactly once and default to one worker in CI" This makes `pnpm check` fail on every branch, so a task's own breakage cannot be told apart from these. Not yet investigated: check whether CI on jk shows the same failures or whether it is local to the worktree environment.

### TASK-129: Fix failing core test: attention-needed notification and blue dot for a focused different session
The core test `test:core:notifications` "logs an attention-needed notification and blue dot for a focused different session" fails on origin/jk. It expects the sidebar indicator to be "running" but finds "waiting". The implementer of mcp-inline-sign-in-card (PR #14) found it and confirmed it fails the same way on a clean origin/jk worktree, so it was already broken before that change. Reproduce: `pnpm --dir apps/desktop run test:core:notifications -g "logs an attention-needed notification and blue dot for a focused different session"`. Find out whether the test or the sidebar indicator logic is wrong, and fix whichever it is.

### TASK-327: Core test fails on jk: "queued messages go back to the composer after a crash and are not sent"
Found 2026-12-11 by the designer of TASK-204.1 (epic TASK-281) while running the core e2e specs that use the image paste helpers. The test `apps/desktop/tests/core/runtime-process.spec.ts:1374`, "queued messages go back to the composer after a crash and are not sent", failed 2 of 2 runs on unchanged jk at commit 044a94b0. It is not caused by TASK-204.1 and is unrelated to paste or performance. It covers messages queued in a thread when its runtime process crashes: they should return to the composer and not be sent. Either that behaviour regressed on jk, or the test no longer matches the app. Not the same as TASK-271 (a message from another agent to a crashed thread does not reopen it). Risk: CI runs the core suite, so this can turn every pull request red until fixed. To do: run the test on jk, find whether the product or the test is wrong (bisect from the last commit where it passed), fix the cause.

### TASK-359: Fix failing epic-workflow Electron test "a lead thread shows no card and no waiting mark"
The Electron test `a lead thread shows no card and no waiting mark` in `apps/desktop/tests/core/epic-workflow.spec.ts` (line 795) fails on the base branch `jk`. It was noticed while working on PR #119 (backlog repository picker fix, OpenSpec change `backlog-single-repository-list`). Its designer ran every spec that uses the backlog test fixtures: 74 passed and this one failed. It also failed with the `jk` version of `apps/desktop/tests/helpers/backlog-fixtures.ts`, so PR #119 did not cause it. The cause is not known yet. Find out whether the product behaviour (a lead thread shows an approval card or waiting mark it should not) or the test itself is wrong, then fix it.

### TASK-281.20: Core test fails on jk: "a family runtime crash leaves shared MCP servers and other families' calls working"
Found 2026-12-12 during review fixes of PR #102 (TASK-204.7), whose widened regression run covered about 40 core e2e files. The test "a family runtime crash leaves shared MCP servers and other families' calls working" in apps/desktop/tests/core/runtime-process.spec.ts fails every time, and fails the same way on the PR's base commit 2f5136e1 from jk. TASK-204.7 did not cause it. It covers what happens when one thread family's runtime process crashes: shared MCP servers and other families' tool calls must keep working. Either that behaviour regressed on jk or the test no longer matches the app. Related: TASK-327, another runtime-process.spec.ts crash test that fails on jk ("queued messages go back to the composer after a crash and are not sent"). Both may share a cause; consider fixing them together. Risk: CI runs the core suite, so this can keep pull requests red until fixed. To do: run the test on jk, find whether the product or the test is wrong (bisect from the last commit where it passed), fix the cause.

### TASK-281.21: Core test fails on jk: workbench-tabs, Settings shortcut does nothing while the terminal has focus
Found 2026-12-12 by the TASK-204.7 designer (PR #102) while widening its regression check to every core e2e spec that opens Settings, Skills or Extensions. Two tests in apps/desktop/tests/core/workbench-tabs.spec.ts fail every time: the only test in that file that opens Settings, and one other test. They fail the same way on the PR head (887f82a4) and on its base commit from jk (2f5136e1), so PR #102 did not cause them. The file was left out of TASK-204.7's regression check for that reason. Designer's diagnosis: the Settings keyboard shortcut does nothing while the integrated terminal has focus. That may be a real product bug (a shortcut that stops working), not only a stale test. Risk: CI runs the core suite, so this can keep pull requests red until fixed. To do: confirm the diagnosis, decide whether app shortcuts like Settings should work while the terminal has focus, fix the product or the test, and name the commit that introduced the failure.

### TASK-281.23: Core test fails on jk: multi-window "projects sender state emissions from the in-flight selection"
Found 2026-12-12 by the TASK-204.7 designer (PR #102) in its regression run. The test "projects sender state emissions from the in-flight selection" in apps/desktop/tests/core/multi-window.spec.ts fails every time on this machine (expected "Fast target thread", got nothing). It fails the same way on the PR's base commit 2f5136e1 from jk, so PR #102 did not cause it. It passed in an earlier run by the designer, so it may depend on the machine or on load. It covers thread selection across windows (in-flight selection), not settings. It may relate to TASK-204.4 (instant thread selection), which changed how selection is shown before main answers. To do: run it on jk repeatedly, find whether the product or the test is wrong, and fix the cause; name the commit that introduced it.

### TASK-281.25: Unit test fails on jk: extension-view-owner "one failed disposer cannot retain another removed view or its connections"
Found 2026-12-12 by the TASK-204.7 implementer (PR #102) after merging jk and running the full desktop unit suite: 837 passed, 1 failed. The test "one failed disposer cannot retain another removed view or its connections" in apps/desktop/tests/unit/extension-view-owner.spec.ts fails on its own, and the same way on a fresh checkout of origin/jk. PR #102 does not touch that file. The test itself dates from PR #144 (commit 31f517af), so the failure comes from a later change on jk. It is about releasing extension views and their connections when a disposer fails, which is close to TASK-242 (runtime view host keeps old extension view declarations), in flight in the same epic. Check whether a recent jk merge broke it, and coordinate with TASK-242. Risk: a red unit test on jk breaks `pnpm test:desktop-unit` for every task. To do: find the commit that broke it, fix the product or the test.

### TASK-259: Flaky test: custom endpoints keep legacy managed entries separate from built-in overrides
Why: found by the TASK-147 implementer (PR #49). The core test "custom-endpoints: keep legacy managed entries separate from built-in overrides" fails about 1 in 10-20 runs with 1 worker on the TASK-147 branch, also before its last fix round (396681b2); not seen failing on jk. Likely cause: TASK-147's background startup scan refresh runs during setCustomProvider and clears its lastError when no thread is selected. Keeping lastError in that refresh did not fix it (still 1/20), so the cause is not confirmed. Flaky tests in the core suite can fail the lifecycle's PR gate for unrelated tasks.

### TASK-289: Flaky core test sidebar-hierarchy.spec.ts: "hidden workers get no shortcut slot"
Found on 2026-12-09 while fixing review findings on PR #67 (TASK-283, project actions). Running `apps/desktop/tests/core/sidebar-hierarchy.spec.ts` as a whole file with `--repeat-each 3` fails intermittently on "hidden workers get no shortcut slot" (Cmd+2 does not select "Next thread"), and once on "top-level titles line up in workspace grouping". It failed the same way with the base branch's `thread-groups.ts`, so the PR did not cause it. Each test passed 12 of 12 times when run on its own. Likely an ordering or timing dependency between tests in the file.

### TASK-281.22: Flaky core test on jk: "new thread routes disabled-model recovery to settings models"
Found 2026-12-12 when it failed TASK-204.8's monitor gate (PR #103). The test `new thread routes disabled-model recovery to settings models` in apps/desktop/tests/core/new-thread-composer.spec.ts is flaky. After the test changes the enabled models, the model badge still reads "openai:gpt-5" instead of "No models available" when its 5 s wait ends. Likely a race between the model setting change and the model list refresh. Evidence from the TASK-204.8 implementer: - plain jk (separate checkout): 2 of 8, then 7 of 20 runs failed; - PR #103 head: 3 of 8, then 2 of 20 runs failed. The failing path uses none of PR #103's code. Fix direction: make the test wait for the model list refresh after changing the enabled models (no wall-clock waits), or fix the race in the app if the badge can really show a stale model.

### TASK-78: Desktop core tests: app sometimes takes over 30 s to quit
Seen while building and verifying mcp-sign-in-ui (PR #6). Core Electron tests now and then fail in teardown with "The app did not finish closing within 30 s of quitting, so it was killed", after every assertion passed. The last app output is before-quit, will-quit, and no child process is left. It happened in mcp-sign-in.spec.ts and in app-lifecycle.spec.ts "foreground test mode", which has no MCP servers. On this Mac, quit takes 13-15 s even with no folder open. A flaky teardown fails checks and CI runs for reasons unrelated to the change under test.

### TASK-111: Investigate core specs timing out on app close on macOS
Review note on PR #16: locally on macOS, `launchDesktop(...).close()` in core specs (e.g. apps/desktop/tests/core/reopen-state.spec.ts) sometimes hits "The app did not finish closing within 30 s". Relaunch tests depend on the first run closing cleanly so catalogs.json is flushed before it is edited. Find out why close hangs.

### TASK-190: Electron main process stays alive after will-quit under heavy load in the core test harness
Found while building openspec change openai-reviewer-draft-until-reviewed (PR #40). When several Playwright core runs execute at once or the machine is heavily loaded (load average in the hundreds), a test body passes and then the app does not quit: "The app did not finish closing within 30 s of quitting, so it was killed" (harness close() in apps/desktop/tests/helpers/electron-app.ts). The app logs before-quit, window close and will-quit, then the Electron main process stays alive with no child processes, idle in its message loop. Normal quit takes 0.3-0.8 s (3.4 s under heavy CPU load), so it is a hang, not slowness. Reproduced on a clean origin/jk checkout without the PR's changes: tests/core/model-change-keeps-draft.spec.ts hung 4 of 4 in a 4-parallel round and 9-10 of 10 in 10-parallel rounds; solo runs pass. It made the PR #40 gate fail once on tests/core/sidebar-model-mark.spec.ts.

### TASK-281.3: Lag workload: full-size startup fails when the thread list arrives late (sidebar rows 5, expected 8)
Why: found by the TASK-276 spike. On jk (77532f58), `perf:lag-workload --size full` failed in the startup phase twice in a row with "sidebar rows Expected >= 8, Received 5" (lag-workload.spec.ts:193). The thread list arrives later after TASK-147, so showAllThreads returns before the "show more" toggle exists. The spike worked around it by polling and clicking until 8 rows appear, up to 30 s. Also seen: in a fresh git worktree after `pnpm install --frozen-lockfile`, Electron's binary was incomplete (no path.txt, framework missing), and the workload could not launch until node_modules/electron/dist was copied from another checkout.

### TASK-281.13: Test helper selectSession: wait until the composer accepts typing
Found 2026-12-11 in the review of PR #95 (TASK-204.4, instant thread and workspace selection). After TASK-204.4, clicking a thread shows it at once, before main answers. Until main answers, the composer is empty, marked busy and refuses typing. The shared Playwright helper `selectSession` (apps/desktop/tests/helpers/electron-app.ts, around line 1912) clicks a thread and waits only until the header shows its title. The header now changes at once, so the helper can return before the composer accepts typing. A test that types right after it can lose its typing when main is slow (loaded machine), which makes tests flaky. 56 test files call selectSession; how many type right after it was not checked. PR #95 gave only its own new test file a local helper that waits until the composer is not busy. The shared helper was left unchanged. The race is caused by TASK-204.4, so it can make other e2e tests flaky under load until fixed. Fix direction: make selectSession also wait until the composer is not busy, remove PR #95's local copy so there is one wait in one place, and run the core suite. No wall-clock waits.

### TASK-358: Core e2e: fake backlog CLI cannot serve "mcp start", so an MCP card blocks sending
Found by the implementer of TASK-300 (PR #117, https://github.com/jkirsteins/pi-gui/pull/117) on 2026-12-12. In the core Electron e2e lane (PI_APP_TEST_LANE=core), the lifecycle plugin registers a "backlog" MCP server. The tests use a fake backlog CLI from apps/desktop/tests/helpers/backlog-fixtures.ts. That fake does not support `mcp start`, so the server fails with "fake backlog: unsupported arguments: mcp start". The app then shows an MCP card that blocks sending a message until the user clicks Skip. The problem also happens on a clean origin/jk checkout: "the plan card makes the thread a workflow thread" in apps/desktop/tests/core/epic-workflow.spec.ts fails because of it. PR #117 worked around it with a `skipMcpCard` helper in epic-workflow.spec.ts. The helper clicks Skip if the card is shown, and the PR calls it in `approveWorkflow` and in that test. "a lead thread shows no card and no waiting mark" in the same file still fails, probably for the same reason. Fix it properly, either by making the fake backlog CLI serve `mcp start` or by having the core tests not register that MCP server. Then remove the `skipMcpCard` workaround.

2026-12-28 from TASK-473.3 (all fail on jk without its change): composer-draft-flush "keeps a draft when an extension card button opens another thread" does not find the extension card button (cause unknown); remote-api.spec.ts "A phone archives a thread with the thread it started..." fails (cause unknown); runtime-process.spec.ts "a refused follow-up and the moved queue both stay in the composer after Restart pi" fails sometimes (2 of 30 runs on jk); runtime-process.spec.ts "a background process a shell command left behind ends when its family crashes" fails sometimes. The model-seed failures are tracked in TASK-473.33.

2026-12-28 from TASK-349 (PR #289), more evidence for the TASK-190 item: queued-messages.spec.ts at 1-minute load 130 to 1020 on 10 cores. The tests at lines 221, 332 and 409 failed 6 of 15 on the branch and 6 of 15 on origin/jk f570885f8. The scenario "text typed just before the delivery stays in the composer" failed 2 of 20 on the branch. Every failure was in "Close context" (electronApp.close, electron-app.ts:394) after all test steps had passed. With DEBUG=pw:browser the gap between will-quit and exit was 29 s to about 2 min, exit code 0, so in those runs it was slow and not a permanent hang. The helper allows 30 s + 90 s after quit, which is as long as a whole 120 s test budget and longer than a 60 s one, so the test times out before the helper can report.

2026-12-28 from TASK-473.13: the desktop e2e test that starts the real phone app in a simulator, pairs it with a real desktop and sends messages failed once and passed later on the same code. (1) Its 3 minute wait for "Allow this phone?" includes creating and booting the simulator, which took over 2 minutes on a busy Mac, so time ran out before the app was installed. (2) It throws away the phone side's output, so the failure does not say why. Fix: start the wait after the simulator is ready, and print the phone output on failure. Related: TASK-476.

2026-12-28 from TASK-473.25: task-pills.spec.ts:151 "the pills follow the task's live threads" fails on jk (2 of 2 runs). It expects pills for two helper threads, which are missing. Likely cause (not confirmed): helper threads are archived on their own after they report back (TASK-437.1), so the test is out of date. Otherwise the app hides pills it should show. Check together with TASK-505 (same file).

2026-12-29 from TASK-473.26, more evidence for the slow-quit item (TASK-78/111/190): thread-menu, "open first folder shows progress" and "a restored thread is listed at once" each failed once because the app did not exit within 120 s after the test, at load average above 100. All three pass alone on the branch and on jk.

2026-12-29 from TASK-473.29 (run https://github.com/jkirsteins/pi-gui/actions/runs/52506454569, current jk, four Core jobs on GitHub Linux): 1016 passed, 125 failed. About 35 are probably the old test model (TASK-473.33). About 90 have no known cause (crash recovery, API key settings, extension dialogs, task pills, and more), some possibly Linux-only. 20 of the 125 also failed on 2026-12-22, before the client core. No failure output mentions the client core. The jobs took 30 to 41 minutes against a 20 minute limit; the core build is about 2.5 minutes of that. Next step: after TASK-473.33 merges, run the Core jobs again, group what still fails by cause, and look at the time limit (see TASK-35 for which jobs run on PRs into jk).

Seen while building TASK-423.9 (29 Dec 2026). The implementer reports that these core Electron tests fail locally on base commit f045382a56 as well as on the TASK-423.9 branch:
- model-change-keeps-draft, model-scope-toggle, enabled-model-globs and one sidebar-model-mark test: GPT-5 is missing from pi's catalog. With GPT-5 seeded temporarily, the first two and the sidebar-model-mark test pass; enabled-model-globs was not tried that way. Similar cause: TASK-473.33.
- sidebar-model-mark 'centered' and 'hover and focus': sometimes cannot find the thread row.
- task-pills: four tests, including the vendor mark test (see also TASK-505).
- new-thread-process: the test that archives a finished task.
- epic-workflow 'a task worktree thread runs its project's epic as a workflow': TASK-522.
- new-thread-composer: the slash commands and image previews test failed on base and passed on a later run. The double-Enter test failed once on the TASK-423.9 branch, then passed three times.

2026-12-29 from TASK-473.22: remote-api.spec.ts "a phone archives a thread with the thread it started..." still fails on jk 403739a7c. After the phone archives the thread open on the desktop, the desktop stays on the thread view instead of showing New thread. The other 11 tests in the file pass. It already failed on 2026-12-28 (reported by TASK-473.3), before PR #308 (TASK-473.16) merged, so that PR is not the cause. Decide whether the desktop should leave an archived thread (app bug) or the test is out of date.

2026-12-30 from TASK-473.33 (change seed-usable-test-model): eight more core tests fail on jk (commit 79efa467f), each with and without the test model repair of that task. The workflow lead of TASK-473 chose to record them here. The grouping is a guess from the failure output; nobody has checked it.

Probably tests that are older than the app's current screens:

| File | Test | What it shows |
| --- | --- | --- |
| mentions-diff | "shows workspace file mentions from the composer and inserts the selected file" | 10 menu items, 8 expected |
| mentions-diff | "toggles the diff panel from the keyboard shortcut and renders changed files on the right" | 2 top bar icons, 1 expected |
| sidebar-nav | "sidebar shows only new thread, scheduled and settings" | "New project" is second in the sidebar |

Could be app faults:

| File | Test | What it shows |
| --- | --- | --- |
| new-thread-start | "a held worktree start opens at once with its steps, then the thread opens and gets its reply" | the text "scripted-test:scripted" is missing |
| real-auth-contract | "default desktop launches keep real-auth mode disabled and seed fake auth in a temp agent dir" | auth.json has no OpenAI key after the start |
| review-turns | "Last turn captures actual tool edits and a response pins its own saved comparison" | the open thread's row shows "unseen" |
| sidebar-child-activity | "a parent names its running workers on its backlog line" | "1 helper", expected "Implementer, 2 helpers" |
| sidebar-model-mark | "a child thread's mark follows a model change" | no "OpenAI - GPT-5 - API key" button after the change |

The "unseen" sign of review-turns is the same as in extension-custom-messages and extension-continuation (both in TASK-533), so one cause is possible.

The new-thread-process failure noted above also still happens: no "Archive task" button.

Method: a slow app quit (TASK-466) makes the test helper throw, and that error hides the test's own result. To see the real results, the designer logged slow quits and did not throw.

2026-12-30 correction from TASK-473.33: the sidebar-model-mark failure in the list above is probably not an app fault. The test replaces the shared model list with its own, which has no GPT-5, so it looks like the same cause as TASK-473.33. TASK-473.33 is checking this now; do not start on it before a new note here.

2026-12-30 from TASK-473.33, final result for the list above:
- sidebar-model-mark "a child thread's mark follows a model change" is not an app fault and is fixed in TASK-473.33 (same cause: the test's own model list had no GPT-5). Leave it out of this task once TASK-473.33 is merged. Seven tests of that list remain.
- new-thread-start: probably an out-of-date test. It looks for "scripted-test:scripted"; TASK-423.9 (commit 7ecb9ea47) made the picker button read "Default". Not confirmed on screen.
- real-auth-contract: probably an out-of-date test. The app moves API keys from auth.json to secure storage at start (moveAuthFileApiKeys, commit 224d57414). Read in the code, no fix tried.
- task-pills, the four failures noted by TASK-423.9: they fail with and without a GPT-5 entry. "the pills follow the task's live threads": two helper pills missing. "a running worker's pill shows the spinner": Lead reads "unseen" (TASK-505). "a worker and a helper are read-only, and chat with lead returns": helper pill missing. "pills show each thread's vendor mark": the helper's pill mark is missing.

2026-12-30 from TASK-473.33, limit of the lists above: that task did not run every core file. 39 core files that use their own model list or their own agent folder were not run, so nobody knows if they pass on jk today. The lists of failures are therefore not complete.

2026-12-30 from TASK-473.19 (PR #310): new-thread-start "a start that fails after New thread was reopened..." failed on unchanged jk (de7e6a931) and in some runs of the branch, and passed in the last branch run. Cause not found; the machine load was several hundred.

2026-12-30 from TASK-473.33: the 39 core files that the note above calls "not run" were now run on commit 79efa467f with the test model repair (291 tests, 276 passed, 15 failed). This replaces that note. No cause was tested, except that the missing GPT-5 is ruled out for the tests that fail every time.

Fail every time, also alone and also without the repair:

| File and line | Test | What it shows |
| --- | --- | --- |
| archived-schedules-removed:92 | "archive_child_threads deletes the archived child's schedules" | "Cannot bind a scheduled task to an archived thread." |
| babysitter-merge-refresh:28 | "a babysitter wake-up makes the idle lead Ready and offers the merge card" | the title stays "[CI] Ship it" |
| lag-probe:185 | "a block during startup is attributed to its startup section" | 0 ms, at least 300 expected |
| question-card-reply:122 | "a reply answers the question when the app shows the thread idle" | no "blue" button |
| remote-api:465 (already noted above) | "a phone archives a thread with the thread it started and is refused an unknown or archived thread" | the window shows "threads", not "new-thread" |
| session-lease:46 | "a thread's lease is held by its runtime process and blocks a second pi-gui" | the "open in another pi instance" error is missing |
| shared-mcp-servers:349 | "a per-project server runs once per project with worktrees included" | no "Continue without the lifecycle" button |
| shared-mcp-servers:834 | "a thread's backlog tools run the bundled backlog" | no task_list result reaches the model |
| task-summary:497 | "unknown and none look different" | one task or stage row, none expected |

epic-workflow:1136 (TASK-522) and runtime-process:1294 (noted above) also fail every time.

Fail in some runs:
- runtime-process:1599 "a thread message held by Stop goes with the next run after a crash": the held message is not in the next request. Failed 2 times, then passed 15 of 15 with the repair; passed 16 of 16 without it.
- Failed once with 2 parallel workers, passed alone: child-completion-notice:397, disk-space:483, thread-pause:975.
- tree-command "opens /tree from the composer, navigates branches, and blocks it on the new-thread surface": app fault, TASK-473.35.

2026-12-30 from TASK-473.7, cause found for the TASK-281.20 item: runtime-process.spec.ts "a family runtime crash leaves shared MCP servers and other families' calls working" fails with "No runtime process holds Shared A" because its helper sharedWhoami (line 1357) takes the last answer on screen, so the second ask returns the old answer at once and the test looks for a process that has not started. Fix: wait for the old answer to be drawn, count answers before sending, then wait for one more. A temporary version passed once. A test fault, not a product fault.

2026-12-30 from TASK-473.7, for the slow-quit item (TASK-78/111/190): the diagnostic helper processGroupListing in apps/desktop/tests/helpers/electron-app.ts (line 459) runs ps with Node's default 1 MiB output limit. With about 7,500 processes on a busy Mac (mostly iOS simulator) it printed "ps failed: ... maxBuffer length exceeded", so the leftover-process listing is lost exactly when quits are slow. Raise the limit or filter to the app's process group before investigating slow quits.

2026-12-30 from TASK-473.39, for two items above:
- remote-api "a phone archives a thread with the thread it started...": cause found, being fixed in TASK-473.39. Leave it out of this task once TASK-473.39 is merged.
- archived-schedules-removed:92 "archive_child_threads deletes the archived child's schedules": fails every time on clean jk ee4b4659b. Likely cause (not traced): the test's child has no "Role:" header, so it is archived when its report reaches the parent, before the test adds the schedule (commits f01268d45, 0db25240d). Probable fix: start the child with a role, for example "Role: implementer".

2026-12-30 from TASK-473.7 (PR #322): runtime-process.spec.ts "a family that keeps crashing ..." fails in some runs: 4 of 27 on the PR, 6 of 27 before its review fixes, 5 of 27 on jk without it, on a busy Mac. In all failures but one the crash count is wrong after a message is sent: sometimes one message crashes two processes, sometimes the new process has not crashed after 5 s. The second may be a slow machine. The first MAY BE AN APP FAULT (a message reaching a second process after the first crashed); check that first, it is not proven to be only a test problem.

2026-12-31 from TASK-470.7 (PR #327): these core tests failed 3 of 3 on unchanged jk (e92a3bbf0) and 3 of 3 on the branch, each run alone. Machine load was about 300 to 900. Causes were not investigated.

Not recorded here before:

| Test | First error |
| --- | --- |
| cut-off-lead:235 "a lifecycle lead cut off by a quit of the app continues after launch, and a Freeform thread does not" | getByText('said: barrier') finds 2 elements, line 220 |
| new-thread-start:230 "a local and a worktree start record the time of each step" | getByText('Timed reply') finds 2 elements, line 38 |
| sidebar-quick-answers:650 "a runtime failure of a sidebar answer keeps the card and asks again" | the alert "forced runtime failure" is not found, line 661 |
| task-pills:261 "clicking the implementer pill shows the implementer" | "Lead reply." is found once, none expected, line 278 |

Changed error: new-thread-start:49 now fails because getByText('Start reply') finds 2 elements (line 38). The note above gives a missing "scripted-test:scripted" text.

Still failing, already recorded: babysitter-merge-refresh:28, new-thread-process:244, sidebar-child-activity:462, task-pills:151, :212, :300, :446, task-summary:497; quiet-notifications:402 and :430 (TASK-527); sidebar-quick-answers:508 (TASK-533).

2026-12-31 from TASK-473.7: runtime-process.spec.ts "a background process a shell command left behind ends when its family crashes" failed 10 of 10 on jk and 10 of 10 on the branch under heavy load (passed 2 of 5 once at lower load). Likely cause (read in the code, not measured): after a crash the app first lists processes, then ends the ones pi left behind (endChildGroups in runtime-families.ts), but the window shows "pi stopped unexpectedly" without waiting, and the test checks at once. Fix: the test waits until the background process has ended. First confirm that the process really does end a moment later, so this is not a real leak.
<!-- SECTION:NOTES:END -->

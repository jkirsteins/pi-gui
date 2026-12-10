## ADDED Requirements

### Requirement: set_stage stores the lead's recap at monitor and done

`set_stage` SHALL take a `summary` string. Every call with stage `monitor` or `done` SHALL carry one and SHALL store it trimmed as `summary`, replacing the stored one. A call at the current stage that keeps the ending (at done: the stored outcome again, or none for a merged task) SHALL replace it without a gate and without a reason. The merge readiness check SHALL keep a summary stored while it runs.

#### Scenario: A summary is stored at done and replaced at the current stage

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the build stage with task name "drop it", the session holds the lead role, a fake `gh` first on `PATH` logs every call and reports that the branch has no pull request, and `set_stage` is called with `stage: "done"`, `outcome: "completed"`, `reason: "root cause found"` and `summary: "  Found the cause.  "`
- **AND** the fake `gh` is then switched to exit 1 with an authentication error, and `set_stage` is called with `stage: "done"`, `outcome: "completed"`, `summary: "Newer."` and no reason
- **AND** then with `stage: "done"`, `outcome: "closed"`, `reason: "why"` and `summary: "Closed."`
- **AND** the task state is then written as stage done, task name "drop it" and summary "old" with no outcome, and `set_stage` is called with `stage: "done"` and `summary: "new"`
- **AND** the task state is then written as stage monitor, task name "drop it" and summary "old", and `set_stage` is called with `stage: "monitor"` and `summary: "new"`
- **THEN** after the first call the saved task state is stage done, task name "drop it", outcome completed and summary "Found the cause."
- **AND** the second call's reply contains "Stage is now done", and the saved task state is stage done, task name "drop it", outcome completed and summary "Newer."
- **AND** the third call is refused and the saved task state is unchanged
- **AND** the fourth call's reply contains "Stage is now done" and the saved task state is stage done, task name "drop it" and summary "new" with no outcome
- **AND** the fifth call's reply contains "Stage is now monitor" and the saved task state is stage monitor, task name "drop it" and summary "new"
- **AND** the fake `gh` was called once by the first call, once by the third call, and never by the second, fourth and fifth calls
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a summary is stored at done and replaced at the current stage"`

#### Scenario: The readiness check keeps a summary written while it runs

- **WHEN** `refreshMergeReady` runs for a task in monitor whose saved state has summary "old" and no `mergeReady`, and the fake exec, while it runs, saves the task state with summary "new" and then prints a ready pull request numbered 21
- **THEN** the saved task state has summary "new" and `mergeReady` true
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "the readiness check keeps a summary written while it runs"`

### Requirement: set_stage refuses a missing, too long or misplaced summary

`set_stage` SHALL refuse the call and leave the task state unchanged when the stage is `monitor` or `done` and the summary is missing or blank, when the trimmed summary is longer than 800 characters, or when a summary is given with any other stage. The refusal SHALL run no gate and SHALL say what to fix.

#### Scenario: A missing, blank, too long or misplaced summary is refused

- **WHEN** the same setup is used, starting from the build stage each time, and `set_stage` is called with `stage: "done"`, `outcome: "completed"` and `reason: "why"`: once with no summary, once with a summary of only spaces, and once with a summary of 801 characters; and once with `stage: "design"` and `summary: "x"`
- **THEN** each call is refused, no task-done signal is emitted, the fake `gh` was never called, and the saved task state is still stage build with task name "drop it" and no outcome and no summary
- **AND** the replies for no summary and the blank summary contain `needs a "summary"`, the reply for 801 characters contains "801" and "800", and the reply for the design stage contains `goes only with stage "monitor" or "done"`
- **AND** a final call with `stage: "done"`, `outcome: "completed"`, `reason: "why"` and a summary of exactly 800 characters moves the task to done and stores that summary
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a missing, blank, too long or misplaced summary is refused"`

### Requirement: The recap body lists the known facts, then the summary

The plugin SHALL build a card's recap body: the known facts in a fixed order (task name, pull request, backlog task, contract, and at done how the task ended), then the lead's summary after a blank line. Markdown syntax in a fact value SHALL show as literal text, and the pull request title SHALL be part of the link text. A pull request SHALL keep only a positive integer number, a non-blank title, and a link that starts with `https://` and has no space, parenthesis, angle bracket or backslash.

#### Scenario: The recap lists the known facts and then the summary

- **WHEN** `recapBody` is given a Spec task at stage monitor with task name "ship it", backlog task TASK-77, change "ship-it" and summary "Ships it.", and the pull request number 21, title "Ship it" and link "https://github.com/o/r/pull/21"
- **THEN** it returns exactly the lines `- **Task:** ship it`, `- **Pull request:** [#21 Ship it](https://github.com/o/r/pull/21)`, `- **Backlog task:** TASK-77`, ``- **Contract:** OpenSpec change `ship-it` ``, a blank line, and `Ships it.`
- **AND** for a Plan task at stage done with outcome closed, task name "drop it", no pull request and no summary, it returns exactly `- **Task:** drop it`, `- **Contract:** Plan` and `- **Ended as:** Closed`
- **AND** for a task at stage done with no outcome, task name "ship it" and the pull request number 7 with title "Ship it" and no link, it returns exactly `- **Task:** ship it`, `- **Pull request:** #7` and `- **Ended as:** Merged`
- **AND** for a task at stage done with outcome completed it contains `- **Ended as:** Completed`
- **AND** for task name "Fix *x*" and the pull request number 21 with title "**x** [y](https://e.example)" and link "https://github.com/o/r/pull/21", it contains the lines `- **Task:** Fix \*x\*` and `- **Pull request:** [#21 \*\*x\*\* \[y\]\(https\:\/\/e\.example\)](https://github.com/o/r/pull/21)`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/recap.test.ts "the recap lists the known facts and then the summary"`

#### Scenario: Pull request facts are read from gh output

- **WHEN** `readPullRequest` is given the JSON `{"number":21,"title":" Ship it ","url":"https://github.com/o/r/pull/21","state":"OPEN"}`, then `{"number":21,"title":"   ","url":"javascript:alert(1)"}`, then `{"number":21,"title":"x","url":"https://github.com/o/r/pull/21)y"}`, then `{"number":0,"title":"x"}`, then `{"title":"x"}`, then the text `not json`
- **THEN** the first gives number 21, title "Ship it" and link "https://github.com/o/r/pull/21"
- **AND** the second gives number 21 with no title and no link
- **AND** the third gives number 21 and title "x" with no link
- **AND** the last three give nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/recap.test.ts "pull request facts are read from gh output"`

### Requirement: The merge card shows the recap

The merge card's title SHALL keep "PR #<number> is ready. Merge it?" as its first line and SHALL carry the recap body below it, built from the stored task state and the pull request number, title and link read in the same `gh pr view` call that checks merge readiness.

#### Scenario: The merge card shows the pull request, the task facts and the summary

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is stage monitor, task name "ship it", backlog task TASK-77, change "ship-it" and summary "Ships it.", the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` logs every call's arguments and prints a ready pull request with number 21, title "Ship it" and url "https://github.com/o/r/pull/21", and `agent_settled` is fired
- **THEN** `select` was called once, the first line of its title is "PR #21 is ready. Merge it?", and the rest of the title, trimmed, is exactly the recap body `- **Task:** ship it`, `- **Pull request:** [#21 Ship it](https://github.com/o/r/pull/21)`, `- **Backlog task:** TASK-77`, ``- **Contract:** OpenSpec change `ship-it` ``, a blank line, and `Ships it.`
- **AND** the fake `gh` was called exactly once, with the arguments `pr view --json number,title,url,state,isDraft,mergeable,statusCheckRollup`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge card shows the pull request, the task facts and the summary"`

### Requirement: The archive card shows the recap

The archive card's title SHALL keep "Task done. Archive this thread?" as its first line and SHALL carry the recap body below it, without calling `gh`. When `set_stage` moves a task to done as merged, it SHALL store the pull request number, title and link that the merged check read. Ending as completed or closed SHALL remove a stored pull request.

#### Scenario: Entering done as merged stores the pull request

- **WHEN** the same setup as "A summary is stored at done and replaced at the current stage" is used, the task state is written as stage monitor with task name "drop it", the fake `gh` prints `{"state":"MERGED","number":7,"title":"Ship it","url":"https://github.com/o/r/pull/7"}`, and `set_stage` is called with `stage: "done"` and `summary: "Merged."`
- **AND** the task state is then written as stage build with task name "drop it" and the stored pull request number 7, the fake `gh` reports that the branch has no pull request, and `set_stage` is called with `stage: "done"`, `outcome: "completed"`, `reason: "why"` and `summary: "Done."`
- **THEN** after the first call the saved task state is stage done, task name "drop it", summary "Merged." and the pull request number 7, title "Ship it" and link "https://github.com/o/r/pull/7"
- **AND** after the second call the saved task state is stage done, task name "drop it", outcome completed and summary "Done." with no pull request
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "entering done as merged stores the pull request"`

#### Scenario: The archive card shows how the task ended, its facts and the summary

- **WHEN** the lifecycle extension runs with a fake `pi` in three lead threads of task worktrees at stage done with task name "Task", each with a fake `gh` first on `PATH` that logs every call, and a run settles in each: one with no outcome, summary "Merged it." and the stored pull request number 21, title "Ship it" and link "https://github.com/o/r/pull/21"; one with outcome completed and summary "Found it."; one with outcome closed and summary "Dropped."
- **THEN** each thread is offered one card whose title's first line equals the literal text "Task done. Archive this thread?", not a value taken from the plugin's code, and whose options are "Archive task" and "Keep open"
- **AND** in the first, the rest of the title contains `- **Pull request:** [#21 Ship it](https://github.com/o/r/pull/21)`, `- **Ended as:** Merged` and "Merged it."
- **AND** in the second, the rest of the title contains `- **Ended as:** Completed` and "Found it." and no "Pull request" line
- **AND** in the third, the rest of the title contains `- **Ended as:** Closed` and "Dropped." and no "Pull request" line
- **AND** the fake `gh` was never called in any of the three threads
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "the archive card shows how the task ended, its facts and the summary"`

### Requirement: The readiness check drops its result once the task left monitor

When the task leaves monitor while the merge readiness check waits for `gh`, the check SHALL write nothing to the task state and SHALL report not ready, so no merge card is shown. It SHALL return the lead's name for the task's new stage and ending.

#### Scenario: The readiness check drops its result when the task left monitor

- **WHEN** `refreshMergeReady` runs for the task "ship it" in monitor, and the fake exec, while it runs, saves the task state as stage done, task name "ship it" and summary "Merged." and then prints a ready pull request numbered 21
- **AND** the same is done in a fresh task with the state saved as stage review and task name "ship it"
- **THEN** in both, the fake exec was called once and the check returns not ready with no pull request
- **AND** the first returns the name "[Merged] ship it" and the second "[Review] ship it"
- **AND** in both, the saved task state is exactly the state the fake exec saved, with no `mergeReady`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "the readiness check drops its result when the task left monitor"`

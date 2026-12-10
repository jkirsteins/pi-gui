## ADDED Requirements

### Requirement: set_stage stores the lead's recap at monitor and done

`set_stage` SHALL take a `summary` string. Every call with stage `monitor` or `done` SHALL carry a summary, whatever the outcome, and SHALL store it trimmed in the task state as `summary`, replacing the stored one. A call at the current stage SHALL replace the summary without running a gate.

#### Scenario: A summary is stored at done and replaced at the current stage

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the build stage with task name "drop it", the session holds the lead role, a fake `gh` first on `PATH` reports that the branch has no pull request, and `set_stage` is called with `stage: "done"`, `outcome: "completed"`, `reason: "root cause found"` and `summary: "  Found the cause.  "`
- **AND** the task state is then written as stage monitor, task name "drop it" and summary "old", and `set_stage` is called with `stage: "monitor"` and `summary: "new"`
- **THEN** after the first call the saved task state is stage done, task name "drop it", outcome completed and summary "Found the cause."
- **AND** the second call's reply contains "Stage is now monitor", and the saved task state is stage monitor, task name "drop it" and summary "new"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a summary is stored at done and replaced at the current stage"`

### Requirement: set_stage refuses a missing, too long or misplaced summary

`set_stage` SHALL refuse the call and leave the task state unchanged when the stage is `monitor` or `done` and the summary is missing or blank, when the trimmed summary is longer than 800 characters, or when a summary is given with any other stage. The refusal SHALL run no gate and SHALL say what to fix.

#### Scenario: A missing, blank, too long or misplaced summary is refused

- **WHEN** the same setup is used, starting from the build stage each time, and `set_stage` is called with `stage: "done"`, `outcome: "completed"` and `reason: "why"`: once with no summary, once with a summary of only spaces, and once with a summary of 801 characters; and once with `stage: "design"` and `summary: "x"`
- **THEN** each call is refused, no task-done signal is emitted, and the saved task state is still stage build with task name "drop it" and no outcome and no summary
- **AND** the replies for no summary and the blank summary contain `needs a "summary"`, the reply for 801 characters contains "801" and "800", and the reply for the design stage contains `goes only with stage "monitor" or "done"`
- **AND** a final call with `stage: "done"`, `outcome: "completed"`, `reason: "why"` and a summary of exactly 800 characters moves the task to done and stores that summary
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a missing, blank, too long or misplaced summary is refused"`

### Requirement: The recap body lists the known facts, then the summary

The plugin SHALL build a card's recap body in markdown: the known facts in a fixed order (task name, pull request link and title, backlog task, contract, and at done how the task ended), then the lead's summary after a blank line. A pull request read from `gh` SHALL keep only a positive integer number, a non-blank title and an `https://` link.

#### Scenario: The recap lists the known facts and then the summary

- **WHEN** `recapBody` is given a Spec task at stage monitor with task name "ship it", backlog task TASK-77, change "ship-it" and summary "Ships it.", and the pull request number 21, title "Ship it" and link "https://github.com/o/r/pull/21"
- **THEN** it returns exactly the lines `- **Task:** ship it`, `- **Pull request:** [#21](https://github.com/o/r/pull/21) Ship it`, `- **Backlog task:** TASK-77`, ``- **Contract:** OpenSpec change `ship-it` ``, a blank line, and `Ships it.`
- **AND** for a Plan task at stage done with outcome closed, task name "drop it", no pull request and no summary, it returns exactly `- **Task:** drop it`, `- **Contract:** Plan` and `- **Ended as:** Closed`
- **AND** for a task at stage done with no outcome, task name "ship it" and the pull request number 7 with no title and no link, it returns exactly `- **Task:** ship it`, `- **Pull request:** #7` and `- **Ended as:** Merged`
- **AND** for a task at stage done with outcome completed it contains `- **Ended as:** Completed`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/recap.test.ts "the recap lists the known facts and then the summary"`

#### Scenario: Pull request facts are read from gh output

- **WHEN** `readPullRequest` is given the JSON `{"number":21,"title":" Ship it ","url":"https://github.com/o/r/pull/21","state":"OPEN"}`, then `{"number":21,"title":"   ","url":"javascript:alert(1)"}`, then `{"number":0,"title":"x"}`, then `{"title":"x"}`, then the text `not json`
- **THEN** the first gives number 21, title "Ship it" and link "https://github.com/o/r/pull/21"
- **AND** the second gives number 21 with no title and no link
- **AND** the last three give nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/recap.test.ts "pull request facts are read from gh output"`

### Requirement: The merge card shows the recap

The merge card's title SHALL keep "PR #<number> is ready. Merge it?" as its first line and SHALL carry the recap body below it, built from the stored task state and the pull request number, title and link read in the same `gh pr view` call that checks merge readiness.

#### Scenario: The merge card shows the pull request, the task facts and the summary

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is stage monitor, task name "ship it", backlog task TASK-77, change "ship-it" and summary "Ships it.", the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request with number 21, title "Ship it" and url "https://github.com/o/r/pull/21", and `agent_settled` is fired
- **THEN** `select` was called once, the first line of its title is "PR #21 is ready. Merge it?", and the rest of the title, trimmed, is exactly the recap body `- **Task:** ship it`, `- **Pull request:** [#21](https://github.com/o/r/pull/21) Ship it`, `- **Backlog task:** TASK-77`, ``- **Contract:** OpenSpec change `ship-it` ``, a blank line, and `Ships it.`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge card shows the pull request, the task facts and the summary"`

### Requirement: The archive card shows the recap

The archive card's title SHALL keep "Task done. Archive this thread?" as its first line and SHALL carry the recap body below it. For a merged task the plugin SHALL read the pull request number, title and link with `gh pr view` and SHALL still show the card, without the pull request line, when `gh` fails. For a completed or closed task the plugin SHALL NOT call `gh`.

#### Scenario: The archive card shows how the task ended, its facts and the summary

- **WHEN** the lifecycle extension runs with a fake `pi` in a lead thread of a task worktree whose task state is stage done, task name "Task" and summary "Merged it.", with no outcome, a fake `gh` first on `PATH` logs each call and prints `{"number":21,"title":"Ship it","url":"https://github.com/o/r/pull/21"}`, and a run settles
- **AND** the same is done for a task with outcome closed and summary "Dropped."
- **AND** the same is done for a task with no outcome and summary "Merged it." whose fake `gh` exits 1
- **THEN** each thread is offered one card whose title's first line is "Task done. Archive this thread?" and whose options are "Archive task" and "Keep open"
- **AND** in the first, the rest of the title contains `- **Pull request:** [#21](https://github.com/o/r/pull/21) Ship it`, `- **Ended as:** Merged` and "Merged it."
- **AND** in the second, the rest of the title contains `- **Ended as:** Closed` and "Dropped.", it contains no "Pull request" line, and the fake `gh` was not called
- **AND** in the third, the rest of the title contains `- **Ended as:** Merged` and no "Pull request" line
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "the archive card shows how the task ended, its facts and the summary"`

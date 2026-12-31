# task-recap Specification

## Purpose

TBD - created by archiving change recap-merge-archive-cards. Update Purpose after archive.

## Requirements

### Requirement: set_stage stores the lead's summary

`set_stage` SHALL take a `summary` string. A call that enters monitor or done from another stage SHALL carry a summary that is not blank. A summary SHALL be at most 800 characters after trimming, without its images. A call that carries a summary SHALL store it trimmed in the task state as `summary`, replacing the stored one. A call that breaks these rules SHALL be refused, and the task state SHALL stay unchanged. Other calls SHALL behave as they did before this change.

#### Scenario: A summary is stored when entering done and replaced by a later call

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the build stage with task name "drop it", the session holds the lead role, a fake `gh` first on `PATH` reports that the branch has no pull request, and `set_stage` is called with `stage: "done"`, `outcome: "completed"`, `reason: "root cause found"` and `summary: "  Found the cause.  "`
- **AND** the task state is then written as stage monitor, task name "drop it" and summary "old", and `set_stage` is called with `stage: "monitor"` and `summary: "new"`
- **AND** then `set_stage` is called with `stage: "monitor"`, `backlog_task: "TASK-7"` and no summary
- **THEN** after the first call the saved task state is stage done, task name "drop it", outcome completed and summary "Found the cause."
- **AND** the second call's reply contains "Stage is now monitor", and the saved task state is stage monitor, task name "drop it" and summary "new"
- **AND** the third call's reply contains "Stage is now monitor", and the saved task state is stage monitor, task name "drop it", backlog task TASK-7 and summary "new"

#### Scenario: A missing, blank or too long summary is refused when entering monitor or done

- **WHEN** the same setup is used, starting from the build stage each time, and `set_stage` is called with `stage: "done"`, `outcome: "completed"` and `reason: "why"`: once with no summary, once with a summary of only spaces, and once with a summary of 801 characters
- **AND** the task state is written as stage review with task name "drop it", and `set_stage` is called with `stage: "monitor"` and no summary
- **THEN** each call is refused, no task-done signal is emitted, and the saved task state is the state written before that call
- **AND** the replies for no summary, the blank summary and the monitor call contain `needs a "summary"`, and the reply for 801 characters contains "801" and "800"
- **AND** a final call from the build stage with `stage: "done"`, `outcome: "completed"`, `reason: "why"` and a summary of exactly 800 characters moves the task to done and stores that summary

### Requirement: The readiness check keeps newer task state

The merge readiness check SHALL read the task state again after `gh` returns and SHALL write only on top of that newer state. When the task left monitor while `gh` ran, the check SHALL write nothing, SHALL report not ready, and SHALL return the lead's name built from the newer state, including its task name.

#### Scenario: The readiness check keeps a summary written while it runs

- **WHEN** `refreshMergeReady` runs for a task in monitor whose saved state has summary "old" and no `mergeReady`, and the fake exec, while it runs, saves the task state with summary "new" and then prints a ready pull request numbered 21
- **THEN** the saved task state has summary "new" and `mergeReady` true

#### Scenario: The readiness check drops its result when the task left monitor

- **WHEN** `refreshMergeReady` runs with task name "ship it" for a task in monitor, and the fake exec, while it runs, saves the task state as stage done, task name "renamed task" and summary "Merged." and then prints a ready pull request numbered 21
- **AND** the same is done in a fresh task with the state saved as stage review and task name "ship it"
- **THEN** in both, the fake exec was called once and the check returns not ready with no pull request number
- **AND** the first returns the name "[Merged] renamed task" and the second "[Review] ship it"
- **AND** in both, the saved task state is exactly the state the fake exec saved, with no `mergeReady`

### Requirement: The merge card and the merged Done card show the pull request and the summary

The plugin SHALL keep the latest `pi-gui:pull-requests` list pushed for its own thread, only items with a positive number and a `https://github.com/` URL. The body of the merge card and of the Done card for a merged pull request SHALL be the task's pull request as `[#<number>](<url>)` (the one with the card's number), then the summary; a missing part is left out, and an empty body shows the heading alone. Building a card's body SHALL NOT wait or call `gh`.

#### Scenario: The merge card shows the pull request link and the summary

- **WHEN** the lifecycle extension is loaded with a fake `pi` whose event bus delivers emitted events to listeners, in a temporary git task worktree whose task state is stage monitor, task name "ship it" and summary "Ships it.", the session id is "s" and holds the lead role, the context has a UI, and a fake `gh` first on `PATH` logs every call and prints a ready pull request numbered 21
- **AND** after `session_start` the bus gets `pi-gui:pull-requests` with session id "s" and the items number 9 with URL "https://github.com/o/r/pull/9" and number 21 with URL "https://github.com/o/r/pull/21", and `agent_settled` is fired
- **AND** the same is done in a fresh worktree with no summary and no push, and in a fresh worktree with summary "Ships it." and a push for session id "other"
- **THEN** in the first, `select` was called once, the first line of its title is "PR #21 is ready. Merge it?", the rest of the title, trimmed, is exactly `[#21](https://github.com/o/r/pull/21)`, a blank line and `Ships it.`, and the fake `gh` was called exactly once
- **AND** in the second, the title is exactly "PR #21 is ready. Merge it?"
- **AND** in the third, the rest of the title, trimmed, is exactly `Ships it.`

### Requirement: Embedded images do not count toward the summary limit

The summary limit SHALL NOT count image markup, `![caption](path)`, or the white space after it. This SHALL hold wherever the markup stands, also in code. The caption has no square brackets or line breaks. The path is in angle brackets, or has no white space, round brackets or angle brackets. All other text SHALL count, links included. The stored summary SHALL keep its images, and the merge card SHALL show it unchanged.

#### Scenario: Screenshots do not count toward the limit and reach the merge card unchanged

- **WHEN** a lead's task is in monitor with summary "old" and a ready pull request numbered 21, and `set_stage` is called with `stage: "monitor"` and a summary of text, two images with captions (one path in angle brackets with a space, one without), a live preview link, one unpaired backtick before the images and one after them in separate paragraphs, and a third image in inline code, where the summary without the three images and the white space after each is 801 characters
- **AND** the same call is made with one character of text less, and the lead's turn then settles
- **THEN** the first reply contains "801" and "800", and the saved summary is still "old"
- **AND** the second reply contains "Stage is now monitor", and the merge card's title is "PR #21 is ready. Merge it?", a blank line and exactly the summary that was passed, with its images and link

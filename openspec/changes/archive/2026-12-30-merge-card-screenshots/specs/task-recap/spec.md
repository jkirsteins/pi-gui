# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Embedded images do not count toward the summary limit

The summary limit SHALL NOT count image markup, `![caption](path)`, or the white space after it. This SHALL hold wherever the markup stands, also in code. The caption has no square brackets or line breaks. The path is in angle brackets, or has no white space, round brackets or angle brackets. All other text SHALL count, links included. The stored summary SHALL keep its images, and the merge card SHALL show it unchanged.

#### Scenario: Screenshots do not count toward the limit and reach the merge card unchanged

- **WHEN** a lead's task is in monitor with summary "old" and a ready pull request numbered 21, and `set_stage` is called with `stage: "monitor"` and a summary of text, two images with captions (one path in angle brackets with a space, one without), a live preview link, one unpaired backtick before the images and one after them in separate paragraphs, and a third image in inline code, where the summary without the three images and the white space after each is 801 characters
- **AND** the same call is made with one character of text less, and the lead's turn then settles
- **THEN** the first reply contains "801" and "800", and the saved summary is still "old"
- **AND** the second reply contains "Stage is now monitor", and the merge card's title is "PR #21 is ready. Merge it?", a blank line and exactly the summary that was passed, with its images and link

# task-lead Specification

## Purpose

Keeps each task to exactly one lead, the first thread that leads it, for the task's whole life, so no other thread can take lead instructions or change the stage.

## ADDED Requirements

### Requirement: The first lead is recorded

In a task worktree, the first thread that becomes lead SHALL be recorded as the task's lead by its session id in `.pi/task/lead.json`. A thread whose saved role is lead and whose session is the recorded lead SHALL stay lead. A thread saved as lead before any lead was recorded SHALL claim the record when it next receives a message, unless its first saved message is a valid brief.

#### Scenario: First lead claims the task

- **WHEN** a thread in a task worktree with no lead record receives the plain first message "Fix the sidebar"
- **THEN** the thread is the lead, and `.pi/task/lead.json` holds its session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead.test.ts "the first lead of a task is recorded"`

#### Scenario: The recorded lead stays lead after a restart

- **WHEN** the recorded lead's session is loaded by a fresh plugin instance with its saved lead role and receives a plain message
- **THEN** it is still the lead, it is not blocked, and the lead record still holds its session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead.test.ts "the recorded lead stays lead after a restart"`

#### Scenario: A lead saved before the record existed

- **WHEN** a session whose saved role is lead and whose first saved message is plain receives a message in a task worktree that has no lead record
- **THEN** it is still the lead, and the lead record now holds its session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead.test.ts "a lead saved before the record existed claims it"`

### Requirement: A second lead is refused

A task's recorded lead SHALL never be released or replaced, also when its thread is archived or can no longer be reached. A thread in the task worktree that would become lead, or that is restored with a saved lead role, while another session is the recorded lead SHALL instead be blocked: it has no role, SHALL NOT change the stage, and SHALL be told the recorded lead's session id and to do no task work.

#### Scenario: Another plain thread in the task

- **WHEN** the lead record holds session A, and session B, whose first message is the plain text "Look at the PR", receives that message in the same worktree
- **THEN** B is blocked, its saved role entry is blocked with an error containing A's session id, and B is not named as a lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead.test.ts "a second plain thread in a task is blocked and names the lead"`

#### Scenario: A saved lead that is not the recorded lead

- **WHEN** the lead record holds session A, and session B, restored with a saved lead role and a plain first message, receives a message and then calls `set_stage`
- **THEN** B is blocked with an error containing A's session id, and the `set_stage` call is refused without changing the stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead.test.ts "a thread saved as lead that is not the recorded lead is blocked"`

#### Scenario: A refused lead is told who leads

- **WHEN** a thread blocked as a second lead starts a turn
- **THEN** its system prompt contains the recorded lead's session id and tells it to do no task work, and it does not contain the lead instructions from `prompts/lead.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead.test.ts "a refused lead is told which thread leads and gets no lead instructions"`

#### Scenario: Replaying the TASK-142 sequence

- **WHEN** a task worktree has no lead record and two sessions saved as lead: A, whose first message is plain, and B, whose first message is `Role: implementer | Effort: medium | Task: Merge card` followed by brief text; B receives the plain message "Your turn ended before you finished", then A receives "is it blocked?"
- **THEN** B is an implementer named "Implementer: Merge card", A is the lead, and the lead record holds A's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead.test.ts "replaying the TASK-142 sequence leaves exactly one lead"`

### Requirement: The lead record survives restarts and stays out of git

The lead record SHALL be kept in `.pi/task/lead.json` in the task worktree, outside git, and SHALL be read from that file on every check. An unreadable record SHALL count as no record.

#### Scenario: Record file round-trips and is kept out of git

- **WHEN** a lead record is written and read back in a task worktree, and the file is then replaced with text that is not JSON
- **THEN** the same session id is read back, `git status` in the worktree does not list the file, and the unreadable file reads as no record
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead.test.ts "the lead record round-trips and stays out of git"`

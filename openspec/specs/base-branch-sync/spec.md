# base-branch-sync Specification

## Purpose

Shows how far a project's base branch is ahead of or behind its upstream, and keeps the fetches that ask for it short and quiet. The **base branch** is `base` from `openspec/lifecycle.json`, or else the branch checked out in the project's primary checkout. The **chip** is the topbar marker that shows this state.

## Requirements

### Requirement: The app counts the base branch against its upstream

The app SHALL count how many commits the local base branch is ahead of and behind that branch's own upstream, also when the base is not checked out. A tag with the same name SHALL change nothing. Reading SHALL NOT change the checkout.

#### Scenario: A pinned base is not checked out

- **WHEN** the project is on another branch and the base differs from its upstream
- **THEN** the counts are those of the base branch, and the checked-out branch stays

#### Scenario: A tag has the base branch's name

- **WHEN** a tag is named like the base branch
- **THEN** the counts are those of the branch

### Requirement: A project with nothing to compare has no status

A folder that is not a git repository, a base branch without an upstream and a detached HEAD without a pinned base SHALL give no status.

#### Scenario: Nothing to compare

- **WHEN** the folder is no git repository, its base has no upstream, or its HEAD is detached with no pinned base
- **THEN** there is no status

### Requirement: A read without a fetch stays local

A read without a fetch SHALL run only local git commands.

#### Scenario: The upstream moved on the server

- **WHEN** another clone pushes and no fetch runs
- **THEN** the counts and the remote-tracking branch stay as they were

### Requirement: The fetch updates only the base branch

A read with a fetch SHALL first fetch the base branch from `origin` into `origin/<base>`, also when the base has another upstream, with no tags, no submodule fetch and no other configured refspec.

#### Scenario: Origin has new commits, tags and refspecs

- **WHEN** the fetch runs
- **THEN** only `origin/<base>` moves: no tag is added, and no submodule or other branch changes

### Requirement: The fetch is bounded and never prompts

The fetch SHALL NOT show a prompt or run an askpass program, and SHALL stop after a timeout, 30 seconds by default.

#### Scenario: The remote hangs

- **WHEN** the fetch does not end in time
- **THEN** it fails with "git fetch timed out after <N> s"

#### Scenario: The remote asks for a password

- **WHEN** the remote needs credentials
- **THEN** the fetch fails without a prompt

### Requirement: A fetch result says when it worked and why it failed

The status SHALL carry the time of the last successful fetch. A failed fetch SHALL give git's message, or the timeout message, together with the local counts.

#### Scenario: A fetch fails after a successful one

- **WHEN** a fetch fails
- **THEN** the status keeps the local counts and the earlier fetch time, and gives the error

### Requirement: A project has one fetch at a time

A fetch for a project that already has one running SHALL join it, not start a second.

#### Scenario: Two reads ask for a fetch

- **WHEN** a second read asks while the first fetch runs
- **THEN** one git fetch runs

### Requirement: The epic-workflow base fetch is bounded

Before it starts a subtask lead, the epic workflow SHALL fetch the base branch with the same bounded fetch as the chip. A fetch that does not finish in time SHALL fail the subtask with "git fetch timed out after <N> s", and SHALL NOT start a lead.

#### Scenario: A hung remote

- **WHEN** the remote hangs when a subtask is due
- **THEN** the subtask is failed with that error and has no lead

### Requirement: Each state has one plain sentence

Each state SHALL have one sentence: "Up to date with <upstream>.", "<base> has <n> not pushed to <upstream>.", "<upstream> has <n> not in your local <base>.", or "<base> and <upstream> have diverged. <base> has <a> not pushed, and <upstream> has <b> not in your local <base>." The counts read "1 commit" or "<N> commits".

#### Scenario: The base is only ahead

- **WHEN** the base has commits that its upstream lacks and lacks none of the upstream's
- **THEN** the sentence says how many commits of the base are not pushed to the upstream

### Requirement: No state is shown by colour or icon alone

The state sentence SHALL be the chip's accessible label and the popover's main text.

#### Scenario: A screen reader reads the chip

- **WHEN** the chip is shown
- **THEN** its accessible name is the state sentence

### Requirement: An experimental switch shows the topbar chip

Settings > Experimental features SHALL show a switch "Show base branch sync status", off by default. Searching Settings for "sync" SHALL find that page.

#### Scenario: The user searches for it

- **WHEN** the user types "sync" into the Settings search
- **THEN** Experimental features is listed with the switch

### Requirement: With the switch off there is no chip and no sync git command

While the switch is off, there SHALL be no chip, and the app SHALL NOT count or fetch the base branch for it.

#### Scenario: A fresh profile

- **WHEN** a project is selected and the switch was never turned on
- **THEN** no chip shows, and nothing is counted or fetched for it

### Requirement: The topbar shows the chip

While the switch is on and the selected project has a status, the topbar SHALL show the chip next to `project / branch`. It SHALL show a check mark when in sync. Else it SHALL show an up arrow with the ahead count and a down arrow with the behind count, each only when above 0.

#### Scenario: In sync

- **WHEN** the switch is on and the base is in sync
- **THEN** the chip shows a check mark and no arrows

#### Scenario: Not in sync

- **WHEN** the base is ahead, behind or both
- **THEN** the chip shows only the arrows with a count above 0

### Requirement: The popover explains the state

Clicking the chip SHALL open a popover named "Base branch sync" that shows the state sentence and the last fetch time. The popover SHALL fit in the window.

#### Scenario: The user opens it

- **WHEN** the user clicks the chip
- **THEN** the popover shows the sentence and "Last fetched at ..."

#### Scenario: The window is narrow

- **WHEN** the window is narrow and the thread title is long
- **THEN** the popover stays inside the main area and the window

### Requirement: Only opening the popover and Refresh fetch

Only opening the popover and its "Refresh" button SHALL fetch, and never while a fetch runs. While a fetch runs, the popover SHALL show "Fetching..." and "Refresh" SHALL be disabled.

#### Scenario: The popover is opened again during a fetch

- **WHEN** the user closes and reopens it, or turns the switch off and on and opens it, while a fetch runs
- **THEN** no second fetch starts

### Requirement: A failed fetch shows git's message

A failed fetch SHALL show "Fetch failed: <git's message>" in the popover, and the chip SHALL keep the last counts.

#### Scenario: A refresh fails

- **WHEN** "Refresh" fails
- **THEN** the popover shows the failure and the earlier fetch time, and the chip is unchanged

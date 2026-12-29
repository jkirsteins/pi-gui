# thread-process Specification

## Purpose

TBD - created by archiving change freeform-threads. Update Purpose after archive.

## Requirements

### Requirement: A thread runs Lifecycle or Freeform

A thread SHALL run Lifecycle, the task lifecycle as today, only in a linked worktree that has `openspec/config.yaml`, with the lifecycle built-in on, and not marked Freeform. Every other thread SHALL be Freeform, also in the primary checkout. A Freeform thread gets no role, stage, gate, task state, card or guard, and no rule about code, commits or pull requests. The mark is an empty file `pi-gui-freeform` in the worktree's git folder, so it holds for every thread there and survives a restart.

#### Scenario: A Freeform worktree and the primary checkout run with no lifecycle, also after a restart

- **WHEN** the lifecycle extension runs with a fake `pi` and no saved role in a repository with `openspec/config.yaml` and a backlog in its primary checkout: once in a task worktree whose git folder holds `pi-gui-freeform`, and once in the primary checkout; each thread gets the first message "Fix the typo", calls `write` on `src/a.ts`, calls `create_child_thread` with the prompt "Look at the logs" and calls `set_stage` with stage design; then the plugin is restarted on the same session and the thread gets the message "More"
- **THEN** in both threads, at both messages, the system prompt has the lines "# Asking the user", "# Backlog" and "# Out-of-scope findings", each as a whole line; has no "# Backlog (not set up in this project)", "# Task lifecycle", "# Your role", "# Primary checkout" or "# Task lifecycle is off" section; and contains none of `set_stage`, `backlog_task` and "OpenSpec change"
- **AND** no lifecycle message, task state message, status line, card or task state file is made, the `write` and `create_child_thread` calls are not blocked, and `set_stage` answers "The task lifecycle is not active in this folder."
- **AND** a second task worktree of the same repository without `pi-gui-freeform` that gets the same first message still gets the "# Your role: task lead" section and task state stage discuss
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/freeform.test.ts "a Freeform worktree and the primary checkout run with no lifecycle, also after a restart"`

### Requirement: New thread always shows Lifecycle and Freeform, and disables Lifecycle where it cannot run

New thread SHALL always show the buttons "Lifecycle" and "Freeform". Lifecycle SHALL be blocked for Local, in a project without `openspec/config.yaml`, and when the project's loaded runtime has the lifecycle built-in off; a runtime that is not loaded yet SHALL count as on. While Lifecycle is blocked, the "Lifecycle" button SHALL be disabled, "Freeform" SHALL be pressed, and the group SHALL have a tooltip with the reason: "Lifecycle runs only in a Worktree thread.", "Lifecycle needs OpenSpec in this project." or "The lifecycle is switched off in Settings.". While it is not blocked, Lifecycle SHALL be pressed whenever the surface opens, the project changes or a thread has started. A Worktree start with Freeform pressed and Lifecycle not blocked SHALL mark the new worktree Freeform before its session starts; no other start marks it. There SHALL be no Spec or Plan button. The desktop SHALL tell the phone that a project offers the choice, and SHALL check a phone's start, with the same rule.

#### Scenario: The choice rule

- **WHEN** the rule is asked for: Worktree, a project with OpenSpec, the lifecycle on; the same with no runtime loaded; the same with Local; the same in a project without OpenSpec; and the same with the lifecycle off
- **THEN** the first two are not blocked, and the others are blocked with "local", "no-openspec" and "off"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/process-choice.spec.ts -g "Lifecycle is blocked for Local, without OpenSpec and with the lifecycle off, and not while the runtime is not loaded"`

#### Scenario: The buttons of a blocked and of a free choice

- **WHEN** the buttons are asked for with Lifecycle not blocked and Lifecycle picked, with Lifecycle not blocked and Freeform picked, and with Lifecycle blocked by each reason while Lifecycle is picked
- **THEN** a free choice has both buttons enabled, the picked one pressed and no reason; a blocked one has "Lifecycle" disabled and not pressed, "Freeform" enabled and pressed, and the reason text of its block
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/process-choice.spec.ts -g "a blocked Lifecycle is a disabled button next to a pressed Freeform, with the reason"`

#### Scenario: The phone is offered the choice before the desktop has loaded the project's runtime

- **WHEN** the projection is built from a state with no loaded runtime and the projects P1 (git, OpenSpec), P2 (git, no OpenSpec) and P3 (not git)
- **THEN** only P1 has `offers_process` true
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a project offers Lifecycle before the desktop has loaded its runtime"`

#### Scenario: A Freeform worktree thread changes files with no lifecycle, and the next thread starts on Lifecycle

- **WHEN** the desktop app with the built-in lifecycle and a scripted model has a git project A with a committed `openspec/config.yaml` and a git project B without it; the user opens New thread on A with Worktree selected, selects Local, selects Worktree, then picks project B, then picks A again, presses "Freeform" and starts a thread with the prompt "Write the note"; the scripted model calls `write` with the path `note.txt` and the text "hi", then answers "Done."
- **THEN** on A with Worktree the surface shows "Lifecycle" and "Freeform" with "Lifecycle" enabled and pressed and no tooltip on the group, and shows no "Spec" or "Plan" button
- **AND** with Local, and on B, both buttons still show, "Lifecycle" is disabled and not pressed, "Freeform" is enabled and pressed, and the group's tooltip is "Lifecycle runs only in a Worktree thread." with Local and "Lifecycle needs OpenSpec in this project." on B
- **AND** the started thread belongs to a new worktree of A whose git folder holds `pi-gui-freeform`, the `write` tool result is not an error, `note.txt` in that worktree holds "hi", the transcript has no lifecycle message, and its sidebar row has no stage badge
- **AND** when the user opens New thread again, "Lifecycle" is pressed, and a second Worktree thread started on A without touching the choice shows a lifecycle message that contains "role Lead", and its worktree's git folder has no `pi-gui-freeform`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-process.spec.ts -g "a Freeform worktree thread changes files with no lifecycle and the next new thread starts on Lifecycle"`

### Requirement: The app shows Freeform threads and their children as normal threads

The app SHALL treat a thread as part of a lifecycle task only when it runs Lifecycle by the rule of this capability. For a Freeform worktree, and for every worktree while the lifecycle built-in is off, the workspace record SHALL say so, and its threads SHALL have no task lead, no read-only box, no task member mark and no task changes. A child thread in such a workspace SHALL have no worker role and no worker label, also when its prompt starts with a `Role:` header.

#### Scenario: Threads of a Freeform worktree, and of every worktree while the lifecycle is off, are normal threads

- **WHEN** workspace records are built for a project P with OpenSpec and three linked worktrees: F, whose git folder holds `pi-gui-freeform`, and L1 and L2 without it; L1 and F each hold a lead thread with two children, one whose prompt starts with `Role: implementer | Effort: medium | Task: Fix it` and one whose prompt is "Look at the logs"; and the records are built once with the lifecycle on and once with it off
- **THEN** with the lifecycle on, F's record is Freeform and L1's and L2's are not; `readOnlyEntryOf` returns undefined for both children in F and returns L1's lead for both children in L1; the child links in F have no role and the implementer child in L1 has the role `implementer`; `taskThreadsOf` lists no threads for F's lead and lists L1's lead with an "Implementer" entry
- **AND** with the lifecycle off, the records of F, L1 and L2 are all Freeform, `readOnlyEntryOf` returns undefined for every child, no child link has a role, and `taskThreadsOf` lists no threads for either lead
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/freeform-threads.spec.ts -g "threads of a Freeform worktree, and of every worktree while the lifecycle is off, are normal threads"`

### Requirement: App-owned flags stay out of the user's flag controls

Extension flags whose names start with `pi-gui-` SHALL reach pi when the app sets them, but SHALL NOT be listed in the new-thread Flags menu, SHALL NOT be counted or listed in a thread's flags badge, and SHALL NOT be remembered as a project's default flags.

#### Scenario: Not remembered as defaults

- **WHEN** flags are resolved for a new thread with `pi-gui-started-by: "w:s"` and `env: "staging"`, both registered as string flags by an enabled extension
- **THEN** both are applied, and only `env` is in the remembered choices
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/extension-flags.spec.ts -g "app-owned flags reach pi but are never remembered as workspace defaults"`

#### Scenario: Not shown in the Flags menu or badge

- **WHEN** in the desktop app with the built-in lifecycle, a project extension registers the string flag `env`, and the user opens the Flags menu on the New thread surface, then starts a Worktree thread with "Freeform" pressed and no flag set
- **THEN** the Flags menu lists `--env` and no flag whose name contains `pi-gui-`, and the started thread shows no flags badge
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-process.spec.ts -g "app-owned lifecycle flags are not shown in the Flags menu or the thread badge"`

### Requirement: A saved Plan task reads as a normal Lifecycle task

The lifecycle SHALL read a saved task state that has `kind: "plan"` as a normal Lifecycle task. It SHALL ignore `kind` and keep every other field. It SHALL NOT fail, and it SHALL NOT name a kind or a plan file.

#### Scenario: A done Plan task loads as a normal task

- **WHEN** a task worktree holds a `state.json` written before this change with `kind: "plan"`, stage `done`, task name "Old plan" and outcome `completed`; `readState` reads it; and a lead thread in that worktree starts a run
- **THEN** `readState` returns stage `done`, task name "Old plan" and outcome `completed`, and no `kind` field
- **AND** the run throws no error, and its Task state message names stage done and the task "Old plan", and contains neither "Kind:" nor "Plan file"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a saved Plan task loads as a normal task"`

### Requirement: Saved Plan flags are dropped when the app reads its state

When the app reads its saved UI state, it SHALL drop the flag `pi-gui-task-kind` from the saved flags of every thread and keep every other saved flag. So no thread started as a Plan gets a notice about an unknown flag when it opens.

#### Scenario: A thread's saved Plan flag is dropped on read

- **WHEN** a UI state is written whose thread "ws:sess" has the saved flags `pi-gui-task-kind` "plan" and `pi-gui-parent-session` "abc", and whose thread "ws:only" has only `pi-gui-task-kind` "plan", and the state is read back
- **THEN** "ws:sess" has only `pi-gui-parent-session` "abc", and "ws:only" has no saved flags
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/persisted-data.spec.ts -g "a thread's saved Plan flag is dropped on read"`

### Requirement: The phone's New thread sheet always shows Where and Process

For a selected project, the phone's New thread sheet SHALL always show the rows "Where" (Local, Worktree) and "Process" (Lifecycle, Freeform). "Where" SHALL be disabled and show Local when the project offers no worktree, with the line "This project is not a git repository." below it. "Process" SHALL be disabled and show Freeform when Local is shown or the project does not offer the choice, with the line "Lifecycle runs only in a Worktree thread." for Local and "Lifecycle is not available in this project." otherwise. A start SHALL send what it sent before this requirement.

#### Scenario: A project that is not a git repository shows both rows disabled, each with its reason

- **WHEN** in the run of the scenario "The simulator app shows the glass shell of a paired desktop" the user opens the New thread sheet for the desktop's project, which is not a git repository
- **THEN** the rows "Where" and "Process" both show and are disabled, Local and Freeform are selected, and the lines "This project is not a git repository." and "Lifecycle runs only in a Worktree thread." show
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows the glass shell of a paired desktop"`

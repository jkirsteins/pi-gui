## RENAMED Requirements

- FROM: `### Requirement: New thread offers Lifecycle or Freeform only where both can run`
- TO: `### Requirement: New thread always shows Lifecycle and Freeform, and disables Lifecycle where it cannot run`

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: The phone's New thread sheet always shows Where and Process

For a selected project, the phone's New thread sheet SHALL always show the rows "Where" (Local, Worktree) and "Process" (Lifecycle, Freeform). "Where" SHALL be disabled and show Local when the project offers no worktree, with the line "This project is not a git repository." below it. "Process" SHALL be disabled and show Freeform when Local is shown or the project does not offer the choice, with the line "Lifecycle runs only in a Worktree thread." for Local and "Lifecycle is not available in this project." otherwise. A start SHALL send what it sent before this requirement.

#### Scenario: A project that is not a git repository shows both rows disabled, each with its reason

- **WHEN** in the run of the scenario "The simulator app shows the glass shell of a paired desktop" the user opens the New thread sheet for the desktop's project, which is not a git repository
- **THEN** the rows "Where" and "Process" both show and are disabled, Local and Freeform are selected, and the lines "This project is not a git repository." and "Lifecycle runs only in a Worktree thread." show
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows the glass shell of a paired desktop"`

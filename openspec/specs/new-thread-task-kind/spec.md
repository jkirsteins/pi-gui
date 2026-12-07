# new-thread-task-kind Specification

## Purpose

Lets the user choose, when starting a worktree thread in a project that uses the task lifecycle, whether the task is a Spec or a Plan, and keeps flags the app sets itself out of the user's flag controls.

## Requirements

### Requirement: The new-thread composer offers Spec or Plan for lifecycle tasks

The new-thread composer SHALL show a Spec / Plan choice next to the model and effort controls only when the Worktree environment is selected, the selected project has `openspec/config.yaml`, and an enabled extension registers the flag `pi-gui-task-kind`. Spec SHALL be selected whenever the new-thread surface opens, the project changes, or a thread has started.

#### Scenario: When the choice is shown

- **WHEN** the visibility rule is asked for: Worktree, OpenSpec project, flag registered by an enabled extension; the same with Local; the same in a project without OpenSpec; and the same with the flag registered only by a disabled extension
- **THEN** only the first shows the choice
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-kind-choice.spec.ts -g "the Spec and Plan choice needs a worktree, an OpenSpec project and the lifecycle"`

#### Scenario: The choice in the app

- **WHEN** the desktop app with the built-in lifecycle has a git project with a committed `openspec/config.yaml` and a git project without it, and the user opens New thread on the first project with Worktree selected, then selects Local, then selects Worktree on the second project
- **THEN** with Worktree on the first project the composer shows the buttons "Spec" and "Plan" with "Spec" pressed; with Local, and on the second project, neither button is shown
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/task-kind-chip.spec.ts -g "the Spec and Plan choice shows only for worktree threads in OpenSpec projects"`

### Requirement: Choosing Plan starts a Plan task

When the user starts a thread with Plan selected, the app SHALL start the thread's session with the extension flag `pi-gui-task-kind` set to `plan`. With Spec selected, or when the choice is not shown, the flag SHALL NOT be set.

#### Scenario: Plan, then Spec again by default

- **WHEN** in the desktop app with the built-in lifecycle and a scripted model, the user opens New thread on a git project with a committed `openspec/config.yaml`, selects Worktree, presses "Plan" and starts a thread; then opens New thread again and starts a second Worktree thread without touching the choice
- **THEN** the first thread shows the lifecycle message with `kind Plan`
- **AND** the second New thread surface has "Spec" pressed, and the second thread shows the lifecycle message with `kind Spec`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/task-kind-chip.spec.ts -g "a thread started as Plan is a Plan task and the next new thread starts on Spec"`

### Requirement: App-owned flags stay out of the user's flag controls

Extension flags whose names start with `pi-gui-` SHALL reach pi when the app sets them, but SHALL NOT be listed in the new-thread Flags menu, SHALL NOT be counted or listed in a thread's flags badge, and SHALL NOT be remembered as a project's default flags.

#### Scenario: Not remembered as defaults

- **WHEN** flags are resolved for a new thread with `pi-gui-task-kind: "plan"` and `env: "staging"`, both registered as string flags by an enabled extension
- **THEN** both are applied, and only `env` is in the remembered choices
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/extension-flags.spec.ts -g "app-owned flags reach pi but are never remembered as workspace defaults"`

#### Scenario: Not shown in the Flags menu or badge

- **WHEN** in the desktop app with the built-in lifecycle, a project extension registers the string flag `env`, and the user opens the Flags menu on the New thread surface, then starts a Worktree thread with "Plan" pressed and no flag set
- **THEN** the Flags menu lists `--env` and no flag whose name contains `pi-gui-`, and the started thread shows no flags badge
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/task-kind-chip.spec.ts -g "app-owned lifecycle flags are not shown in the Flags menu or the thread badge"`

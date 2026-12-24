## Why

A task in the Merge stage waits for GitHub CI before it turns "Ready". While its checks run, the lead's sidebar row shows no mark, so the task looks idle. The user cannot tell at a glance which tasks are only waiting for checks.

## What Changes

- The lifecycle plugin sees when the task's pull request has checks still queued or running in the Merge stage (stage id `monitor`), with no check failed. It then names the lead "[CI] <task>" instead of "[Merge] <task>".
- The sidebar reads the "[CI]" tag as the Merge stage. The stage badge still reads "Merge".
- A new sidebar status mark "ci": a dashed ring with the same size and place as the running spinner. It pulses and does not spin. Its tooltip is "Waiting for CI checks".
- The mark rolls up like the spinner. A parent row (for example an epic workflow row) shows it muted when a thread under it waits on CI. Its tooltip is then "A child thread is waiting for CI checks".
- Priority: a question for the user, a pause, a running thread (own or nested) and a turn-gate wait all win over the CI mark. Passed checks show the existing "[Ready]" check. A failed check shows no CI mark.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: the lead is named "[CI] <task>" in monitor while checks run.
- `sidebar-stage-badge`: the "[CI]" tag is split off as the Merge stage.
- `sidebar-child-activity`: the status mark priority gains "ci", and a new requirement defines the CI mark and its roll-up.

## Impact

- `plugins/lifecycle/src/merge-ready.ts`, `src/roles.ts`, `src/state.ts`, `extensions/lifecycle.ts`.
- `apps/desktop/contracts/stage-title.ts`, `apps/desktop/contracts/thread-groups.ts`.
- `apps/desktop/src/features/threads/sidebar.tsx`, `apps/desktop/src/styles/sidebar.css`.
- Tests: plugin unit and extension tests, desktop unit tests, two core Electron specs, one new `package.json` script.
- Not changed: other sidebar marks, the lifecycle stages and gates, the PR Babysitter, the phone projection, folder activity, the task pill styles (a lead pill in CI shows the default grey dot).

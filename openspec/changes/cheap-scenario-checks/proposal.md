## Why

The design picks the checks that every later stage runs. Nothing in the designer's instructions or the design gate weighs what a check costs. In TASK-360.31 the design asked for a layout matrix of 4 device configurations, value-by-value theme checks and colour pixel checks. The implementer then spent about 5.8 hours on 51 local simulator runs before the user stepped in. The user wants cheap checks by default, and wants to see and approve every expensive check on purpose.

## What Changes

- Every scenario states roughly how long its check takes, in a line under its "Verified by" line: `- **Takes:** about <number> s` (or `min`, or `h`). The design gate refuses a scenario without a valid line. The script gate of `amend_contract` does not need it, so tasks approved before this change can still amend.
- A scenario can mark its check expensive with a line `- **Expensive:** <why>`.
- A project can list its expensive checks in `openspec/lifecycle.json` under the key `expensiveChecks`: a list of texts. A check whose command contains one of these texts is expensive, even when the design does not mark it.
- Every design approval card shows a rough total: how many distinct checks run and roughly how long one pass takes. The plugin sums the durations the design states. It measures nothing.
- When a design has expensive checks, the approval card starts with an "Expensive checks" section. It lists each expensive check with its duration and why it is expensive. It says that confirming also approves these checks, and that the user types a reply instead to reject only them.
- The independent design checklist asks that every check that runs a device or appearance matrix, compares pixels or runs a full UI suite is marked expensive.
- The designer's instructions ask for the Takes line, prefer one cheap check per behaviour, say that checks that share a slow setup share one run, and say when to mark a check expensive.
- The plugin names no project, platform or test suite. Only the design and the project's config decide what is expensive.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `design-gate`: scenarios state durations, the approval card shows the total and the expensive checks, and the checklist asks that expensive checks are marked.
- `role-instructions`: the designer prefers cheap checks and states their cost.

## Impact

- `plugins/lifecycle/src/spec.ts`: parse the Takes and Expensive lines.
- `plugins/lifecycle/src/gates.ts`: refuse a scenario without a Takes line.
- New `plugins/lifecycle/src/check-cost.ts`: distinct checks, their durations and which are expensive.
- `plugins/lifecycle/src/state.ts`: read `expensiveChecks` from `openspec/lifecycle.json`.
- `plugins/lifecycle/src/ask.ts`: `designSummary` shows the total and the expensive checks.
- `plugins/lifecycle/src/gate-agent.ts`: one new design checklist item.
- `plugins/lifecycle/extensions/lifecycle.ts`: pass the project's list to the summary; the amend gate skips the Takes rule.
- `plugins/lifecycle/prompts/designer.md`: three new lines.
- Gate runs, skips and re-runs of checks do not change.

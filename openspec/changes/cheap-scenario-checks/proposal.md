## Why

The design picks the checks that every later stage runs. Nothing in the designer's instructions or the design gate weighs what a check costs. In TASK-360.31 the design asked for a layout matrix of 4 device configurations, value-by-value theme checks and colour pixel checks. The implementer then spent about 5.8 hours on 51 local simulator runs before the user stepped in. The user wants cheap checks by default, wants to see what one pass of the checks costs, and wants to approve every expensive check on purpose.

## What Changes

- Each check line in the `## Scenario checks` section of `tasks.md` gets a cost line right under it, indented two spaces, with a rough duration: `(about 2 s)`. Units are `s`, `min` and `h`. Markdown shows both lines as one list item. The check line itself does not change, so the gates that run today still read it. The design gate refuses a check without a valid duration. The script gate of `amend_contract` does not need it, so tasks approved before this change can still amend.
- A cost line can say the check is expensive: `(about 8 min, expensive: <why>)`.
- A project can list its expensive checks in `openspec/lifecycle.json` under the key `expensiveChecks`: a list of texts. A check whose command contains one of these texts is expensive, even when the design does not mark it.
- Every design approval card shows a rough total: how many distinct checks run and roughly how long one pass takes. The plugin sums the durations the design states. It measures nothing.
- When a design has expensive checks, the approval card message starts with an "Expensive checks" section. It lists each expensive check with its duration, why it is expensive and its command. It says that confirming also approves these checks, and that the user types a reply instead to reject only them.
- The card also gets a "Checks" tab with the same text, because the desktop card shows only its tabs. It is the first tab, or the tab right after "Changes" on a re-approval.
- The independent design checklist asks that every check that runs a device or appearance matrix, compares pixels or runs a full UI suite is marked expensive.
- Rule 2 of the shared rules shows the duration in the line format. The designer's instructions ask for the duration, prefer one cheap check per behaviour, say that checks that share a slow setup share one run, and say when to mark a check expensive.
- The plugin names no project, platform or test suite. Only the design and the project's config decide what is expensive.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `design-gate`: check lines state durations, the approval card shows the total and the expensive checks, and the checklist asks that expensive checks are marked.
- `role-instructions`: the shared rules and the designer prefer cheap checks and state their cost.

## Impact

- `plugins/lifecycle/src/spec.ts`: the check parser reads the cost line under a check line.
- `plugins/lifecycle/src/gates.ts`: refuse a mapped check without a duration.
- New `plugins/lifecycle/src/check-cost.ts`: distinct checks, their durations and which are expensive.
- `plugins/lifecycle/src/state.ts`: read `expensiveChecks` from `openspec/lifecycle.json`.
- `plugins/lifecycle/src/ask.ts`: the cost section in `designSummary`, and a Checks tab.
- `plugins/lifecycle/src/design-changes.ts`: the re-approval message takes the summary from its caller.
- `plugins/lifecycle/src/gate-agent.ts`: one new design checklist item.
- `plugins/lifecycle/extensions/lifecycle.ts`: build the summary and the Checks tab once; the amend gate skips the duration rule.
- `plugins/lifecycle/prompts/always.md` and `plugins/lifecycle/prompts/designer.md`.
- Gate runs, skips and re-runs of checks do not change.

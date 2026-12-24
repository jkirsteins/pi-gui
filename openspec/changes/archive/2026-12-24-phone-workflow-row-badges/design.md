## Context

The desktop sidebar marks an epic workflow thread in two ways (`apps/desktop/src/features/threads/sidebar.tsx`, around line 2243):

- A "Workflow" tag after the title, before the stage badge, when `thread.isWorkflow`.
- A progress line under the row with `thread.workflowProgress`.

Both come from `buildThreadSidebarModel` in `apps/desktop/contracts/thread-groups.ts`. It sets `isWorkflow: true` and `workflowProgress` together, for every thread that has a workflow in `state.workflows`. The text is `workflowProgressText(workflowCounts(workflow, state.sessionExtensionUiBySession))` from `apps/desktop/contracts/workflow-progress.ts`. It always has the "N of M merged" part, so it is never empty.

The phone projection (`apps/desktop/electron/remote/phone-projection.ts`, `projectThreads`) already walks the entries of `buildThreadSidebarModel`. So each entry it sees already has `isWorkflow` and `workflowProgress`. Today `workflowFields` uses `entry.isWorkflow` only to build the pills.

The core builds `ThreadRow` from `ThreadSummary` in `projects_view` in `crates/pi-remote-core/src/mirror.rs`. The iOS row is `ThreadRowView` in `apps/ios/Pi/Views/ThreadRowView.swift`.

## Goals / Non-Goals

**Goals:**

- A workflow row on the phone shows a "Workflow" tag and the same progress text as the desktop.
- The text follows the workflow live.
- Other rows look as they do today.
- An older desktop or an older phone keeps working.

**Non-Goals:**

- Any desktop UI change.
- The pills in an open thread, stage badges, and the read-only rules for subtask leads.
- A demo that changes the progress over time.

## Decisions

### One optional field carries both the tag and the text

`ThreadSummary` gets `workflow_progress: Option<String>`, with `#[serde(default, skip_serializing_if = "Option::is_none")]`. The phone shows the tag exactly when the field is present. No separate `workflow` flag is sent.

Why: on the desktop the flag and the text are set together and the text is never empty. A second field could only disagree with the first. One field keeps the phone in step with the desktop by construction.

Alternative: send `is_workflow: bool` and the text. Rejected: redundant, and it allows a tag with no line or a line with no tag.

### The projection copies the sidebar's text

In `projectThreads`, each summary gets `workflow_progress: entry.workflowProgress` when `entry.workflowProgress` is defined. It is spread in the same way as the other optional fields, so a plain thread has no key. The text is not computed again, so it is the same words as the sidebar. The text is not cut: it is a short list of counts.

### Live updates need no new code path

`apps/desktop/electron/remote/phone-view.ts` compares summaries by their JSON (`JSON.stringify(left) === JSON.stringify(right)`, line 68). A new text makes the summary differ, so the next state change carries the thread. The core replaces the stored summary, and the row is built again from it. So one projection test (new text after a state change) and one core test (a state change updates the row) prove the live path.

### The core passes the text through

`ThreadRow` gets `workflow_progress: Option<String>`. `projects_view` sets it to `t.workflow_progress.clone()`. Only listed rows get a row at all; subtask leads, workers and helpers are hidden as before.

### The iOS row

In `ThreadRowView`:

- The `badge` view becomes an `HStack(spacing: Theme.Space.xs)` with the tag first, then the stage badge. The tag is drawn when `thread.workflowProgress != nil`. It is `Text("Workflow")` with the stage badge's font, padding and capsule outline. Its border is `Theme.Palette.accent` and its text `Theme.Palette.textStrong`, like the desktop's `.session-row__workflow`. Its identifier is `thread-<id>-workflow`.
- `titleAndTask` gets a last line with the progress text, after the backlog task. It uses `Theme.Font.rowMeta`, `Theme.Palette.mutedSoft` and `lineLimit(1)`, like the desktop's progress line. Its identifier is `thread-<id>-progress`.
- In accessibility text sizes, the existing layout already puts `badge` under `titleAndTask`. Nothing more is needed.

The row button is `.accessibilityElement(children: .contain)`, so the new parts are their own elements, like `thread-<id>-stage` today.

### Demo text

In `crates/pi-remote-core/src/demo.rs`, `demo-8` "Run epic TASK-30" gets `workflow_progress` "1 of 2 merged - 1 needs you". Its one subtask pill needs the user. `demo-12` "Plan the docs site" gets "0 of 1 merged - 1 running". `demo-8` has no stage, so its tag stands alone. `demo-12` has the stage "Build", so its tag shows before the stage badge. No other demo thread gets the field.

### Compatibility

Checked in `crates/pi-remote-protocol/README.md` (Compatibility policy) and the code:

- No struct in the protocol crate uses `deny_unknown_fields` (`grep -rn deny_unknown crates/` finds nothing). An older phone reads a summary with `workflow_progress` and drops the field.
- A newer phone reads a summary from an older desktop with `#[serde(default)]`, so the field is `None` and the row looks as today.
- The version list in the README names only new messages and message fields that a peer must not send to an older peer. Display-only optional fields of `ThreadSummary` (`model`, `thinking_level`, `task_threads`, `workflow_threads`, and `TaskThread.provider`) were added without a new version. This field follows that rule. `SUPPORTED_VERSIONS` stays 1 to 9.

### Requirements are added, not modified

The open change `phone-pill-model-mark` modifies the remote-protocol requirement "A thread summary carries optional task and workflow fields". To avoid two changes rewriting the same requirement, this change adds its own requirement and its own round-trip test.

## Spikes

- Read `buildThreadSidebarModel`: `isWorkflow` and `workflowProgress` are set together from `state.workflows`, and the text always starts with "N of M merged".
- Read `phone-view.ts` line 68: summaries are compared by JSON, so any changed field is sent.
- `grep -rn deny_unknown crates/`: no match.
- Ran the check commands this change relies on, as they are today:
  - `node scripts/check-cargo-test.mjs pi-remote-protocol generated thread_summaries_carry_task_fields_and_read_without_them`: passed in this worktree.
  - `node scripts/check-cargo-test.mjs pi-remote-core task_threads worker_and_helper_pills_get_the_model_mark_of_their_provider`: passed in this worktree.
  - `pnpm exec playwright test -c apps/desktop/playwright.config.ts ...`: fails in this worktree with `Command "playwright" not found`, because the worktree has no `node_modules`. In the primary checkout, which has `node_modules`, `phone-projection.spec.ts` and `workflow-progress.spec.ts` with `-g "workflow"` gave 5 passed. The implementer runs `pnpm install` in the worktree first.
  - `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow`: passed in this worktree (`TEST EXECUTE SUCCEEDED`, exit 0). It builds the core, regenerates the Swift types into `apps/ios/generated`, and runs one UI test on the simulator.

## Risks / Trade-offs

- The phone shows the tag only when the desktop sends the text. A workflow thread from an older desktop shows no tag. Accepted: it then looks as it does today.
- The progress line has one line and truncates on a narrow phone. The desktop truncates too.

## Review bar

The checks prove:

- The protocol round-trips `workflow_progress` and leaves it out when absent.
- The projection sends the sidebar's exact text on a workflow thread, none on a plain thread or a subtask lead, and the new text after the workflow changes.
- The core puts the text on the workflow row, none on other rows, and updates or clears it on a state change.
- The iOS row shows the tag and the progress line with the right labels, the line under the title, the tag beside or under the title and before the stage badge, and neither on a plain row.

The checks leave out (accepted risk):

- The look of the tag and the line: colours, font, padding and truncation. No check compares pixels.
- That SwiftUI redraws a row when the core view changes on a live device. The core test proves the view changes. SwiftUI drawing of a changed view is existing behaviour.
- The needs-you count in the text. It comes from the desktop's `workflowCounts`, already covered by `apps/desktop/tests/unit/workflow-progress.spec.ts`.

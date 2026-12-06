# Proposal

## Why

A parent thread's sidebar row shows only its own status. A task lead ends its turn after it starts a worker, so while the worker runs the parent row has no mark at all. A busy task looks idle, especially when its children are collapsed, and a child that is waiting for the user's answer is easy to miss.

## What Changes

- A parent row whose own session is idle shows a new "children working" mark when any thread nested under it (child, grandchild, ...) is running. The mark is a spinner that looks clearly different from the normal running spinner.
- A parent row shows the existing "waiting for your answer" mark when any thread nested under it has a question open.
- The parent's status mark uses this order (first match wins): its own open question, a nested thread's open question, its own run, a nested thread's run, its own failure, its own unseen update.
- The roll-up works the same whether the parent's children are expanded or collapsed.
- Only threads actually nested under the row count. Archived or pinned children are already shown as top-level rows and do not roll up.

## Capabilities

### New Capabilities

- `sidebar-child-activity`: how a parent thread's sidebar row reflects the running and waiting state of the threads nested under it.

### Modified Capabilities

(none)

## Impact

- `apps/desktop/src/features/threads/thread-groups.ts`: the status-mark logic and its indicator type.
- `apps/desktop/src/features/threads/sidebar.tsx`: renders the new mark.
- `apps/desktop/src/styles/sidebar.css`: styling for the new mark.
- Tests: `apps/desktop/tests/unit/thread-groups.spec.ts`, new `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, and a `test:core:sidebar-child-activity` script in `apps/desktop/package.json`.

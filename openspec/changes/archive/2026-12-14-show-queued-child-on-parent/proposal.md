## Why

A lead thread can be idle while its child thread waits at the turn gate for a free slot. Today the lead's sidebar row then shows no status mark. The user sees nothing that says work is waiting.

## What Changes

- A parent row, at any depth, shows the slot mark when a thread nested under it waits at the turn gate.
- It shows the paused mark instead when any such nested thread waits because of high load.
- The nested mark comes after a nested run in the mark priority. A running row or a running descendant still shows the spinner.
- The nested mark has its own tooltip: "A child thread is waiting for a free slot" or "A child thread is paused - high load". The row's own wait keeps the current tooltips.

Out of scope: the Agent turns settings, the turn gate itself, the thread header, and the collapsed folder activity.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-child-activity`: a nested turn-gate wait rolls up to the parent row, and the mark priority list gains the own and nested turn-gate marks.

## Impact

- `apps/desktop/src/features/threads/thread-groups.ts` (`threadIndicator`)
- `apps/desktop/src/features/threads/sidebar.tsx` (status mark tooltip)
- `apps/desktop/src/i18n/messages/en.ts` (two new strings)
- Tests: `apps/desktop/tests/unit/thread-groups.spec.ts`, `apps/desktop/tests/core/turn-gate.spec.ts`

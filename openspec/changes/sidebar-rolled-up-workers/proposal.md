## Why

A sidebar row shows a muted running spinner when only threads under it run. The spinner says that something under the row is busy, but not what. The user wants the row to say who is working, without opening it.

## What Changes

- When a row's running mark is rolled up (`runningSource` is "rolled-up"), the row shows a short text that names who is working.
- The text names the running worker roles once each, in a fixed order: Designer, Implementer, Reviewer, PR Babysitter. Then it counts the other running threads as helpers: `Implementer, Reviewer, 2 helpers`, or `1 helper`.
- Running threads at any depth under the row count, also the hidden workers and helpers of a task lead.
- An epic workflow row names its running subtasks by backlog ID instead, for example `TASK-12, TASK-14`. A subtask counts when its lead or any thread under its lead runs.
- The text goes on the row's existing subtitle line (workflow progress, backlog task ID, or project label), after ` - `. A row with no subtitle line gets the text as its subtitle line.
- The text goes away when the threads under the row stop, and when the row's own thread runs.

Not changing: the spinner colours, the other status marks (CI, sleeping, waiting, turn gate), the child rows themselves, the phone and remote projection, and the chat header.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-child-activity`: a row with a rolled-up running mark names who is working on its subtitle line.

## Impact

- `apps/desktop/contracts/thread-groups.ts`: two new fields on `ThreadListEntry` (`workerRole`, `workflowTaskId`) and a new pure function `rolledUpWorkers`.
- `apps/desktop/src/features/threads/sidebar.tsx` and `apps/desktop/src/styles/sidebar.css`: the subtitle line markup and styles.
- Tests: `apps/desktop/tests/unit/thread-groups.spec.ts` and `apps/desktop/tests/core/sidebar-child-activity.spec.ts`.

# Design

## Context

`threadIndicator(thread)` in `apps/desktop/src/features/threads/thread-groups.ts` picks a row's single status mark from the row's own session only. `buildThreadSidebarModel` already nests children into `ThreadListEntry.children` (recursively) and sets `awaitingAnswer` per entry from pending extension dialogs. `sidebar.tsx` renders one `.session-row__status--<variant>` element and writes the variant to `data-sidebar-indicator`.

## Goals / Non-Goals

**Goals:**

- Roll nested running and waiting state up into the parent row's single mark.
- Keep the mark a pure function of the already-built `ThreadListEntry` tree.

**Non-Goals:**

- No change to the thread header, notifications, window badge or command palette.
- No count of how many children are busy.
- Failed and unseen states of nested threads do not roll up.

## Decisions

- **Compute in `threadIndicator` by walking `thread.children`.** The tree is already built and passed to the row, so no new state, IPC or store fields are needed. Alternative considered: precompute a flag in `buildThreadSidebarModel`. Rejected because `threadIndicator` is the single place that decides the mark, and a walk over a handful of children per render is negligible.
- **New variant `"children-running"` added to `ThreadIndicator`.** It renders as `.session-row__status--children-running`. Alternative: reuse `"running"` on the parent. Rejected by the user, who wants to tell "the lead is working" apart from "a worker is working".
- **Look of the new mark.** Same size and spin animation as the running spinner, but the colored arc uses the muted token `--muted-strong` instead of `--status-running`, so it reads as "something under here is busy" without competing with a real running row. Only theme variables already defined by the app are used.
- **A row title hint.** The new mark gets `title="A child thread is working"`, matching how the waiting mark carries a title.
- **Priority** (first match wins): own question, nested question, own run, nested run, own failure, own unseen. A nested question outranks the parent's own run because it needs the user. A nested run outranks the parent's own failure or unseen update because it is the current activity; the failure is still visible in the parent's transcript.
- **Only nested rows count.** Children that `nestThreads` leaves at top level (archived, pinned, orphaned, cyclic) are not in `children`, so they do not roll up. This falls out of walking `children`.

## Risks / Trade-offs

- [A parent with a long-finished failed run hides its failed mark while a child runs] -> Accepted; the failed mark returns when the child stops.
- [A deeply nested tree is walked on each render] -> Trees are a few rows deep in practice; the walk is linear in nested rows.

## Context

The sidebar row for a lead thread currently has three places that can carry state: the leading status slot (`threadIndicator` in `apps/desktop/src/features/threads/thread-groups.ts`), a trailing `WorkerSummary` on collapsed parents (`sidebar.tsx`), and the stage badge. Two archived changes, `fix-sidebar-thread-hierarchy` and `parent-thread-child-activity`, each added a worker-activity signal, so a busy collapsed lead shows a grey spinner on the left and a count plus green spinner on the right. The user's stated needs: know whether anything in the task is being worked on (lead or worker does not matter), know the stage, know when they are needed. This reverses the earlier decision to keep lead and worker activity visually distinct.

## Goals / Non-Goals

**Goals:**
- One status mark per row, one colour per meaning.
- Running rolls up from nested threads; waiting keeps rolling up and wins.
- Fix the chevron-to-status spacing and the off-centre, overlapping hover actions.

**Non-Goals:**
- Rolling up nested failed or unseen state. A failed or finished worker wakes its lead; the lead's own state is what the user acts on.
- Changing the stage badge, the waiting mark's look, or the tree indentation step.

## Decisions

- **Drop the `children-running` indicator value.** `threadIndicator` returns `"running"` when the thread or any nested (non-pinned, non-archived, i.e. present in `children`) thread is running. Priority: waiting (own or nested) > running (own or nested) > own failed > own unseen > none. Remove `.session-row__status--children-running` CSS and its JSX branch. Alternative: keep the variant but make it green. Rejected: two names for one look is dead weight.
- **Remove `WorkerSummary` and `countRunning`** and the `.session-row__workers` styles. Alternative: keep a plain count. Rejected by the "barely care about anything else" guidance; the chevron already signals children.
- **Chevron gap:** add a spacing variable (for example `--thread-disclosure-gap: 6px`) between the disclosure column and the status slot, and include it in `--thread-title-offset` so every title column, the "Show more" column and the guide line keep lining up. Leaf rows reserve the same space, so titles stay aligned. The chevron glyph is 12px centred in a 16px column, so the gap between glyph and slot becomes about 2px + 6px = 8px, matching the status-to-title gap.
- **Hover actions:** give `.session-row__action` a fixed square box (24x24, 16px icon, equal padding) instead of `padding: 6px; padding-right: 0`. Size the trailing area on hover/pinned from the action count and button size, and reserve room for the worktree icon plus a gap so the absolutely positioned cluster cannot cover it. Exact CSS is the implementer's call as long as the scenarios hold.

## Risks / Trade-offs

- [The user can no longer tell lead from worker activity at a glance] -> Accepted by the user; expanding the row shows which thread is running.
- [Wider left gutter by 6px shortens visible titles] -> Small; alignment scenarios guard the columns.
- [Square action boxes shift the archive icon about 4px left of its old flush-right position] -> Intended; it fixes the uneven hover background.

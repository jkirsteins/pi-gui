## Context

The sidebar row for a lead thread currently has three places that can carry state: the leading status slot (`threadIndicator` in `apps/desktop/src/features/threads/thread-groups.ts`), a trailing `WorkerSummary` on collapsed parents (`sidebar.tsx`), and the stage badge. Two archived changes, `fix-sidebar-thread-hierarchy` and `parent-thread-child-activity`, each added a worker-activity signal, so a busy collapsed lead shows a grey spinner on the left and a count plus green spinner on the right. The user's stated needs: know whether anything in the task is being worked on (lead or worker does not matter), know the stage, know when they are needed. This reverses the earlier decision to keep lead and worker activity visually distinct.

## Goals / Non-Goals

**Goals:**

- One status mark per row, one colour per meaning.
- Running rolls up from nested threads; waiting keeps rolling up and wins.
- Fix the chevron-to-status spacing and the off-centre, overlapping hover actions.
- Show when a task's pull request is ready to merge, as a "needs you" signal distinct from an open question.

**Non-Goals:**

- Rolling up nested failed or unseen state. A failed or finished worker wakes its lead; the lead's own state is what the user acts on.
- Changing the stage badge, the waiting mark's look, or the tree indentation step.

## Decisions

- **Drop the `children-running` indicator value.** `threadIndicator` returns `"running"` when the thread or any nested (non-pinned, non-archived, i.e. present in `children`) thread is running. Priority: waiting (own or nested) > running (own or nested) > own failed > own unseen > none. Remove `.session-row__status--children-running` CSS and its JSX branch. Alternative: keep the variant but make it green. Rejected: two names for one look is dead weight.
- **Remove `WorkerSummary` and `countRunning`** and the `.session-row__workers` styles. Alternative: keep a plain count. Rejected by the "barely care about anything else" guidance; the chevron already signals children.
- **Chevron gap:** add a spacing variable (for example `--thread-disclosure-gap: 6px`) between the disclosure column and the status slot, and include it in `--thread-title-offset` so every title column, the "Show more" column and the guide line keep lining up. Leaf rows reserve the same space, so titles stay aligned. The chevron glyph is 12px centred in a 16px column, so the gap between glyph and slot becomes about 2px + 6px = 8px, matching the status-to-title gap.
- **Hover actions:** give `.session-row__action` a fixed square box (24x24, 16px icon, equal padding) instead of `padding: 6px; padding-right: 0`. Size the trailing area on hover/pinned from the action count and button size, and reserve room for the worktree icon plus a gap so the absolutely positioned cluster cannot cover it. Exact CSS is the implementer's call as long as the scenarios hold.

- **Ready signal travels in the thread title.** The sidebar already learns the stage only from the `[Stage]` tag the lifecycle plugin puts in the lead's session name, and the name is persisted, so it survives restarts. Extension status lines (the dock) are runtime only and per live session, so they were rejected. The plugin stores `mergeReady` in `.pi/task/state.json`; `sessionName("lead", task, stage, ready)` returns `[Ready] task` only when `stage === "monitor" && ready`, so `nameLead` keeps the name stable across turns and every other stage ignores the flag.
- **When readiness is checked.** On `agent_settled` for a lead thread in the monitor stage, the plugin runs `gh pr view --json state,isDraft,mergeable,statusCheckRollup` (using the existing `Exec`), writes `mergeReady`, and renames. The babysitter reports to the lead, which wakes it, so readiness refreshes at least every babysitter cycle without a timer of its own. `mergeStateStatus` is ignored: on this repo it can read BLOCKED for missing reviews that the user, as owner, does not need. A `gh` failure means not ready. The pure parts (`isMergeReady(json)`, `refreshMergeReady(root, task, stage, exec)`) live in a new `plugins/lifecycle/src/merge-ready.ts` and are unit-tested; the `agent_settled` hook only calls `refreshMergeReady` and `pi.setSessionName`.
- **Badge text "Ready", neutral colors.** Green is already Done's color, so Ready stays neutral; the status slot carries the attention. `splitStageTitle` gains `Ready`.
- **Ready mark and priority.** New indicator value `"ready"`, drawn as a static check icon in the status slot (shape differs from the spinner, the amber waiting dot and the accent unseen dot). Order: waiting (own or nested) > own running > ready > nested running > own failed > own unseen > none. Ready beats a worker's run so a babysitter poll does not hide it; the lead's own run beats ready because the lead is then acting, for example merging. Ready beats failed and unseen because it is a newer, more specific state for the lead.

## Risks / Trade-offs

- [Readiness can be stale between lead turns, for example a check fails after the last babysitter report] -> The babysitter reports such changes to the lead, which re-checks on settle. The lead also re-checks with `gh pr view` before merging, as its instructions already require.
- [The "[Ready]" tag is not a lifecycle stage] -> `state.json` still says monitor; only the displayed name and badge change. `set_stage` to done renames to "[Done]" as before.

- [The user can no longer tell lead from worker activity at a glance] -> Accepted by the user; expanding the row shows which thread is running.
- [Wider left gutter by 6px shortens visible titles] -> Small; alignment scenarios guard the columns.
- [Square action boxes shift the archive icon about 4px left of its old flush-right position] -> Intended; it fixes the uneven hover background.

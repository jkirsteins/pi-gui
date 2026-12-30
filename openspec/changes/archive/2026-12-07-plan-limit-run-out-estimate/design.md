## Context

Plan limits reach the renderer as `SessionPlanLimits` (`packages/session-driver/src/usage.ts`): a `reportedAt` time and, per window, `windowMinutes`, `usedPercent` and an optional `resetsAt`. There is no history of readings. The hover card in `apps/desktop/src/features/conversation/context-meter.tsx` already renders one row per limit and re-renders every second while open.

We surveyed TokenEater, CodexBar, ccusage and Claude-Code-Usage-Monitor. The user chose the average-pace approach as CodexBar implements it in `UsagePace.weekly`.

## Goals / Non-Goals

**Goals:**

- A run-out time per limit from a single reading, with a clear "before reset" or "lasts until reset" answer.
- Pure, unit-tested estimate logic; the card only formats it.

**Non-Goals:**

- Storing readings, historical weekly profiles, run-out probability, workweek schedules (backlog ideas).
- Changing how headers are parsed or what the driver reports.

## Decisions

- **Average pace since window start, measured at `reportedAt`.** Window start = `resetsAt - windowMinutes`. Elapsed = `reportedAt - windowStart`. Pace = `usedPercent / elapsed`. Run-out = `reportedAt + (100 - usedPercent) / pace`. Using `reportedAt` instead of now keeps an old reading's pace correct; with now the pace would look slower the older the reading is. Alternative (now) rejected for that reason.
- **8% elapsed guard**, copied from CodexBar's burn-down widget: under 8% of the window the pace is too noisy (about 24 minutes for the 5-hour window, about 13.4 hours for the weekly one). TokenEater uses a smooth confidence factor instead; a hard cutoff is simpler to show as text.
- **Result shape.** A pure function in `apps/desktop/src/features/conversation/plan-limit-estimate.ts`, taking a limit, `reportedAt` and `now` (milliseconds), returning `undefined` (no estimate), `{ kind: "reached" }`, `{ kind: "lasts" }` or `{ kind: "runs-out", runsOutAt, resetsAt }` with absolute times so the card can count down on its existing one-second tick.
- **No estimate** when `resetsAt` is missing, `resetsAt <= now`, or `reportedAt < windowStart` (reading from an earlier window). Used percent at or over 100 is "reached" (checked after these guards, before the 8% guard). Used 0 is "lasts".
- **A projected run-out already in the past** (stale reading) is shown as "out in 0 min"; no special state.
- **Text and tone.** One `context-meter__note` line under each limit row: "At this pace: lasts until reset", "At this pace: out in <formatDuration>, <formatDuration> before reset", or "Limit reached". The runs-out line gets `data-tone="warning"` and the existing warning color. Reuses `formatDuration` from the card.

## Risks / Trade-offs

- [Idle time lowers the average pace, so a heavy session after a quiet stretch is under-reported] -> Accepted for this change; recent-pace and historical estimates are backlog ideas.
- [Readings only arrive when pi-gui itself makes a request] -> The pace is anchored at `reportedAt`, so a stale reading still gives the right pace for its moment; the line does not claim more freshness than the existing "resets in" value.

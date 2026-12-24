## Context

- The only stage that waits on GitHub CI is Merge (stage id `monitor`). Each time a lead turn settles in monitor, the lifecycle extension calls `refreshMergeReady` (`plugins/lifecycle/src/merge-ready.ts`, called from the `agent_settled` handler in `plugins/lifecycle/extensions/lifecycle.ts`). It runs `gh pr view --json number,state,isDraft,mergeable,statusCheckRollup`, stores `mergeReady` in the task state, and renames the lead with `sessionName` (`plugins/lifecycle/src/roles.ts`): "[Ready] <task>" or "[Merge] <task>".
- `nameLead` in `extensions/lifecycle.ts` also builds the lead name from the stored state on other events.
- The desktop app reads the tag with `splitStageTitle` (`apps/desktop/contracts/stage-title.ts`). `threadIndicator` (`apps/desktop/contracts/thread-groups.ts`) picks one mark per row. `runningSource` says whether a running mark is the row's own or rolled up. `sidebar.tsx` draws the mark in `.session-row__leading`.
- Rolled-up marks come from `thread.children`, which also holds task members (workers and the PR Babysitter) that have no row of their own.

## Goals / Non-Goals

**Goals:** the confirmed understanding: a "waiting on CI" mark on the lead row in Merge while checks are queued or running, rolled up muted to parent rows, below question, pause, run and gate-wait marks, gone when a check failed, replaced by Ready when checks pass, tooltip "Waiting for CI checks".

**Non-Goals:**

- Other sidebar marks, lifecycle stages and gates, the PR Babysitter.
- CI waiting in the PR or Review stages.
- Freshness of the title between lead turns (TASK-201).
- Folder activity (`folderActivity`) and the phone projection. Both look only at "waiting" and "running". They do not change.

## Decisions

### 1. Route: a "[CI]" title tag

The plugin already reaches the renderer through the lead's title, as "[Ready]" does. The CI state takes the same route. The lead is named "[CI] <task>" (with the backlog ID: "[CI] TASK-9: <task>"). The renderer reads "[CI]" as stage "Merge" plus a flag `ciPending: true`. So the stage badge still reads "Merge", and every other reader of `splitStageTitle` (backlog view, task summary, phone) sees the Merge stage.

Rejected: a new stage badge "CI" (changes the badge, which the user did not ask for); extension status lines (not kept on the session record the sidebar reads); polling checks in the app's `PullRequestOwner` (a second `gh` poller, every 10 minutes, a larger change).

### 2. Checks-pending rule

In `merge-ready.ts`, add `export function isCiPending(json: string): boolean`. It reads the same `gh pr view` JSON. It returns true when all of these hold:

- the JSON parses and `state` is `"OPEN"`;
- at least one check is pending: a check run whose `status` is not `"COMPLETED"`, or a commit status whose `state` is `"PENDING"` or `"EXPECTED"`;
- no check failed: no completed check run whose `conclusion` is outside `SUCCESS`, `NEUTRAL`, `SKIPPED`, and no commit status in state `FAILURE` or `ERROR`.

Draft and `mergeable` do not matter: the task waits on CI either way. A pending rule and the ready rule never both hold, because ready needs every check finished.

### 3. Storing and naming

- `TaskState` (`plugins/lifecycle/src/state.ts`) gains `ciPending?: boolean`, read like `mergeReady`.
- `sessionName` gains a seventh parameter `ciPending?: boolean`. For a lead in monitor: `ready` true -> "[Ready] ...", else `ciPending` true -> "[CI] ...", else "[Merge] ...". Other stages ignore both.
- `refreshMergeReady` computes `ciPending = result.code === 0 && isCiPending(result.stdout)`. It writes `mergeReady` and `ciPending` to the latest state when either changed, and passes `ciPending` to `sessionName`. Its return value keeps its shape (`name`, `ready`, `number`). In the non-monitor branches it passes `state.ciPending` / `latest.ciPending` to `sessionName`, which ignores it outside monitor.
- `nameLead` passes `state.ciPending` as the seventh argument.

### 4. Freshness

The CI mark is exactly as fresh as the Ready badge. The plugin refreshes it only when a lead turn settles in monitor. The PR Babysitter wakes every 10 minutes and reports to the lead when the state changes (ready, blocked), which starts a lead turn and so a refresh. So the mark can lag the real checks by up to one babysitter cycle, and longer if nothing starts a lead turn. Fixing that is TASK-201.

### 5. Indicator and priority

- `ThreadIndicator` gains `"ci"`.
- `splitStageTitle` returns `ciPending?: true` for a "[CI]" tag (spike below).
- New order in `threadIndicator`, first match wins: own or nested question ("waiting", not on finished rows); own pause; own run; own gate wait; "[Ready]"; nested run; nested gate wait ("paused", then "slot"); own "[CI]" title ("ci"); nested "[CI]" title ("ci"); own failure; own unseen; "none".
- Running wins over CI both own and nested, as the user asked. In Merge the lead's workers are mostly idle, and the PR Babysitter runs only for short wake-ups. So the lead row shows the CI mark most of the time and a short rolled-up spinner while the babysitter works.
- Add `export function ciSource(thread): "own" | "rolled-up" | undefined`, like `runningSource`: undefined unless the indicator is "ci"; "own" when the row's own title has the CI tag; else "rolled-up".

### 6. The mark

- `sidebar.tsx`: for "ci" draw `<span className="session-row__status session-row__status--ci[ session-row__status--rolled-up]">` with `title` "Waiting for CI checks" (own) or "A child thread is waiting for CI checks" (rolled up). The row gets `data-ci-source={ciSource(thread)}`.
- `sidebar.css`: `.session-row__status--ci` is 11px by 11px, `border-radius: var(--radius-pill)`, `border: 2px dashed var(--status-running)`, `animation: session-row-ci-pulse 1.6s ease-in-out infinite`. Add `@keyframes session-row-ci-pulse` that goes from opacity 1 to 0.45 and back. `.session-row__status--ci.session-row__status--rolled-up` sets `border-color: var(--status-running-muted)`.
- Same size, ring shape and place as the spinner. It differs in three ways: dashed, all four sides coloured, and it pulses instead of spinning.
- Reduced motion: `apps/desktop/src/styles/base.css` already cuts every animation under `prefers-reduced-motion: reduce`, as it does for the spinner. No extra rule.
- Task pills (`use-task-threads.ts`) compute the lead's indicator without children, so the lead pill gets "ci". No pill style is added: the pill falls back to the plain grey dot of `.task-pill__status`, as the "ready" pill does today. A pill style is out of scope.

## Spikes

1. **Real `gh` JSON for pending and failed checks.** Ran `gh pr view <n> --json number,state,statusCheckRollup` on open pull requests of `jkirsteins/pi-gui`. PR 225 had a running check: `{"__typename":"CheckRun","status":"IN_PROGRESS","conclusion":""}`. PR 226 had a failed one: `status: "COMPLETED", conclusion: "FAILURE"`. `gh run list` showed runs in status `queued`. This confirms the Decision 2 rule reads the real shape: a pending check run has a status other than `COMPLETED` and an empty conclusion.
2. **Title parsing.** Copied `stage-title.ts` to `/tmp/ci-spike`, added "CI" to the tag regex, mapped it to stage "Merge" with `ciPending: true`, and ran it with `node --experimental-strip-types`. Results: "[CI] Ship it" -> `{stage: "Merge", ciPending: true, title: "Ship it"}`; "[CI] TASK-9: Ship it" -> also `backlogTask: "TASK-9"`; "[Merge] Ship it" -> no flag; "[CIX] Ship it" and "CI: x" stay plain titles.
3. **Test commands.** `node --test` of `merge-ready.test.ts`, `roles.test.ts` and `lifecycle-merge-ready.test.ts` passed (24 tests). This worktree has no `node_modules`; the implementer runs `pnpm install` first.

## Review bar

The checks prove:

- the checks-pending rule on real-shaped `gh` JSON;
- the plugin names the lead "[CI]", "[Merge]" and "[Ready]" as checks run, fail and pass, through the real extension handler;
- title parsing and the full status priority, including roll-up;
- on the real Electron sidebar: the CI mark appears for a "[CI]" title, has the tooltip, is dashed, has the same size as the spinner and a different animation, rolls up muted to the parent, and gives way to the spinner while a thread runs;
- the full chain on the real app: the real lifecycle plugin with a fake `gh` changes the row from CI to no mark to Ready.

Left out, accepted risk:

- how the pulse looks and how smooth it is; only the animation name is checked;
- reduced motion (handled by the existing global rule in `base.css`);
- the task pill for "ci" (no style added; it shows the default grey dot);
- colours in every theme preset for the CI mark (it reuses the two spinner tokens, which an existing test covers in every preset).

## Risks / Trade-offs

- [The mark can be stale between lead turns] -> Same as Ready; tracked as TASK-201.
- [An older app shows "[CI] task" as plain text] -> Only during a version mismatch; harmless.

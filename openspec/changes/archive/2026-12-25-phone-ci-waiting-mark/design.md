## Context

PR #229 added a desktop CI mark. The lifecycle plugin titles a Merge-stage lead "[CI] <task>" while its pull request has a pending check and none failed (`plugins/lifecycle/src/roles.ts` `sessionName`, from `state.ciPending`, which `refreshMergeReady` in `src/merge-ready.ts` writes). `splitStageTitle` turns the title into stage "Merge" plus `ciPending: true`. `threadIndicator` in `apps/desktop/contracts/thread-groups.ts` picks one mark per row. `ciSource` and `runningSource` say whether a mark is the row's own or rolled up.

The PR Babysitter creates an interval scheduled task on its own thread (`plugins/lifecycle/prompts/babysitter.md`, every 10 minutes). Between runs it is idle, so it shows no mark. Scheduled tasks live in `DesktopAppState.scheduledTasks` (`ScheduledTaskRecord` in `apps/desktop/contracts/scheduled-tasks.ts`).

The sidebar model comes from `buildThreadSidebarModel(state, now, previous)`. It reuses a previous row object when `sameEntry` says nothing changed. Task pills on the desktop use `threadIndicator({ ...entry, children: undefined })` (`apps/desktop/src/app/use-task-threads.ts`) and draw `task-pill__status--<indicator>` (`task-pills.tsx`, CSS in `main.css`). Today no CSS exists for a "ci" pill.

The phone gets rows and pills from `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`). The phone list is flat: workers, helpers and subtask leads are pills. The core picks marks in `indicator()` and `pill_indicator()` (`crates/pi-remote-core/src/mirror.rs`). iOS draws them in `ThreadRowView.swift` and `TaskPillRow.swift`.

## Goals / Non-Goals

**Goals:**

- One rule set for both apps: own CI (title "[CI]", or sleeping with the task's CI pending), sleeping, and their roll-ups, in the priority the user chose.
- The marks show on desktop rows and pills and on phone rows and pills, with titles and VoiceOver labels that give the wake time.
- The marks follow scheduled-task changes and CI changes without a restart.
- Older phones and older desktops keep working.

**Non-Goals:**

- Changing the "[CI]" title rule or the lifecycle plugin.
- Making the task's CI fact fresher than the lead's title (see Risks).
- Counting sleeping or CI rows in a folded project's count. The desktop folder count holds only waiting and running rows too.
- A ticking countdown. The wake time is shown as a clock time.

## Decisions

### The facts: wake time and the task's CI

`buildThreadSidebarModel` adds two fields to each `ThreadListEntry`:

- `wakeAt?: string`: the earliest `nextRunAt` of the scheduled tasks with `status === "active"`, `target.kind === "existing-thread"` and the entry's `workspaceId` and `sessionId`. Left out when there is none.
- `taskCiPending?: true`: set on a task member (`taskMember`) whose task lead's session title has `splitStageTitle(title).ciPending`. The lead comes from `taskLeadOf`, which the function already calls. The title comes from the lead's `SessionRecord` in `state.workspaces`.

`sameEntry` compares both new fields, so a reused row never keeps a stale mark.

The task's CI fact comes from the lead's title because that is the one place the desktop sees the plugin's `ciPending` today. The desktop watches `state.json` only to bump a revision; it does not read its content. Reading it would add a second source of the same fact and new file reads. The babysitter does not copy any title: the rule reads the task's lead.

### The rule

`ThreadIndicator` gains "sleeping". `threadIndicator` becomes, first match wins:

1. own or nested question (not for finished stages) -> "waiting"
2. own pause -> "pausing" / "user-paused"
3. own run -> "running"
4. own turn wait -> "paused" / "slot"
5. "[Ready]" -> "ready"
6. nested run -> "running"
7. nested turn wait -> "paused" / "slot"
8. own CI -> "ci". Own CI is `ciPending` in the title, or `wakeAt` and `taskCiPending` together.
9. own sleep (`wakeAt`) -> "sleeping"
10. nested CI (any nested entry with own CI) -> "ci"
11. nested sleep (any nested entry with `wakeAt`) -> "sleeping"
12. own failure, own unseen, none, as today.

Own marks come before nested marks, as for CI today. Nested running stays above both.

`quietMark(entry)` returns `{ kind: "ci" | "sleeping"; source: "own" | "rolled-up"; wakeAt?: string } | undefined`. It returns a value only when `threadIndicator` is "ci" or "sleeping". The source is "own" when the entry's own condition holds. An own mark carries the entry's `wakeAt` (a "[CI]" lead with no scheduled task has none). A rolled-up sleep mark carries the earliest `wakeAt` of the nested entries. A rolled-up CI mark carries none. `ciSource(entry)` becomes `quietMark(entry)?.kind === "ci" ? source : undefined`, so its meaning and its existing scenario stay.

### Titles and time format

`apps/desktop/contracts/quiet-mark-title.ts` exports `quietMarkTitle(mark, now = new Date(), locale?: string, timeZone?: string): string`:

- ci own: "Waiting for CI checks", plus " - next check <time>" when `wakeAt` is set
- ci rolled-up: "A child thread is waiting for CI checks" (today's text)
- sleeping own: "Sleeping - wakes <time>"
- sleeping rolled-up: "A child thread is sleeping - wakes <time>"

`<time>` uses `Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" })` when the wake day equals today in that time zone. Otherwise it adds `month: "short", day: "numeric"`. The day check compares the `year`, `month` and `day` parts of both dates in that time zone.

iOS has `apps/ios/Pi/Views/QuietMarkText.swift`: `enum QuietMarkText { static func label(_ indicator: ThreadIndicatorView, wakesAt: String?, now: Date = Date(), locale: Locale = .current, timeZone: TimeZone = .current) -> String? }`. It returns nil for every other indicator. It parses `wakesAt` with `ISO8601DateFormatter` with `[.withInternetDateTime, .withFractionalSeconds]`, then without fractional seconds. It formats with `DateFormatter.setLocalizedDateFormatFromTemplate("jmm")` for today (a `Calendar` in that time zone, `isDate(_:inSameDayAs:)`), else "MMMdjmm". The phone keeps its own rolled-up wording ("... in subthreads"), as for the running spinner. Labels: "Waiting for CI checks" (+ " - next check <time>"), "Waiting for CI checks in subthreads", "Sleeping - wakes <time>", "Sleeping in subthreads - wakes <time>". When a sleeping mark has no parsable time, the label is "Sleeping" or "Sleeping in subthreads".

### Desktop look

- Sidebar: `indicatorVariant === "sleeping"` draws `<span className="session-row__status session-row__status--sleeping[ session-row__status--rolled-up]" title={quietMarkTitle(mark)}><MoonIcon /></span>`. The existing "ci" span takes its `title` from `quietMarkTitle` too. `MoonIcon` is new in `apps/desktop/src/ui/icons.tsx`: the `Icon` wrapper with `<path d="M15.5 12.2A6 6 0 0 1 7.8 4.5a6 6 0 1 0 7.7 7.7Z" fill="currentColor" />`. CSS in `sidebar.css`: `.session-row__status--sleeping` is `var(--thread-status-width)` square, a centred grid, `color: var(--status-running-muted)`, its svg 11 px; with `--rolled-up` it has `opacity: 0.55`.
- Pills: `use-task-threads.ts` also builds a map of `quietMark({ ...entry, children: undefined })` by key, passed to `TaskPills` as `quiet`. A pill with "ci" or "sleeping" puts `title={quietMarkTitle(mark)}` on its status span, and "sleeping" renders `<MoonIcon />` inside it. CSS in `main.css`: `.task-pill__status--ci` copies the sidebar ring (11 px, `border: 2px dashed var(--status-running)`, radius pill, `animation: session-row-ci-pulse 1.6s ease-in-out infinite`); `.task-pill__status--sleeping` copies the sidebar moon.

### Refresh

The marks are computed from `DesktopAppState`, so they follow every published state:

- The renderer rebuilds the model on every snapshot (`use-thread-sidebar-model.ts`). The snapshot holds `scheduledTasks`.
- `PhoneView` refreshes on every `host.subscribe` call (`phone-view.ts`), which follows each store emit.
- Scheduled-task changes publish: create, update, pause, complete and delete go through `replaceAndPersist`, which ends in `emit` or `refreshState`; a fire publishes on claim and as each run settles (`fireDueScheduledTasks`).
- A fire starts a run, so "running" wins. When the run ends, `nextRunAt` has moved on, so the moon returns with the new time.
- A lead title change is a session change, which publishes too.

The only gap is `sameEntry`, which ignores the new fields until this change adds them. The quiet-mark-priority scenario checks this with a previous model.

### Wire shape

`QuietMark { kind: QuietKind, rolled_up: bool, wakes_at: Option<String> }` and `QuietKind { Ci, Sleeping }` (typeshare, `rename_all = "snake_case"`). `rolled_up` uses `#[serde(default, skip_serializing_if = "is_false")]`. `wakes_at` uses `#[serde(default, skip_serializing_if = "Option::is_none")]`. Both `ThreadSummary` (after `rolled_up_running`) and `TaskThread` (after `rolled_up_running`) get `quiet_mark: Option<QuietMark>` with `#[serde(default, skip_serializing_if = "Option::is_none")]`. This replaces the `CiWaiting` enum and the `ci_waiting` field of commit 0daf399d2. The protocol version stays: old readers ignore the field, and an old desktop sends none, so a new phone shows no quiet marks.

### Core

`ThreadIndicatorView` gets `CiWaiting`, `CiWaitingRolledUp`, `Sleeping` and `SleepingRolledUp`, after `RunningRolledUp`. A helper `quiet_indicator(mark: Option<&QuietMark>) -> Option<ThreadIndicatorView>` maps kind and `rolled_up`. `indicator()` uses it after `rolled_up_running` and before `Failed`. `pill_indicator()` uses it after `rolled_up_running` and before `Failed`. `ThreadRow` and `PillView` get `wakes_at: Option<String>`, copied from the quiet mark. `header.rs` does not change.

### iOS look

- `CiWaitingRing` in `ThreadRowView.swift`: `Circle().strokeBorder(color, style: StrokeStyle(lineWidth: 2, dash: [3, 2]))`, 11 x 11, opacity animated from 1 to 0.45 with `.easeInOut(duration: 0.8).repeatForever(autoreverses: true)`, `color` default `Theme.Palette.success`; rolled-up passes `Theme.Palette.mutedStrong`.
- `SleepingMoon` in the same file: `Image(systemName: "moon.fill")` at 9 pt in an 11 x 11 frame, `Theme.Palette.mutedStrong`; rolled-up uses `Theme.Palette.muted`.
- The row's `mark` switch draws them with `markLabel(QuietMarkText.label(...)!, id:)`.
- `TaskPillRow.swift` draws the same views in `mark`, and `value` returns "ci-waiting", "ci-waiting-rolled-up", "sleeping", "sleeping-rolled-up".
- `project.yml` adds `Pi/Views/QuietMarkText.swift` to the `PiUITests` sources, as it does for `PushRouting.swift`.

### Demo rows

In "demo-website", after "demo-18", all idle. `DEMO_WAKE` is the fixed time "2030-01-01T09:30:00.000Z":

- "demo-19" "Add a search box": stage "merge", backlog "TASK-21", quiet ci. `task_threads`: "demo-19" "Lead" quiet ci; "demo-23" "PR Babysitter" quiet ci with `wakes_at` `DEMO_WAKE`.
- "demo-23" "PR Babysitter: Add a search box": `task_lead` "demo-19", quiet ci with `DEMO_WAKE`. Hidden from the list.
- "demo-20" "Run epic TASK-40": no stage, quiet ci rolled up, `workflow_threads`: "demo-20" "Workflow".
- "demo-21" "Ship the onboarding flow": stage "merge", quiet sleeping rolled up with `DEMO_WAKE`. `task_threads`: "demo-21" "Lead"; "demo-24" "PR Babysitter" quiet sleeping with `DEMO_WAKE`.
- "demo-24" "PR Babysitter: Ship the onboarding flow": `task_lead` "demo-21", quiet sleeping with `DEMO_WAKE`. Hidden from the list.
- "demo-22" "Watch the nightly build": no stage, quiet sleeping with `DEMO_WAKE`.

### Deployment

The desktop part runs in the Electron main process and the renderer, so the user's packaged app must be rebuilt and restarted after the merge. The phone part ships through TestFlight: Xcode Cloud builds every push to `jk` (`apps/ios/README.md`, "TestFlight release"). tasks.md holds the post-merge steps.

The packaged app lives at `apps/desktop/release/mac-arm64/pi-gui.app` in the primary checkout. Plain `package:dir` writes into that folder, which would replace the files of the running app. So the step builds to `apps/desktop/release/next` with the same command plus one output flag, then swaps the app with renames while pi-gui is quit, as the iOS README's "Dogfood setup" says. `pnpm run package:dir -- <flag>` does not work: pnpm passes the `--` on and electron-builder ignores the flag (spike 4).

pi-gui is quit with `kill -TERM`. Electron treats SIGTERM like Cmd-Q, so pi-gui's `before-quit` runs. If threads are running, pi-gui shows its quit prompt and does not quit. The script then gives up after 10 minutes and changes nothing. It never force-kills. This avoids AppleScript, which may need an Automation permission a human must grant.

## Spikes

1. **Old phones ignore a new field.** A scratch crate on today's `pi-remote-protocol` read a `ThreadSummary` and a `StateSnapshot` that both held an unknown key. Both read without an error. The types use no `deny_unknown_fields`. Serde ignores unknown keys at any depth, so a nested `quiet_mark` object is ignored too.
2. **`ciSource` on the rows the phone sees.** A scratch Playwright spec built "[CI] Own lead", "[Merge] Plain", a running "[CI] Runs", and a workflow row over a "[CI]" subtask lead. Results: own lead "ci"/"own", running "running"/none, plain Merge "none"/none, subtask lead "ci"/"own", workflow row "ci"/"rolled-up".
3. **SIGTERM quits Electron gently and respects a guard.** A throwaway Electron app logged `before-quit` and `will-quit` after SIGTERM and exited. With `event.preventDefault()` in `before-quit` it stayed running.
4. **Building to a side folder.** `pnpm run package:dir -- -c.directories.output=/tmp/x` passed a literal `--`, and electron-builder wrote to `release/` anyway. `pnpm run build`, then `pnpm exec electron-builder --mac --dir --publish never -c.mac.extendInfo.PiGuiCommit=$(git rev-parse HEAD) -c.directories.output=<dir>` in `apps/desktop` wrote `<dir>/mac-arm64/pi-gui.app` in about 3 minutes, with `PiGuiCommit` equal to `HEAD` and with `pi_remote_node.node`.
5. **A detached script survives its caller.** A shell started through `perl -MPOSIX=setsid` from a bash tool call kept running after the call ended, with parent pid 1.
6. **A lead row nests its babysitter.** A scratch spec built a task worktree with lead "[Merge] Ship it" and a running babysitter child (`role: "babysitter"`). The lead's entry had the babysitter in `children` and the indicator "running". The babysitter had `taskMember: true`. `taskLeadOf` on the babysitter returned the lead. So nested quiet marks roll up the same way, and the lead lookup needs no new code.
7. **Time formats.** Node `Intl.DateTimeFormat("en-GB", { timeZone: "UTC" })` on "2026-12-26T14:30:00Z" gave "14:30" for hour and minute, and "26 Dec, 14:30" with month and day. Swift `DateFormatter` with locale en_GB and UTC gave "14:30" for "jmm" and "26 Dec at 14:30" for "MMMdjmm". `Calendar.isDate(_:inSameDayAs:)` in UTC matched two times on the same day.
8. **Scheduled-task changes publish.** Read in `app-store-scheduled-tasks.ts`: `replaceAndPersist` ends in `store.emit()` or `store.refreshState()`, and `fireDueScheduledTasks` calls `store.emit()` after the claim and after each run. `PhoneView` calls `refresh()` on every `host.subscribe` call. The renderer's `useThreadSidebarModel` rebuilds on every snapshot. The e2e scenario checks this end to end (a create shows the moon, a pause removes it).

## Risks / Trade-offs

- [The task's CI fact is as fresh as the lead's title] -> The plugin refreshes `ciPending` only when the lead's run settles (`agent_settled` in `plugins/lifecycle/extensions/lifecycle.ts`). If CI turns green and the lead has not run since, the babysitter keeps the ring until the lead's next turn. Usually the babysitter's report wakes the lead soon. The lead's own ring has the same delay today. A fresher fact needs a plugin change; it is out of scope.
- [The wake time is a clock time] -> It does not tick. It is right until the task fires, and then the row changes.
- [The quit waits on the running-threads prompt] -> If any thread runs at the time, pi-gui asks the user and the relaunch does not happen. The script logs that and stops. Nothing is force-killed.
- [The look is checked only in part] -> Tests check classes, titles, labels, sizes and the dashed border. Colours, the moon's shape and the pulse are by reading the code.
- [New phone, old desktop] -> No field, so no quiet marks. Same as today.

## Review bar

The scenario checks prove:

- The desktop rule: sleeping from active existing-thread tasks only, own CI from "[CI]" or sleeping plus the task's CI, the full priority, roll-ups with the earliest wake time, and fresh rows when only a scheduled task changes.
- The desktop titles and their time format.
- On the real desktop: the babysitter pill's moon and ring, the lead row's rolled-up moon and own ring, the Lead pill's ring, and that a pause removes the mark.
- The projection sends `quiet_mark` on rows and pills exactly when `quietMark` gives one.
- The wire JSON, that the field is left out when absent, and that readers without the field read it.
- The core's priority for rows and pills, the wake time on rows and pills, and the unchanged badge.
- On iOS: the label text and time format, and in the demo the row marks with their labels and size, and the pill values.

They leave out, as accepted risk:

- Colours, the moon's shape and the pulse animation on both apps.
- A live run where a real scheduled task fires and the mark goes from moon to spinner and back. The rule and the refresh path are each checked.
- A live desktop-to-phone run. The parts are each checked; the existing paths join them.
- The post-merge rebuild and restart. It is a deployment step, checked by `node apps/desktop/scripts/check-running-build.mjs` at that time.

## Size

The change has 10 scenarios, so it stays one change. Splitting the sleep mark from the phone CI mark would ship the protocol twice and touch the same functions twice.

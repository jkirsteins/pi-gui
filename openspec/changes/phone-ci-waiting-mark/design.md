## Context

PR #229 added a desktop-only CI mark. The lifecycle plugin titles a Merge-stage lead "[CI] <task>" while its pull request has a pending check and none failed. `splitStageTitle` (`apps/desktop/contracts/stage-title.ts`) turns that into stage "Merge" plus `ciPending: true`. `threadIndicator` (`apps/desktop/contracts/thread-groups.ts`) returns "ci" after these higher marks: own or nested question, pause, own run, turn wait, Ready, nested run, nested turn wait. Then come own CI, nested CI, failed, unseen. `ciSource(entry)` returns "own", "rolled-up" or nothing. The sidebar draws an 11 px ring with a 2 px dashed border in `--status-running`. It pulses its opacity from 1 to 0.45 and back over 1.6 s. The rolled-up ring uses `--status-running-muted`.

The phone gets rows from `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`). That function already sends `needs_you` from `threadIndicator` and `rolled_up_running` from `runningSource`. The phone core picks a row mark in `indicator()` (`crates/pi-remote-core/src/mirror.rs`). iOS draws it in `ThreadRowView.swift`.

The phone list is flat. Rows with `task_lead` or `workflow_thread` are pills, not rows. So on the phone the rolled-up case is an epic workflow row whose subtask lead is "[CI]". A plain lead row is the own case.

## Goals / Non-Goals

**Goals:**

- A phone row shows the CI mark exactly when the desktop sidebar row shows it, own or rolled up.
- The ring matches the desktop look, with the VoiceOver labels "Waiting for CI checks" and "Waiting for CI checks in subthreads".
- Older phones and older desktops keep working.

**Non-Goals:**

- Any change to the desktop CI rules or look.
- A CI mark on phone pills. The desktop pills draw none.
- Counting CI rows in a folded project's active count. The desktop folder count holds only waiting and running rows too.

## Decisions

### The desktop sends the source, only when its indicator is "ci"

`projectThreads` sets `ci_waiting` from `ciSource(entry)`. `ciSource` returns a value only when `threadIndicator` is "ci". So every higher desktop mark already wins on the desktop side, including marks the phone does not know (pause, turn wait, nested turn wait). The phone needs no copy of the rule.

Alternative: send `ci_pending` from the title and let the core apply priority. Rejected: the core does not know pause or turn waits, so it could show CI where the desktop shows another mark.

### Wire shape: `ci_waiting: Option<CiWaiting>`

`CiWaiting` is a typeshare enum, `#[serde(rename_all = "snake_case")]`, with `Own` and `RolledUp` (wire "own" and "rolled_up"). The field uses `#[serde(default, skip_serializing_if = "Option::is_none")]`, like `stage`. One field with two values cannot say "own and rolled up" at once, which no row needs: own wins on the desktop.

The protocol version stays as it is. A new field that old readers ignore needs no version, the same as `rolled_up_running` and `provider` before it. An old desktop sends no field, so a new phone shows no CI mark, which is today's behaviour.

### Core: two new indicator variants after `RunningRolledUp`

`ThreadIndicatorView` gets `CiWaiting` and `CiWaitingRolledUp`. `indicator()` checks them after `rolled_up_running` and before `Failed`, the desktop's order. The higher checks are kept as guards, so a desktop that sends both still gets the desktop's order. `pill_indicator` does not change. `header.rs` counts only `Waiting`, `Running` and `RunningRolledUp` in a folded project, so CI rows stay out of the count without a change.

### iOS: a `CiWaitingRing` view next to `RunningSpinner`

`ThreadRowView.swift` gets `struct CiWaitingRing: View` with `var color: Color = Theme.Palette.success`. It draws `Circle().strokeBorder(color, style: StrokeStyle(lineWidth: 2, dash: [3, 2]))` in an 11 x 11 frame. Its opacity animates between 1 and 0.45 with `.easeInOut(duration: 0.8).repeatForever(autoreverses: true)`, a 1.6 s cycle, started in `onAppear`. The row's `mark` switch draws it with `markLabel`. Swift switches must be exhaustive, so `TaskPillRow.swift` maps the new cases to the same output as `.none` in both its `value` and `mark` switches. The core never sends them for pills.

### Demo rows

`demo.rs` gets two rows in "demo-website", after "demo-18":

- "demo-19", "Add a search box": idle, stage "merge", backlog "TASK-21", `ci_waiting: Some(CiWaiting::Own)`.
- "demo-20", "Run epic TASK-40": idle, no stage, `ci_waiting: Some(CiWaiting::RolledUp)`, `workflow_threads`: "demo-20" "Workflow" idle.

No other demo row changes.

### Deployment

The desktop part runs in the Electron main process, so the user's packaged app must be rebuilt and restarted after the merge. The phone part ships through TestFlight: Xcode Cloud builds every push to `jk` (`apps/ios/README.md`, "TestFlight release"). tasks.md holds the post-merge steps.

The packaged app lives at `apps/desktop/release/mac-arm64/pi-gui.app` in the primary checkout. Plain `package:dir` writes into that folder, which would replace the files of the running app. So the step builds to `apps/desktop/release/next` with the same command plus one output flag, then swaps the app with renames while pi-gui is quit, as the iOS README's "Dogfood setup" says. `pnpm run package:dir -- <flag>` does not work: pnpm passes the `--` on and electron-builder ignores the flag (spike 4).

pi-gui is quit with `kill -TERM`. Electron treats SIGTERM like Cmd-Q, so pi-gui's `before-quit` runs. If threads are running, pi-gui shows its quit prompt and does not quit. The script then gives up after 10 minutes and changes nothing. It never force-kills. This avoids AppleScript, which may need an Automation permission a human must grant.

## Spikes

1. **Old phones ignore the field.** A scratch crate in `/tmp/ci-spike` depended on today's `pi-remote-protocol`. It read a `ThreadSummary` JSON and a `StateSnapshot` JSON that both held a `ci_waiting` key. Both read without an error. The types use no `deny_unknown_fields`.
2. **`ciSource` gives the right source on the rows the phone sees.** A scratch Playwright spec in `/tmp/ci-spike-pw` built a state with "[CI] Own lead", "[Merge] Plain", a running "[CI] Runs", and a workflow thread whose node lead is "[CI] Subtask one" in a worktree. It ran `buildThreadSidebarModel`, `threadIndicator` and `ciSource`. Result: own lead "ci"/"own", running "running"/none, plain Merge "none"/none, subtask lead "ci"/"own", workflow row "ci"/"rolled-up".
3. **SIGTERM quits Electron gently and respects a guard.** A throwaway Electron app (the repo's `electron` package) logged its events. After SIGTERM it logged `before-quit`, `will-quit` and exited. With `event.preventDefault()` in `before-quit` it stayed running. So pi-gui's running-threads prompt still guards a SIGTERM quit.
4. **Building to a side folder.** `pnpm run package:dir -- -c.directories.output=/tmp/x` passed a literal `--` to electron-builder, which then wrote to `release/` anyway. Running `pnpm run build`, then `pnpm exec electron-builder --mac --dir --publish never -c.mac.extendInfo.PiGuiCommit=$(git rev-parse HEAD) -c.directories.output=<dir>` in `apps/desktop` wrote `<dir>/mac-arm64/pi-gui.app` in about 3 minutes. Its `PiGuiCommit` matched `HEAD` and it held `pi_remote_node.node`.
5. **A detached script survives its caller.** A shell started through `perl -MPOSIX=setsid` (fork, `setsid`, `exec`) from a bash tool call kept running after the call ended. It wrote its file 8 seconds later, with parent pid 1.

## Risks / Trade-offs

- [The quit waits on the running-threads prompt] -> If any thread is running at the time, pi-gui asks the user and the relaunch does not happen. The script logs that and stops. The lead reports it. Nothing is force-killed.
- [The ring look is not checked] -> The UI test checks label, place and size only. Colour, dashes and the pulse are by reading the code. This is accepted in the Review bar.
- [New phone, old desktop] -> No field, so no CI mark. Same as today.

## Review bar

The scenario checks prove:

- The desktop projection sends `ci_waiting` own and rolled up exactly when `ciSource` gives them, and not for running, needs-you or plain Merge rows, or for pills.
- The wire JSON of the field, that it is left out when absent, and that a reader without the field reads the new JSON.
- The core's priority between the CI marks and the higher marks, and that the badge still reads "Merge".
- On iOS, in the demo: the mark exists on both rows with the right VoiceOver label, the badge reads "Merge", and the mark is 11 x 11 pt.

They leave out, as accepted risk:

- The ring's colour, dash pattern and pulse animation on iOS.
- A live desktop-to-phone run with a real "[CI]" lead. The parts are each checked; the existing paths join them.
- The post-merge rebuild and restart. It is a deployment step and is checked by `node apps/desktop/scripts/check-running-build.mjs` at that time, not by a scenario.

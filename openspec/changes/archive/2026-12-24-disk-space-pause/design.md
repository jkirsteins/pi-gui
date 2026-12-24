## Context

pi-gui runs many agent threads at once. Each worktree thread holds a full checkout, and builds write a lot. When the disk fills, threads fail in confusing ways, and the phone shows a failed setup step as one cut line, for example `Creating worktree: Command fail...`.

What exists today:

- `TurnGate` (`apps/desktop/electron/turn-gate/turn-gate.ts`) decides when a start may begin. It holds low-priority starts while `LoadMonitor` (`load-monitor.ts`) says the load is high, with the wait reason `"load"`. A start the user makes passes at once. `resume(key)` ("Resume anyway") raises the thread's waiting requests to the user's priority.
- The composer (`apps/desktop/electron/conversation/app-store-composer.ts`, around line 725) sends a user message to an idle thread straight to the driver. Agent starts call `passTurnGate`. A message to a thread in a paused tree is queued, and the driver asks the gate before a queued message starts a turn (`acquireTurnSlot`).
- `ThreadPauseOwner` (`apps/desktop/electron/thread-pause/pause-owner.ts`) pauses top-level trees, stops their steps with `stopNow` while keeping queues, saves trees and queues in `thread-pauses.json`, holds completion notices, and continues runs on Resume with a note.
- The thread start runner (`beginThreadStart` in `apps/desktop/electron/workspace/app-store-worktree.ts`) runs the setup steps of a window or phone start, records them in a `ThreadStartRecord`, and keeps the raw `error` of a failed start.
- The phone gets provider limit lines in `limits` (`projectLimits` in `apps/desktop/electron/remote/phone-projection.ts`). The core shows the first line in its banner on the thread list and on thread screens.
- The phone projects a failed setup step as a tool entry with the text `"<label>: <raw error>"` (`threadStartTranscript`). iOS draws it with `lineLimit(1)` and no tap (`apps/ios/Pi/Views/ToolGroupView.swift`).

## Goals / Non-Goals

**Goals:**

- Two disk levels that pause work on their own, end with a margin, and are visible on the desktop and the phone.
- At the critical level: nothing new starts and running turns stop, with queues kept. Held starts go on by themselves later, and stopped threads continue on the user's Resume.
- A failed setup step reads in plain words on both surfaces, and the phone opens the full raw error.

**Non-Goals:**

- Freeing disk space, cleaning worktrees or build output (TASK-443 covers Rust build output).
- Plain summaries for failed tool calls of a model turn, or for run errors. The phone does not show run errors today.
- "Resume anyway" for a thread start that waits for disk space. The start goes on by itself, and the user can lower the mark in Settings.
- Holding `start_thread`, `create_child_thread`, forks and epic workflow lead starts before they create their thread. Their first turn is held by the gate. See Risks.
- A notification when a level starts.
- Phone thread rows that show the paused state. The phone banner says what is paused.
- Contrast checks of the new banner colours.

## Decisions

### 1. Reading free space

Add `apps/desktop/electron/turn-gate/disk-monitor.ts` with a `DiskMonitor` class, shaped like `LoadMonitor`:

```ts
export type DiskLevel = "normal" | "low" | "critical";
export const DISK_MARGIN_BYTES = 2_000_000_000;
export const GB = 1_000_000_000;

export interface DiskMonitorOptions {
  readonly paths: () => readonly string[];
  /** Bytes available to the user, or a rejection when the folder cannot be read. */
  readonly freeBytes: (path: string) => Promise<number>;
  readonly timers: { setInterval(callback: () => void, ms: number): unknown; clearInterval(handle: unknown): void };
  /** Undefined means no automatic readings; the test hook feeds them. */
  readonly sampleEveryMs: number | undefined;
  readonly onChange: (reading: { level: DiskLevel; freeBytes: number | undefined }) => void;
}

export class DiskMonitor {
  configure(settings: TurnSlotSettings): void;
  sample(): Promise<void>;
  feed(freeBytes: number): void;
  level(): DiskLevel;
  freeBytes(): number | undefined;
}
```

- `sample()` reads every path with `Promise.allSettled`, drops the rejected ones, and calls `feed` with the lowest value. With no readable path it changes nothing. A sample that starts while one is still in flight returns at once.
- The real reader in `app-store.ts` is `(path) => statfs(path).then((s) => s.bavail * s.bsize)` from `node:fs/promises`.
- `paths()` returns `options.userDataDir`, `store.worktreeRoot`, and the `path` of every workspace in `state.workspaces` that has no `rootWorkspaceId` (an open project folder). Duplicates are fine.
- `main.ts` passes `diskSampleMs: 5000` unless `appTestMode`, like `turnLoadSampleMs`.
- `configure` starts the timer and samples at once when `diskPauseEnabled` is on. When it is off it clears the timer and sets the level to normal.
- `onChange` fires when the level changes, or when `formatFreeSpace` of the free space changes while the level is not normal. So state pushes follow the banner text, not every byte.

### 2. Levels and the margin

`feed(freeBytes)` sets the next level from the current level, with `low = diskLowGb * GB`, `critical = diskCriticalGb * GB` and `M = DISK_MARGIN_BYTES`:

| Current | Next |
| --- | --- |
| normal | `free < critical` -> critical; `free < low` -> low; else normal |
| low | `free < critical` -> critical; `free >= low + M` -> normal; else low |
| critical | `free >= critical + M` -> (`free >= low + M` -> normal, else low); else critical |

The margin is 2 GB, fixed. Free space moves by hundreds of MB while builds write and delete temporary files. 2 GB covers that churn, so the levels do not flap. It is small next to the 10 and 50 GB marks, so work resumes soon after the user frees space. A margin in seconds, like "Resume after", is not needed: the disk does not swing like the load does. A settings change keeps the current level and applies the new marks from the next reading.

### 3. State

`DesktopAppState` gets `diskSpace?: { level: "low" | "critical"; freeBytes: number; resumeAtGb: number }`. It is set only while the level is not normal. `resumeAtGb` is the current level's mark plus 2. The app store sets it in the monitor's `onChange` and emits.

`apps/desktop/contracts/disk-space.ts` holds the shared text:

```ts
export function formatFreeSpace(bytes: number): string; // < 10 GB: "8.0 GB" (one decimal, rounded down); else "40 GB" (whole, rounded down)
export function diskSpaceLine(space: NonNullable<DesktopAppState["diskSpace"]>): { tone: "warning" | "error"; title: string; detail: string };
```

- low: tone `warning`, title `Low disk space: <free> free`, detail `Scheduled runs, reviewers and babysitters wait until <resumeAtGb> GB is free.`
- critical: tone `error`, title `Disk almost full: <free> free`, detail `Running threads were stopped. Nothing new starts until <resumeAtGb> GB is free. Free up space on your Mac.`

### 4. The turn gate

- `TurnWaitReason` becomes `"slot" | "load" | "disk-low" | "disk-critical"` (also the `turnWait` type of `SessionRecord`).
- Add `setDiskLevel(level: DiskLevel)`, like `setLoadHigh`: it walks and calls `onChange` when the level changed.
- `StartRequest` gets `forced: boolean`, false at creation. `resume(key)` sets `forced = true` on the thread's waiting requests, as well as `priority = "user"`.
- In `walk()`, right after the `if (this.reservations.has(request.key)) continue;` line, and before the load check:

```ts
if (this.diskLevel === "critical" && !request.forced) {
  reasons.set(request.key, "disk-critical");
  continue;
}
if (this.diskLevel === "low" && !request.forced && !request.exempt && request.priority === "low") {
  reasons.set(request.key, "disk-low");
  continue;
}
```

  The paused-tree check and the running-thread check stay before these lines. So a paused tree shows no disk reason, and a start to a running thread passes. The load floor is not used for the disk: the floor is part of the load pause, and the user asked for the same set of starts, not the same floor.
- The app store wires `onChange` of the disk monitor to `turnGate.setDiskLevel(level)`.

### 5. User messages at the critical level

In `sendComposerMessage` of `app-store-composer.ts`, the line `let paused = store.isThreadPaused(sessionRef);` becomes:

```ts
let paused = store.isThreadPaused(sessionRef) || store.diskLevel() === "critical";
```

So at the critical level a user message to an idle thread is queued as for a paused tree. The driver then asks the gate (`acquireTurnSlot`), and the gate holds it with `"disk-critical"`. "Resume anyway" grants it. When the level falls, the gate grants it, and it starts once. Runtime slash commands keep their path. `store.diskLevel()` is a new method of the composer host that returns the monitor's level.

### 6. Stop at the critical level, and Resume after it

`ThreadPauseOwner` gets a cause per tree and a disk switch:

- `PausedTree` gets `cause: "user" | "disk"`. `pause(root, cause = "user")` stores it.
- `SavedPauseTree` gets an optional `cause?: "disk"`. `serialize` writes `cause: "disk"` only for disk trees. `decodePauseFile` accepts the key `cause` with the only value `"disk"`, and refuses any other value. The file version stays 1. A tree without `cause` loads as `"user"`.
- `ThreadPauseView` gets `cause: "user" | "disk"`, and the app store copies it to the session record's `pause` view (`pause.cause`, set only for `"disk"`).
- New `async setDiskCritical(critical: boolean): Promise<void>`:
  - On `true` after `false`: for each root in `pausableRoots()`, `await this.pause(root, "disk")`. Then for every tree in `this.trees` that has a running thread, `await this.stopNow(tree.root)`. This stops user trees that are still pausing too, and they keep the cause `"user"`.
  - On `true` after `true`: nothing. Only the change into critical stops threads.
  - The stop skips a tree that is resuming: a Resume in progress is the user's, and its runs go on as after "Resume anyway".
  - On `false`: nothing but the stored value. No tree continues on its own.
  - The owner keeps the value in `diskCritical`. The app store calls `setDiskCritical(level === "critical")` from the monitor's `onChange`.
- `resumeNow` passes `DISK_NOTE` instead of `CUT_NOTE` for a cut thread of a disk tree:

```ts
export const DISK_NOTE = {
  customType: "pi-gui:disk-resumed",
  text: "Resumed after the disk was almost full: the current step was stopped before it finished.",
} as const;
```

Why the pause owner, not a new stop list: it already stops with the queue kept, saves trees and queues across a restart and a crash, keeps a stopped child from waking its parent with a completion notice, keeps the workflow runner from starting leads, and continues runs with a note. A plain Stop (`stopTree`) would drop the queues, which the user ruled out.

How a stopped thread goes on: only by the user's Resume. The user decided this in review, after two race findings in the automatic continue. A disk tree stays paused after the level falls and after a restart. Resume, or "Resume anyway" while the level is still critical, continues it as the user's Resume always does. Each thread whose step was stopped gets one run from its saved session with the disk note, then its waiting thread messages, then its queued messages, each once. Starts the gate held, and a new thread that waits for disk space, still go on by themselves when the level falls: they never started, so nothing was cut off.

### 7. A new thread waits for disk space

- `ThreadStartStepId` gets `"disk"`, label `"Waiting for disk space"`.
- In `beginThreadStart`, at the start of `run()`, when `store.diskLevel() === "critical"`: `await step("disk", () => store.waitForDiskSpace())`.
- `waitForDiskSpace(): Promise<void>` on the store resolves at once when the level is not critical, else on the next `onChange` whose level is not critical.
- The window and the phone show the step like the other steps. The phone gets it as a running tool entry.

### 8. Settings

- `TurnSlotSettings` gets `diskPauseEnabled: boolean`, `diskLowGb: number`, `diskCriticalGb: number`. Defaults: `true`, `50`, `10`.
- `validateTurnSlotSettings` adds, in this order:
  - `diskLowGb` not a whole number from 1 to 10000 -> `"Low disk space below must be a whole number of GB from 1 to 10000"`.
  - `diskCriticalGb` the same -> `"Disk almost full below must be a whole number of GB from 1 to 10000"`.
  - `diskCriticalGb >= diskLowGb` -> `"Disk almost full below must be lower than Low disk space below"`.
- Add the three keys to `toTurnSlotSettings` and to the key list of the strict decoder in `app-store-persistence.ts`, and to the turn-settings key list in `apps/desktop/electron/ipc/request-validation.ts`. `diskPauseEnabled` is a boolean there.
- `apps/desktop/src/features/settings/settings-turns-section.tsx` gets a "Disk space" group after "Machine load": the switch "Pause when disk space is low", and the numbers "Low disk space below" and "Disk almost full below". Their descriptions say the unit is GB of free space. The page shows the validation message as it does for the other numbers. `applyTurnSlotSettings` also calls `diskMonitor.configure`.

### 9. Thread marks and headers

- `turn-wait-chip.tsx`: `"disk-low"` -> `"Paused - low disk space"`, `"disk-critical"` -> `"Paused - disk almost full"`, keeping the "Resume anyway" button.
- The app store projects a disk tree's `pause.cause` as `"disk"` while the level is critical and as `"disk-cleared"` after that (`SessionRecord.pause.cause?: "disk" | "disk-cleared"`). The saved cause stays `"disk"`.
- `threadIndicator` (`apps/desktop/contracts/thread-groups.ts`): a session whose `pause.cause === "disk"` gives `"pausing"` while pausing and `"paused"` when paused. `"disk-cleared"` gives `"pausing"` or `"user-paused"`, like a user pause. A `turnWait` of `"load"`, `"disk-low"` or `"disk-critical"` gives `"paused"`, also for the nested rule.
- The sidebar mark of `"paused"` takes its title from the reason: own `turnWait`, else `pause.cause === "disk"`, else the first nested child's reason. New strings: `"Paused - low disk space"`, `"Paused - disk almost full"`, `"A child thread is paused - low disk space"`, `"A child thread is paused - disk almost full"`.
- The pause header (`apps/desktop/src/features/threads/thread-pause-chip.tsx`): for `pause.cause === "disk"` it shows `"Paused - disk almost full"` and a "Resume anyway" button that calls the existing `resumeThread`. For `"disk-cleared"` it shows `"Paused - disk was almost full"` and the usual "Resume" button. The `user-paused` sidebar mark of a `"disk-cleared"` session is titled `"Paused - disk was almost full"`. A child of a disk tree shows the text and the link to its top-level thread, with no button, as a paused child does.

### 10. The desktop banner

- New `apps/desktop/src/features/threads/disk-space-banner.tsx`: renders nothing without `snapshot.diskSpace`. Else a `div` with `data-testid="disk-space-banner"`, `data-level`, `role="status"`, holding `[data-testid="disk-space-banner-title"]` and `[data-testid="disk-space-banner-detail"]` with the text of `diskSpaceLine`.
- `App.tsx` renders it first in `<main>` (above `QuitWaitNotice`) and first in the `secondarySurfaceView` return (above `SecondarySurfaces`). So it shows in Threads, New thread, Settings, Skills and Extensions.
- Style it like `.quit-wait`, with a background of `--warning` (low) or `--error` (critical) mixed 12% into `--surface-muted`, and text in `--text-strong`.

### 11. The phone

- `projectLimits` puts `diskSpaceLine(state.diskSpace)` first when `state.diskSpace` is set, as a `LimitLine` with tone `LimitTone.Warning` or `LimitTone.Error`. The existing change logic sends it. The core banner already shows the first line on the thread list and on thread screens. Only the doc comment of `LimitLine` changes ("One limit status, as the desktop words it.").
- In `crates/pi-remote-protocol/src/envelope.rs`, `ToolCall` gets:

```rust
/// The raw error of a failed setup step, when the desktop has it.
#[serde(default, skip_serializing_if = "Option::is_none")]
pub error: Option<String>,
```

  Regenerate `generated/pi-remote-protocol.ts` and `generated/PiRemoteProtocol.swift` as `crates/pi-remote-protocol/README.md` says. An older phone ignores the field and an older desktop leaves it out, so the version stays 8.
- `threadStartTranscript` gives a failed step the label `` `${label} failed. ${summarizeFailure(start.error)}` `` and keeps the raw error for the entry. `keepTranscript` puts it in `tool.error`, cut to its first 2000 characters (`ERROR_MAX_CHARS = 2000`). To carry it, `TimelineTranscriptItem` tool items from `threadStartTranscript` get an optional `errorText` field that only the phone projection reads.
- In `crates/pi-remote-core`, `ToolRowView` gets `detail: Option<String>`, set from `entry.tool.error` in `tool_row`. Regenerate the core's view types as its typegen test requires.
- In `ToolGroupView.swift`, `ToolRow` with `tool.status == .failed` and a `detail` becomes a `Button` (`accessibilityIdentifier("tool-row-\(tool.index)")`) that opens a sheet `failed-step-detail`: the label, then the detail in a scrollable, selectable monospace `Text`, and a "Done" button. Rows without a detail stay as they are, and every row keeps the identifier `tool-row-<index>`.
- In `crates/pi-remote-core/src/demo.rs`, the failed entry "Ran pnpm install" of `install_history()` gets `error: Some("npm ERR! code ENOSPC\nnpm ERR! syscall write\nnpm ERR! errno -28\nnpm ERR! nospc ENOSPC: no space left on device, write")`. Its text stays the same, so the other demo tests keep working.

### 12. The failure summary

`apps/desktop/contracts/failure-summary.ts`:

```ts
export const FAILURE_SUMMARY_MAX_CHARS = 200;
export function summarizeFailure(raw: string): string;
```

1. If `/no space left on device|ENOSPC/i` matches -> `"Disk full: free up space on your Mac."`.
2. Split on `/\r?\n/`, trim each line, drop empty lines. Let `rest` be the lines that do not start with `Command failed:`.
3. Pick the first line of `rest` that matches `/^(fatal|error):/i`, else the first line of `rest`, else the first line, else `""`.
4. If longer than 200 characters, cut to 197 and add `"..."`.

`thread-start-surface.tsx` shows, inside the existing `role="alert"` div, `<div data-testid="thread-start-error-summary">{summarizeFailure(start.error ?? "")}</div>` and below it `<pre data-testid="thread-start-error-raw">{start.error}</pre>` (wrapping, scrollable, small monospace). The existing test that looks for "worktree add" in the alert still passes.

### 13. Test hooks

- `__PI_APP_TEST_HOOKS.feedDiskFree(bytes: number)` in `main.ts` calls `store.feedDiskFree(bytes)`, which calls `diskMonitor.feed(bytes)`. With no automatic readings in test mode, the level stays normal until a test feeds a reading, so the existing tests see no change.
- The e2e tests feed GB values as `gb * 1_000_000_000`.

## Spikes and assumptions

All spikes ran in `/tmp/disk-spike`, outside the worktree.

- **`fs.statfs` gives the free space.** `statfs(path)` returned `bavail * bsize` = 244.46 GB for `$HOME`, `/tmp` and the pi worktrees folder, in 0.1 to 0.4 ms each. `df -g` showed 227 "1G-blocks" for the same volume, which is GiB: 244.46e9 / 2^30 = 227.7. So pi-gui uses decimal GB, as Finder does. A missing folder rejects with `ENOENT`, which Decision 1 drops.
- **The shipped Electron has `statfs`.** Running a script with `ELECTRON_RUN_AS_NODE=1` in the release app printed `node 22.21.1 electron 37.10.3` and the same free space.
- **`bavail` leaves out purgeable space.** On APFS, Finder adds purgeable space to "available". So pi-gui may see less than Finder shows. That errs on the safe side.
- **The real `git worktree add` failure has a noise line before `fatal:`.** With `.git/worktrees` as a file, the error message was `"Command failed: git -C ... worktree add -b pi/x-1 ... HEAD\nPreparing worktree (new branch 'pi/x-1')\nfatal: could not create leading directories of '.git/worktrees/wt1': Not a directory\n"`. So the summary prefers a `fatal:` or `error:` line over the first line (Decision 12, step 3), and the e2e of the failed start expects the `fatal:` line.
- **The phone banner already covers both screens.** The provider limit e2e on the simulator (`provider-limit-status` spec) shows the first limit line on the thread list and after opening a thread. So the disk line needs no iOS change.
- **The pause owner can stop at once after a pause.** `pause()` adds the tree to `this.trees` before its first `await`, and `stopNow()` reads only `this.trees`. So `pause(root, "disk")` followed by `stopNow(root)` works without waiting for the step.
- **A user Resume skips the turn gate.** The `thread-pause` e2e "a parent and its child pause together and resume together" resumes three threads while another thread holds the only slot. So the Resume in Decision 6 is not held by the gate at the low level or by the turn limit.
- **Test mode has no automatic readings.** `main.ts` passes `turnLoadSampleMs` only outside `appTestMode`. Decision 1 does the same for the disk, so existing e2e tests keep a normal level.

## Review bar

The checks prove:

- the level logic, the margin and the lowest-folder rule, with a fake reader and timer;
- which starts the gate holds at each level, "Resume anyway", and the order of the grants;
- that the pause owner stops every running tree at the critical level, keeps queues, saves the cause, continues no tree on its own (also after a restart), and continues a disk tree on Resume with the disk note;
- in the real Electron window: the stop of a running turn, the queued user messages, "Resume anyway", the held messages going on when space returns, the stopped thread's "Paused - disk was almost full" and its Resume with each message once, the wait of a new worktree start, the low-level pause of a scheduled run, the banner text and level in the Threads view and in Settings, and the settings defaults, refusals and restart;
- the decode of saved settings;
- the phone projection of the disk line and of failed setup steps, with the summary rules and the raw error;
- on the iOS simulator: the tap on a failed row opens the full error.

They leave out, as an accepted risk:

- the real `statfs` reader and the 5 second timer in the running app (the tests feed readings through the hook);
- the banner's colours, contrast and layout in light and dark mode;
- the sidebar mark titles for a rolled-up child, and the "Paused - disk almost full" header of a child of a disk tree;
- the phone banner for the disk line on the simulator (the existing limit-line checks cover the banner itself);
- the disk wait of a start begun from the phone (it uses the same runner as the window);
- a restart of the real app during a disk pause (the unit test covers the saved file).

## Risks / Trade-offs

- `start_thread`, `create_child_thread`, forks and epic workflow lead starts still create their thread, and a worktree for some, at the critical level. Their first turn waits at the gate. An agent can only call these tools in a turn the user resumed anyway, or in a turn that started before the level. The workflow runner starts no lead while its tree is paused, which is the case whenever a lead ran when the level turned critical.
- A disk tree continues even when the turn limit is full, as the user's Resume does.
- A stopped thread waits for the user after the disk recovers. Its work does not go on unattended. The user chose this over the automatic continue, whose races review found twice.
- At 10 GB free the pause files can still be written. Below that, writes may fail. The pause owner then logs the failed save and tries again on the next change, as it does today.
- The low level holds reviewers and babysitters even when nothing else runs. That is the user's choice: low priority work waits until space is free.
- "Resume anyway" opens only the starts waiting at that moment. A later queued message of the same thread waits again at the critical level. This matches the load pause.

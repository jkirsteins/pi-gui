## Context

The renderer lag probe (`apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts`) gets Event Timing entries from a `PerformanceObserver` with `type: "event"` and `durationThreshold: 100`, set up in `lag-probe-preload.ts`. It keeps an entry only when its name is in `INTERACTION_EVENTS` (key, click, mouse button and pointer button events) and its duration is at least `LAG_PROBE_SLOW_INTERACTION_MS` (100 ms). Hover events are not in that set, so a slow hover is dropped.

The report (`lag-report.ts`) groups all interaction records by event and target. It does not give a per-run count and median for key presses and hovers.

## Goals / Non-Goals

**Goals:**

- Record slow hovers, one record per hover.
- Show per run the count and median duration of slow key presses and slow hovers.
- Give the user an exact procedure to record real use from a packaged build of this branch.

**Non-Goals:**

- Fixing any cause of lag. Each cause gets its own backlog subtask after the analysis.
- The recording, the analysis and the backlog filing. The lead does these after the build (see "Follow-up steps").
- File paths in targets (TASK-249), a scripted full-size workload (TASK-281.37), the compare command (TASK-248).
- Lag while the pointer moves inside one element. See "Spike results".

## Spike results

All spikes ran on this machine (macOS, arm64) with the Electron version this repo pins, 37.10.3.

### Spike 1: plain Electron app, same observer as the preload

Folder: `/tmp/hover-spike` (outside the worktree). An Electron 37.10.3 app with context isolation on. The preload creates the observer exactly as `lag-probe-preload.ts` does (`type: "event"`, `durationThreshold: 100`). Playwright moves the real mouse with `page.mouse.move`.

| Case                                                                               | Entries of 100 ms or more                                                                                                                        |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Element with a `mouseover` listener that busy-waits 300 ms                         | `pointerout`, `pointerleave`, `pointerover`, `pointerenter`, `mouseout`, `mouseover`, all 304 ms. Only `mouseover` has processing time (300 ms). |
| Element with CSS `:hover` only, no listener, whose hover restyles 300,000 elements | The same six entries, all 952 ms, processing 0. The duration includes the style and layout work.                                                 |
| Plain element, no CSS, no listener, renderer busy 400 ms when the pointer enters   | The same six entries, 344 ms, input delay 345 ms.                                                                                                |
| Pointer moves inside one element while the renderer is busy 400 ms                 | No entry.                                                                                                                                        |

Results:

- Hover entries arrive through the existing observer setup. No new observer and no frame timer is needed.
- Chromium reports them with or without a listener and with CSS `:hover` only.
- Moving inside one element gives no entry, because Event Timing leaves out `pointermove` and `mousemove`. Only a hover onto a new element is measured. This is an accepted gap.
- One hover gives six entries with the same duration. Counting them all would count one hover six times.

### Spike 2: the real app in the core test harness

A scratch spec under `/tmp/hover-core` used the worktree's own helpers (`startStopWorkRig`, `readRecordings`) with `PI_APP_TEST_MODE=background`, `PI_GUI_LAG_PROBE=1`, after `pnpm build` of current `jk`. It added a fixed element with test id `lag-hover-target` and a `pointerover` listener that busy-waits 300 ms, then moved the mouse from (100, 100) onto it.

Raw entries: one `pointerover` on `lag-hover-target` (304 ms), one `pointerenter`, one `mouseover`, one `pointerout`, one `mouseout`, and seven `pointerleave` (one per ancestor the pointer left). The recording had no interaction record, because the probe drops hover events today.

Results:

- The real app in background test mode delivers hover entries, so a core test can check the hover path.
- `pointerenter` and `pointerleave` fire once per entered or left ancestor, so they over-count. `pointerover` fires once per hover, and its target is the element the pointer entered.

### Decision

Add only `pointerover` to `INTERACTION_EVENTS`. The record keeps the event name `pointerover`. The report calls it a hover.

## Decisions

1. **Record hovers as interaction records.** A slow `pointerover` becomes an `interaction` record with the existing fields. The record format does not change, and `decodeRendererBatch` already accepts any event name. The alternative, a new record type, would need format, decoder and report changes for no gain.
2. **One event per hover: `pointerover`.** See the spike. `mouseover` would also fire once, but `pointerover` covers pen and touch too.
3. **One event per key press: `keydown`.** A key press gives `keydown`, `keypress` and `keyup` entries. The key count uses `keydown` only, so one key press counts once. The other key records stay in the "Slow interactions" table.
4. **A new report section, "Typing and hover".** It has one row per run with `Run`, `Slow key presses`, `Key median ms`, `Slow hovers`, `Hover median ms`. It appears in the single-run report and the multi-run report, after the slow interactions section. A median of no values shows `-`, not 0, so an empty run is not read as fast. The existing tables do not change.
5. **Machine load: nothing to add.** Main already writes a `load` record every 5 seconds (`lag-probe.ts`, `createCpuReader`: `os.loadavg()[0]`, core count, machine CPU, pi-gui CPU, other programs CPU, busy flag). The report already has `## Machine load` with the sample count, busy samples, and the median and max of each value, and it flags a noisy run. The analysis reads machine load from that section.

## Review bar

The scenario checks prove:

- In the real app, a slow hover onto an element gives exactly one `pointerover` interaction record with its target and timings, and no other hover event is recorded.
- The report counts slow `keydown` and `pointerover` records per run and gives their medians, in the single-run and multi-run reports, with `-` for an empty median.

They leave out (accepted risk):

- Lag while the pointer moves inside one element. Event Timing does not report it.
- Hovers faster than 100 ms. The threshold is the same as for key presses.
- Whether the recorded numbers match what the user feels. The real recording and its analysis show that.
- The packaged build and the recording procedure. The existing `test:prod:packaged-lag-probe` check covers that the packaged app records when started with `open -n -a <app> --env PI_GUI_LAG_PROBE=1`. This change does not alter that path.

## Recording procedure

The user runs this once the implementer has pushed the hover probe to this branch. The lead says when.

### 1. Quit the normal pi-gui

Quit pi-gui with Cmd+Q, at a time when no important run is in progress. This is required:

- The packaged build of this branch uses the same user data folder, `~/Library/Application Support/pi` (the app name is `pi`). It shows the same threads, projects and settings, which is what a real-use recording needs.
- pi-gui takes a single-instance lock on that folder (`app.requestSingleInstanceLock()` in `electron/main.ts`). A second copy that does not get the lock exits at once, so it would record nothing.

This lead thread is in the same user data, so it is also there in the branch build.

### 2. Build and start the branch build with the probe on

One command, from any folder:

```sh
cd "/Users/janis.kirsteins/Library/Application Support/pi/worktrees/pi-gui/task-281-39-measur-8d4e79" && pnpm install --frozen-lockfile && pnpm --dir apps/desktop run package:dir && open -n -a "$PWD/apps/desktop/release/mac-arm64/pi-gui.app" --env PI_GUI_LAG_PROBE=1
```

- `package:dir` builds the app and packages it without an installer. On this machine it took about 4.5 minutes. The app lands at `apps/desktop/release/mac-arm64/pi-gui.app` in this worktree.
- `open -n` starts a new process, so `--env PI_GUI_LAG_PROBE=1` reaches it even though the normal pi-gui has the same bundle id.
- Checked on current `jk`: `pnpm install --frozen-lockfile` and `package:dir` succeed in this worktree, and the existing test `tests/production/packaged-lag-probe.spec.ts` passed against that build (it starts it with `open -n -a ... --env PI_GUI_LAG_PROBE=1` and a temporary user data folder).

### 3. Use the app for 20 to 30 minutes

- Open at least 4 threads, and keep at least 2 of them streaming for most of the time.
- Type in the composer of a thread while others stream. Type normal sentences, several times.
- Hover over sidebar thread rows, transcript messages, tool rows and buttons. Move across many elements, not inside one.
- Switch between threads now and then.
- Use the app normally otherwise. Leave other programs as they usually are. The report states machine load, so a busy machine is visible.

### 4. Quit the branch build

Quit it with Cmd+Q. Quitting writes the last summary and an `end` record. Then start the normal pi-gui again.

### 5. Where the recording is

`~/Library/Application Support/pi/lag-probe/<UTC date>T<hh-mm-ss>-<pid>.jsonl`. The folder comes from `startLagProbe` in `lag-probe.ts` (`app.getPath("userData")` + `lag-probe`). The probe keeps the newest 20 recordings and deletes only older recording files (`lag-probe-files.ts`).

The user does not need to move any file. The lead runs on the same machine and reads that folder. The user only tells the lead that the recording is done.

### 6. The report

From this worktree:

```sh
pnpm --dir apps/desktop run lag-report -- --latest --out /tmp/lag-report-task-281-39.md
```

`--latest` picks the newest recording in the default folder. To report on a named file, pass its path instead of `--latest`. Checked on current `jk`: the command made a report from the recording of the packaged test (with `--dir <folder>`).

## Follow-up steps (not scenarios)

These are acceptance criteria 2 to 4 of TASK-281.39. The lead does them with the backlog tools while the pull request is in review:

1. The user records as above.
2. The lead makes the report and reads: "Typing and hover" (slow key press and hover counts and medians), "Machine load", the renderer and main sources of lag, and slow frames.
3. The lead files one backlog subtask under TASK-281 for each cause the report shows.

## Risks / Trade-offs

- [Only hovers onto a new element are measured] -> Hover lag in this app comes from hover onto rows and buttons, which crosses element boundaries. The spike shows those are reported, with or without listeners.
- [A hover target is often an inner element, for example `span`] -> The target is the entered element's test id or tag name, the same rule as for key presses. The counts and medians do not depend on it, and the renderer sources of lag show where the time goes.
- [More records during heavy hovering] -> Only hovers of 100 ms or more are recorded. The existing bounded-work test still applies to the record buffer.

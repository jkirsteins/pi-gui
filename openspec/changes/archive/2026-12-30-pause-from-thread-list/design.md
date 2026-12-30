## Context

Pausing exists on the Mac only. `electron/thread-pause/pause-owner.ts` owns it, and `withThreadPause` in `app-store.ts` puts `pause`, `pauseAvailable` and the root on each session. The header's `ThreadPauseChip` reads them. The phone gets none of it: a paused thread looks idle there.

Archive from the phone's list is the model for this change: `crates/pi-remote-core/src/archive.rs`, `ThreadListView.swift`, and the `archive` command in `phone-commands.ts`.

## Goals / Non-Goals

**Goals:** pause and resume from the phone's list and from the Mac's thread menu, by one rule, with the state visible on the phone.

**Non-Goals:** see "Not in this change" in the proposal. The pause owner does not change.

## Answers to the open questions

| Question | Answer | How it was checked |
|---|---|---|
| Disk pauses | Follow the header. Disk still full: "Resume anyway". Disk has space again (`disk-cleared`): "Resume" and the normal Paused mark. Both call `resumeThread`. | Read `thread-pause-chip.tsx` and `withThreadPause` |
| Does a swipe to the right clash with a system gesture? | No, for a swipe that starts on the row. The list is the root of its stack, so there is no back gesture. iPhone: a short swipe shows the button, a full one runs it, also from 1 point off the screen's edge. iPad with two columns: the short and the full swipe work, and the list stays. A swipe from 1 point off the edge did nothing there: the action did not run and the list stayed. We accept this | Spike: a test button on the leading edge in a scratch clone, run on the iPhone and iPad simulators with the fake desktop. The cause of the iPad's edge case was not looked for |
| What shows between the tap and the answer? | The mark changes at once: `Pausing` or `Resuming`. The action goes away until the desktop's list shows a new one. | Read `archive.rs` and the `action-feedback` spec |
| Where does a refusal show? | In the project's header, as for Archive (`header.errors`). | Read `on_archive_result` |
| Mark priority | `thread_mark` stays the only order. A paused thread with an open question shows "Needs you", as on the Mac. It still offers Resume. | Read `thread_mark`: the question is tested before the pause |

## Decisions

### 1. One rule in the shared core

In `crates/pi-client-core/src/thread_actions.rs`:

- `PauseFacts { available, paused, pausing, child, disk }` and `pause_action(PauseFacts) -> Option<PauseAction>`, with `PauseAction::{Pause, Resume, ResumeAnyway}`.
- `ThreadFlags` gets `pause: Option<PauseAction>`. `thread_menu` puts the matching `MenuEntry` directly after Archive, and puts none for an archived thread.

In `crates/pi-client-wasm`, `threadMenu` takes the five facts as the bits after `scheduled`, and a new `pauseAction(bits)` returns the name or undefined. In `contracts/thread-action-facts.ts`, one function makes the facts from a `SessionRecord`: `available` from `pauseAvailable`, `child` from `pause.root`, `disk` only from the cause `disk`. The menu and the phone projection both use it.

`ThreadPauseChip` keeps its own code. It also has Stop now and the link to the parent, and its result is the same. The one difference is a tree still pausing by a full disk: the header says "Resume anyway", but `resumeNow` refuses it with "The thread is still finishing its step.", so the menu and the phone do not offer it.

Alternative: let the phone core decide from raw facts. Then the desktop must send the root and the cause too, and old phones would keep old rules.

### 2. The Mac's menu

- `thread-actions.tsx`: entries `pause-thread` "Pause thread", `resume-thread` "Resume thread" and "Resume thread anyway", with `PauseIcon` and `PlayIcon`, no shortcut, and `busyKey` `threadPauseKey`.
- `use-thread-actions.ts`: handlers that call `pauseThread` and `resumeThread` with the labels "Pausing..." and "Resuming...". No early patch: the desktop shows the real state within one push.
- The sidebar row must show the progress and the error, because the thread may not be open. Add `threadRowActionKeys` to `action-keys.ts`: `threadActionKeys` and then `threadPauseKey`. Use it at the two places in `sidebar.tsx` that use `threadActionKeys`. The header keeps `threadActionKeys`, because the chip there already shows the pause key. Else the header would show it twice.
- The chip's labels for Pause and Resume become "Pausing..." and "Resuming...", because the row now shows them as progress text.

### 3. The protocol

`ThreadSummary` gets `pause: Option<ThreadPause>` and `pause_action: Option<PauseAction>`, optional and left out when empty. `ThreadAction` gets `Pause` and `Resume`. The README's rule is that a new variant needs a new version, so `SUPPORTED_VERSIONS.max` is 19 and `PAUSE_SINCE_VERSION` is 19. The desktop sends the two fields to every phone, since decoders ignore unknown fields. Two actions and not one "toggle": a tap on "Pause" must never resume.

### 4. The desktop's side of the phone

- `projectThreads` sets both fields from the session. The pills do not carry them.
- `expectPhoneCommand` accepts `pause` and `resume`.
- `handlePhoneCommand` reads the live snapshot, asks the rule of Decision 1, and refuses with the texts of the spec. Else it calls `host.pause` or `host.resume` and answers with `answerWith`.
- `main.ts` wires them like `stop`: `withActionErrorScope(() => store.pauseThread(ref))`. They are not in the window action queue, which a long command can hold.

### 5. The phone core

- A new `src/pause.rs`. The model gets a list of waiting pause commands, each with its id, thread, project, action, the `pause_action` it was sent for, and whether the desktop took it.
- `EarlyChange` is not used: it needs a `Change` of the shared core and is for rows and names. The waiting command ends at the same points: `answer_early`, `forget_settled`, `forget_taken` and `end_early` call the new code too.
- Two events, `PauseThread` and `ResumeThread`. Each sends only when the row offers that action. Resume covers Resume anyway.
- Marks: `shown_mark` gets the pause facts, so `thread_mark` keeps the order. For a waiting pause the row is marked as if its summary had `pausing`. For a waiting resume, `Paused` and `PausedDisk` become `Resuming`; any other mark stays. Do this before the folded count.
- The folded count follows the shared `folder_activity`: a pausing thread no longer counts as running, as on the Mac.

### 6. The phone's screen

- `ThreadListView.swift`: `.swipeActions(edge: .leading, allowsFullSwipe: true)` with one button, no destructive role, since the row stays. The same button goes above Archive in `.contextMenu`. An empty leading set gives no swipe.
- `ThreadRowView.swift`: the marks and their labels. Use the SF Symbol `pause.fill` in `mutedStrong` for the paused marks, and `RunningSpinner` in `mutedStrong` for Pausing and Resuming. `QuietMarkText.swift` and `TaskPillRow.swift` switch over the marks and need the new cases.
- The title bar of the open thread shows the same label with no extra work: `ThreadScreen.swift` reads `markLabel`.

### 7. The fake desktop

It keeps one flag: whether "running" is paused. `pause` and `resume` set it, answer ok and send a snapshot. "running" offers Pause at the start. Two threads never change: "idle-2" is `pausing` with no action, and "idle-3" is `paused_disk` with `resume_anyway`.

## Risks / Trade-offs

- [A full swipe pauses by accident] → A second swipe resumes it, and a pause loses no work.
- [The state changes twice before the desktop sends its list, so the early mark stays] → A fresh snapshot ends it. It needs a pause and a resume within one push.
- [The list on the phone is old when the user taps] → The desktop checks its live state and refuses.

## Migration

None. Old phones and desktops agree on version 18 and show no pause.

## Review fix round 1

Decision 8. The proposal says that how pausing works does not change. One fault in it had to be fixed, because the phone must get the real result of a resume. The fault is on `jk` too, for the Mac's own Resume.

- Fault: `resumeAfterPause` in `session-supervisor.ts` resolved also when the run did not start. The pause owner then deleted the pause, and the thread stayed idle with no message.
- Now it rejects. The pause owner already keeps the tree and passes the error on in that case.
- A `runFailed` event can come before or after that rejection, since events and answers cross the process boundary apart. The owner takes a failed run out of the threads to continue, so a second Resume would start nothing and still succeed. So the driver marks the event with `resumeNotStarted`, and main does not tell the owner about such an event.
- The Mac's Resume changes in this case only: the pause stays, and the header or the row shows the error.
- The thread's own error on the Mac stays. A failed run is a fact about the thread, and a phone message that fails to start sets the same error. The earlier text "a failure SHALL not show on the desktop" was wrong for it.

Alternative: check the thread's status after a phone resume. It would leave the pause lost and the Mac wrong.

## Size

The gate counts 19 scenarios. Fourteen are new. The other five belong to requirements whose text changes, and OpenSpec needs them copied; one of these changes a line on the version range, and one a line on what a snapshot carries. Keep one change: the user asked for the phone and the Mac together, and both use the same rule. A split would give the phone or the Mac its own copy of the rule for a time.

## Review bar

The checks prove:

- The rule in the shared core, for each pause state.
- In the running Mac app: pause and resume from the row menu of a thread that is not open, the same entries in the header's menu, both entries in the command palette, one next request to the model, and the progress and the error on the row.
- In a unit test of the Mac's menu: "Resume thread anyway" for a full disk, "Resume thread" after it has space, and that both resume.
- In the running Mac app over the relay: a phone's pause and resume, the state it gets back, the two refusals, and a resume that cannot start and is tried again.
- On the driver: a resume that cannot start rejects, for a missing credential and for a failure inside pi's start.
- On the phone core: the marks and their order, the offered action, one command per tap, the early mark, its three ends (answer and change, refusal, lost connection), and no pause with a desktop of version 18.
- On the iPhone simulator with a fake desktop: the full swipe, the short swipe, the long press, that Archive is still on the other side, and the labels "Pausing", "Paused", "Paused, disk almost full" and "Resume anyway". The three marks are checked in the list and under the title of the open thread.

The checks leave out:

- A real full disk behind the new entries. The checks give the state to the menu, the projection, the phone core and the phone's screen, each on its own.
- "Resuming", and the change of the mark at the tap, on the phone's screen. The fake desktop answers at once. The phone core covers when they show.
- A refusal on the phone's screen. The phone core puts it in the project header's errors, which the screen shows today for Archive.
- The app against a real desktop in one test. The relay test covers the desktop's half, and the simulator test the phone's.
- Running an entry from the command palette. The check covers that the entries show; the palette runs the same action object as the header's menu.
- The Mac's own button for a resume that cannot start. It calls the same `resumeThread` as the phone, and a failed action already shows on the row and in the header.
- An iPad in the automatic checks. See the answers above for what the spike did.
- Colours, icons and animation. The implementer looks at screenshots.

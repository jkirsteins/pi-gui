## Context

Backlog task TASK-518. By design (TASK-417, TASK-360.9, TASK-360.26) the phone card holds only its heading and options. The context reaches the phone only as a `question` transcript entry, which `keepTranscript` in `apps/desktop/electron/remote/phone-projection.ts` keeps while the card is open.

On 2026-12-27 the phone showed TASK-473.10's relayed card "Does this capture what you want?" in the workflow thread "UI Responsiveness UX Audit" with no record above it. The session file (`2026-12-24T08-19-43-816Z_261a6507-....jsonl`) holds the record on line 679 (request `edb06d02-...`, with its subtask). It also holds an earlier mirrored record of TASK-473.10 on lines 677 and 678 (asked 13:14, answered 13:29). The phone drew neither: it showed the lead's 12:14 "PR #260 ... merged" message right above the card. So the phone's copy of the transcript stopped at 12:14, and every mirrored write after that was missing, not only the open one.

## Root cause

Main gets a thread's driver events only while it listens to that thread: `ensureSessionSubscribed` in `app-store.ts` registers a listener, and the runtime watches a session only while a listener exists (`subscribe` and `watch` in `apps/desktop/electron/runtime/runtime-families.ts`). Main listens to a thread when a window opens it (`ensureSessionReady`) or when a cross-thread writer calls `ensureSessionSubscription` first.

The phone reads a thread with `getThreadTranscript` (`app-store.ts`). It loads the transcript cache once and does not listen. The workflow owner writes mirrored records with its host function `appendQuestionRecord`, wired in `app-store.ts` straight to `this.driver.appendQuestionRecord`. It does not listen either. So after a desktop start (or a lost runtime process), until a window opens the workflow thread:

1. The phone opens the workflow thread and main caches its transcript from disk.
2. A subtask lead asks. Main draws the card (it comes from the lead's own dialog state), so the phone gets the card.
3. `mirrorQuestions` writes the record to the session file. The driver emits `transcriptItemAppended`, but nobody listens, so the cache stays old.
4. Every phone refresh reads the old cache. The record never shows. Opening the thread in a window reloads the cache, which is why the desktop looked right.

The same path writes the outcome (`mirrorOutcome`) and the records of worker and helper cards shown in their entry point (`route.from`). So one fix covers subtask lead cards, sub-thread cards and their outcomes.

## Spikes

All in the scratch folder, on a clone of this branch, built with `pnpm build`, run as a core Playwright test appended to `apps/desktop/tests/core/epic-workflow.spec.ts` (based on `setup`, `approveWorkflow`, `finishLead`, `tickWorkflows` and the remote-bridge helpers).

1. Reproduce. Steps: approve the workflow, finish TASK-1.2, select another thread, restart, pair a Rust test phone, subscribe it to the workflow thread, tick so TASK-1.3's lead starts and opens "Which store?". Result on the unchanged code: the phone got the card, but no "Which store?" record within 60 seconds. A new subscribe gave the same: card, no record. After the window clicked the workflow thread and the phone subscribed again, the record was there. This reproduces the bug and confirms the cause.
2. Fix with `ensureSessionSubscription` before the write. Result: the record reached the phone in a `state_change` without a new subscribe. Test passed.
3. Fix with `ensureSessionReady(ref, { refreshCommands: false })` before the write (the chosen fix, Decision 1). Result: same pass. The existing tests "a lead's question shows to the user in the workflow thread by default" and "a lead's cards are answered in the workflow thread" also passed with it.
4. Without any fix, the same test failed again (control run).

The iOS UI tests were not run in a spike. Xcode 27.0 and the iOS 26.3 and 27.0 simulator runtimes are installed, and other worktrees on this machine have `target/ios` from `ios.mjs build`.

## Goals / Non-Goals

**Goals:** TASK-518 acceptance criteria #1 and #2, and the user's decisions in discuss.

**Non-Goals:**

- Context inside the phone card, or any phone protocol change. Deferred by the user.
- Desktop card behaviour and how cards are answered.
- Loading older transcript pages to reach a record that is not loaded. The button shows only when the record is loaded (Decision 2).
- Other writers that append to a thread without listening, such as `appendNote` for workflow notices. Same class of bug, but not a card's context. Reported to the lead as a possible follow-up.

## Decisions

### 1. Make the entry thread ready before a mirrored write

In `app-store.ts`, in the host object passed to `createWorkflowOwner`, replace

```ts
appendQuestionRecord: (ref, write) => this.driver.appendQuestionRecord(ref, write),
```

with

```ts
appendQuestionRecord: async (ref, write) => {
  await this.ensureSessionReady(ref, { refreshCommands: false });
  await this.driver.appendQuestionRecord(ref, write);
},
```

Why `ensureSessionReady` and not `ensureSessionSubscription`: when main does not listen yet, `ensureSessionReady` also drops and reloads the cached transcript, as a window open does. With `ensureSessionSubscription` alone, a cache that went stale while nobody listened would stay stale. Worse, a later window open would no longer reload it, because it would see a listener and skip the reload. For a thread main already listens to, `ensureSessionReady` does nothing more. The reload happens before the write, so the write's event lands on the fresh cache.

Why here and not in `getThreadTranscript`: making the phone's reads open threads would open a runtime session for every thread the phone looks at. The write path is the one that skips listening, and other cross-thread writers already make the thread ready first.

### 2. The core names the context entry

`CardView` in `crates/pi-remote-core/src/view.rs` gets `context: Option<u32>`, documented "The index of the loaded entry of the card's waiting record, when that record has a section." `card_view` in `app.rs` sets it to the `index` of the first entry in `self.mirror.entries()` with `kind == EntryKind::Question`, `question.id == card.id`, `question.outcome.is_none()` and a non-empty `question.sections`.

A record with no section has nothing to show beyond the heading the card already shows, so it gets no button. A record outside the loaded entries gets no button: the core cannot scroll to an entry the shell does not draw.

### 3. Show context is a core event

`Event::ShowCardContext` (in `effects.rs`, next to `JumpToLatest`). In `app.rs`, when `self.card_view()` has a `context`, it calls a new `Viewport::leave_bottom(&mut self)` in `crates/pi-client-core/src/viewport.rs` and raises a new `to_context: u32` counter on the app. `leave_bottom` sets `following = false` and `settle_due = false`. With no context the event does nothing. `TranscriptScrollView` in `view.rs` gets `to_context: u32`, documented "Rises each time the view must scroll to the card's context", filled from the counter in `scroll_view`.

Why in the core: the core decides when to pin to the bottom. A scroll the shell makes on its own can be undone by a pending bottom settle or by the next resize while the core still follows. `leave_bottom` makes the core stop following first.

### 4. The iOS button and scroll

- `CardBar` gets a "Show context" button when `card.context != nil`: a `Button` with `Label("Show context", systemImage: "text.alignleft")` and `.labelStyle(.iconOnly)`, `.minTouchTarget()`, accessibility label "Show context" and identifier `card-context`. It sits before `card-toggle`. Its action is `core.send(.showCardContext)`.
- `ThreadScreen` adds `.onChange(of: thread.scroll.toContext)` inside the `ScrollViewReader`. When `thread.card?.context` is set, it runs `withAnimation { proxy.scrollTo("q\(index)", anchor: .top) }`. `"q\(index)"` is the existing key of a question item.

## Review bar

The checks prove:

- Main sends a mirrored record of a subtask lead's card to a phone that has the workflow thread open, live, after a desktop restart, with no window opening the thread (core Electron test with a real runtime, relay and Rust test phone).
- The core's `context` rule (record present with a section, without a section, missing) and that `ShowCardContext` raises `to_context` and stops the bottom pin (Rust test).
- The iOS button shows and its tap brings an off-screen record heading into view (XCUITest against a real desktop).

They leave out, as accepted risk:

- Sub-thread (worker and helper) cards and outcomes are not tested on their own. They go through the same host function as the tested case.
- The restart case is the tested trigger. A lost runtime process reaches the same code path and is not tested.
- The button's look, its animation and its iPad layout.
- The core Electron test is skipped off macOS, as every phone test is, so Linux CI does not run it.

## Risks / Trade-offs

- A mirrored write now opens the entry thread's session in the runtime if it was closed. The write already opened it there (`ensureRecord` in the supervisor), so the extra cost is the transcript reload from disk, once per thread per start.
- TASK-473.10 changes the phone core's rendering in `crates/pi-remote-core`. Both changes touch `view.rs` and `app.rs`, so a merge may need a small hand fix.

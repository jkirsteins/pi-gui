## Context

Backlog task TASK-473.8, under epic TASK-473 ("pi-gui feels local"). It absorbs TASK-473.11, TASK-281.27 and TASK-457. The user confirmed the understanding on a card before design. Both surfaces ship in one pull request (epic rule). Epic rule P12: new client logic and state go into the shared Rust core (`crates/pi-client-core`), never into the window's TypeScript. `scripts/check-client-core-owner.mjs` enforces it with an exact per-file count of decisions and React state hooks in `scripts/client-core-ratchet.json`. A count may only go down (written with `--write`).

Today:

- Desktop window. A click runs `selectThreadPatch` (`src/app/actions/state-patches.ts`). It sets the new selection and `clearedThreadFields`: an empty draft with the nonce -1 and the source "selection". `App.tsx` shows the transcript record only when it is for the selected thread, so a switch shows `TranscriptSkeleton` ("Loading history..."). `ComposerPanel` gets `loadingThread={desktop.selectionPending}` and sets `inert` and `aria-busy` on the composer. The focus effect in `App.tsx` waits until `selectionPending` ends. The core's `DraftSync::host_snapshot` adopts a host draft with the source "selection" even when a local edit is pending.
- Desktop main. `pi-gui:select-session` runs through `run` in `register-desktop-ipc.ts`, so it waits in the window's action queue (`WindowOwner.runStateAction`). Main keeps one view per window (`WindowOwner.views`). Only a queued action (`beginAction` and `finishStateAction`) updates that view from the action's state. Main pushes a full transcript record for a newly selected thread (`publishTranscript` drops the last-sent record when the thread changes).
- Phone core. `Mirror::open_thread` clears the rows (`Transcript::open`). `Mirror::apply_snapshot` calls `clear_rows` and keeps only the snapshot's page. `Model::open_thread` and `CloseThread` call `drafts.keep_only`, which drops every other thread's draft. The thread view has no loading flag and no draft.
- Phone shell. `RootView`'s stack layout shows `ThreadScreen` with no `.id`, so its `@State` (draft, scroll position) passes from one thread to the next. The split layout already has `.id(thread.id)`. `ThreadScreen` keeps the draft in `@State var draft = ""` and never reads the core's draft.

## Goals / Non-Goals

**Goals:** the confirmed understanding and the acceptance criteria of TASK-473.8. A viewed thread opens at once with its rows and draft, on both surfaces. A cold open shows a loading state and takes typing. A phone resync keeps older pages. Typed text is kept. The last message is in view after open, resync, reconnect and return from the background.

**Non-Goals:**

- A disk cache that survives a restart.
- The jump-to-latest button and send scrolling (TASK-473.9).
- Thread and project clicks leaving the window's action queue. Review fix round 3: the user dropped it, so a switch still waits behind a slow queued action (decision 11).
- Caching a thread's cards, queue, intent or workflow board. Only rows and drafts are cached; the rest arrives with the host's answer, as today.
- A byte limit on the cache. The user chose a thread count.

## Decisions

### 1. One cache type in the shared core

New file `crates/pi-client-core/src/thread_cache.rs`, exported from `lib.rs`. No dependencies.

```rust
/// How many threads viewed before the open one the cache keeps.
pub const RECENT_THREADS: usize = 10;

/// Values per thread key, newest last; the oldest goes when there are more than `capacity`.
pub struct ThreadCache<T> { capacity: usize, entries: Vec<(String, T)> }

impl<T> ThreadCache<T> {
    pub fn new(capacity: usize) -> Self;
    /// Inserts or replaces `key` as the newest entry, then drops the oldest entries beyond `capacity`.
    pub fn put(&mut self, key: &str, value: T);
    pub fn get(&self, key: &str) -> Option<&T>;
    pub fn take(&mut self, key: &str) -> Option<T>;
}
```

The phone keeps the open thread's rows in `Transcript` and the others in a `ThreadCache` with capacity `RECENT_THREADS`. The window keeps every record it was pushed, the open thread's too, in a `ThreadCache` with capacity `RECENT_THREADS + 1`. Both keep the open thread and the 10 threads viewed before it.

A thread enters the cache only with the rows of a real host answer. A cold open that the user leaves before the host answered leaves nothing in the cache, so a cached open never shows an empty, non-loading transcript.

### 2. Transcript: switch, merge and the known flag

`Transcript<R>` in `crates/pi-client-core/src/transcript.rs` gets a field `known: bool`: the rows come from a cache entry or from a host answer since the thread opened.

- `switch(&mut self, thread: Option<String>, held: Option<(u32, Vec<R>)>) -> Option<(String, u32, Vec<R>)>`: returns the left thread's start and rows when they were `known`, then opens `thread` with `held` (start and rows) or with no rows. `known = held.is_some()`. `older_in_flight` is cleared.
- `known(&self) -> bool`.
- `replace_all`, `replace_from` and `splice` set `known = true` when they change the open thread.
- `merge_page(&mut self, thread: &str, start: u32, rows: Vec<R>)` (where `R: Indexed`): no-op for another thread. When `start` is after the end of the rows held (`start > self.start + len`), it replaces all rows, sets `self.start = start` and clears `older_in_flight`. Otherwise it calls `replace_from`. It sets `known = true`.
- `open` stays for callers that want an empty open; the phone and window no longer call it on a switch.

### 3. Phone core (`crates/pi-remote-core`)

- `Mirror` gets `cache: ThreadCache<(u32, Vec<Row>)>` (capacity `RECENT_THREADS`). `Mirror::open_thread(thread)` takes the opened thread's entry out of the cache, calls `transcript.switch(thread, held)`, and puts the returned left rows into the cache. `CloseThread` goes through the same path with `None`. Cards, queue, intent, workflow and sections are cleared as today.
- `Mirror::apply_snapshot` no longer calls `clear_rows`. When the snapshot has a page, it calls `transcript.merge_page(page.thread, page.start, rows)`. Without a page, the rows stay.
- `Drafts::keep_only` becomes `Drafts::keep_recent(&mut self, open: Option<&str>)`: it records `open` as the most recent thread and drops the drafts of threads that are neither open nor among the `RECENT_THREADS` threads viewed before it. `Model::open_thread` and `CloseThread` call it. The owner guard's drafts area requires `.drafts.keep_recent(` instead of `.drafts.keep_only(`.
- `ThreadView` gets `loading: bool` = `!mirror.transcript.known()`. `ComposerView` gets `draft: String` = the core's draft of the open thread, or "". The Swift types regenerate (`node apps/ios/scripts/ios.mjs build`).

### 4. Phone shell (`apps/ios`)

- `RootView.stack`: `ThreadScreen(core: core, thread: thread).id(thread.id)`. Three routes change the open thread while the iPhone thread screen stays pushed: a task pill (`TaskPillRow`), the "chat with lead" button of a read-only thread (`ReadOnlyBox`), and a notification tap while the app is in the background with a thread open (`Event::NotificationOpened` -> `open_thread`). Without `.id`, the screen's `@State` (draft, scroll position) passes to the new thread. The notification route lands on a writable thread, so its ios-app scenario fails without `.id`: the tapped thread's composer would show the other thread's draft.
- `ThreadScreen` gets an `init(core:thread:)` that sets `_draft = State(initialValue: thread.composer.draft)`.
- The transcript area: when `thread.loading`, a centred `ProgressView` with the text "Loading history...", accessibility id `transcript-loading`, filling the space of the scroll view. Otherwise the `ScrollView` as today. So content never goes from 0 to many rows inside one scroll view.
- The `ScrollView` gets `.onAppear { position.scrollTo(edge: .bottom) }`. A scroll view created with its rows already present (a cached open, or the first rows after the loading mark) stops a few rows short of the bottom on iOS 26.3; this call fixes it (spike 5).
- The scroll pin code (`onScrollGeometryChange`) does not change in this change. TASK-473.9 rewrites it (see Coordination).

### 5. Window core (`crates/pi-client-wasm`, `contracts/client-core.ts`)

`DesktopClient<R>` becomes `DesktopClient<R, C>`. `C: Clone` is an opaque record handle: `JsValue` in the wasm `ClientCore`, `Vec<String>` in the native tests.

- Field `records: ThreadCache<C>` with capacity `RECENT_THREADS + 1`.
- `remember_transcript(&mut self, workspace: Option<&str>, session: Option<&str>, record: C)`: puts the record under `workspace:session`; does nothing when either id is `None`.
- `shown_transcript(&self, workspace: Option<&str>, session: Option<&str>, held_workspace: Option<&str>, held_session: Option<&str>, held: Option<C>) -> Shown<C>` with `Shown { record: Option<C>, loading: bool }`. No selected thread: `{ None, false }`. `held` for the selected thread: `held`. Otherwise the cached record. `loading = record.is_none()`.
- `DraftSync` (in `pi-client-core/src/drafts.rs`) gets `recent: ThreadCache<String>` (capacity `RECENT_THREADS + 1`) and stores the text for the selected key after every call that changes `text`.
- `DraftSync::select(host_draft, nonce, source: Option<&str>)`. For the source "pending-selection" (the window's own pending click; main's draft is not known yet) and a new key: flush the pending write as today, set `text` and `persisted` to the recent text for the key or "", record `awaiting = Some(Awaiting { edits_at_open: self.edits, shown_at_open: text.clone() })`, and show the text. Every other source works as today.
- `DraftSync::host_snapshot`, when `awaiting` is set and the nonce is new: clear `awaiting`, set `persisted = host_draft`. If `edits == edits_at_open`: adopt the host draft (as today). Else if `shown_at_open` is empty, `host_draft` is not empty and differs from `text`: `text = format!("{host_draft}\n{text}")`, count it as an edit and show it. Else keep `text`. Then `reconcile`, which saves the kept text when it differs from `persisted`.
- wasm exports on `ClientCore`: `draftSelect(workspaceId, sessionId, hostDraft, hostNonce, source)`; `rememberTranscript(workspaceId, sessionId, record)`; `shownTranscript(workspaceId, sessionId, heldWorkspaceId, heldSessionId, held)` returning a `#[wasm_bindgen]` struct `ShownTranscript` with the getters `record` and `loading`. The facade copies both getters into a plain object and frees the struct.
- `contracts/client-core.ts`: `WindowCore.draftSelect(..., source: ComposerDraftSyncSource)`, `WindowCore.rememberTranscript(record: SelectedTranscriptRecord | null)` (passes `record?.workspaceId`, `record?.sessionId`, `record`), and `WindowCore.shownTranscript(workspaceId?, sessionId?, held: SelectedTranscriptRecord | null): { record: SelectedTranscriptRecord | null; loading: boolean }`. Each is a call with no decision.

### 6. Window views

- `contracts/desktop-state.ts`: `ComposerDraftSyncSource` gets `"pending-selection"`.
- `state-patches.ts`: `clearedThreadFields` sets `composerDraftSyncSource: "pending-selection"`.
- `use-composer-draft-sync.ts`: passes `snapshot.composerDraftSyncSource` to `windowCore.draftSelect`.
- `desktop-app-state.ts`: calls `windowCore.rememberTranscript(record)` where the pushed record is applied (inside the existing `decision === "apply"` branch) and where a pulled record succeeds.
- `App.tsx`: `selectedTranscriptForSession` comes from `windowCore.shownTranscript(selectedWorkspace?.id, selectedSession?.id, selectedTranscript)`. `isTranscriptLoading = Boolean(selectedSession) && shown.loading && !transcriptFailed`. `ComposerPanel` no longer gets `loadingThread`. The focus effect no longer waits for `desktop.selectionPending`, so focus moves to the new composer right after the click.
- `composer-panel.tsx`: the `loadingThread` prop goes; `aria-busy` and `inert` depend only on `preparingTaskDraft`.
- The caret after the cold-open merge (user decision): the merged text ends with the typed text, so the caret belongs at the end of the composer text. The composer is a controlled `<textarea value={composerDraft}>` (`composer-surface.tsx`) with no caret code. In the real Electron window, React's update of the focused composer's value leaves the caret at the end of the new text and keeps the focus (spike 7). So the change adds no caret code; the cold-click scenario checks `selectionStart` and `selectionEnd`.
- The phone has no cold-open merge: the phone protocol carries no drafts, so the phone core never gets a host draft and the typed text is never changed. The caret stays wherever the SwiftUI `TextField` keeps it, and the core exposes no caret. So the caret rule has no check on the phone; it cannot happen there.
- The timeline needs no change. It is keyed by the session, follows the bottom by default, and gets `transcriptReady` from `!isTranscriptLoading`, so a cached record settles at the bottom.

Every touched TypeScript file must end with a count equal to or lower than its ratchet entry. Lower entries are written with `node scripts/check-client-core-owner.mjs --write`; the diff of `scripts/client-core-ratchet.json` must show only lower numbers.

### 7. The select-thread request stays in the window queue

`pi-gui:select-session` keeps `run`, as on `jk`. The out-of-queue path (`runSelectionAction`, built in build and fixed in review rounds 1 and 2) is removed in review fix round 3 (decision 11). `runImmediateStateAction` was never usable for it: it does not update the window's view, so the window kept its old thread (spike 3).

### 8. Test hooks (main, app test mode only)

In the `__PI_APP_TEST_HOOKS` block of `electron/main.ts`, next to `holdPhoneCommands`:

- `delayPhoneSubscribes(ms: number)`: while `ms > 0`, the `received` handler passes each `subscribe` message to `phoneView` after `ms` milliseconds (`setTimeout`), and every other message as today. 0 ends it.
- `resyncPhone()`: calls `phoneView?.receive({ type: "subscribe", content: { thread: <the phone's open thread> } })`, which resets the scheduler and pushes a full snapshot. `PhoneView` gets a getter `openThread(): string | undefined` for `openKey`.

### 9. Review fix round 1

The review of PR #275 found seven defects and one note; the plans are in `tasks.md`, section "Review fix round 1". The design changes they make:

- The composer takes typing during a pending switch but sends, stops and changes model or attachments only once main has the thread selected (R1.1). Main resolves those actions through the window's main-side view, so an earlier send would reach the old thread.
- The window draft core remembers per thread whether its text is newer than main's (`Saved`, `Unsaved`, `TypedDuringOpen`) and never lets an older host draft replace newer local text. A selection answer the window already left resolves that open's typed text and saves it (R1.2).
- Selections of one window run one at a time in click order, do not touch `activeActionWebContentsId`, and wait while another window's action runs, because the store's selection is shared by all windows (R1.3). Removed in round 3 (decision 11).
- A phone snapshot asks again for an older page that was in flight (R1.4). Phone rows no desktop page confirmed are marked refreshing, and a snapshot without the open thread's page makes the core ask again after 2 s (R1.5). Opening the open thread again changes nothing (R1.6).
- The window cache ranks records by the last view, not the last write (R1.7).

### 10. Review fix round 2

The plans are in `tasks.md`, section "Review fix round 2". The design changes:

- The core decides which thread composer actions may target (`actionTarget`): none while the window's draft core waits for main's answer to a selection. The hook's main-bound actions already stop without a target, so the round 1 key rule in TypeScript (`holdEnter`, `keepText`) goes, and Shift+Enter, paste and drop follow the normal paths (R2.1).
- A select that is not a pending one (the rollback of a failed selection) keeps newer local text, with the same rule as a host answer (R2.2). A draft save answered for another thread counts as confirmed, because main writes the write's own thread (R2.3).
- A selection runs outside the queue only while the window's own action holds the queue; otherwise it takes the queue, which is free when nothing runs (R2.4). Removed in round 3 (decision 11).
- A page-less snapshot for the open thread marks its rows unconfirmed in every session state (R2.5).

### 11. Review fix round 3

The plans are in `tasks.md`, section "Review fix round 3". The user's decision: drop switching outside the queue, so the class of finding 3 (and of round 1 R1.3 and round 2 R2.4) goes away at its source.

- `pi-gui:select-session` goes back to `run`. `runSelectionAction`, `runSelectionTurn`, `selectionLanes` and `window-owner-selection.spec.ts` go. `window-owner.ts` and the select handler match the merge base again. The requirement "A thread switch does not wait for other window actions" and its two scenarios leave the contract. Accepted cost: a switch waits behind a slow queued action (for example a 6 s slash command); its cached rows, its draft and typing still show at once, and composer actions wait until main has the thread.
- The slash menu's main-bound actions (the immediate command's submit, and the model and thinking picks) take their target from the core's `actionTarget`, like the composer hook since R2.1 (R3.1).
- The draft core's open-in-progress record learns about a save confirmed while the open waits (R3.2). Queueing the selection does not remove this case: the save always ends before the selection answer, and another window's clear can run between them.

Spike (scratch clone at da607c621, real Electron window): with the selection held, typing "/status" and pressing Enter sent one submit and cleared the composer; with R3.1 it sent none and kept "/status". With `run` restored, the out-of-queue code removed and R3.1, the 10 tests of `instant-thread-selection.spec.ts` (the slash-command test deleted), `thread-open-last-message.spec.ts` and the slash spike pass (12 of 12), and `tsc --noEmit` passes. The reviewer's `ack-during-reopen` probe exits 101 at da607c621 and passes with R3.2 on a scratch copy; the pi-client-core and pi-client-wasm tests pass with it.

## Spikes

Run on this machine on 2026-12-27, in throwaway folders outside the worktree (`/tmp/spike-473-8-scroll`, a SwiftUI app; `/tmp/spike-473-8-repo`, a clone of this branch).

1. **Synthetic SwiftUI copy of the phone transcript.** A small app copies `ThreadScreen`'s scroll view exactly: `LazyVStack`, `defaultScrollAnchor(.bottom)`, `scrollPosition(ScrollPosition(edge: .bottom))`, the same `onScrollGeometryChange` pin, the older-page row with `onAppear`, `NavigationStack` with `navigationDestination(isPresented:)` and no `.id` on iPhone, and `NavigationSplitView` with `.id` on iPad. Opening a thread first shows 0 rows, then a snapshot of the newest 50 of 200 rows, as `mirror.rs` does. An XCUITest checks after each step whether any row lies inside the transcript's frame and whether the last row does. 26 scenarios: snapshot delays -1 (rows at once), 0, 300 and 2000 ms; plain text rows, 40-line code blocks, images that grow from 40 to 360 points after 600 ms, older pages loaded on scroll; a resync that keeps only the newest page; a thread switched in place (as task pills do on iPhone), at the bottom and scrolled up, to a shorter and a same-size thread; a return from the background.
   - iPhone 18 Pro, iOS 27.0: no blank transcript in any scenario. Every open showed the last row. A resync while scrolled up showed rows of the newest page but not the last row (the view moved; it was not blank).
   - iPad Pro 13-inch, iOS 27.0, split layout: the same results.
   - iPhone 17 Pro, iOS 26.3: no blank transcript in any scenario. The 21 scenarios where rows arrive after the screen appeared gave the same results as on iOS 27.0. The 5 scenarios where rows are present before the first layout stopped short of the last row (spike 5).
2. **The real app against a real desktop.** The clone's production-lane test starts the desktop rig with a local relay and a scripted model, makes "Alpha" with 14 exchanges (each reply has 4 paragraphs, a 60-line code block and a table; the last ends with "ALPHA-END-13") and "Bravo" with 3, pairs the simulator app, and runs an XCUITest that opens Alpha and Bravo three times each, scrolls Alpha up and back down, and sends the app to the background for 30 s. The same check as spike 1 runs after each step. The clone's desktop can delay every phone `subscribe` (spike-only env variable).
   - No delay: 9 of 9 checks showed the last message (the scrolled-up check showed rows, as expected).
   - Every `subscribe` delayed by 2000 ms: 9 of 9 the same.
   - Every `subscribe` delayed by 300 ms: 9 of 9 the same.
3. **`selectSession` through `immediate`.** Changing only `run` to `immediate` for `pi-gui:select-session` makes the existing test "rapid thread clicks end on the last one without flipping back" fail: after a click on "One", the header stays "Four". Cause: `runImmediateStateAction` projects with the window's stored view (`WindowOwner.views`), which only a queued action updates. Decision 7 follows from this.
4. **`runSelectionAction` (decision 7).** With it, these existing tests pass: "a slowed thread click switches at once and loads its history", "rapid thread clicks end on the last one without flipping back", "drafts stay with their own thread across a slowed switch", "a failed thread or project click goes back and shows the error", "a thread click replaces a pending view switch". A test extension command "/wait" (waits 6 s) is sent in Alpha, and Bravo is clicked 300 ms later. Today's code: main's thread becomes Bravo after 6458 ms. With `runSelectionAction`: after 330 ms, and after the command ended main's thread and the header are still Bravo.
   - A select during a queued rename held by `holdStateRefreshes` answered in 18 ms, but the rename then moved main back to Alpha. That hold sits after the `selectionMoved` check in `refreshState`, a point no real await reaches, so the hold is not a usable seam. The scenario uses the slash command instead.
5. **A thread screen created with its rows present, iOS 26.3.** The synthetic app of spike 1 on an iPhone 17 Pro with iOS 26.3. When the rows are present before the screen first lays out (the cached open of this change), the last row was not in view in 5 of 5 such scenarios: the view stopped 1 to 4 rows short of the bottom (for example rows 187 to 198 of 0 to 199 in view). It was not blank. iOS 27.0 did not show this. With `.onAppear { position.scrollTo(edge: .bottom) }` on the scroll view, 4 of 4 of these scenarios showed the last row; a "follow until the user scrolls" pin also fixed them, but is the larger change and belongs to TASK-473.9. Decision 4 takes the `onAppear` call. The full set of 26 scenarios with the call and the loading branch of decision 4, on iOS 26.3: every open, resync at the bottom, switch and return from the background showed the last row; the two resyncs while the user was scrolled up kept the user away from the bottom, as P9 wants. On iOS 27.0, iPhone and iPad: the same results.
6. **Typing during a held switch.** With the composer not inert and the focus effect not waiting for `selectionPending`: the user clicks Bravo with the select-thread handler held and at once types "hello" with the keyboard. The composer shows "hello" while held. After release it shows "": today's `DraftSync::host_snapshot` adopts main's "selection" draft over the pending edit. Decision 5 changes that rule.
7. **Caret after a value change, in the real Electron window.** A core e2e test in the clone (Electron 37.10.3, Chrome 138; with the composer not inert, as in decision 6): main has saved "saved bravo" for Bravo, the window reloads, the select-thread handler is held, the user clicks Bravo and types "typed" (caret 5 of 5, focused). After release, today's draft rule replaces the text with main's draft through React's normal update of the controlled composer: the value is "saved bravo", the caret is at 11 of 11 (`selectionStart` and `selectionEnd`), and the composer keeps the focus. After the caret was moved to 2 and the thread was left and opened again, the caret was again at the end (11 of 11). The merged text of decision 5 reaches the composer through the same update. Headless Chrome 159 gave the same result for a plain textarea (17 of 17, and 14 of 14 from a caret at 2).
8. **Draft leak on an in-place switch, iPhone.** The synthetic app of spike 1 with a composer whose `@State` draft starts from a per-thread store (as decision 4 does) and a button that changes the thread while the screen stays pushed. iPhone 18 Pro, iOS 27.0: the user types "alpha draft" in Alpha and switches in place to Bravo. Without `.id(thread.id)`, Bravo's composer shows "alpha draft". With it, Bravo's composer is empty. So the notification scenario fails without `.id`.

### The phone blank-until-scroll bug (criterion 6)

Not reproduced as a blank transcript. Spikes 1, 2 and 5 tried every path the user and the brief named: delayed and held snapshots (0, 300 and 2000 ms), large transcripts with tall rows (code blocks, tables, growing images), iPhone and iPad sizes, a resync while the list is shown, older pages, in-place thread switches, scrolled-up states, the background, and iOS 27.0 and 26.3. No run showed an empty transcript. The closest result is spike 5: on iOS 26.3 a screen created with its rows present stops short of the last message. Today's app clears the rows on every open, so it rarely creates the screen with rows present; this is not the user's symptom (an empty view), but the cache of this change would cause it on every cached open, and decision 4 fixes it. So criterion 6 of TASK-473.8 is recorded as "could not reproduce", with this evidence. This change still removes every likely cause: rows cleared on open and on every snapshot (decisions 2 and 3), content jumping from 0 to many rows inside one scroll view (decision 4: the scroll view is created with its rows), and the missing per-thread view identity on iPhone (decision 4). The ios-app scenario checks the visible result after open, resync, reconnect and return from the background.

## Review bar

What the scenario checks prove:

- The cache, the eviction rule, the cold-open loading state and the kept typed text, as logic of the shared core, through the same suite on both surfaces (`thread-cache`).
- The phone snapshot merge and the gap rule (`thread-cache`).
- On the desktop, through the real Electron window: cached rows and drafts while main is held, "Loading history..." on a cold open, typing at once, the draft precedence, the switch not waiting behind a slow slash command, and the last message in view after open, a full resend, a hide and show, and a reload (`thread-selection`).
- On the phone, through the real app on an iPhone simulator against a real desktop: cached rows and draft with the `subscribe` delayed, and the last message in view after open, resync, reconnect and return from the background (`ios-app`).

What they leave out (accepted risks):

- The first phone UI scenario runs on the newest installed iOS runtime. The notification scenario runs on iOS 26.3 (as the existing notification test does), where a cached open creates the thread screen with its rows present, so it also checks the case of spike 5.
- Task pills and the "chat with lead" button switch threads in place too, but have no UI check; they use the same `.id` as the notification route.
- The iPad layout is not UI-tested here. It shares the core, `ThreadScreen` and its `.id`; `ios.mjs test` runs on an iPhone.
- The caret rule on the phone, where it cannot occur (decision 6).
- Flicker or layout jumps while the host's answer replaces cached rows. Nothing measures them.
- Memory use of up to 11 cached desktop records. A very long transcript is kept up to 11 times as large in the renderer.
- Older cached phone rows can be stale after a history rewrite (tree navigation, compaction) while the phone was away: the merge keeps rows before the new page.
- Text typed during an open whose selection failed stays in the core's memory until the thread opens again; if the app quits first, it is lost (R1.2).
- The window call that routes a left open's answer to the core (`view-switch.ts`) has no end-to-end check; the core rule has one.
- A desktop switch waits behind a slow queued action (round 3 decision); cached rows, draft and typing show at once, and composer actions wait.
- During a pending switch, Shift+Enter with a slash suggestion open picks the suggestion, as outside a switch and on `jk`; with R3.1 an immediate command picked this way sends nothing.
- Real-device timing. All phone checks run on the simulator.

## Risks / Trade-offs

- [The cold-open draft merge adds main's draft in front of the typed text] -> The confirmed rule was "typed text wins". When the composer was empty at the click, the user never saw main's saved draft, so replacing it would lose it (P5). Merging keeps both. This is the only exception and is reported to the lead as a decision to confirm.
- [A switch waits behind slow queued work] -> Accepted by the user in review round 3; the instant cached open and typing do not depend on main's answer.
- [TASK-473.9 changes the same phone and desktop scroll code] -> See Coordination.

## Coordination

TASK-473.9 (change `scroll-anchoring`, In Progress in another worktree) replaces the phone's `onScrollGeometryChange` pin with a core `Viewport`, adds `Viewport::show(thread)` to `Model::open_thread`, and changes `use-timeline-viewport.ts`. This change does not touch the pin or the desktop viewport. Both changes edit `ThreadScreen.swift`, `RootView.swift`, `app.rs` (`open_thread`) and `view.rs` (`ThreadView`). Whichever merges second merges `jk` into its branch and keeps both: the loading branch and `.id` from this change, the viewport events and button from TASK-473.9.

## Tests that change

These tests encode the old behaviour and change with it:

- `apps/desktop/tests/core/instant-thread-selection.spec.ts`: "a slowed thread click switches at once and loads its history" becomes the two click scenarios; "drafts stay with their own thread across a slowed switch" becomes "drafts show at once and take typing across a slowed switch"; "a click back to the open thread keeps the composer busy until main settles" is deleted; "a failed click back to the open thread restores its draft" and "rapid thread clicks end on the last one without flipping back" lose their busy-composer steps; "a thread click answers while a slow slash command runs" was new and is deleted again in review fix round 3.
- `crates/pi-remote-core/tests/client_drafts.rs`: opening "t2" keeps "t1"'s draft.
- `crates/pi-remote-core/tests/client_core.rs` and `crates/pi-client-wasm/tests/client_core.rs`: the surfaces gain the moves of the new suite cases.
- Phone mirror tests that expect a snapshot to clear rows, or opening a thread to show no rows, are updated to the merge rule. The implementer lists each in the commit.

## Size

The change has 17 new or changed scenarios, over the limit of 12 (review fix round 2 extended four, added none; round 3 removed two with the out-of-queue requirement). The user chose one change at 13; the 14th is the notification scenario, the only UI check of the per-thread view identity on iPhone; review fix round 1 added 5 (one per accepted defect class and the eviction note).

Recommendation: keep one change. The user wants both surfaces in one merge, and the cache, the draft rule and the loading state are one behaviour on two surfaces. Splitting by surface is not allowed by the epic.

The user chose to keep one change. The once-proposed split (the out-of-queue switch) no longer applies: round 3 removed it.

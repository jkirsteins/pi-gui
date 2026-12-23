## Context

A research helper traced and reproduced the bug at HEAD 93a90983. The path today:

1. The phone sends `start_thread`. `handlePhoneStart` (`apps/desktop/electron/remote/phone-start.ts`) calls `store.startThreadFromPhone` (`main.ts`), which runs `startThreadFromPhone` in `apps/desktop/electron/workspace/app-store-worktree.ts`. Its publish step only calls `refreshState`; it does not select the thread.
2. `createThreadSession` calls `store.seedSession(session)`. `seedSession` (`app-store.ts`, in the workspace owner host) sets an empty transcript cache and adds the thread to `loadedTranscriptKeys`.
3. `refreshState` calls `ensureSessionReady` only for the selected thread. A phone start is not selected.
4. `launchThread` calls `sendMessageToSession` without waiting. `sendMessageToSession` (`app-store-composer.ts`) calls `ensureSessionReady` only when the transcript is not loaded. Step 2 marked it loaded, so it skips it.
5. So `ensureSessionSubscribed` never runs and main never sends `watchSession`. `SessionSupervisor.emit` (`packages/pi-sdk-driver/src/session-supervisor.ts`) has no listeners and drops every event: text deltas, tool events, the `hostUiRequest` of `ask_user` and the transcript items. The thread notifier never sees the question either.
6. Opening the thread later subscribes main from then on. But `ensureSessionReady` keeps the seeded empty cache, and `SessionSupervisor.subscribe` sends only statuses, widgets and held notices again, not pending dialogs. The thread stays blank with no card.

Threads started on the New thread screen work because `startThread` selects the thread and `refreshState` subscribes it before the message is sent. Agent `start_thread` and scheduled tasks work because they call `ensureSessionReady` or `ensureSessionSubscription` before they send.

## Goals / Non-Goals

**Goals:** the confirmed understanding. A phone-started thread streams live on the phone and the Mac. A thread that missed updates shows its output so far and its open question when opened. Phone notifications for it fire as for other threads.

**Non-Goals:**

- Any change to how threads started on the Mac or by an agent behave, or to card look, answers, close and Stop.
- The iOS app (notification crash, keyboard, encrypted notification text).
- The phone opening a thread that main does not listen to. The phone reads main's cached transcript and does not subscribe. After this change every phone-started thread is listened to from the start, so the phone sees it live. A thread that missed updates is fixed when it is opened on the Mac.
- Text that streamed before main subscribed late and is not yet saved as a finished message. The reloaded transcript holds finished messages and tool calls; the rest arrives live from then on.

## Decisions

### 1. The phone start subscribes before it sends

In `startThreadFromPhone`, the publish callback calls `await store.ensureSessionReady(ref)` first, then `refreshState` as today. `launchThread` awaits the publish callback before it sends the first message, so main listens before the run starts. `WorkspaceOwnerHost` already has `ensureSessionReady`.

Alternatives considered:

- Subscribe in `createThreadSession` for every start. It also changes Mac starts and `startWorktreeThread`, which the user wants unchanged, and they already subscribe.
- Make `sendMessageToSession` subscribe when main does not listen. It changes the composer path for every thread. Too broad for this fix.

### 2. A first listen reloads the transcript

In `ensureSessionReady`, compute `opening` (main has no subscription for the thread) before loading the transcript. When `opening` is true and the thread's worktree is not removed, drop the thread from `loadedTranscriptKeys` before `ensureTranscriptLoaded`, so the transcript comes from the runtime. A thread in a removed worktree is never subscribed, so it keeps today's behaviour and is not reloaded on every open.

The runtime's `getTranscript` reads the live session in memory while it streams, so it holds every finished message and tool call so far, and question records with their open state.

Cost: one extra `getTranscript` the first time main listens to a thread. For a Mac start this reads an empty new session.

### 3. A subscribe sends the pending questions again

Each entry of `record.pendingHostUiRequests` keeps its `request`. `SessionSupervisor.subscribe` sends a `hostUiRequest` event for each pending entry to the new listener, after the statuses and widgets and before the held notices. Main already replaces a dialog with the same `requestId` (`app-store.ts`, the `hostUiRequest` handling filters by `requestId`), so a repeat never shows two cards.

### 4. A test hook makes a thread that missed updates

After Decision 1 no product path leaves a running thread unheard. The check for Decision 2 and 3 needs one. `AppStore.sendUnheardForTest(sessionRef, text)` calls the thread's unsubscribe function, removes it from `sessionState.sessionSubscriptions`, and starts `driver.sendUserMessage(sessionRef, { text })` without waiting for it (the call resolves only when the run ends). `main.ts` exposes it as the test hook `sendUnheard`, next to `sessionEventsReceived`.

### 5. Phone notifications need no change

The thread notifier and the phone's `needs_you` mark both read the thread's pending dialogs in main's state. Once the events arrive (Decision 1), both work as for any thread. The phone scenario checks `needs_you`.

## Spikes

All spikes ran in the scratch copy `/tmp/askuser-research/repo` at HEAD 93a90983, with the real Electron app in the core lane, a local relay, the interactive test phone and a scripted model.

1. **Phone start, today's code.** Spec `zz-spike-phone-live.spec.ts`: the phone pairs, sends `start_thread` with "go" while the window shows "Other thread", and waits for the card and the `step-one` output. Local: the phone saw nothing in 20 s, and opening the thread on the Mac showed no card and no output. Worktree (git project with `openspec/config.yaml`): the same. Both failed.
2. **Phone start with Decision 1.** Added `await store.ensureSessionReady(ref)` to the publish step. Local and Worktree passed: the phone got the "Which colour?" card and the `step-one` output, and the Mac showed both when the thread was opened. Without OpenSpec, a Worktree start first asks the lifecycle setup question, so the Worktree check uses a project with `openspec/config.yaml`.
3. **Late open with Decisions 2 and 3, without Decision 1.** The phone start stayed unheard, as today. Opening the thread on the Mac showed `Ran bash: echo step-one`, the open question record and the answerable card. Answering "Red (recommended)" on the Mac finished the run: the transcript showed `ask_user - done` and "All done ...".
4. **Late open check with the test hook.** Spec `zz-spike-late.spec.ts` with `sendUnheard` (Decision 4). On today's code it failed: the window showed only "Working for 14s", no output and no card. With Decisions 2 and 3 it passed in 7 s.
5. The model's `ask_user` comes from the bundled lifecycle plugin and shows its card through `ctx.ui.select`. It was offered in Local threads and in Worktree threads of an OpenSpec project, so the checks use the real `ask_user`.

## Risks / Trade-offs

- [Reload races a live event] A finished message that arrives between `getTranscript` and the subscription is lost until the next reload. -> Accepted. This order already exists for every first open today.
- [Replay to every new listener] Any subscriber gets pending questions again. -> Main and the phone key cards by `requestId`, so a repeat updates the same card.

## Review bar

The checks prove, on the real Electron app with a real runtime and a scripted model:

- A phone start in Local and Worktree mode streams its tool output, its question card and its final text to the phone, marks the thread `needs_you` on the phone, and shows the output and the card on the Mac.
- A thread main did not listen to shows its output so far and an answerable card when opened on the Mac.
- New thread screen starts and agent `start_thread` starts still work.

They leave out, as accepted risks:

- The push notification itself (APNs through the relay). Only the `needs_you` state it rides on is checked.
- Token-by-token streaming of assistant text. The checks see the final text, not each delta.
- How the reloaded transcript renders an in-progress tool call before its result arrives.
- The iOS app.

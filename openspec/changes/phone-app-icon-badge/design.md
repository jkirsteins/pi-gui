## Context

The phone push path today: `ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) picks an event. `phonePushSink` hands `{ thread, title, body }` to `RemoteBridgeOwner.pushToPhone`. The owner posts the bridge input `push` to the bridge utility process. The Rust bridge (`crates/pi-remote-node/src/bridge.rs`, `BridgeInput::Push`) sends the relay the text `{"type":"push","token","thread","sealed"}`. The relay (`apps/relay/src/worker.ts` `push`, `apps/relay/src/push.ts` `sendPush`) posts a fixed alert to APNs, with `thread` in clear text. The phone's Notification Service Extension replaces the generic text with the sealed title and body.

The phone's thread list comes from `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`). The phone shows a row for every `ThreadSummary` without `task_lead` and without `workflow_thread` (`crates/pi-remote-core/src/mirror.rs`, the thread rows filter). A row shows "Needs you" when `needs_you` is true. Workers and workflow subtasks have their own `ThreadSummary` with their own `needs_you`, shown as pills.

The relay allows each room a burst of 10 pushes, then one per 60 s (`PUSH_BURST`, `PUSH_REFILL_MS`, `spendPushToken` in `apps/relay/src/limits.ts`). The bucket lives on the room's Durable Object (`pushBucket` in `apps/relay/src/worker.ts`).

## Goals / Non-Goals

**Goals:**
- The icon badge equals the number of rows with "Needs you" in the phone's thread list, also while the app is closed. Zero clears it.
- A delivered notification goes away when its thread stops waiting: in the background through a silent push, and for sure when the app runs online.
- One push per desktop change at most.

**Non-Goals:**
- No change to the alert text, the sealed notice or the "Needs you" marks.
- No retry of a badge or dismiss update that the relay or APNs refuses, and no guarantee that iOS wakes the app. The next change, reconnect or app start corrects it.
- No update while the desktop is offline. The badge keeps its last number. The user accepted this.
- No memory of stopped threads across a bridge restart.

## Decisions

### D1. One count and one waiting set on the desktop

In `apps/desktop/electron/remote/phone-badge.ts`:
- `waitingThreads(state: DesktopAppState): Set<string>` returns the ids of all `projectThreads(state).threads` with `needs_you === true`, workers and workflow subtasks included.
- `waitingThreadCount(state: DesktopAppState): number` returns the number of those with `task_lead === undefined`, `workflow_thread === undefined`, and a `project_id` among `projectThreads(state).projects` (the project budget can leave projects out, and the phone draws no rows for them). These are exactly the rows the phone list marks. A waiting worker counts once, through its lead's row.

Reusing `projectThreads` keeps the badge and the list from drifting apart. Thread ids are `sessionKey` ids, the same ids alert pushes carry in `thread`.

### D2. The watcher sends the count and the stopped threads

`watchPhoneBadge(host, send)` takes a host with `snapshot()`, `subscribe(listener)` and `subscribeToExtensionUi(listener)` (the same three members as `PhoneViewHost`) and a sink `send(update: { count: number; done: string[] })`. At start it calls `send({ count, done: [] })`. After each state change or extension UI update it computes the new count and waiting set. `done` is the sorted ids that were in the last waiting set and are not in the new one. It calls `send` when the count changed or `done` is not empty. It returns a function that unsubscribes. Extension UI updates matter because open dialogs make a thread wait.

`phoneBadgeSink(owner)` calls `owner()?.setBadge(update)`. `RemoteBridgeOwner.setBadge(update)` stores `update.count` and posts `{"type":"input","input":{"type":"badge","content":{"count":N,"done":[...]}}}` to the running bridge process. Right after the `start` message of a new bridge process, the owner posts the stored count with `done: []`, if it has a count.

`main.ts` starts the watcher next to the `ThreadNotifier`, with `store` as host and `phoneBadgeSink(() => remoteBridgeOwner)` as sink, and stops it in `stopNotifications`.

A failed run notifies but never makes its thread wait. So its thread is never in `done`, and the desktop never dismisses a failure notification.

### D3. The bridge decides when to push, one push per change

The bridge keeps:
- `badge: Option<u32>`: the latest count from the inputs `badge` and `push`;
- `done: BTreeSet<String>`: thread ids from `badge` inputs not yet sent;
- `badge_sent: Option<(String, u32)>`: the token and badge of the last relay `push` or `badge` text.

At the end of every `handle` call, the bridge checks one rule. It applies when the relay connection is authenticated, the confirmed phone has a token, and either `badge` is `Some(n)` with `badge_sent` not `Some((token, n))`, or `done` is not empty. Then it sends one text `{"type":"badge","token":T,"badge":n}`. When `done` is not empty, the text also has `"done"`: the first 20 ids of `done` in sorted order. It removes those ids from `done` and sets `badge_sent`. Ids beyond 20 go out at the next `handle` call, for example the next heartbeat. Revoking the phone clears `done`.

This single rule covers a count change, a stopped thread, a reconnect to the relay, a new token and a new phone. An unauthenticated bridge sends nothing and catches up once it is authenticated again. Answering a thread on the desktop changes the count and stops the thread together, so it produces one push.

Review fix round 1 changed this part. The desktop push input carries no count. The bridge adds its latest `badge` count (from the watcher) to the relay `push` text, and sets `badge_sent` to it for that token. Main posts both inputs in order to one bridge, so an alert never carries an older count than the watcher sent. The rule above does not send at once: it starts a 1000 ms timer (`BADGE_DELAY_MS`) and sends when the timer fires and the phone is still out of date. The store runs the watcher before the notifier, so an alert that follows a new dialog carries the new count within that delay, and no silent text goes out for it. `ready` forgets `badge_sent`, so every reconnect sends the latest count once, which also repairs a text the relay refused. Review fix round 2: a `push` for a thread drops that thread from the unsent `done` ids, so a delayed dismissal never follows a fresh alert for the same thread.

Alternative considered: track in TypeScript only. Rejected because TypeScript does not know when the relay connection comes back or when the token changes.

### D4. One combined push, not a badge push plus a background push

Apple's "Pushing background updates to your App" says a background notification's `aps` holds only `content-available`, uses `apns-push-type: background` and priority 5, and is throttled. So a `background` push cannot carry `aps.badge`. Two pushes (an alert-type badge push and a background push) would spend two tokens of the room's bucket per answer.

Instead the relay sends one push with `apns-push-type: alert` and `apns-priority: 10`. Its `aps` holds `badge`, and `content-available: 1` when there are stopped threads. Apple's `apns-push-type` documentation names the alert type for notifications that set a badge, so the type is accurate for this payload. Priority 10 is allowed because the payload is not only `content-available`. iOS sets the badge from `aps` itself. With the background mode `remote-notification`, iOS may also wake the app and call `application(_:didReceiveRemoteNotification:fetchCompletionHandler:)`. That wake is at the system's discretion, and iOS never wakes an app the user force-quit. The user accepted this.

Relay payloads:
- `push` with `badge`: the current body with `"badge": n` added as the last key inside `aps`. Without `badge`, the body stays exactly as today.
- `badge` with `token` and `badge`, no `done`: body `{"aps":{"badge":n}}`.
- `badge` with `done`: body `{"aps":{"badge":n,"content-available":1},"done":[...]}`.
- A valid badge is an integer from 0 to 9999. A valid `done` is an array of 1 to 20 strings, each a valid thread id (`validThread`). Anything else answers `{"type":"push-result","status":400,"reason":"invalid"}` and reaches no APNs.
- `badge` uses the same chain and `push-result` answers as `push`, but its own room bucket (D5). The relay neither stores nor logs a badge or a `done` id.

What the relay sees in clear text: the count and the ids of threads that stopped waiting. Thread ids already pass in clear text on alerts.

Why `done` and not the full waiting set: `done` is small and bounded. It never touches notifications of threads that never waited, such as a failure notification. A full set would dismiss a failure notification at the next unrelated change.

### D5. A separate limit for silent pushes

The user chose to keep alerts exactly as today. Alerts (`push`) keep their bucket: 10 at once, then one per 60 s per room. Silent pushes (`badge`) get a second bucket per room, `badgeBucket`, and never spend from the alert bucket. Alerts never spend from the silent bucket.

Values: `BADGE_BURST = 30` and `BADGE_REFILL_MS = 10000` (one per 10 s, so 6 per minute). Why: one silent push follows each answer or each stop of a waiting thread, which is human-paced. A burst of 30 covers a user who answers many threads in a row, and 6 per minute covers steady work. The cap still bounds what one room can make the relay send to APNs: at most 30 and then 360 per hour.

`limits.ts` gets `spendToken(bucket, now, burst, refillMs)` with the body of today's `spendPushToken`. `spendPushToken(bucket, now)` stays and calls it with `PUSH_BURST` and `PUSH_REFILL_MS`. `spendBadgeToken(bucket, now)` calls it with `BADGE_BURST` and `BADGE_REFILL_MS`. A `badge` over the limit reaches no APNs, gets `{"type":"push-result","status":429,"reason":"rate limited"}` and does not close the socket, like a `push` today.

A refused silent push is not retried. The next change, reconnect, or alert fixes it, because every alert carries the count. A refused silent push never costs an alert.

### D6. Phone core: the waiting set in the view

`ViewModel` gains `settled_threads: Option<Vec<String>>` (renamed in review fix round 1 from a waiting set). It is `Some` with the sorted ids of the mirror's threads without `needs_you` only when the connection is `Online` and the data is current (`!model.stale()`). Otherwise it is `None`, which includes the demo. With stale or missing data, the phone must not sweep. It could miss a thread that started waiting while it was offline. A snapshot can be followed by pages of threads on the same sequence; a thread on a later page is not in the mirror yet, so it is not settled, and its notification stays.

### D7. iOS

- `PushRouting.authorizationOptions: UNAuthorizationOptions = [.alert, .sound, .badge]`. `SystemPushCenter.requestAuthorization` passes it.
- `PushRouting.foregroundPresentation: UNNotificationPresentationOptions = [.badge]`. `AppDelegate` implements the non-async `nonisolated` `userNotificationCenter(_:willPresent:withCompletionHandler:)` that calls the handler with it. Without the method, iOS silences a foreground push fully, badge included. With `[.badge]`, a foreground push shows no banner and plays no sound, but sets the badge.
- `project.yml` adds `UIBackgroundModes: [remote-notification]` to the app's Info.plist properties.
- `PushRouting.idsToRemove(delivered: [(id: String, thread: String?)], keep: (String) -> Bool) -> [String]` returns the ids of delivered notifications that have a thread that `keep` refuses. Both paths use it.
- A protocol `DeliveredNotifications` (`@MainActor`, `func delivered() async -> [(id: String, thread: String?)]`, `func remove(ids: [String])`), with `SystemDeliveredNotifications` over `UNUserNotificationCenter.current()` (`deliveredNotifications()`, `removeDeliveredNotifications(withIdentifiers:)`). The thread comes from `request.content.userInfo["thread"]`. Notifications keep the identifier iOS gives them; matching is on `userInfo["thread"]`, so no stable identifier is needed.
- `NotificationSweeper(center:)` with `func dismiss(threads: [String]) async`, which removes the notifications whose thread is in `threads`. It removes nothing when its task was cancelled while it waited for `delivered()`.
- `AppDelegate` implements `application(_:didReceiveRemoteNotification:fetchCompletionHandler:)`. It reads `userInfo["done"]` as `[String]`. If present, it calls `dismiss(threads:)` and then the handler with `.newData`. Otherwise it calls the handler with `.noData`. Like the tap handler, only `[String]` crosses to the main actor.
- `RootView` runs a task keyed on `core.view.settledThreads` and on whether the scene is active. When the scene is active and the value is not nil, it calls `dismiss(threads:)` with it. So the app sweeps after a snapshot, after a reconnect, after every change (including an answer given on the phone), and each time it becomes active.
- The Notification Service Extension needs no change: `NoticeOpener` uses `mutableCopy()`, which keeps `badge` and `userInfo`.

Trade-off of the sweep: while the app runs online, a failure notification is removed too, because a failed thread does not wait. The phone cannot tell a failure notification from a question one, since the kind is sealed. The user has the app open and sees the failed thread in the list.

## Spikes

- Spike 1 (`/tmp/badge-spike/s.swift`, built with `swiftc` on macOS): a `UNMutableNotificationContent` with `badge = 3`, copied with `mutableCopy()` and given a new title, still has `badge` 3. `[.alert, .sound, .badge].contains(.badge)` is true. Result: the extension keeps the badge and needs no change.
- Code reading 2: `crates/pi-remote-core/src/mirror.rs` builds the phone's rows from threads without `task_lead` and `workflow_thread`. Result: the count must use the same filter (D1).
- Code reading 3: `apps/relay/src/worker.ts` `control` falls through to the `phone` id check for an unknown type and returns. Result: an old relay ignores a `badge` message without closing the socket.
- Code reading 4: `apps/desktop/contracts/thread-groups.ts` `threadIndicator` gives "waiting" only for open cards (own or nested), never for a failed run. Result: a failure notification's thread never enters `done` (D2).
- Code reading 5: `crates/pi-remote-core/src/app.rs` `stale()` is false only for `Online` with a fresh mirror, or for the demo. Result: D6 can gate the sweep on it.
- Not spiked: real APNs delivery, iOS waking the app, and iOS foreground behaviour. They need Apple credentials and a device. They rest on Apple's documentation (D4, D7).

## Risks / Trade-offs

- [The relay sees the count and stopped thread ids] -> accepted by the user; ids already pass on alerts.
- [A burst of more than 30 silent updates is refused until the bucket refills] -> the next change, reconnect or alert fixes the badge; dismissals in that burst may be lost. Accepted.
- [iOS may not wake the app, so a notification stays until the app runs] -> accepted by the user; the in-app sweep fixes it.
- [The in-app sweep removes failure notifications] -> see D7.
- [`projectThreads` runs on every state change] -> the phone view already does this while a phone is subscribed. Accepted for now.

## Review bar

The scenario checks prove:
- the desktop count, the waiting set, the watcher's updates (count and `done`), and that a new bridge process gets the latest count;
- that the alert push carries the count from the desktop to the bridge input;
- the bridge's rule for when it sends a `badge` text, the `done` ids and the 20-id cap, and the `badge` key in its `push` text;
- the exact APNs requests the relay makes for `push` with a badge and for `badge` with and without `done`, and that invalid values reach no APNs;
- that the silent bucket and the alert bucket are separate: an empty silent bucket refuses no alert, and alerts do not spend silent pushes;
- that the phone core lists waiting threads only when online and current;
- the iOS permission and foreground constants, the background mode in the built app's Info.plist (checked by `ios.mjs build`), and that `dismiss(threads:)` removes exactly the right notifications through a fake center and nothing once cancelled.

They leave out (accepted risk):
- real APNs delivery, iOS waking the app, and how iOS draws the badge;
- that iOS calls `willPresent` and `didReceiveRemoteNotification` and that `AppDelegate` passes their values through (no public way to build a `UNNotification` in a test);
- the `main.ts` wiring of the watcher and the `RootView` wiring of the sweep (no end-to-end test with a real phone).

## Context

`on_foreground` and `on_network_changed` in `connection.rs` act only while the core waits to reconnect. A dead socket is found by the heartbeat: three unanswered pings, 5 seconds apart. `allowed()` returns false for every action while the view is stale, and `session_end()` drops unanswered sends.

## Spike results (2026-12-28)

`URLSessionWebSocketTask` on macOS 27.0.1 against a local server:

| Server | Result |
| --- | --- |
| Silent, socket open | six sends, one of 3,000,000 bytes, all completed without an error; no close event in 6 s |
| Reset, or closed without a close frame | `receive` failed with POSIX error 54 at once; each later send completed with error 54 |

So a send error never finds a silent dead socket. Only the ping check does. In these runs `receive` reported the loss before any send error. Limits: loopback on macOS, not an iPhone on a real network switch.

Keychain, with a signed test program on an iOS 26.3 simulator with the app's entitlement:

| Case | Result |
| --- | --- |
| Entry added without a group | goes into the shared group |
| Entry added with the app's own group | goes there, with the same accessibility class |
| `SecItemUpdate` without an entry | -25300, then `SecItemAdd` works |
| Update with 65 KB, 1 MB, 5 MB, 20 MB | works, in 9, 23, 75 and 454 ms; reads back in full length |
| Group without entitlement | -34018, no entry |
| Pairing entry after all adds, updates and deletes of the other entry | same value, group and modification date |

Limits: a simulator, not a locked iPhone.

A socket that never opens, with the app's `URLSession` configuration on macOS: a server that accepts and never answers, and an address that never answers, both failed after 61 s with -1001. `cancel` on such a socket ended it at once: the server saw the connection close, and the client got error -999, which `Sockets.swift` drops because the entry is gone.

Network updates: `NetworkReporter` sends every `NWPathMonitor` update after the first, with no filter. On an idle Mac only the first came in 9 s. The rate during a real switch on an iPhone was not measured, so the design does not rely on it.

Desktop repeat handling, from existing tests run on this branch (`message-ids`, `phone-commands`, `phone-queue`: 20 passed):

| Repeat of an id | Result |
| --- | --- |
| First send still in progress | one send, both get its answer |
| Accepted, or in the queue | `ok`, nothing sent again |
| In the session after a desktop restart | `ok`, its uploads dropped, nothing sent again |
| First send failed | the id is free and is sent |

The answer goes by id and not by action, so a `queue` or `steer` may be repeated as `send`. The relay answers `ping` itself (`apps/relay/src/worker.ts`), so the check also works while the desktop is offline.

## Decisions

1. **Link check in `connection.rs`.** It runs only after `presence` on the current socket. Decision 11 covers a socket that has not opened. A 2 second timer carries the connection number and a check number, so a late timer does nothing. A miss closes the socket and calls `connect()` with no backoff wait. The heartbeat stays as it is.
2. **Waiting messages in `pi-client-core/src/outgoing.rs`.** A `Waiting` entry has the message id, thread, text, action, and `left`: whether it ever left the phone. The list decides order, what goes next, cancel and failure. `pi-remote-core` keeps attachment bytes by message id. TASK-473.7 can build its rows on the same list. The window never adds an entry.
3. **One at a time per thread, `send` as the action.** The next message of a thread goes after the answer to the one before, so order holds. Desktop `send` queues a message for a running thread and starts an idle one. Only a message sent during a check that passes keeps `steer` or `queue`, because the thread did not change under the user. A new message goes behind waiting ones.
4. **`left` decides honesty.** It is saved before the frame is sent. With `left` false, the row says "Sends when connected" and has Cancel. With `left` true, the desktop may have the message, so there is no Cancel, and it is repeated only to a desktop of version 16 or later.
5. **Card guard.** The desktop lets a user message close an open question (`composerDelivery`). The core checks the open thread's cards, and `needs_you` of other threads. `needs_you` is also true for a question in a nested thread, so a message to a closed lead thread can fail although the lead itself has no card. That is the safe side: the text is kept. A thread that is not listed yet waits up to 5 seconds, because a snapshot can continue in later changes.
6. **Saved in a Keychain entry of its own.**
   - Core: a new effect `WaitingStore` with `Load`, `Save { value }` and `Delete`, answered by `Loaded { value }`, `Done` or `Failed`. It is not `StoreOperation`, so it shares no type, slot or queue with the credentials. It has its own busy flag and a "changed" flag. When a write ends and the list changed, the core writes the current list. An empty list is a `Delete`. So no old write can come after a newer one.
   - The value is a JSON list of `{ id, thread, text, left }`. A value that does not decode counts as empty. The core asks for it when the credentials are loaded. A save goes out before the frame of the message it marks as `left`.
   - Swift: a new file `WaitingKeychain.swift`, in the app target only. Service `me.kirsteins.pi.waiting`, account `messages`, so no query of `Keychain.swift` can match it. It keeps the class `AfterFirstUnlockThisDeviceOnly`.
   - Group: the app's own group, given by name. The extension does not need the messages. Without a name the entry would go into the shared group, as the spike shows.
   - Save: `SecItemUpdate`, and `SecItemAdd` only when the entry does not exist. There is no moment without the old or the new value. In the spike an update keeps the entry's creation date, and a delete and add changes it, so the check reads that date.
   - A keychain group the app may not use gives -34018 for read, update, add and delete. The check uses this to get a real Keychain failure.
   - One entry holds the whole list. A delivered, cancelled or failed message is removed from it, and the entry is deleted with the last one.
   - Write failed: the old value stays, the messages stay in memory and are sent, and the core writes again at the next change or foreground report. No error is shown.
   - Read failed: Swift answers `Loaded` without a value only for `errSecItemNotFound`, and `Failed` for every other error. After `Failed` the core saves nothing over the value and reads again at each foreground report until a read works. No text is shown, because the phone is unlocked by then.
   - A late read puts the saved messages in front of the ones in memory, because they are older. An id that is in both keeps the one in memory. Then the core writes the merged list and sends as usual. If a newer message of the thread is already on its way, the saved ones follow after its answer.
   - Unpair, revoke and a first pairing delete the entry also after a failed read. If a read is still running, the core ignores its value and then deletes.
   - Missing credentials do not delete the value. Before the first unlock after a phone restart, a push can start the app while the Keychain is locked. The pairing then reads as missing, and a delete would lose the messages. A first pairing deletes leftovers, so they cannot reach another desktop.
   - Size: no limit of our own. One message is at most 64 KB, and the spike wrote 1 MB in 23 ms.
7. **View.** `ThreadView` gets `waiting`: rows with id, text, attachment names, label and `can_cancel`. One new event, `CancelWaiting { id }`. Swift only draws. A failed message uses the interim put-back of `true-send-result`.
8. **`Sockets.swift`.**
   - A send that completes with an error calls the same `emit(.closed)` as a failed `receive`, and then cancels the task. The code comes from `closeCode(of:)`: 1006, or the relay's own code if it already closed the socket, so 4409 is not lost. `emit` removes the connection, so a second report is dropped.
   - For the check, `Sockets.init` takes the send function, with the real one as default. The file is also compiled into `PiUITests`, like `ViewPublisher.swift`.
   - Spike with the real file and a local WebSocket server: with today's handling a failed send reports nothing; with the fix there is one close with 1006, for text and binary, and nothing after the server drops the connection. Five closes with 4409 during sends gave 4409 each time.
9. **Waiting messages after a restart.** Without a snapshot since the app start there is no thread list, so the banner carries the count. One rule: the line takes the place of "Showing the last view...", which is not true then, and follows every other detail, so the advice of "In use elsewhere" and "Update needed" stays. After the first snapshot the messages show in their threads and the line is gone.
10. **"Checking" on every return.** The banner says "Checking" for a moment on each return to the app, also on a healthy link. This is intended: the phone does not know yet that the link works. The tone is good, like "Online". The thread list shows its banner bar for every other tone, so the list would jump on each return. With this tone only the subtitle changes.

11. **The end of an attempt that does not open, in `connection.rs`.**
   - An attempt starts with `connect()` and ends with "opened". Any frame counts as opened too.
   - `connect()` starts a 10 second timer that carries the connection number. When it fires for the current connection and nothing opened, the core calls `drop_socket()`. That gives the normal backoff and the next attempt number, as for a close.
   - Foreground during an attempt does not close it. The core keeps the report. When the attempt ends without "opened", by the timer or by a close, the core handles the end as usual and then handles the report as if it came at that moment. So `lost()` runs, and `on_foreground()` then connects at once. The order of the two events cannot matter, also for the one try after "In use elsewhere". "Opened" and a new connect remove the report, so it acts once.
   - Why not "close it on foreground when it is 10 seconds old": the core has no clock, only timers. That rule would need a new clock input from Swift. The rule above needs one flag, and also covers iOS reporting the dead socket as closed just after the foreground report. The only difference: after a foreground report during a younger attempt, the retry after its 10 seconds has no wait.
   - Swift timers use `Task.sleep(for:)`, whose clock runs on during a suspension. In a spike on macOS, a 3 second timer of a process stopped for 6 seconds fired at once on resume, and a 10 second timer fired at 10.5 seconds of real time. So an overdue attempt ends right after the resume.
   - Attempt number: the ended attempt counts as failed, so the number goes up by one, in both orders.
   - A network change before "opened" calls `close_socket()` and `connect()`, and not `lost()`. The attempt did not fail, so the attempt number, the state, the first start and the one try after "In use elsewhere" stay. A network change during a wait already keeps the number.
   - Old events and timers carry the old connection number and do nothing.
   - Bursts: the first change always acts at once. A connect that a network change caused starts a hold of 2 seconds. A change during the hold, while the attempt has not opened, is only noted. At the end of the hold a noted change acts once, if nothing opened, and starts a new hold. It also acts when the attempt has failed and the core waits. "Opened" removes the note. A change during a wait still connects at once. So each restarted attempt gets 2 seconds, and the last one of a burst gets its full 10.
   - The existing attempt numbers hold. In the simulator scenario the relay is stopped, so each attempt is refused at once, and the "attempt 5, 6 and 7" steps act during a wait. A kept foreground report needs an attempt that is still going at that moment, so it adds no attempt there. The attempts of the backoff scenario close before 10 seconds.

What ends each phase after "opened":

| Phase | The link is dead | The link works, but the answer never comes |
| --- | --- | --- |
| Open, no `presence` | the heartbeat, in 15 to 20 s | **nothing** |
| `presence` online, no handshake answer | the heartbeat, or the link check in 2 s | the desktop is gone: the relay sends `offline` in about 25 s; the desktop is connected but silent: **nothing** |
| Online, no snapshot | the heartbeat, or the link check in 2 s | nothing, on purpose: the user may still have to allow the phone on the Mac |

The reason for "nothing": the relay answers `ping` by itself, also before it admitted the phone, and each `pong` resets the heartbeat. The relay has no time limit for a phone that never proves its key. This change does not add an end for these two cases.

## Risks

- A thread can open a card between the check in the core and the desktop's handling. The message then closes that card. The window is one network trip; only a protocol change would remove it.
- A frame buffered before the suspension can pass the check on a dead socket. The heartbeat then finds it in up to 20 seconds, and the message goes out again by id.
- If the user removes a queued message on the desktop, the desktop restarts, and the phone never got the answer, the message is sent again.
- After an offline restart the banner shows how many messages wait. Their text cannot be read or cancelled until the phone connects.
- If the write after a Cancel fails and iOS ends the app before the next write, the message is sent after the restart.
- iOS keeps Keychain entries when the app is deleted. After a new install the pairing comes back, as today, and so do waiting messages.
- Known and not changed here: an open socket whose relay or desktop stays silent has no end, in the two phases marked "nothing" in the table of Decision 11. This is so today.
- If network changes come without a pause and a socket needs more than 2 seconds to open, no attempt opens until the changes stop.
- With the phone locked since its restart, the pairing itself cannot be read, and the app shows "Not paired" until the next start. TASK-405 covers this. The waiting messages stay saved.

## Size

Keep one change and one pull request. The delta has 24 scenarios because a modified requirement repeats all of its scenarios. Ten are new and one replaces the old read-only scenario. The others are existing scenarios, of which some change a few words so that no contradiction stays.

A split was considered: the link check first, waiting messages second. The check and the end of a stuck attempt are about 160 lines, but a send during the check needs the waiting list, so the first part would need a temporary rule. Saving could also be split off, but then a message marked "Sends when connected" would be lost when iOS ends the app.

Estimate: about 32 files. About 760 lines of Rust, 1000 lines of Rust tests, 160 lines of Swift and 230 lines of Swift and desktop test code, plus generated bindings.

## Review bar

The checks prove, in the core with a fake desktop and clock: the 2 second check on dead and live links; the 10 second end of an attempt, its restart at a network change, the burst rule, and a return to the app during it; order, single send and cancel; the repeat by id and the old-desktop rule; the card guard and kept text; saving, restart, deletion and store failures; the banner line; attachments that wait. A Swift test runs the real Keychain code and proves that the pairing entry does not change and that an error is reported as failed. Another runs the real socket code against a local server and proves that a failed send is one close. The existing desktop tests prove that a repeated id is sent once. One simulator run proves typing, waiting, Cancel and delivery against the real desktop.

The checks leave out:

- A real network switch on an iPhone, and how many updates it sends. The simulator run uses the debug button, which feeds the same handler.
- That iOS ends a cancelled attempt and fires overdue timers on resume. The spikes show both on macOS.
- A locked Keychain on a real device. The checks use a failed answer in the core and a forbidden group in the app.
- The look of the waiting rows. The simulator run checks only text and Cancel.
- The risks above.

A finding outside these points is not a reason to block, unless it shows a lost or doubled message, a wrong order, an answered card, or a changed desktop window.

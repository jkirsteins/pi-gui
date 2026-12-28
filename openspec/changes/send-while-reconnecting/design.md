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
3. **One at a time per thread, `send` as the action after a loss.** The next message of a thread goes after the answer to the one before, so order holds. Desktop `send` queues a message for a running thread and starts an idle one. One rule for the action: a message sent from a stale view, or still waiting when a session ends, goes out as `send`. Every other message keeps `steer` or `queue`, also behind waiting ones, because the user saw the current thread.
4. **`left` decides honesty.** It is saved before the frame is sent. With `left` false, the row says "Sends when connected" and has Cancel. With `left` true, the desktop may have the message, so there is no Cancel, and it is repeated only to a desktop of version 16 or later. An older desktop cannot tell a repeat apart, and a saved `left` false can be out of date after a failed write. So a message read back after a restart never goes to an older desktop. It fails with "Not confirmed: the connection was lost.", with its text kept.
5. **Card guard.** The desktop lets a user message close an open question (`composerDelivery`). The core checks the open thread's cards, and `needs_you` of other threads. `needs_you` is also true for a question in a nested thread, so a message to a closed lead thread can fail although the lead itself has no card. That is the safe side: the text is kept. A thread that is not listed yet waits up to 5 seconds, because a snapshot can continue in later changes. After that the message fails with "Not sent: the desktop does not list the thread." The rule is checked again where every waiting command goes out, so it holds also when the list changes during an upload. The core never sends to a thread it does not see, because it cannot know whether that thread has an open question. A message the desktop may already have fails with "Not confirmed: the connection was lost." at both guards, because "Not sent" could be false.
6. **Saved in a Keychain entry of its own.**
   - Core: a new effect `WaitingStore` with `Load`, `Save { value }` and `Delete`, answered by `Loaded { value }`, `Done` or `Failed`. It is not `StoreOperation`, so it shares no type, slot or queue with the credentials. It has its own busy flag and a "changed" flag. When a write ends and the list changed, the core writes the current list. An empty list is a `Delete`. So no old write can come after a newer one.
   - The value is `{ owner, messages: [{ id, thread, text, left }] }`. The owner is the phone id of the pairing, which is new for each pairing code. A value of another owner, or one that does not decode, counts as empty and is deleted. So a delete that failed cannot carry text to another desktop. The core asks for it when the credentials are loaded. A save goes out before the frame of the message it marks as `left`.
   - Swift: a new file `WaitingKeychain.swift`, in the app target only. Service `me.kirsteins.pi.waiting`, account `messages`, so no query of `Keychain.swift` can match it. It keeps the class `AfterFirstUnlockThisDeviceOnly`.
   - Group: the app's own group, given by name. The extension does not need the messages. Without a name the entry would go into the shared group, as the spike shows.
   - Save: `SecItemUpdate`, and `SecItemAdd` only when the entry does not exist. There is no moment without the old or the new value. In the spike an update keeps the entry's creation date, and a delete and add changes it, so the check reads that date.
   - A keychain group the app may not use gives -34018 for read, update, add and delete. The check uses this to get a real Keychain failure.
   - One entry holds the whole list. A delivered, cancelled or failed message is removed from it, and the entry is deleted with the last one.
   - Write failed: the old value stays, the messages stay in memory and are sent (for an older desktop see Decision 4), and the core writes again at the next change of the waiting messages, also one with attachments, or foreground report. No error is shown.
   - Read failed: Swift answers `Loaded` without a value only for `errSecItemNotFound`, and `Failed` for every other error. After `Failed` the core saves nothing over the value and reads again at each foreground report until a read works. No text is shown, because the phone is unlocked by then.
   - A late read puts the saved messages in front of the ones in memory, because they are older. An id that is in both keeps the one in memory. Then the core writes the merged list and sends as usual. If a newer message of the thread is already on its way, the saved ones follow after its answer.
   - Unpair, revoke and a first pairing delete the entry also after a failed read. If a read is still running, the core ignores its value and then deletes.
   - Missing credentials do not delete the value. Before the first unlock after a phone restart, a push can start the app while the Keychain is locked. The pairing then reads as missing, and a delete would lose the messages. A first pairing deletes leftovers, so they cannot reach another desktop.
   - Size: no limit of our own. One message is at most 64 KB, and the spike wrote 1 MB in 23 ms.
7. **View.** `ThreadView` gets `waiting`: rows with id, text, attachment names, label and `can_cancel`. One new event, `CancelWaiting { id }`. Swift only draws. A failed message uses the interim put-back of `true-send-result`. That change keeps the 50 newest failed messages; a message that waited does not count and is never dropped. The kept attachments have one end: after each event the core drops every copy whose message no longer waits, uploads or waits for its answer.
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
- If the desktop lists a thread more than 5 seconds after the snapshot, its waiting message is not sent. The text returns to the composer when the user opens the thread. The same happens if the app is suspended in those 5 seconds.
- A failed message is kept in memory only, until TASK-473.7. If iOS ends the app before the user opens its thread, the text is lost.
- With a desktop older than version 16, a message read back after a restart is not sent. Its text returns with "Not confirmed".
- A message whose thread leaves the list during its upload fails. If its thread is not open, its attachments are dropped, as for any refused upload.
- If the write after a Cancel fails and iOS ends the app before the next write, the message is sent after the restart.
- iOS keeps Keychain entries when the app is deleted. After a new install the pairing comes back, as today, and so do waiting messages.
- Known and not changed here: an open socket whose relay or desktop stays silent has no end, in the two phases marked "nothing" in the table of Decision 11. This is so today.
- If network changes come without a pause and a socket needs more than 2 seconds to open, no attempt opens until the changes stop.
- With the phone locked since its restart, the pairing itself cannot be read, and the app shows "Not paired" until the next start. TASK-405 covers this. The waiting messages stay saved.

## Size

Keep one change and one pull request. The delta has 25 scenarios because a modified requirement repeats all of its scenarios. Eleven are new and one replaces the old read-only scenario. The others are existing scenarios, of which some change a few words so that no contradiction stays.

A split was considered: the link check first, waiting messages second. The check and the end of a stuck attempt are about 160 lines, but a send during the check needs the waiting list, so the first part would need a temporary rule. Saving could also be split off, but then a message marked "Sends when connected" would be lost when iOS ends the app.

Estimate: about 32 files. About 760 lines of Rust, 1000 lines of Rust tests, 160 lines of Swift and 230 lines of Swift and desktop test code, plus generated bindings.

## Review bar

The checks prove, in the core with a fake desktop and clock: the 2 second check on dead and live links; the 10 second end of an attempt, its restart at a network change, the burst rule, and a return to the app during it; order, single send and cancel; the repeat by id and the old-desktop rule; the card guard and kept text; saving, restart, deletion and store failures; the banner line; attachments that wait. A Swift test runs the real Keychain code and proves that the pairing entry does not change and that an error is reported as failed. Another runs the real socket code against a local server and proves that a failed send is one close. The existing desktop tests prove that a repeated id is sent once. One simulator run proves typing, waiting, Cancel and delivery against the real desktop.

Fix round 1 adds: a value of another pairing is never sent; an older desktop gets a saved message once; a thread that is not listed gets nothing; 51 stopped messages are all kept; and no copy of an attachment stays, measured with a counting allocator.

The checks leave out:

- A real network switch on an iPhone, and how many updates it sends. The simulator run uses the debug button, which feeds the same handler.
- That iOS ends a cancelled attempt and fires overdue timers on resume. The spikes show both on macOS.
- A locked Keychain on a real device. The checks use a failed answer in the core and a forbidden group in the app.
- The look of the waiting rows. The simulator run checks only text and Cancel.
- The risks above.

A finding outside these points is not a reason to block, unless it shows a lost or doubled message, a wrong order, an answered card, or a changed desktop window.

## Review fix round 1

All findings were reproduced as failing tests on `eb7003d9b` in a scratch clone, except 7, which is refuted. A prototype of the fixes passed those tests and all other tests of both crates. Only three existing tests failed: two for the wording changed here, one because its helper reads the old saved value.

| # | Finding | Verdict |
| --- | --- | --- |
| 1 | Text of one pairing can reach another desktop | accepted |
| 2 | A second send to a desktop older than version 16 | accepted |
| 3 | A change with attachments does not repeat a failed write | accepted |
| 4 | The 5 second fallback can close an open question | accepted |
| 5 | The 51st stopped message is lost | accepted |
| 6 | A steer behind another one becomes a send | accepted |
| 7 | A limit line hides "Checking" | **refuted** |
| 8 | An attachment copy stays after a refused upload | accepted, by decision of the user |
| 9 | "Not sent" for a message the desktop may have | found in this round, same helper as 4 |

**1. Owner in the saved value.** Cause: the saved list does not say whose it is, so only a successful delete protects it. Fix: Decision 6. `on_waiting_stored` compares the owner with `creds.phone_id`; a mismatch gives an empty list, and the next save is a `Delete`. No migration: no release has this entry, and a value of an earlier test build does not decode. Test: extend `waiting_messages_survive_a_restart_and_end_with_the_pairing`. Before the fix the second desktop gets "one".

**2. Write before the send, for old desktops only.** Cause: the write is asked for before the frame, but its failure is ignored. Fix: the core remembers which ids the stored value holds as never sent: from a read, and from each write that worked. A failed write changes nothing there. For a session older than version 16, `send_waiting` does not send such an id. It marks the id, the save writes it with `left` true, and the pump sends it after `Done`. In memory `left` stays false until the frame goes, so the row and Cancel are right. The end of the session removes the mark. Version 16 and later do not change. Test: extend `an_unanswered_message_goes_out_again_with_its_id`. Before the fix it is sent once before and once after the restart.

**3. Retry at any change.** Cause: the retry compares only the bytes, and messages with attachments are not in them. Fix: keep the ids of all waiting messages at the last write. After a failed write, different ids also cause a write. Not "retry when the last write failed": the core looks at the list after each event, also after the failure itself, so that would loop. The finding's own steps are blocked, because nothing can be attached offline. The test uses a way that works: a file added while a send has no answer, then the loss. Extend `a_failed_or_slow_store_of_waiting_messages_loses_nothing`. Before the fix nothing is saved.

**4. Never send to a thread that is not listed.** Cause: the guard reads `needs_you` from a row that is not there. Fix: Decision 5; the end of the 5 seconds fails the message instead of sending it. A thread that is gone: the outcome is as before, because the desktop refused with "Unknown thread" and the text was kept in the same place. A thread listed late: the text is in its composer, and the user sends again. Waiting forever was considered: a message for an archived thread could then start a run weeks later. Test: change that step of `a_waiting_message_is_kept_with_its_reason_when_the_thread_cannot_take_it`. Before the fix the command goes out at 5 seconds.

**5. No limit for messages that waited.** Cause: `add_failed` drops the oldest above 50. Fix: `Failed` gets `waited`; only messages without it count and are dropped. The limit of `true-send-result`, and its test, stay for sends that did not wait. Test: extend the same test as 4. Before the fix 50 of 51 texts come back.

**6. One rule for the action.** Cause: `add_waiting` also changes the action when another message of the thread waits. Fix: remove that condition, so only a stale view changes it (Decision 3). `end_session` already sets `send` after a loss. Test: a second steer in `a_dead_link_is_found_in_two_seconds_and_a_live_one_stays`. Before the fix it goes out as `send`. The step "five" in `messages_sent_while_reconnecting_go_out_in_order_once_each` now expects `queue`.

**7. Refuted.** `openspec/specs/provider-limit-status/spec.md`, "The phone banner shows the limit lines", says that while the phone is online and not stale and has limit lines, the banner SHALL show the first line. A check runs in exactly that state. Before this change the limit line also replaced "Online". The state table here has no limit lines in its rows. With "Checking" on top, an error or warning banner would leave the thread list and come back on each return, the jump Decision 10 avoids. A held message still has its waiting row. No change.

**8. One place that drops attachments.** Cause: five places remove a copy and one end has none. Fix: one `retain` after the pump, for each event: keep a copy only while its message waits, uploads or has no answer yet. The removals at the answer, the cancel, the end of a session and the unpair go away. `fail_waiting_message` still takes the copy, to give it back.

| End | Copy left before the fix |
| --- | --- |
| Upload refused, T or another thread open | **yes** |
| Too long to send, or no session, after the upload | **yes**, by reading; same path as a refused upload |
| Answered, `ok` or not | no |
| Cancel, card guard, unpair, refused after a wait | no |
| Not listed | sent instead; ends with 4 |

How the test sees it: the copy is internal, so a new test target `tests/attachment_memory.rs` has a global allocator that counts live allocations of exactly 5,000,011 bytes. The file is the only allocation of that size. The target has one test, so no other test disturbs the count. It needs `#![allow(unsafe_code)]` with a reason, in that file only. Nothing is added to the core for the test.

`a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back` goes back to the newest version for the refusal and for the refusal with U open, as on `jk`. Only the interruption keeps version 3, because from version 16 an interrupted message waits (`a_message_with_attachments_waits_and_uploads_again_after_a_loss`).

**9. Honest reason.** Cause: a message that left the phone and then meets an open question fails with "Not sent", although the desktop may have it, and its run may have asked that question. The user would send it again. Fix: `fail_waiting_message` uses "Not confirmed: the connection was lost." when `left` is true and the reason is one of the two guards. A refusal by the desktop keeps the desktop's reason. Test: a step in the same test as 4.

Swift: no product change. `testWaitingMessagesLeaveThePairingUnchanged` must write the new value, with the `phone_id` of the pairing in `sealed-notice.json` (base64 JSON) as owner.

Size: about 65 lines net in `outgoing.rs`, `waiting.rs`, `uploads.rs` and `app.rs`, about 300 lines of Rust tests, and about 5 lines of Swift test code.

## Review fix round 2

Both findings were reproduced on `2694f5699` as failing tests in a scratch clone. A prototype of both fixes passed them and every other test of `pi-client-core` and `pi-remote-core`, except the round 1 step of finding 2, which this round rewords. The prototype removes about 20 lines net, all in `waiting.rs`.

**1. Unlisted check where the command goes out. Accepted (rule 2).** Cause: `send_waiting` checks the list before the upload starts, and `finish_upload` calls `transmit_waiting` directly. A snapshot within the session, for example after `subscribe` when the user opens a thread, can leave T to a later change. Then `has_open_question` sees no row and sends. Reproduced: with U open, the snapshot without T arrives between `upload_start` and `upload_result`, and the command goes to T.

Fix: add `fn listed(&self, thread: &str) -> bool` and use it in both places. `send_waiting` keeps its 5 second wait before an upload or a send, so no upload starts for an unlisted thread. `transmit_waiting`, which every waiting command passes through, first fails the message with `UNLISTED` when the thread is not listed. It does not wait again: the attachments are already on the desktop under this command id, and sending them again in the same session is not tested. What happens to the upload and its copy: `fail_waiting_message` gives the attachments back to the composer when T is open. Otherwise the cleanup after the event drops the copy, as after any refused upload. The desktop drops its held upload at the next upload of another command, as today.

Test: a step in `a_message_with_attachments_waits_and_uploads_again_after_a_loss` (`tests/uploads.rs`). Before the fix the command goes to T.

**2. A message read back after a restart never goes to an older desktop. Accepted (rule 2), with a simpler rule that replaces the round 1 fix.** Reachability: it needs a failed Keychain write, the app ended in that window, and the desktop app rolled back below version 16. Rare, but nothing in the core stops it, and the requirement says "also after a restart".

Cost of the options:
- Require the write before any send, on every version: a user whose Keychain keeps failing never gets a waiting message out. That breaks the approved rule "a failed write ... sends them as usual" and its scenario. Rejected.
- The rule below: the phone knows what a restart read back, and only that can be out of date. Cost: with a desktop older than version 16, a message saved before a restart is not sent. Its text returns, with the reason, when the user opens the thread. Versions 16 and later are unchanged.

Fix: remove `asked_unsent`, `held_unsent` and `leaving` from `WaitingSaved`, and the round 1 write-before-send check in `send_waiting`. Add `restored: HashSet<String>`. `on_waiting_stored` adds the id of every message that the read gave. The old-desktop check in `send_waiting` becomes: `peer_version < Some(MESSAGE_ID_SINCE_VERSION) && (waiting.left || self.saved.restored.contains(id))` fails the message with `NOT_CONFIRMED`. A message in memory on an older desktop goes out at once, also when its write failed. After a restart it is read back, so it is never sent twice. The set is not cleared: ids are random and the set is small. `save_waiting` writes `left: w.left` again.

Test: the round 1 old-desktop steps in `an_unanswered_message_goes_out_again_with_its_id` are replaced by two runs: every write fails, the first core sends to (a) version 15, (b) version 16, then a new core on version 15 sends nothing and shows the text. Before the fix run (b) sends again.

Size: about 20 lines net fewer in `waiting.rs`, about 50 lines of Rust tests. No Swift change.

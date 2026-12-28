## REMOVED Requirements

### Requirement: While the desktop is unreachable the last view stays visible, stale and read-only

**Reason**: The view is no longer read-only: the user can type and send while the phone reconnects.

**Migration**: See "While the desktop is unreachable the last view stays visible and stale, and the user can type and send".

## MODIFIED Requirements

### Requirement: The core pairs from a scanned code and reconnects with stored credentials

The `pi-remote-core` crate SHALL pair from a scanned code, save the credentials, and reconnect with them and no secret. Its relay phone id SHALL come from the secret through `PairingSecret::phone_id`. Its state SHALL be one of starting, unpaired, connecting, online, desktop offline, reconnecting, in use elsewhere, incompatible and revoked. A relay close because this phone connected again SHALL stop retrying until a foreground report.

#### Scenario: A scanned code pairs, and a relaunch reconnects from stored credentials

- **WHEN** a core starts with empty storage, and the user scans, with no device name, the pairing code of a fake desktop with relay URL `wss://relay.test/`, room id `room-1` and a secret of 16 bytes of value 5, and the socket opens and the relay reports the desktop online
- **THEN** the core connects to `wss://relay.test/v1/rooms/room-1/phone/WH2zbxNIaypRgFiPHCdroA`, asks the shell for no 16-byte random value, and sends one handshake message that carries the secret, and the fake desktop's `respond` reports a newly paired device
- **AND** the state is starting before the start event, and then goes unpaired, connecting, online; the core saves credentials once; its first frame after the handshake is `subscribe` with no thread; and after the desktop's snapshot the view is not stale
- **AND** a new core that starts with those saved credentials connects to the same URL with the same phone id, the desktop accepts it as a known device without a secret, and its state goes starting (before the start event), connecting, online
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing pairs_from_a_scanned_code_and_reconnects_from_stored_credentials`

#### Scenario: A bad code, a refused pairing, an incompatible desktop, a revoked phone and a replaced socket stop retrying

- **WHEN** in five runs: (a) the user scans text that is not a pairing code; (b) a first pairing is refused because the secret expired; (c) the desktop supports only protocol version 2; (d) a phone with stored credentials is refused because the desktop revoked its key; (e) a paired core is online with a snapshot and thread T open, and the relay closes its socket with code 4409
- **THEN** (a) the state stays unpaired with the pairing error "invalid code", and the core requests no socket; (b) the state is unpaired with the pairing error "refused" and nothing is saved; (c) the state is incompatible and names the phone range 1 to 1 and the desktop range 2 to 2, and nothing is saved; (d) the state is revoked and the stored credentials are deleted, and when the user then scans a new pairing code whose secret is 16 bytes of value 6, the scan makes the core ask the shell for one 32-byte random value and no other random value, and the core connects with the phone id `Jf3CPoTYBrOgApw5lrXhXQ`, which differs from the revoked pairing's id; in (b), (c) and (d) the core requests a socket close for that connection right after the desktop's reply; (e) the state is in use elsewhere, the view keeps the thread list and T's transcript, is stale, and the composer allows send only
- **AND** in (b), (c) and (d) the core requests no retry timer and no new socket, even after the shell reports foreground and 10 minutes of fake time pass
- **AND** in (e) the core requests no retry timer and no new socket in 10 minutes of fake time or after a network change; a foreground report then connects once to the same URL; when that socket is also closed with 4409 the state is in use elsewhere again and 10 more minutes start nothing; after the next foreground report the desktop accepts the phone as a known device without a secret, the state is online, and storage is not written
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing ending_answers_stop_retrying`

### Requirement: The core recovers by itself when the desktop or the socket goes away

The core SHALL show desktop offline while the relay reports it. After each `online` presence it SHALL run a new handshake and ask for a full snapshot. After a lost or silent socket it SHALL reconnect with exponential backoff and jitter, and at once on a foreground or network change report during a wait. It SHALL send `ping` when the socket opens and every 5 seconds after. When another phone holds the room, it SHALL show in use elsewhere and keep retrying.

#### Scenario: The desktop goes offline and comes back, and the core resyncs without pairing

- **WHEN** a paired core is online and shows a snapshot, the relay sends `offline` presence, and later `online` presence for a restarted fake desktop with the same keys and registry
- **THEN** after `offline` the state is desktop offline, the view keeps its threads and is stale, and the core does not close the socket
- **AND** after `online` the core sends a new handshake message without a pairing secret, the state is reconnecting until the desktop accepts, and then online
- **AND** the core sends `subscribe`, the desktop's new snapshot (with sequence number 1 and one thread renamed) replaces the view, the view is no longer stale, and the core writes nothing to storage
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection desktop_offline_and_back_resyncs_without_pairing`

#### Scenario: A lost, silent or refused socket is retried with backoff and jitter, and at once on foreground or a network change

- **WHEN** a paired core is online, the socket closes with code 1006, and every later connect attempt closes before any presence arrives, with the random jitter value 0
- **THEN** the core waits 500, 1000, 2000, 4000, 8000, 15000 and 15000 ms before connect attempts 1 to 7, and the state is reconnecting with that attempt number; with the jitter value 250 the first wait is 750 ms
- **AND** when the shell reports foreground during a wait, and in another run a network change, the core connects at once, and the old timer starts nothing when it fires
- **AND** after the next accepted handshake, a new loss waits 500 ms again
- **AND** the core sends `ping` when the socket opens and at 5 and 10 seconds, and when no frame arrived in that time, at 15 seconds it closes the socket and waits to retry as after a lost socket
- **AND** in another run with jitter 0, a paired core online with thread T open loses its socket with code 1006, and the attempt after 500 ms opens and is closed with code 4403: the state is in use elsewhere and retrying, the view keeps the thread list and T's transcript, stale, with a composer that allows send only; the next wait is 1000 ms, and the state stays in use elsewhere while that attempt connects; when it is closed with 4403 again the next wait is 2000 ms; a network change during that wait connects at once, and when that attempt gets `online` presence and the desktop accepts, the state is online without pairing again
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection lost_silent_or_refused_socket_retries_with_backoff_and_jitter`

### Requirement: A paired phone keeps its pairing on an incompatible desktop and recovers by itself

When a phone with saved credentials gets an incompatible reply, the core SHALL show incompatible with both ranges, keep its credentials, keep the relay socket open and start no retry. The view SHALL keep the last thread list and transcript, stale, and SHALL allow send only. After the next `online` presence it SHALL run a new handshake, as after any `online` presence. A pairing attempt (no saved credentials) that gets an incompatible reply SHALL still close the socket, as today.

#### Scenario: A phone older and a phone newer than the desktop both get the update screen, and recover when the desktop is compatible again

- **WHEN** in two runs a paired core is online with thread T open and a snapshot that shows T's transcript, the relay sends `offline` presence, and then `online` presence for a restarted fake desktop with the same keys and registry whose versions are (a) 5 to 5, a desktop newer than the phone, and (b) 0 to 0, a desktop older than the phone
- **THEN** the desktop refuses the handshake as incompatible, and the core's state is incompatible with the phone range `SUPPORTED_VERSIONS` and the desktop range of that run
- **AND** the banner is "Update needed" with the detail (a) "Update this app. It speaks protocol 1 to 4, and the desktop speaks 5 to 5." and (b) "Update the desktop app on your Mac. This app speaks protocol 1 to 4, and the desktop speaks 0 to 0.", with the numbers 1 and 4 taken from `SUPPORTED_VERSIONS`, and the tone error
- **AND** the screen is threads, the view keeps the thread list and T's transcript and is stale, and the composer allows send only
- **AND** the core requests no socket close and no new socket, also when the shell then reports foreground and the relay answers the `ping` with `pong`, and it neither writes nor deletes storage
- **AND** when the relay then sends `offline` presence, and then `online` presence for a restarted fake desktop with versions `SUPPORTED_VERSIONS`, the core sends a handshake message without a pairing secret, the desktop accepts it as a known device, the state is online, the core's first frame is `subscribe` for T, and storage is still not written
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core versions a_paired_phone_shows_update_needed_both_ways_and_recovers_by_itself`

### Requirement: The view model names the screen and the connection banner

The view model SHALL have a `screen` and a `banner`, so a shell draws them without logic of its own. The screen SHALL be starting, pairing (with a busy flag) or threads. The banner SHALL have a title, an optional detail and a tone (neutral, good, warning or error), set by the connection state, the stale flag and a running link check as the scenario's table says. Before the first snapshot since the app start, the banner of a paired phone SHALL also give the number of waiting messages.

#### Scenario: The screen and the banner follow the connection

- **WHEN** test cores are brought, with the test harness and a fake desktop, into each state of the table below
- **THEN** the view's banner has exactly the title, detail and tone of that row, where `-` means no detail:

  | State                                      | Title                    | Detail                                                                                     | Tone    |
  | ------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------ | ------- |
  | starting                                   | Starting                 | -                                                                                          | neutral |
  | unpaired                                   | Not paired               | Pair with the code from the desktop app's Settings on your Mac.                                | neutral |
  | connecting                                 | Connecting               | -                                                                                          | neutral |
  | online, before the snapshot (stale)        | Waiting for the desktop  | If the desktop app asks, allow this phone.                                                     | neutral |
  | online with a snapshot                     | Online                   | -                                                                                          | good    |
  | online with a snapshot, link check running | Checking                 | -                                                                                          | good    |
  | desktop offline                            | Desktop offline          | Showing the last view. Messages send when connected.                                        | warning |
  | reconnecting, attempt 0                    | Reconnecting             | Showing the last view. Messages send when connected.                                        | warning |
  | reconnecting, attempt 5                    | Reconnecting (attempt 5) | Showing the last view. Messages send when connected.                                        | warning |
  | in use elsewhere, retrying                 | In use elsewhere         | Another phone is using this desktop. Retrying.                                             | warning |
  | in use elsewhere, not retrying             | In use elsewhere         | This phone is connected in another place. Open the app again to retry.                     | warning |
  | incompatible, phone 1 to 1, desktop 2 to 2 | Update needed            | Update this app. It speaks protocol 1 to 1, and the desktop speaks 2 to 2.                 | error   |
  | incompatible, phone 1 to 1, desktop 0 to 0 | Update needed            | Update the desktop app on your Mac. This app speaks protocol 1 to 1, and the desktop speaks 0 to 0. | error   |
  | revoked                                    | Access revoked           | The desktop removed this phone. Pair again.                                                | error   |

- **WHEN** a core starts with credentials and two saved waiting messages and has no snapshot yet
- **THEN** the detail is "2 messages send when connected." while connecting, desktop offline and reconnecting
- **AND** the same line follows the row's detail, after a space, while online before the snapshot, in use elsewhere and incompatible, as in "Another phone is using this desktop. Retrying. 2 messages send when connected."
- **AND** with one message the line is "1 message sends when connected."; and after the first snapshot and a new loss the detail is the row's again
- **AND** the screen is starting before the start event; pairing and not busy when unpaired; pairing and busy after a valid pairing code while the handshake is in flight; threads once the desktop accepted the pairing; and pairing and not busy when revoked
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core screen screen_and_banner_follow_the_connection`

### Requirement: A failed upload sends no message and says why

When the desktop refuses an upload, or a session older than protocol version 16 ends during a send, the core SHALL send nothing more for it. When its thread is open, the composer SHALL show the desktop's error, or "Not sent: the connection was lost.", and get the attachments back in order. When the thread is not open, the attachments SHALL be dropped without an error. When a message with attachments has ended in any way, the core SHALL hold no copy of them outside the composer.

#### Scenario: A refused or interrupted upload sends nothing and gives the attachments back

- **WHEN** a paired core on a session of the newest version with thread T open sends a message with the image "a.png" and the file "b.txt" under the id A, and the desktop answers `upload_result` for "A-0" with `ok` false and the error "a.png: Image is larger than 10 MB."
- **THEN** the composer error is "a.png: Image is larger than 10 MB.", the composer view is not pending and lists "a.png" and "b.txt" in that order
- **AND** advancing the timer by 1 second sends no frame
- **WHEN**, separately, on a version 3 session, the user sends the same, and the socket closes during the first upload
- **THEN** the composer error is "Not sent: the connection was lost." and the composer view lists "a.png" and "b.txt"
- **AND** after the core reconnects and gets a snapshot, it sends no upload frame and no `command` for them
- **WHEN**, separately, on a session of the newest version, the user sends, opens thread U during the upload, and the desktop then refuses it
- **THEN** U's composer has no error and lists no attachment, and the core sends no `command` for T
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back`

#### Scenario: No copy of an attachment stays after its message ended

- **WHEN**, on a session of the newest version, a message with a file of 5,000,011 bytes ends in these ways: (a) the desktop refuses the upload and the user removes the file from the composer; (b) the desktop refuses it while U is open; (c) the desktop answers `ok` true to the message; (d) the desktop answers `ok` false to it while U is open; and, after a loss during the upload and with U open, (e) the user cancels it, (f) the next snapshot marks T as needing the user, (g) T is not listed for 5 seconds, (h) the user unpairs, (i) the desktop refuses the new upload
- **THEN** after each end the test process, whose allocator counts live allocations of exactly 5,000,011 bytes, has none; before the end it had one
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core attachment_memory no_copy_of_an_attachment_stays_after_its_message_ended`

## ADDED Requirements

### Requirement: While the desktop is unreachable the last view stays visible and stale, and the user can type and send

Without a snapshot of the current session, the view SHALL keep the last thread list and transcript, marked stale, and SHALL allow no composer action except send. Send SHALL need an open thread that is not read-only and shows no card. Other commands and paging SHALL send nothing. A stop, card answer or queue change without a result when the session ends SHALL stop being pending and show that it was not confirmed.

#### Scenario: The view stays visible and stale until the next snapshot, and only send is allowed

- **WHEN** a paired core shows thread T open with its transcript and has a stop waiting for its result, and then in two runs (a) the relay reports the desktop offline, (b) the socket closes
- **THEN** in both runs the view still shows the same thread list and transcript, is stale, and the composer allows send but not steer, queue, stop or attach
- **AND** steer, queue, stop and asking for older entries send no frame and add no waiting message, and the waiting stop is no longer pending and shows "Not confirmed: the connection was lost."
- **AND** after the next accepted handshake and snapshot the view is not stale and the composer actions are enabled again
- **WHEN**, separately, instead of the stop, (c) a card answer or (d) the removal of a queued message waits for its result, and the socket closes
- **THEN** it is no longer pending, T's composer shows "Not confirmed: the connection was lost.", and a card answer, a queue change and a model change made now send no frame
- **WHEN**, separately, T is read-only in the last snapshot, the socket closes, and the user sends "text"
- **THEN** the composer does not allow send, nothing waits, and no command goes out after the next snapshot
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror unreachable_desktop_keeps_a_stale_view_that_allows_only_send`

### Requirement: A foreground or network change checks a live link at once

On a foreground or network change report, when the relay has sent `presence` on the current socket, the core SHALL send `ping` at once. With no frame in 2 seconds it SHALL close the socket and connect again without a backoff wait. Any frame SHALL end the check. Another report SHALL NOT restart it. During a check the view SHALL stay current, and a send, steer or queue SHALL wait and go out unchanged when the check passes.

#### Scenario: A dead link is found in two seconds and a live one stays

- **WHEN** a paired core is online with the running thread T open, the shell reports foreground, and one second later a network change
- **THEN** the core sends one `ping`, on the foreground report, the banner is "Checking", and the view is not stale
- **WHEN** the user steers with "Use X", and no frame arrives
- **THEN** no command goes out, and 2000 ms after the foreground report, not earlier, the core closes the socket and connects again with no timer between, and the state is reconnecting with attempt 1
- **AND** after the next snapshot "Use X" goes out once, with the action `send`
- **WHEN**, separately, the same happens, the user also steers with "Use Y", and the text `pong` arrives after 500 ms
- **THEN** the banner is "Online" again, "Use X" and, after its answer, "Use Y" go out once each with the action `steer`, and the socket is still open 5 seconds later
- **WHEN**, separately, only a network change is reported, the user in two runs (a) sends "A" in the idle thread T, (b) queues "B" in the running thread T, and an encrypted frame from the desktop arrives after 500 ms
- **THEN** the core sent one `ping` on the network change, the banner is "Online" again, and only then "A" goes out once with the action `send`, and "B" once with the action `queue`
- **WHEN**, separately, the shell reports foreground while the relay reports the desktop offline, and no frame arrives
- **THEN** the banner stays "Desktop offline", and after 2000 ms the core closes the socket and connects again
- **WHEN**, separately, the shell reports a network change while a new socket is open but has no `presence` yet
- **THEN** the core sends no `ping` for it and does not close it 2000 ms later
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection a_dead_link_is_found_in_two_seconds_and_a_live_one_stays`

### Requirement: An attempt that does not open is given up, and a network change restarts it

When a socket has not opened 10 seconds after its connect, the core SHALL close it and retry with the normal backoff. A network change before it opens SHALL close it and connect again at once, with the same attempt number. For 2 seconds after a connect caused by a network change, further changes SHALL cause at most one restart, at the end of that time. A foreground report during an attempt SHALL NOT close it; if the attempt ends unopened, the core SHALL connect again at once.

#### Scenario: A stuck attempt ends after ten seconds or at a network change

- **WHEN** a paired core with jitter 0 loses its socket, connects after 500 ms as attempt 1, and the new socket reports nothing
- **THEN** the core does not close it at 9999 ms; at 10000 ms it closes it, the state is reconnecting with attempt 2, and it connects again 1000 ms later, not earlier
- **WHEN**, separately, the socket opens at 9999 ms and gets `online` presence
- **THEN** the core does not close it at 10000 ms, and the desktop's accepted handshake makes the state online
- **WHEN**, separately, the app is suspended for one hour during attempt 1, and on resume, in two runs, (a) the foreground report comes before the overdue 10 second timer, (b) the timer comes first
- **THEN** in both the core closes the stuck socket once and connects again once, with no fake time between, the state is reconnecting with attempt 2, and no old timer starts another connect
- **WHEN**, separately, the foreground report comes 5 seconds into attempt 1
- **THEN** the core does not close the socket before 10000 ms, and then connects again at once as attempt 2; when that attempt also stays silent for 10 seconds, the next wait is 2000 ms
- **WHEN**, separately, the foreground report comes 5 seconds into attempt 1, and the socket reports closed with code 1006 one second later
- **THEN** the core connects again at once as attempt 2
- **WHEN**, separately, a network change comes 5 seconds into attempt 1
- **THEN** the core closes that socket and connects again at once, with no timer between, and the state is still reconnecting with attempt 1
- **AND** late opened, text and closed events of the old socket and its 10 second timer change nothing; the new socket is closed 10000 ms after its own connect, not earlier
- **WHEN**, separately, four network changes come 0, 300, 600 and 900 ms into an attempt that the backoff timer started
- **THEN** the core connects again at 0 ms and once more at 2000 ms, and at no other time in the first 10 seconds; and when the socket opens at 1500 ms instead, there is no connect at 2000 ms
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection a_stuck_attempt_ends_after_ten_seconds_or_at_a_network_change`

### Requirement: A message sent without a connection waits and is sent once, in order

Without a snapshot of the current session, a send SHALL wait, and its thread SHALL list it with "Sends when connected" and Cancel. After the snapshot the core SHALL send these with the action `send` in every thread, oldest first, each after the answer to the one before in its thread. A new message in that thread SHALL wait behind them and keep its action. A message on its way SHALL show "Sending" without Cancel.

#### Scenario: Messages sent while reconnecting go out in order, once each

- **WHEN** a paired core on a version 16 session shows the idle thread T, the socket closes, and the user sends "one", "two" and "four" in T, cancels "four", opens thread U and sends "three"
- **THEN** no frame goes out, T lists "one" and "two" and U lists "three", each with "Sends when connected" and cancellable, and both composers are empty with no error
- **WHEN** the core reconnects
- **THEN** no command goes out before the snapshot
- **WHEN** the snapshot shows T running
- **THEN** the desktop gets one `send` "one" for T and one `send` "three" for U, with different message ids, and T shows "one" as "Sending", not cancellable
- **WHEN** the user opens T and queues "five", and the desktop then answers `ok` true to each command as it comes
- **THEN** it gets `send` "two" only after the answer to "one", and `queue` "five" only after the answer to "two"
- **AND** no thread lists a waiting message, "four" was never sent, and after another reconnect and snapshot no command goes out
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core waiting messages_sent_while_reconnecting_go_out_in_order_once_each`

### Requirement: An unanswered message goes out again with its id

When a session of protocol version 16 or later ends before the desktop answered a message, the message SHALL wait again with the same id, before newer ones, as "Not confirmed. Checks when connected" and without Cancel. A waiting message whose id is in the shown transcript or queue SHALL be hidden. The core SHALL NOT send to an older desktop a message that may have left before, or one read back after a restart; such a message SHALL fail with "Not confirmed: the connection was lost."

#### Scenario: An unanswered message goes out again with its id

- **WHEN** a paired core on a version 16 session with T open sends "one" with the id A, and the socket closes before the answer
- **THEN** T lists "one" as "Not confirmed. Checks when connected", not cancellable, and the composer is empty with no error and not pending
- **WHEN** the user sends "two", and the core reconnects and gets a snapshot that has the message id A, in two runs, (a) in a user entry of T's transcript, (b) in T's queue
- **THEN** in both T lists "two" but not "one", the desktop gets `send` "one" with the id A again, and after `ok` true `send` "two"
- **WHEN**, separately, the same loss happens on a version 15 session
- **THEN** T lists no waiting message, the composer holds "one" with the error "Not confirmed: the connection was lost.", and after a reconnect no command goes out
- **WHEN**, separately, in two runs, "one" waits and is saved as never sent, every write then fails, and the core reconnects on (a) a version 15 session, (b) a version 16 session
- **THEN** in both `send` "one" goes out once
- **WHEN** a new core starts with the same stores and connects to a desktop of version 15
- **THEN** in both no command goes out, and T's composer holds "one" with the error "Not confirmed: the connection was lost."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core waiting an_unanswered_message_goes_out_again_with_its_id`

### Requirement: A waiting message never answers a card

A waiting message SHALL fail when its open thread shows a card, its other thread's row needs the user, its thread is not listed 5 seconds after the snapshot, or the desktop refuses it. The core SHALL never send to an unlisted thread. The reason SHALL be as in the scenario, or "Not confirmed: the connection was lost." when the core stops a message the desktop may have. The text of every one SHALL be kept, with no limit on their number.

#### Scenario: A waiting message is kept with its reason when the thread cannot take it

- **WHEN** a paired core has "one" waiting in the open thread T, "two" in U and "three" in V, reconnects, and the snapshot has an open card in T, marks U as needing the user and lists V
- **THEN** the desktop gets no command for T or U, T's composer holds "one" with the error "Not sent: the thread has an open question.", and the card is still open
- **WHEN** the desktop answers `ok` false with "This thread is read-only." to "three", and the user opens U and then V
- **THEN** U's composer holds "two" with the open question error, V's holds "three" with "This thread is read-only.", and no thread lists a waiting message
- **WHEN**, separately, the snapshot does not list T
- **THEN** when the desktop lists T 2 seconds after the snapshot, `send` "one" goes out then, once
- **AND** when it lists T only 6 seconds after the snapshot, no command goes out at any time, and T's composer holds "one" with the error "Not sent: the desktop does not list the thread."
- **WHEN**, separately, "one" in T was sent on a version 16 session and not answered, and the next snapshot has an open card in T
- **THEN** no command goes out, and T's composer holds "one" with the error "Not confirmed: the connection was lost."
- **WHEN**, separately, 51 messages wait in T, the user opens U, and the next snapshot marks T as needing the user
- **THEN** no command goes out, and opening T and emptying its composer again and again gives back all 51 texts
- **WHEN**, separately, T shows an open card, the socket closes, and the user types "text" and sends
- **THEN** the composer does not allow send, "text" stays the draft, nothing waits, and no `answer` goes out after the next snapshot
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core waiting a_waiting_message_is_kept_with_its_reason_when_the_thread_cannot_take_it`

### Requirement: The phone saves waiting messages until they end

The core SHALL save the waiting messages without attachments and the phone id of the pairing as one value, apart from the credentials. It SHALL save after each change, delete the value when the list is empty, and send the saved messages after a restart. It SHALL delete a value of another pairing and never send it. The end of the pairing and a first pairing SHALL delete them. "In use elsewhere", "Update needed" and missing credentials SHALL keep them.

#### Scenario: Waiting messages survive a restart and end with the pairing

- **WHEN** a paired core has "one" and "two" waiting in T, and a new core starts with the same stores, connects and gets a snapshot
- **THEN** the desktop gets `send` "one" and then `send` "two", once each, with the ids they had before the restart
- **AND** the saved value holds only "two" after the answer to "one", and is deleted after the answer to "two"; a third core with the same stores sends no command
- **WHEN**, in three runs, the user cancels the only waiting message, or a core with "one" waiting is unpaired, or the desktop refuses it as revoked
- **THEN** the saved value is deleted
- **WHEN**, in three runs, a core with "one" waiting is closed with code 4409, or meets an incompatible desktop, or a new core starts with the saved value but gets no credentials
- **THEN** the saved value still holds "one"; and when the core without credentials then pairs, the value is deleted and no command goes out
- **WHEN**, separately, a core with "one" waiting is unpaired and pairs with a second desktop that also lists T, every write of the waiting messages fails, and a new core starts with the same stores while writes work again
- **THEN** its banner counts no message, the saved value is deleted, and the second desktop gets no command, also 5 seconds after its snapshot
- **AND** outside unpair, revoke and that pairing, the credentials store gets no write in any run
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core waiting waiting_messages_survive_a_restart_and_end_with_the_pairing`

### Requirement: A failed store of waiting messages stops neither the messages nor the pairing

When a write of the waiting messages fails, the core SHALL keep them in memory, send them as usual to a desktop of version 16 or later, and write the current list again at the next change, also one that is not saved, or foreground report. When a read fails, the core SHALL save nothing over the value, and SHALL read again at the next foreground report. A write of waiting messages SHALL NOT delay or replace a write of the credentials, nor the other way round.

#### Scenario: A failed or slow store of waiting messages loses nothing

- **WHEN** a paired core without a connection gets "one", and the shell answers its write with failed
- **THEN** T still lists "one", and on the next foreground report the core writes a value with "one" again
- **WHEN**, separately, that write fails, and the user sends "two" with no foreground report
- **THEN** the core writes a value with "one" and "two"
- **WHEN**, separately, "one" is sent and not answered, a file is in the composer, the socket closes, the write of "one" fails, and the user sends "two" with the file
- **THEN** the core writes a value with "one"
- **WHEN**, separately, every write fails, and the core reconnects and gets a snapshot
- **THEN** `send` "one" goes out once
- **WHEN**, separately, the read at the start answers failed, the core connects and gets a snapshot, loses the socket, and the user sends "two"
- **THEN** no waiting messages are written or deleted
- **WHEN** the shell reports foreground, and the read now answers with the saved "one" for the same thread
- **THEN** the thread lists "one" and then "two", the core writes both, and after the next snapshot `send` "one" and then `send` "two" go out, once each
- **WHEN**, separately, the read at the start answers that there is no value, and the user sends "two" without a connection
- **THEN** the core writes "two" at once, and the next foreground report causes no read
- **WHEN**, separately, a write of waiting messages has no answer yet, and the user unpairs
- **THEN** the core deletes the credentials at once, and deletes the waiting messages after that answer
- **WHEN**, separately, the write of the credentials after a first pairing has no answer yet, the snapshot arrives, the socket closes, and the user sends "one"
- **THEN** the core writes "one" at once
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core waiting a_failed_or_slow_store_of_waiting_messages_loses_nothing`

### Requirement: A message with attachments waits in memory

A message with attachments that is sent without a connection, or is unanswered when a session of protocol version 16 or later ends, SHALL wait with its attachments, in memory only. After the next snapshot the core SHALL upload them from the start and then send the message.

#### Scenario: A message with attachments waits and uploads again after a loss

- **WHEN** a paired core on a version 16 session with thread T open sends "look" with the image "a.png" under the id A, and the socket closes during the upload
- **THEN** T's waiting messages show "look" with the attachment name "a.png", the composer has no error, no attachment and no upload, and the phone's stores hold neither the text nor the image
- **WHEN** the user opens thread U, and the core reconnects and gets a snapshot
- **THEN** the desktop gets `upload_start` for "A-0", all bytes of "a.png", and after its `upload_result` with `ok` true one `send` for T with the id A, the text "look" and that upload
- **WHEN** the socket closes before the desktop answers, and the core reconnects and gets a snapshot
- **THEN** the core uploads "a.png" again and sends the same `send` with the id A, and after `ok` true T has no waiting message
- **WHEN**, separately, "a.png" is in T's composer, the socket closes, and the user sends "later"
- **THEN** "later" waits with "a.png", and both go out after the next snapshot
- **WHEN**, separately, "look" waits in T with "a.png", U is open, the upload starts after the snapshot, and before its `upload_result` with `ok` true a new snapshot does not list T
- **THEN** no command goes out, and after T is listed again T's composer holds "look" with the error "Not sent: the desktop does not list the thread."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads a_message_with_attachments_waits_and_uploads_again_after_a_loss`

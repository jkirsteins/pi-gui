# remote-client-core Specification

## Purpose

The phone-side Crux core (`pi-remote-core`): pairing, connection recovery, the mirror of the desktop projection with its view models, and the FFI object that native shells drive.

## Requirements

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

### Requirement: The core mirrors the desktop projection and exposes view models

The core SHALL mirror the desktop's projection. A full snapshot replaces the mirror, and a numbered change applies only on the last applied push. For another base the core SHALL ignore the change and send one `subscribe`. The view model SHALL hold the threads by project, the open thread's transcript with paging, and its composer. From protocol version 16 the command id of a send, steer or queue SHALL be its message id, and no other send is allowed while the core waits for its random bytes.

#### Scenario: The thread list follows the snapshot and changes and recovers from a gap

- **WHEN** the desktop sends a snapshot with sequence 1, projects P1 and P2 and threads with titles, statuses (idle, running, failed), lifecycle stages, backlog tasks and needs-you marks; then a change 2 on 1 that renames a thread and marks it running; then a change 3 on 2 that adds a thread, removes another and gives a new order; then a change 5 on 4; then a change 6 on 5; then a snapshot with sequence 7
- **THEN** after each applied push the thread list shows each project's threads in the desktop's order, with title, status, stage, backlog task and needs-you mark
- **AND** the changes 5 and 6 change nothing, the core sends exactly one `subscribe` for both, and the snapshot 7 replaces the list
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror thread_list_follows_snapshot_and_changes_and_recovers_from_a_gap`

#### Scenario: An open thread streams new entries and pages older ones

- **WHEN** the user opens thread T and the desktop answers with a snapshot whose transcript of T holds entries 40 to 59, where entry 59 is a streaming assistant entry; then changes carry T's transcript from index 59 with longer text, then entry 59 done and a new entry 60; then a change carries a transcript for another thread; then the user asks for older entries twice before the answer, the desktop answers with entries 20 to 39, the user asks again and the desktop answers with entries 0 to 19
- **THEN** the core sends `subscribe` with thread T, and the thread view shows entries 40 to 59 with entry 59 streaming and older entries available
- **AND** entry 59's text grows with each change, then entry 59 is done and entry 60 follows it, and the change for the other thread changes nothing
- **AND** the first ask sends one `page_request` for T before index 40 and the second ask sends nothing; the view then shows entries 20 to 59, and after the last page entries 0 to 60 with no older entries available, and a further ask sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror open_thread_streams_and_pages_older_entries`

#### Scenario: The composer sends, steers, queues and stops

- **WHEN** the open thread T is idle and the user sends "Hi" and the desktop answers ok; then T is running and the user steers with "Use X", queues "Then Y" and stops; the desktop answers ok to the steer and the queue, and refuses the stop with the error "Thread busy"; the user also sends an empty text and a text of only spaces
- **THEN** while T is idle the composer allows send only, and while T is running it allows steer, queue and stop but not send
- **AND** each action sends one `command` frame for T, with the actions send, steer, queue and stop with their texts; on a version 16 session the first three have three different ids, each `m-` and the hex of the 16 random bytes the core asked the shell for before that frame, and the stop has the id `c1`; on a version 15 session the ids are `c1` to `c4` and the core asks for no 16 random bytes; the composer is pending until every result arrived; and the refused stop shows "Thread busy"
- **AND** the empty and blank texts send nothing
- **AND** on the version 16 session, a second `Send` before the shell gives the random bytes sends nothing, so one frame goes out
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_sends_steers_queues_and_stops`

### Requirement: Shells drive the core through one FFI object, and the core needs no Apple API

The crate SHALL export one FFI object with BoltFFI that takes bincode events and effect outputs and returns bincode effect requests and the bincode view model, and it SHALL NOT panic on bytes it cannot decode. Every effect (socket, secure storage, time, randomness) SHALL be a Crux effect of the core. The crate SHALL build for a target that is not an Apple platform, and the Swift types of its shell interface SHALL generate with cargo alone.

#### Scenario: A shell drives the core through the FFI object

- **WHEN** a test calls the FFI object's `update` with the bincode of the start event, resolves the storage request it returns by its id with the bincode of stored credentials, resolves the connect request that this returns by its id with the bincode of an opened socket, resolves the timer request that this returns by its id with the bincode of unit, reads the view, and calls `update` with bytes that are not an event
- **THEN** the storage answer returns a socket connect request and the decoded view is in the connecting state, the opened socket returns a timer request, and the timer answer returns a new timer request
- **AND** the bytes that are not an event return an empty list and leave the view unchanged
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi a_shell_drives_the_core_through_the_ffi_bridge`

#### Scenario: The core builds without Apple APIs and its Swift types generate

- **WHEN** the script adds the Rust target `x86_64-unknown-linux-gnu`, runs `cargo check` of the core library for it, and runs the typegen test with the `facet_typegen` feature
- **THEN** the check succeeds
- **AND** the typegen test writes Swift into a temporary folder that declares the event, the view model and the operations of the render, socket, storage, random and timer effects, and declares none of the core's internal events
- **Verified by:** `node scripts/check-remote-core-portable.mjs`

### Requirement: The core sends the device name when it pairs

The shell SHALL give the device name, or none, with the scanned code, and the core SHALL send it in `Hello` when it pairs. Why: during a handover, the desktop's "Allow this phone?" dialog shows this name (TASK-360.6, from `Hello.name`) and says which paired phone it replaces. The user needs it to tell the new phone from the old one before allowing it. A reconnect with stored credentials SHALL send no name.

#### Scenario: The device name reaches the desktop at pairing

- **WHEN** a core with empty storage scans a fake desktop's pairing code with the device name "Ana's iPhone", and pairs and goes online
- **AND** a second core with empty storage scans another pairing code with no device name, and pairs
- **AND** a third core starts from the first core's saved credentials and goes online
- **THEN** the fake desktop's `respond` reports the name "Ana's iPhone" for the first pairing, no name for the second, and no name for the third core's handshake
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing the_device_name_reaches_the_desktop_at_pairing`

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

### Requirement: The thread view gives drawable items and folds runs of tool calls

The open thread's view SHALL carry the transcript only as `items`, plus `first_index`, the first loaded entry's index. A user entry SHALL be a message item, an assistant entry a reply item with its streaming flag, each with blocks. A worked time SHALL add a worked item before its entry. Consecutive tool entries SHALL be one tool group, running when any row runs, summarised by its one label or "N tool calls". Tool rows SHALL carry the desktop's glyph, status and meta.

#### Scenario: Consecutive tool entries fold into one group

- **WHEN** the open thread T gets a snapshot whose transcript holds entry 10 (user, text `**bold** see`, images `a.png`), 11 (tool `Read a.ts`, tool `read`), 12 (tool `Ran tests`, streaming, tool `bash`), 13 (assistant `# Done`, worked 125000 ms) and 14 (tool `Edit a.ts`, tool `edit`, failed); and then a change carries T's transcript from index 12 with entry 12 done and a new entry 15 (tool `Ran tests again`, no tool call)
- **THEN** after the snapshot the items are, in order: a message for entry 10 with one paragraph of a bold span `bold` and a plain span ` see`, and one attachment named `a.png` with the key `att:T:10:0`; a running tool group with summary `2 tool calls` and rows 11 (`Read a.ts`, glyph file, done, meta `read` dot `done`) and 12 (`Ran tests`, glyph terminal, running, meta `bash` dot `running`); a worked item for entry 13 labelled `Worked for 2m 5s`; a reply for entry 13, not streaming, with one heading block of level 1 and one plain span `Done`; a tool group with summary `Edit a.ts` and row 14 (glyph diff, failed, meta `edit` dot `failed`)
- **AND** after the change the first group is not running, and the last group has summary `2 tool calls` and rows 14 and 15, row 15 with glyph spark, done and meta `done`
- **AND** the thread view's `first_index` is 10, and its JSON form has no key `entries`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core items consecutive_tool_entries_fold_into_one_group`

### Requirement: Code blocks arrive as highlighted runs

A code block SHALL carry its language (the first word of the fence's info string, or an empty string) and one entry per source line. Each line SHALL be a list of runs with text and a token class: plain, comment, keyword, string, number, function or type. A line SHALL have at least one run, and its runs SHALL join back to the source line without its line ending. A language that the highlighter does not know, and a missing language, SHALL give one plain run per line.

#### Scenario: Code in a known language is coloured

- **WHEN** `markdown::render` gets a finished text with a `rust` block of the two lines `fn main() { let s = "hi"; } // done` and `let t = 2;`, and a `ts` block of the two lines `const x = 'y';` and `let z = 1;`
- **THEN** each block has its language and two lines, and the runs of each line join back to that source line
- **AND** in the rust block `fn` and `let` are keyword runs, `main` is a function run, `"hi"` is in a string run and `// done` is in a comment run
- **AND** in the ts block `const` is a keyword run and `'y'` is in a string run
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown code_in_known_languages_is_coloured`

#### Scenario: Code in an unknown or missing language is plain

- **WHEN** `markdown::render` gets a finished text with a block in the language `nosuchlang` and a block with no language, each of the two lines `fn main() { let s = 1; }` and `plain two`
- **THEN** the blocks have the languages `nosuchlang` and the empty string
- **AND** each line of both blocks is exactly one plain run holding that source line
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown code_in_unknown_languages_is_plain`

### Requirement: A streaming reply is parsed again as it grows, and a finished reply is rendered once

The core SHALL parse a streaming assistant entry again on every change of its text, without highlighting. When the entry finishes, the core SHALL parse and highlight it once and cache the blocks. A user entry SHALL be parsed once and cached the same way. An unchanged finished or user entry SHALL NOT be parsed again when the view is built again. `markdown::render_count()` SHALL return how many times this thread has called `markdown::render`.

#### Scenario: A streaming reply is parsed again as it grows, without highlighting

- **WHEN** the open thread gets an assistant entry, streaming, with the text `Intro **bold`
- **THEN** the reply item is streaming, and its one block is a paragraph that shows `Intro **bold` as plain text
- **WHEN** a change grows the entry to `Intro **bold**`, a blank line, a table `| a | b |` with the row `| 1 | 2 |`, a blank line and an unclosed `ts` fence holding `const x = 1;`
- **THEN** the reply item is streaming, and its blocks are a paragraph with the plain span `Intro ` and the bold span `bold`, a table, and a code block of language `ts` whose one line is the single plain run `const x = 1;`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown streaming_reply_reparses_as_it_grows`

#### Scenario: A finished reply is highlighted once and not rendered again

- **WHEN** the open thread has a streaming assistant entry holding a `ts` fence with `const x = 1;`, and a change finishes the entry with the fence closed
- **THEN** the reply item is not streaming, its code line has a keyword run `const`, and `markdown::render_count()` grew by exactly 1 across the finishing change
- **WHEN** a further change adds a tool entry after it and the view is read again
- **THEN** `markdown::render_count()` has not grown since the finishing change, and the reply's blocks are equal to before
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown finished_reply_highlights_once_and_is_cached`

### Requirement: The core proves the phone to the relay with App Attest

On a relay `challenge`, the core SHALL have the shell attest a new key while its pairing has no accepted key, and assert with that key after, over the SHA-256 of `pi-relay-phone-v1\n<room id>\n<phone id>\n<nonce>`, and send the result before any binary frame. It SHALL save the accepted key with its credentials. Without App Attest it SHALL send the development proof. Close codes 4445 to 4447 SHALL end like a refused handshake.

#### Scenario: Pairing attests a new key, and later connections assert with it

- **WHEN** the user scans a pairing code for room `room-1` whose secret is 16 bytes of value 5, the socket opens, and the fake relay sends a challenge whose nonce is 43 `C` characters
- **THEN** the core requests `Attest` with the client data hash `33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314` and sends no frame
- **WHEN** the shell answers `Attested` with key K and attestation bytes X
- **THEN** the core sends the text `{"type":"attest","key":"<base64url of K>","attestation":"<base64url of X>"}` and no binary frame
- **WHEN** the relay sends `online` presence and the fake desktop accepts the pairing
- **THEN** the state is online, and the saved credentials hold K
- **WHEN** the core starts again from those credentials, connects, and gets a challenge
- **THEN** it requests `Assert` with key K and the hash of the new client data, and when the shell answers `Asserted` with bytes Y it sends `{"type":"assert","key":"<base64url of K>","assertion":"<base64url of Y>"}`
- **WHEN** in another run a relay sends `online` presence with no challenge
- **THEN** the core requests no App Attest effect and starts the Noise handshake
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing pairing_attests_a_new_key_and_later_connections_assert`

#### Scenario: Without App Attest the core sends the development proof

- **WHEN** the user scans a pairing code, the relay sends a challenge, and the shell answers `Attest` with `Unsupported`
- **THEN** the core sends `{"type":"attest","key":"<phone id>","dev":true}`
- **WHEN** the relay sends `online` presence, the pairing completes, and the core starts again from the saved credentials and gets a challenge
- **THEN** it sends `{"type":"assert","key":"<phone id>","dev":true}` and requests no App Attest effect
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing without_app_attest_the_core_sends_the_development_proof`

#### Scenario: Relay refusals of the phone end the pairing, and other proof errors retry

- **WHEN** in separate runs: (a) a paired core's socket is closed with 4447; (b) a pairing core's socket is closed with 4446; (c) a pairing core's socket is closed with 4445; (d) a paired core's socket is closed with 4443; (e) a pairing core's attestation is refused with 4442; (f) the shell answers `Attest` with `Failed`
- **THEN** (a) the state is revoked and the stored credentials are deleted; (b) and (c) the state is unpaired with the pairing error "refused" and nothing is saved; and in (a), (b) and (c) the core requests no retry timer and no new socket, even after a foreground report and 10 minutes of fake time
- **AND** (d) the state is reconnecting, the core waits with backoff, and the next connection requests `Assert` again; (e) the state is reconnecting, and after the backoff the next connection requests `Attest` again; (f) the core closes the socket, the state is reconnecting, and it retries with backoff
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection relay_refusals_end_the_pairing_and_proof_errors_retry`

### Requirement: The core mirrors the open card and the question records, and loads section text page by page

The thread view SHALL show the open thread's first card as the desktop last pushed it. The thread's items SHALL include each question record where it was asked, with its heading, subtask label, outcome and sections. The core SHALL load the first section of every waiting record by itself and any other section on request, in pages from byte offset 0, with one request per section, and SHALL ignore pages it did not ask for. A section SHALL show its markdown blocks once its whole text is held.

#### Scenario: Cards and records follow the desktop, and a section over 64 KB loads in pages

- **WHEN** the open thread `w` gets a snapshot with card `K` (thread `L`, subtask "TASK-9 Lead", heading "Which database?", options "Postgres" and "SQLite", close dismiss) and the entries 10 (user), 11 (waiting question `q1`, subtask "TASK-9 Lead", sections "Proposal" and "Design") and 12 (question `q0`, outcome "Red", one unnamed section)
- **THEN** the view shows card `K` with "TASK-9 Lead", "Which database?", both options, no tick and the close label "Dismiss"
- **AND** the items are a message 10 and the questions 11 (no outcome, "Proposal" loading, "Design" not loading) and 12 (outcome "Red")
- **AND** the core sent exactly one `section_request`: thread `w`, question `q1`, section 0, offset 0
- **WHEN** the desktop sends the first page of a 70000-byte "Proposal" text that starts "# Proposal" and holds a character of more than one byte
- **THEN** the core asks for section 0 at the byte length of that page
- **AND** the same page again, a page for another thread, a page for `q0`, and a page at another offset send nothing and change nothing
- **WHEN** the desktop sends the rest of the text
- **THEN** "Proposal" is not loading and its blocks start with the heading "Proposal", and no request is sent
- **WHEN** the user asks for the "Design" section twice
- **THEN** exactly one `section_request` (section 1, offset 0) is sent and "Design" shows loading
- **WHEN** a change without `cards` arrives
- **THEN** card `K` still shows
- **WHEN** the core resyncs and gets a new snapshot with the same card and entries
- **THEN** "Proposal" keeps its blocks and is not asked for again, and "Design" is not loading and is asked for again from offset 0 when the user asks
- **WHEN** a change has `cards` empty and entry 11 with outcome "SQLite"
- **THEN** no card shows, question 11 shows the outcome "SQLite", and "Proposal" keeps its blocks
- **WHEN** the user opens another thread and opens `w` again, and the snapshot holds `q1` waiting again
- **THEN** the core asks for `q1` section 0 at offset 0 and for nothing else
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards card_and_question_records_follow_the_desktop_and_sections_load_page_by_page`

### Requirement: The user answers or dismisses the open card

With a card shown, Send SHALL send an `answer` to the card's own thread with the ticked option and the text that is not blank, and Dismiss SHALL send a `dismiss`. Steer and Queue SHALL be off. A tick SHALL select one option or clear it. While the card's command waits, or the view is stale, card events SHALL send nothing. A refused answer SHALL show the desktop's error, which stays after the card closes.

#### Scenario: The card answers with an option, text or both, dismisses, and shows a lost race

- **WHEN** the open thread `w` runs and shows card `K` of thread `L` with the options "Postgres" and "SQLite"
- **THEN** the composer allows Send and Stop and does not allow Steer or Queue, and Steer and Queue send nothing
- **WHEN** the user ticks option 1, ticks it again, then ticks 0 and then 1
- **THEN** the card shows option 1 ticked, after the second tick no tick, and at the end option 1 ticked
- **WHEN** the user sends "keep it small"
- **THEN** the core sends a command for thread `L` with `answer` (card `K`, option 1, text "keep it small"), and the card shows pending
- **AND** a tick, a Send and a Dismiss while it is pending send nothing
- **WHEN** the result is ok and a change brings card `K2`
- **THEN** `K2` is not pending and has no tick
- **WHEN** the user sends " " and then "Use the cache"
- **THEN** the first sends nothing, and the second sends `answer` (card `K2`, no option, text "Use the cache")
- **WHEN** card `K3` comes, the user ticks option 0 and sends an empty text
- **THEN** the core sends `answer` (card `K3`, option 0, no text)
- **WHEN** card `K4` comes and the user dismisses it
- **THEN** the core sends `dismiss` (card `K4`) for thread `L`
- **WHEN** the desktop refuses it with "Answered on the desktop: SQLite" and then a change has `cards` empty
- **THEN** the composer error is "Answered on the desktop: SQLite", no card shows, and the core sent nothing more
- **WHEN** card `K5` comes, the user sends "now", and the desktop goes offline before the result
- **THEN** the composer error is "Not confirmed: the connection was lost.", and a tick, a Send and a Dismiss send nothing while the view is stale
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards the_card_answers_with_an_option_text_or_both_and_dismisses`

### Requirement: Each thread row carries the sidebar's status mark and stage badge

The core SHALL give each thread row one status mark, first match wins: needs you -> waiting; running -> running; stage "ready" -> ready; failed -> failed; else none. A row with a stage SHALL get a badge: the label "PR" for "pr", else the stage with a capital first letter; the tone done, merged or closed for those stages, else neutral. Stages compare without case.

#### Scenario: Rows get the desktop's mark and badge

- **WHEN** the desktop sends a snapshot with the threads: A needs you and running; B running with stage "ready"; C idle with stage "ready"; D failed with stage "build"; E failed and needs you with stage "done"; F idle with stage "pr"; G idle with stage "Merged"; H idle with stage "closed"; I idle with stage "custom"; J idle with no stage
- **THEN** the marks are A waiting, B running, C ready, D failed, E waiting, and none for F, G, H, I and J
- **AND** the badges are B "Ready" neutral, C "Ready" neutral, D "Build" neutral, E "Done" done, F "PR" neutral, G "Merged" merged, H "Closed" closed, I "Custom" neutral, and no badge for A and J
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror thread_rows_carry_the_sidebar_mark_and_stage_badge`

### Requirement: The composer view carries the model, the thinking level, the run state and staleness

`ComposerView` SHALL have `model` and `thinking_level`: the open thread's held pick when there is one, else the value of its summary. It SHALL have `running`, true when the open thread runs and the view is not stale, and `stale`, equal to the view model's `stale`.

#### Scenario: The composer view follows the summary, the run state and the connection

- **WHEN** a paired core shows thread T open, idle, with the model "claude-bridge:claude-opus-5-5" and the thinking level "medium"
- **THEN** the composer view has that model and thinking level, and is not running and not stale
- **WHEN** a change makes T running
- **THEN** the composer view is running
- **WHEN** the relay reports the desktop offline
- **THEN** the composer view is stale and not running, and still has the model and the thinking level
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_view_follows_the_summary_the_run_state_and_the_connection`

### Requirement: Message and reply text becomes GitHub-style markdown blocks

The core SHALL parse the text of a user or assistant entry as CommonMark with GitHub tables, strikethrough, task lists and footnotes into flat blocks. Spans SHALL carry bold, italic, strikethrough and code flags, and a link only for `http://` or `https://` targets in any letter case. HTML SHALL show as its source text. A local image SHALL become an image block; any other image SHALL show the desktop's inline fallback.

#### Scenario: Headings, paragraphs and rules are separate blocks

- **WHEN** `markdown::render` gets `## Heading two`, a paragraph `One` and `two` on two lines, and a thematic break `---`
- **THEN** the blocks are a heading of level 2 with the text `Heading two`, a paragraph with the text `One two`, and a rule
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_headings_paragraphs_and_rules`

#### Scenario: Inline styles become span flags

- **WHEN** `markdown::render` gets the paragraph ``Some **bold**, *italic*, ~~gone~~ and `code`.``
- **THEN** the paragraph's spans are `Some ` plain, `bold` bold, `, ` plain, `italic` italic, `, ` plain, `gone` strikethrough, `  and  ` plain, `code` code, and `.` plain
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_inline_styles`

#### Scenario: Only http and https links stay links

- **WHEN** `markdown::render` gets a paragraph with links `[a](https://a.example)`, `[b](HTTPS://b.example)`, `[c](http://c.example)`, `[m](mailto:x@y.example)` and `[j](javascript:alert(1))`
- **THEN** the spans `a`, `b` and `c` carry their targets exactly as written
- **AND** the texts `m` and `j` show in plain spans with no link
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_links_keep_only_http_targets`

#### Scenario: Lists nest, number from their start and carry task checks

- **WHEN** `markdown::render` gets a bullet list `first`, `second`, where `second` holds an ordered list starting at 3 with `three` and `four`; and then a task list with `[x] done` and `[ ] todo`
- **THEN** the blocks are list items, in order: `-` depth 1 `first`; `-` depth 1 `second`; `3.` depth 2 `three`; `4.` depth 2 `four`; `-` depth 1 `done` with checked `Some(true)`; `-` depth 1 `todo` with checked `Some(false)`
- **AND** the first four items have checked `None`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_lists_nest_number_and_check`

#### Scenario: Blocks nested in a list item or footnote follow it, and its text continues

- **WHEN** `markdown::render` gets a list item that holds, in order: the paragraph `first`, a `text` code block `example`, the paragraph `first again`, a nested item `nested`, a quote `item quote` and a heading `### Item heading`; then a second item `second`
- **AND** a reference `Ref[^n].` whose definition holds, in order: the paragraph `The note.`, a table with the head `A` and the row `B`, the paragraph `More note.` and a quote `quoted note`
- **THEN** the item's blocks are: a list item at depth 1 with the text `first` and `first again` joined by a newline; the code block; a list item at depth 2 `nested`; a quote `item quote`; a heading of level 3 `Item heading`; and a list item at depth 1 `second`
- **AND** the footnote's blocks are: a footnote with label `1` and the text `The note.` and `More note.` joined by a newline; a table whose head cell is exactly `A` and whose row cell is `B`; and a quote `quoted note`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_nested_blocks_follow_their_item_or_footnote`

#### Scenario: Each part of a quote is a quote block

- **WHEN** `markdown::render` gets a quote that holds the paragraph `a quote` and then a list `- item` and `- [x] done`
- **THEN** the blocks are three quotes, with the texts `a quote`, `- item` and `- [x] done`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_quotes`

#### Scenario: Tables keep their alignment and inline styles

- **WHEN** `markdown::render` gets a table with the head `L`, `C`, `R`, `N`, the alignments left, center, right and none, and one row with a bold `b`, a code `c`, `r` and `n`
- **THEN** the block is a table with alignments left, center, right and auto, head cells `L`, `C`, `R` and `N`, and one row whose cells are a bold span `b`, a code span `c`, and plain spans `r` and `n`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_tables_keep_alignment_and_styles`

#### Scenario: Footnotes are numbered by first sight and match labels without letter case

- **WHEN** `markdown::render` gets `See [^b] and [^A].` followed by the definitions `[^a]: Note A.` and then `[^B]: Note B.`
- **THEN** the paragraph's text is `See [1] and [2].`
- **AND** the footnotes follow in source order: label `2` with `Note A.`, then label `1` with `Note B.`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_footnotes_number_and_match_labels`

#### Scenario: Local images become image blocks, other images show the fallback, and HTML shows as source

- **WHEN** `markdown::render` gets the paragraph `Before ![A shot](/tmp/a%20b.png) after`, the paragraph `![Logo](https://x.example/l.png)`, the paragraph `![](C:\img\c.png)`, a list item `item ![F](file:///tmp/f.png)`, a table whose one cell is `![T](/tmp/t.png)`, the paragraph `text <b> more` and the HTML block `<div>block</div>`
- **THEN** the blocks are, in order: a paragraph `Before `; an image block with key `file:/tmp/a%20b.png`, alt `A shot` and source `/tmp/a b.png`; a paragraph ` after`; a paragraph with the plain span `Logo ` and the code span `https://x.example/l.png`; an image block with key `file:C:\img\c.png`, empty alt and source `C:\img\c.png`; a list item `item `; an image block with key `file:file:///tmp/f.png`, alt `F` and source `file:///tmp/f.png`; a table whose cell has the plain span `T ` and the code span `/tmp/t.png`; and two paragraphs, each with one plain span holding the source text `text <b> more` and `<div>block</div>`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_images_become_blocks_or_fallback_and_html_shows_source`

### Requirement: The core loads the images the shell shows, one at a time and page by page

The core SHALL fetch an image the shell asks for with `LoadImage`, one at a time in the order asked, and hand each page to the shell once, as a piece with its offset and the image's total size. It SHALL NOT keep the pieces. A missing image or a bad page SHALL fail it. Below version 18 the core SHALL ask for one page at a time, fail an image over 4194304 bytes, and restart the image in flight after a new snapshot. The thread view SHALL list each image's key and state.

#### Scenario: Images load in order, page by page, and fail cleanly

- **WHEN** the phone is online with a version 2 desktop and has thread T open, whose user entry 0 has the image `a.png` and whose assistant entry 1 shows `![s](/tmp/s.png)` and `![m](/tmp/m.png)`
- **AND** the shell sends `LoadImage` for `att:T:0:0`, `file:/tmp/s.png`, `file:/tmp/m.png` and `att:T:0:0` again
- **THEN** the desktop gets exactly one `image_request`, for attachment 0 of entry 0 at offset 0, and the view lists the three keys as loading
- **WHEN** the desktop answers a page at offset 0 with 48000 bytes and `total` 70000
- **THEN** the desktop gets an `image_request` for that attachment at offset 48000
- **WHEN** a new snapshot arrives
- **THEN** the desktop gets an `image_request` for that attachment at offset 0
- **WHEN** the desktop answers with pages of 48000 and 22000 bytes from offsets 0 and 48000
- **THEN** `att:T:0:0` is ready, the last two image effects have the key `att:T:0:0`, the offsets 0 and 48000 and the total 70000 and join to exactly the 70000 bytes, and the desktop gets an `image_request` for the file `/tmp/s.png` at offset 0
- **WHEN** the desktop answers `image_missing` for `/tmp/s.png`, and then a page for `/tmp/m.png` with `total` 5000000
- **THEN** both files are failed, and no further `image_request` is sent
- **WHEN** the shell sends `LoadImage` for `att:T:0:0` again
- **THEN** it is loading, and the desktop gets an `image_request` for it at offset 0
- **WHEN** the shell opens thread U
- **THEN** the view lists no image
- **AND** separately, a phone on a version 1 session that gets `LoadImage` for `file:/tmp/s.png` lists it as failed and sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core images images_load_in_order_page_by_page_and_fail_cleanly`

### Requirement: Finished Mermaid fences draw as PNG diagrams in the phone's theme

A `mermaid` code block in finished text SHALL be a diagram block with its source and key; in streaming text it SHALL stay a code block. On `LoadImage`, the core SHALL draw the diagram to PNG with merman and the bundled Inter font, in Mermaid's `default` or `dark` theme as the shell's `Appearance` says, and send the bytes through the image effect, or fail it with the error's first line. A diagram SHALL NOT change the theme. A new appearance SHALL redraw every ready diagram.

#### Scenario: A diagram draws in the light and the dark theme, and a broken one fails with its error

- **WHEN** `markdown::render` gets a mermaid fence `flowchart TD` / `A-->B` and a mermaid fence `flowchart TD` / `A-->` (broken), first as finished text and then as streaming text
- **THEN** the finished blocks are two diagram blocks with their sources and keys, and the streaming blocks are two code blocks of the language `mermaid`
- **WHEN** thread T is open with that finished text as its reply, the shell sends `Appearance` light and `LoadImage` for both keys
- **THEN** the first diagram is ready and the shell gets one image effect for its key whose bytes start with the PNG signature
- **AND** the second diagram is failed with a message of one line that is not empty, and no image effect names it
- **WHEN** the shell sends `Appearance` dark
- **THEN** the shell gets one image effect for the first key, with bytes that differ from the light ones
- **WHEN** the shell sends `Appearance` dark again
- **THEN** the shell gets no image effect
- **AND** `diagram::render_png` of `%%{init: {"theme": "forest"}}%%` / `flowchart TD` / `A-->B` in dark gives the same bytes as of `flowchart TD` / `A-->B` in dark
- **AND** `diagram::render_png` draws a small sample of each of flowchart, sequence, state, class, ER, gantt, pie, mindmap, timeline, git graph and journey to bytes that start with the PNG signature, and a `quadrantChart` fails with a message that starts with `Unsupported diagram type`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core diagrams a_diagram_draws_in_light_and_dark_and_a_broken_one_fails`

### Requirement: The composer holds the attachments the shell adds

The core SHALL keep the open thread's composer attachments with their bytes, list them in the composer view without bytes, and hand each image to the shell once through the image effect. It SHALL allow attachments only on an open, current thread on protocol version 3 or higher, add one only when the thread it names is the open one, refuse one over 25 MB with an error, remove one on request, and clear them when a thread opens or closes.

#### Scenario: Attachments are added, shown, removed and refused

- **WHEN** a paired core on a version 3 session has the idle thread T open
- **THEN** the composer view can attach and lists no attachment
- **WHEN** the shell sends `Attach` for thread T with the image "a.png" with 1000 bytes and then with the file "notes.txt" with 10 bytes
- **THEN** the composer view lists, in order, attachment 1, an image "a.png" of 1000 bytes with the key "draft:1", and attachment 2, a file "notes.txt" of 10 bytes with no key
- **AND** the shell got exactly one image effect, with the key "draft:1" and exactly those 1000 bytes
- **WHEN** the shell sends `Attach` for thread T with the file "big.bin" with 26214401 bytes
- **THEN** the list does not change, and the composer error is "big.bin is larger than 25 MB."
- **WHEN** the shell sends `RemoveAttachment` for attachment 1
- **THEN** the composer view lists only "notes.txt"
- **WHEN** the shell opens thread U
- **THEN** the composer view lists no attachment
- **WHEN** the shell then sends `Attach` for thread T with the image "late.png" with 10 bytes
- **THEN** U's composer view still lists no attachment, and the shell gets no further image effect
- **AND** separately, a core on a version 2 session and a core whose view is stale each cannot attach, and `Attach` adds nothing to their lists
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads attachments_are_added_shown_removed_and_refused`

### Requirement: Sending with attachments uploads them one by one, paced under the relay's limit, and then sends the message

Send, steer or queue with attachments, with or without text, SHALL upload them in order and then send one command naming them. Upload frames SHALL go at most one per 50 ms tick, with at most 32 chunks the desktop has not acknowledged, and no image request while the send runs. The composer SHALL show progress and allow no other send meanwhile. A send SHALL continue when the user leaves its thread. Details are in design.md, decision 8.

#### Scenario: Attachments upload in order with progress and then the message is sent

- **WHEN** a paired core on a version 3 session has the idle thread T open and holds the image "a.png" of 100000 bytes and the file "notes.txt" of 10 bytes, and the shell sends `Send` with the text ""
- **THEN** the desktop gets nothing yet
- **WHEN** the shell's timer fires every 50 ms
- **THEN** the desktop gets, one per tick, `upload_start` with the upload "c1-0", the command "c1", the thread T, the kind image, the name "a.png" and the size 100000, then `upload_chunk`s for "c1-0" at the offsets 0, 48000 and 96000, whose data decodes to exactly the bytes of "a.png" at those offsets
- **AND** the composer view lists no attachment, is pending, cannot send, steer or queue, and shows upload 1 of 2 at 0 percent
- **WHEN** the desktop sends `upload_ack` for "c1-0" with 48000 bytes received
- **THEN** the composer view shows upload 1 of 2 at 47 percent
- **WHEN** the desktop sends `upload_result` for "c1-0" with `ok` true
- **THEN** on the next two ticks the desktop gets `upload_start` for "c1-1" with the kind file, the name "notes.txt" and the size 10, and one `upload_chunk` with those 10 bytes, and the view shows upload 2 of 2
- **WHEN** the desktop sends `upload_result` for "c1-1" with `ok` true
- **THEN** the desktop gets the `command` "c1" for T with the action `send`, the text "" and the attachments "c1-0" and "c1-1", and the view shows no upload and is still pending
- **WHEN** the desktop answers `command_result` "c1" with `ok` true
- **THEN** the composer view is not pending, has no error and lists no attachment
- **AND** separately, with T running, `Steer` "s" with one attachment ends with the action `steer`, the text "s" and that upload id, and `Queue` "q" with one attachment ends with the action `queue`
- **AND** separately, a send whose user opens thread U during the upload still ends with the `command` for T after the last `upload_result`, and while T's upload runs, U's composer with an attachment cannot send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads attachments_upload_in_order_with_progress_and_then_the_message_is_sent`

#### Scenario: A 25 MB upload stays under the relay's rate limit, also when acknowledgements stall

- **WHEN** a paired core on a version 3 session with thread T open sends one file of 26214400 bytes, and a test desktop answers `upload_ack` after every 8th chunk and `upload_result` with `ok` true after the last one
- **AND** every frame the core sends, heartbeat pings included, is fed at the moment it is sent into a token bucket with the burst and the rate of `RATE_BURST` and `RATE_PER_SECOND` read from `apps/relay/src/limits.ts`
- **THEN** the desktop gets all 547 chunks in order, no two upload frames are sent less than 50 ms apart, the bucket never runs out, and the `command` follows the last `upload_result`
- **WHEN**, separately, the test desktop stops acknowledging after its first `upload_ack` and stays silent for 10 seconds
- **THEN** the core has at most 32 chunks of bytes out beyond the acknowledged bytes, sends no chunk for the rest of the silence, and sends the next chunk within one tick after the next `upload_ack`
- **AND** a bucket that gets all frames sent during the silence at the moment it ends never runs out
- **WHEN**, separately, the shell sends `LoadImage` for an attachment of T while the upload runs
- **THEN** the core sends no `image_request` until the upload's send ends, and then sends one
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads a_25_mb_upload_stays_under_the_relay_rate_limit_also_when_acknowledgements_stall`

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

### Requirement: The thread list hides workers, helpers and subtask leads, and tells rolled-up running from own running

The core's thread list SHALL leave out every thread whose summary has `task_lead` or `workflow_thread`. Other threads SHALL be listed as before. A row SHALL have the mark `Running` when its thread runs itself, and `RunningRolledUp` when it does not run but has `rolled_up_running`. `Waiting` SHALL win over both.

#### Scenario: Only leads, workflows and other threads are listed, with green and grey running marks

- **WHEN** the desktop sends a snapshot with project P1 holding, in order, a workflow thread F (idle, `rolled_up_running`), a subtask lead L (idle, `rolled_up_running`, `workflow_thread` F, `task_threads` L, D, I), a designer D and an implementer I (both with `task_lead` L, I running), a thread R (running), a thread P (idle, needing the user, `rolled_up_running`) and a child thread C of P (no task fields)
- **AND** then a change that adds a helper H with `task_lead` L, then a change that clears `rolled_up_running` on F and L
- **THEN** after the snapshot P1's rows are F, R, P and C, in that order
- **AND** F has the mark `RunningRolledUp` and status idle, R has `Running`, and P has `Waiting`
- **AND** after the first change the rows are still F, R, P and C
- **AND** after the second change F has no mark
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads only_leads_and_other_threads_are_listed`

### Requirement: An open task thread shows the lead's pill row

The open thread's `pills` SHALL be the `task_threads` of its task's lead, in the sent order, with the mark rule applied and the open thread's pill selected. The lead's summary SHALL be the open one when it has `task_threads`, else the one named by `task_lead`. When it also has `workflow_threads`, `pills` SHALL continue with each of those whose id is not already in the row. A `workflow_thread` SHALL put its "Workflow" pill first. Otherwise `pills` SHALL be empty. A pill SHALL open its thread with `OpenThread`.

#### Scenario: The lead and a worker show the same pills with their own pill selected

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" idle; D "Designer" idle needing the user; I "Implementer" running; H "Check docs" idle), D, I and H with `task_lead` L, and a thread P without task fields
- **AND** the user opens L, then a change gives L's `task_threads` a new pill R "Reviewer" after I, then the user opens D with `OpenThread`, then the user opens P
- **THEN** with L open, the pills are "Lead", "Designer", "Implementer", "Check docs" in that order, only "Lead" is selected, and the marks are none, waiting, running and none
- **AND** after the change the pills are "Lead", "Designer", "Implementer", "Reviewer", "Check docs"
- **AND** opening D sends `subscribe` for D, and the view shows D with the same five pills and only "Designer" selected
- **AND** with P open the pills are empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_and_worker_show_the_same_pills`

#### Scenario: A lead that runs a workflow shows its own pills, then its subtask leads, in one row

- **WHEN** the desktop sends a snapshot with lead L (idle; `task_threads`: L "Lead" idle; D "Designer" idle; H "Check docs" idle needing the user; `workflow_threads`: L "Workflow" idle; S1 "TASK-9.1" idle; S2 "TASK-9.2" idle needing the user), D and H with `task_lead` L, subtask leads S1 and S2 with `workflow_thread` L, and S1 with `task_threads` S1 "Lead", I1 "Implementer", and I1 with `task_lead` S1 and `workflow_thread` L
- **AND** the user opens L, then opens D with `OpenThread`, then opens S1 with `OpenThread`
- **THEN** with L open, the pill ids are L, D, H, S1, S2 and the labels "Lead", "Designer", "Check docs", "TASK-9.1", "TASK-9.2" in that order, no pill is labelled "Workflow", only "Lead" is selected, `selected_pill` is 0, `first_waiting_pill` is 2, `last_waiting_pill` is 4, there is no `read_only`, and the composer allows send
- **AND** with D open, the view shows the same five pills, only "Designer" is selected, `selected_pill` is 1, the waiting indexes are still 2 and 4, `read_only` has the button "Chat with Lead" and the target L, and the composer allows nothing
- **AND** with S1 open, the pill ids are L, S1, I1 with the labels "Workflow", "Lead", "Implementer", only "Lead" is selected, `read_only` has the button "Chat with Workflow" and the target L, and the composer allows nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_that_runs_a_workflow_shows_both_lists_in_one_row`

### Requirement: An open workflow thread shows its subtask leads as pills

When the open summary has `workflow_threads` and no `task_threads`, the view's `pills` SHALL be that list, in the sent order, with the mark rule applied to each pill and the open thread's pill selected. A pill SHALL open its subtask lead with `OpenThread`. The workflow thread SHALL keep the normal composer.

#### Scenario: The workflow's pills open a subtask lead with its own pills

- **WHEN** the desktop sends a snapshot with a workflow thread F (idle, `workflow_threads`: F "Workflow" idle; S1 "TASK-9.1" idle with `rolled_up_running`; S2 "TASK-9.2" idle needing the user), subtask leads S1 and S2 (each with `workflow_thread` F; S1 with `task_threads` S1 "Lead", I1 "Implementer"), and I1 with `task_lead` S1 and `workflow_thread` F
- **AND** the user opens F, then opens S1 with `OpenThread`
- **THEN** with F open, the pills are "Workflow", "TASK-9.1", "TASK-9.2" in that order, only "Workflow" is selected, the marks are none, `RunningRolledUp` and `Waiting`, there is no `read_only`, and the composer allows send
- **AND** opening S1 sends `subscribe` for S1, and the view shows S1
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_pills_open_a_subtask_lead_with_its_own_pills`

### Requirement: A worker or helper is read-only and Chat with Lead returns to the lead

When the open thread's summary has `task_lead` and no `workflow_thread`, the view SHALL have `read_only` with the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary.", the button "Chat with Lead" and the lead's id as `target`. Its composer SHALL allow nothing, idle or running, and the core SHALL send no command for send, steer, queue or stop. Opening the target with `OpenThread` (the "Chat with Lead" button) SHALL show the lead with its normal composer.

#### Scenario: A worker cannot send and Chat with Lead opens the lead

- **WHEN** the desktop sends a snapshot with lead L (idle, with `task_threads`) and its implementer I (idle, `task_lead` L), and the user opens I
- **AND** the user sends "Hi"; then a change makes I running and the user steers "Use X", queues "Then Y" and stops
- **AND** the user then opens `read_only.target` with `OpenThread`
- **THEN** with I open, `read_only` has the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary.", the button "Chat with Lead" and the target L, and the composer allows neither send, steer, queue nor stop, both idle and running
- **AND** no `command` frame is sent for any of the four actions
- **AND** opening the target sends `subscribe` for L, the view shows L with no `read_only`, and its composer allows send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads worker_is_read_only_and_chat_with_lead_opens_the_lead`

### Requirement: The pill row names its selected and needs-you pills by index

The open thread's view SHALL give, for its `pills`: `selected_pill`, the index of the selected pill; `first_waiting_pill` and `last_waiting_pill`, the lowest and highest index of a pill with the `Waiting` mark. Each SHALL be empty when no pill matches. The shell SHALL use them to scroll the selected pill into view and to place the off-screen needs-you dots, and SHALL do only the geometry.

#### Scenario: The pill row gives the selected and needs-you pill indexes

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" idle; D "Designer" idle needing the user; I "Implementer" running; H1 "Check links" idle; H2 "Spell check" idle needing the user), D, I, H1 and H2 with `task_lead` L, and a thread P without task fields
- **AND** the user opens L, then opens H2, then a change makes D and H2 no longer need the user, then the user opens P
- **THEN** with L open, `selected_pill` is 0, `first_waiting_pill` is 1 and `last_waiting_pill` is 4
- **AND** with H2 open, `selected_pill` is 4 and the waiting indexes are still 1 and 4
- **AND** after the change, `selected_pill` is 4 and both waiting indexes are empty
- **AND** with P open, all three are empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads pill_row_gives_the_selected_and_needs_you_pill_indexes`

### Requirement: The user starts a new thread from the phone

The view model SHALL have a New thread part: each project with its offers and icon key, whether a start is possible (online and fresh on version 4 or higher), pending and the error. A start SHALL send one `start_thread` with the offered choices, and the id `s-` plus 16 shell random bytes in base64url. One start SHALL be pending at a time. A thread answer SHALL open it; a refusal SHALL show the error. The thread list SHALL list only projects with a thread.

#### Scenario: A start sends the choices and opens the new thread

- **WHEN** the core is paired on a session of version 8 and the desktop sends a snapshot with projects P1 (offers worktree and Lifecycle / Freeform, icon "aaa"), P2 (offers worktree only) and P3 (no offers), and threads only in P1
- **THEN** the New thread part is possible, not pending and has no error, and lists P1, P2 and P3 with their offers, P1 with the icon key "icon:P1:aaa" and the others with none
- **AND** the thread list lists only P1
- **WHEN** the user starts a thread in P1 with worktree, Freeform and the text "Build it", and starts another one before the answer
- **THEN** the core asks the shell for 16 random bytes once, and sends exactly one `start_thread` with project "P1", environment `worktree`, kind `freeform`, text "Build it" and the id `s-` followed by those bytes in unpadded base64url, and the New thread part is pending
- **WHEN** the desktop answers `command_result` with that id, `ok` true and thread "P1:s9", and then a change lists the thread "P1:s9"
- **THEN** the core sends `subscribe` with thread "P1:s9", the New thread part is not pending, and the open thread view is "P1:s9"
- **WHEN** the user starts a thread in P2 with worktree and Freeform, and one in P3 with worktree and Lifecycle, each answered `ok`
- **THEN** the core sends `start_thread` for P2 with environment `worktree` and kind `spec`, and for P3 with environment `local` and kind `spec`
- **AND** the three ids differ from each other, and each is `s-` and the bytes of its own random request
- **WHEN** the user starts a thread with the text `"  "`, or for the unknown project "nope"
- **THEN** the core sends nothing
- **WHEN** the desktop goes offline, and separately a core is paired on a session of version 3
- **THEN** in each the New thread part is not possible and a start sends nothing
- **AND** while offline P1 keeps its icon key, and on version 3 no project has an icon key
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_sends_the_choices_and_opens_the_new_thread`

#### Scenario: A refused start shows the desktop's error and opens nothing

- **WHEN** the core is paired on a session of version 8, the user starts a thread in P1 with the text "Hi", and the desktop answers `ok` false with the error "Unknown project"
- **THEN** the New thread part shows the error "Unknown project", is not pending, the core sends no `subscribe`, and no thread is open
- **WHEN** the user starts again
- **THEN** the error is cleared while the new start is pending
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_refused_start_shows_the_error_and_opens_nothing`

### Requirement: The core loads project icons page by page and keeps them across threads

The thread list's projects and the New thread part SHALL carry the same icon key. The core SHALL fetch a project icon the shell asks for with `image_request` for thread "" and a `project_icon` source, page by page like other images, and hand its pieces to the shell under its key. The view model SHALL hold each icon key's state. Opening or leaving a thread SHALL keep icon states and an icon in flight. A key that is not the project's current icon, and a missing icon, SHALL be failed.

#### Scenario: Project icons load in pages and survive thread switches

- **WHEN** the core is paired on a session of version 4, the snapshot lists P1 with icon "aaa" and one thread and P2 with icon "bbb", no thread is open, and the shell asks for "icon:P1:aaa"
- **THEN** the thread list's project P1 and the New thread part's P1 both have the icon key "icon:P1:aaa"
- **AND** the core sends `image_request` with thread "", source `project_icon` for project "P1" and icon "aaa", and offset 0
- **WHEN** the user opens a thread and leaves it while the desktop answers with two pages of a PNG
- **THEN** the core asks for the second page at the offset after the first, hands pieces to the shell under "icon:P1:aaa" that join to the PNG, and the icon state of "icon:P1:aaa" is ready after the thread was left
- **WHEN** the shell asks for "icon:P2:bbb" and the desktop answers `image_missing`, and the shell asks for "icon:P1:old"
- **THEN** both icon states are failed, and the core sends no request for "icon:P1:old"
- **WHEN** the shell asks for "icon:P1:aaa" again after the shell's copy was dropped, the first page is not yet answered, the connection is lost, and the core reconnects to a desktop that supports versions 1 to 3 and sends a snapshot
- **THEN** the core sends no `image_request` with a `project_icon` source on the new session, and the icon state of "icon:P1:aaa" is failed
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread project_icons_load_in_pages_and_survive_thread_switches`

### Requirement: A tapped notification opens its thread

The shell SHALL pass a tapped notification's `thread` value to the core with the event `NotificationOpened { thread }`. When the core has credentials, it SHALL open that thread as `OpenThread` does. While the core is still starting, it SHALL keep the thread and open it once the stored credentials load, before the first `subscribe`. Without credentials, the core SHALL ignore the event.

#### Scenario: A tap opens its thread on a cold launch and while another thread is open

- **WHEN** a core with stored credentials gets `NotificationOpened` for thread `w1:s1` before `Start`, then starts, loads its credentials and opens a session with a desktop whose snapshot lists threads `w1:s1` and `w2:s2`
- **THEN** the first `subscribe` the desktop reads names thread `w1:s1`, and the view's open thread is `w1:s1`
- **WHEN** the core then gets `NotificationOpened` for thread `w2:s2`
- **THEN** the desktop reads `subscribe` for thread `w2:s2`, and the view's open thread is `w2:s2`
- **WHEN** a core with no stored credentials gets `NotificationOpened` for thread `w1:s1`, starts and loads nothing
- **THEN** the view shows the pairing screen and has no open thread
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push a_tap_opens_its_thread_on_a_cold_launch_and_while_another_thread_is_open`

### Requirement: The core lists every row of a snapshot continued by changes on the same sequence

A change whose `base` and `seq` both equal the sequence number of the last applied snapshot SHALL apply to it. So the core SHALL list the rows of a snapshot together with the rows, projects and order of the changes that continue it, and SHALL then apply the next change on that sequence number.

#### Scenario: A snapshot and its same-sequence changes give the whole list

- **WHEN** the desktop sends a snapshot with sequence 4, project P1 and thread A; then a change 4 on 4 that adds threads B and C, replaces the projects with P1 and P2, and gives the order C, A, B; then a change 5 on 4 that adds thread D in P2
- **THEN** the thread list shows P1 with C, A and B in that order, and P2 with D
- **AND** the core sends no `subscribe`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror a_snapshot_and_its_same_sequence_changes_give_the_whole_list`

### Requirement: A workflow subtask shows a Workflow pill first and is read-only

When the open summary has `workflow_thread`, `pills` SHALL start with an unselected "Workflow" pill for that thread, with the mark of its own pill, or none. `read_only` SHALL have the workflow notice, the button "Chat with Workflow" and that thread as `target`, winning over `task_lead`. The composer SHALL allow nothing and the core SHALL send no command. Opening `target` SHALL show the workflow thread with its composer.

#### Scenario: A subtask lead and its worker lead back to the workflow thread and cannot send

- **WHEN** the desktop sends a snapshot with a workflow thread F (idle, `workflow_threads`: F "Workflow" idle needing the user; S1 "TASK-9.1" idle), a subtask lead S1 (idle, `workflow_thread` F, `task_threads`: S1 "Lead" idle; I1 "Implementer" idle) and its implementer I1 (idle, `task_lead` S1, `workflow_thread` F), and a subtask lead S9 (idle, `workflow_thread` X, `task_threads`: S9 "Lead" idle) where the snapshot has no thread X
- **AND** the user opens S1 and sends "Hi"; then opens I1 and sends "Hi"; then a change makes I1 running and the user steers "Use X", queues "Then Y" and stops; then a change makes S1 running, the user opens S1 and steers "Use X", queues "Then Y" and stops
- **AND** the user then opens `read_only.target` with `OpenThread`
- **THEN** with S1 open, the pill ids are F, S1, I1 with the labels "Workflow", "Lead", "Implementer", only "Lead" is selected, the "Workflow" pill has the mark `Waiting`, `selected_pill` is 1 and `first_waiting_pill` is 0
- **AND** with I1 open, the pills are the same, only "Implementer" is selected and `selected_pill` is 2
- **AND** with S1 open and with I1 open, idle and running, `read_only` has the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.", the button "Chat with Workflow" and the target F, and the composer allows neither send, steer, queue nor stop
- **AND** no `command` frame is sent for any of these actions
- **AND** opening the target sends `subscribe` for F, the view shows F with no `read_only`, and its composer allows send
- **AND** when the user then opens S9, the pill ids are X, S9 with the labels "Workflow", "Lead", the "Workflow" pill has no mark, and `read_only` has the target X
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_subtask_shows_a_workflow_pill_and_is_read_only`

### Requirement: Projects fold on the phone only, and the phone remembers them

`ToggleProject` SHALL fold or unfold a listed project in every state and send nothing to the desktop. A folded project SHALL list no threads and count its waiting, running and rolled-up running rows; an unfolded one SHALL count 0. The core SHALL save the folded ids through the `Prefs` effect as `{"folded":[...]}`, sorted, after each toggle, and load them at start. Preferences that do not decode SHALL fold nothing.

#### Scenario: Folding stays on the phone and survives a restart

- **WHEN** a core with stored credentials and no saved preferences starts, is paired on a session of version 5, and the desktop sends a snapshot where P1 has the threads A (idle, needs you), B (running), C (idle, rolled-up running), D (failed) and E (idle), and P2 has the idle thread F
- **AND** the user toggles P1
- **THEN** P1 is folded, lists no threads and has the active count 3, and P2 is not folded, lists F and has the active count 0
- **AND** the desktop reads no message from the core after the snapshot, and the core's last preference save is `{"folded":["P1"]}`
- **WHEN** the desktop goes offline and the user toggles P2 twice
- **THEN** P2 is folded after the first toggle and not folded after the second, and the last preference save is `{"folded":["P1"]}`
- **WHEN** a new core starts with the same credentials and the saved preferences, and the desktop sends the same snapshot
- **THEN** P1 is folded with the active count 3, and P2 is not folded
- **WHEN** a new core starts with the saved preferences "not json" and gets the same snapshot
- **THEN** no project is folded
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header folding_stays_on_the_phone_and_survives_a_restart`

### Requirement: "+" opens the New thread sheet with its project chosen

The New thread part SHALL have the project the sheet opens with. `OpenNewThread` with a project the New thread part lists SHALL choose that project. `OpenNewThread` with no project or with a project it does not list, and no `OpenNewThread` yet, SHALL choose the first listed project.

#### Scenario: "+" chooses its project for the New thread sheet

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with the projects P1, P2 and P3
- **THEN** the New thread part's project is P1
- **WHEN** the user sends `OpenNewThread` with P2
- **THEN** the New thread part's project is P2
- **WHEN** the user sends `OpenNewThread` with no project, and then with the project "nope"
- **THEN** the New thread part's project is P1 after each
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header plus_chooses_its_project_for_the_new_thread_sheet`

### Requirement: The header menu sends one project command at a time and shows the desktop's answer

While header actions are possible (online and fresh on version 5 or higher), each project SHALL have a menu with only its actions. Each action SHALL send one `project_command`; removes only once confirmed. A project SHALL have at most one pending command. A refusal SHALL show where the action was taken, or on the project's header once that Run menu or run view is gone. A lost session SHALL show no error on a header. Otherwise header actions SHALL send nothing.

#### Scenario: Header actions send one command per project and show the desktop's answer

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with P1 (icon "aaa", offers Run) and P2 (offers Remove worktree), each with one thread
- **THEN** P1's menu offers Hide icon and Run and not Remove worktree, and P2's menu offers Remove worktree and neither Hide icon nor Run
- **WHEN** the user renames P1 to `"  "` and to "P1", its current name
- **THEN** the core sends nothing
- **WHEN** the user renames P1 to `"  New  "`, then asks to detect P1's icon, then asks to detect P2's icon
- **THEN** the core sends exactly two `project_command` messages: "c1" for P1 with `rename` "New", and "c2" for P2 with `detect_icon`
- **AND** P1 and P2 are pending
- **WHEN** the desktop answers "c1" with `ok` false and the error "Workspace name cannot be empty."
- **THEN** P1 is not pending and shows that error, and P2 is still pending
- **WHEN** the user asks to hide P1's icon
- **THEN** P1 shows no error, and the core sends "c3" for P1 with `hide_icon`
- **WHEN** the connection is lost before "c2" and "c3" are answered
- **THEN** P1 and P2 are not pending and neither shows an error
- **WHEN** the core reconnects and the desktop sends the same snapshot again
- **THEN** P1 and P2 still show no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header header_actions_send_one_command_per_project_and_show_the_answer`

#### Scenario: Removes ask first, and header actions need an online version 5 desktop

- **WHEN** the core is paired on a session of version 5 with the snapshot of the previous scenario, and the user asks to remove P1
- **THEN** the confirmation has the title "Remove P1 from the desktop app? This will not delete any files." and the button "Remove", and the core sends nothing
- **WHEN** the user cancels
- **THEN** there is no confirmation and the core has sent nothing
- **WHEN** the user asks to remove P1's worktree, which P1 does not offer
- **THEN** there is no confirmation and the core sends nothing
- **WHEN** the user asks to remove P2's worktree
- **THEN** the confirmation has the title "Remove worktree P2? This removes the git worktree from disk." and the button "Remove worktree"
- **WHEN** the user confirms
- **THEN** the core sends one `project_command` for P2 with `remove_worktree`, and there is no confirmation
- **WHEN** the user asks to remove P1, the desktop goes offline, and the user confirms
- **THEN** the core sends nothing and there is no confirmation
- **WHEN** the core is offline; a second core on a session of version 5 had the same snapshot, lost its connection and reconnected, and has had its new handshake but no snapshot on the new session, so its view is stale; and a core is paired on a session of version 4 with the same snapshot
- **THEN** in each no project has a menu
- **AND** in the offline core, the stale core and the version 4 core, a rename, hide icon, detect icon, remove, remove worktree, confirm and opening the Run menu send nothing
- **AND** in each, asking to remove shows no confirmation and opening the Run menu shows no Run menu
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header removes_ask_first_and_header_actions_need_an_online_version_5_desktop`

### Requirement: The Run menu lists a project's scripts and starts a run that the phone opens

Opening the Run menu of a project that offers Run SHALL send `scripts_request` and show the answer for that project: the folder and branch line, the groups and each script's running run, or a message when there are no scripts or there is an error. Run SHALL send `run_script` and open the started run. Show SHALL open a running run. Stop SHALL send `stop_run`.

#### Scenario: The Run menu lists scripts, starts one and opens its run

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with P1 (offers Run), P2 (no Run) and P3 (offers Run), each with one thread
- **AND** the user opens P2's Run menu
- **THEN** the core sends nothing and no Run menu shows
- **WHEN** the user opens P1's Run menu
- **THEN** the core sends `scripts_request` for P1, and P1's Run menu is loading
- **WHEN** the desktop answers `scripts` for P2, and then `scripts` for P1 with the folder "pi-gui", the branch "main" and the group "package.json" holding "root:dev" ("dev", "vite", run "run-a") and "root:build" ("build", "tsc -b")
- **THEN** the menu is still loading after the first answer
- **AND** after the second it is not loading, its subtitle is "Runs in pi-gui on main", and it lists "package.json" with "dev" (run "run-a") and "build" (no run)
- **WHEN** the user stops "run-a" from the menu and the desktop answers `ok` true
- **THEN** the core sent one `project_command` for P1 with `stop_run` "run-a"
- **WHEN** the user runs "root:build" twice before an answer
- **THEN** the core sends exactly one `project_command` for P1 with `run_script` "root:build", and the menu is pending
- **WHEN** the desktop answers `ok` false with the error "build is already running in pi-gui"
- **THEN** the menu shows that error, is not pending, and no run view is open
- **WHEN** the user runs "root:build" again and the desktop answers `ok` true with run "run-b"
- **THEN** no Run menu shows, the run view of "run-b" for P1 is open and loading, and the core sends `watch_run` "run-b"
- **WHEN** the user closes the run view, opens P1's Run menu, and the desktop answers `scripts` for P1 with the folder "pi-gui", no branch and no groups
- **THEN** the subtitle is "Runs in pi-gui" and the message is "No scripts found in package.json or Makefile"
- **WHEN** the user closes and opens P1's Run menu again and the desktop answers with the error "Scripts can only run in a project folder"
- **THEN** the message is "Scripts can only run in a project folder"
- **WHEN** the user taps Show on "run-a" of P1
- **THEN** no Run menu shows, the run view of "run-a" is open, and the core sends `watch_run` "run-a"
- **WHEN** the user closes the run view, opens P1's Run menu, runs "root:build", closes the menu and opens P3's Run menu, and the desktop then answers the run with `ok` false and the error "build is already running in pi-gui"
- **THEN** P3's Run menu shows no error, and P1's header shows "build is already running in pi-gui"
- **WHEN** the user closes P3's Run menu, opens P1's Run menu, runs "root:build", closes the menu and opens P3's Run menu, and the connection is lost before the answer
- **THEN** P3's Run menu shows no error, and P1's header still shows "build is already running in pi-gui" and not "Not confirmed: the connection was lost."
- **WHEN** the core reconnects and the desktop sends the same snapshot again
- **THEN** the view is not stale, and P1's header still shows "build is already running in pi-gui" and not "Not confirmed: the connection was lost."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core runs the_run_menu_lists_scripts_starts_one_and_opens_its_run`

### Requirement: The run view shows the run's live output as plain text and stops the run

The run view SHALL show the run's header and its output as plain text: ANSI escapes removed, also when split over two messages, and carriage returns applied. It SHALL hold at most 65536 bytes, dropping the oldest whole lines first. Stop SHALL send `stop_run` only while the run runs. `run_missing` SHALL show that the run is gone. Closing SHALL end the watch, and a reconnect on version 5 or higher SHALL watch the open run again.

#### Scenario: The run view shows clean live output, stops the run and follows it after a reconnect

- **WHEN** the core is paired on a session of version 5, the snapshot of the previous scenario is applied, the user taps Show on "run-a" of P1, and the desktop sends `run_output` for "run-a" named "dev" with command "pnpm run dev", state `running`, `replace` true and the text "\u{1b}[31mRED\u{1b}[0m\r\n50%\r100%\n\u{1b}]0;title\u{7}x\u{1b}[3"
- **THEN** the run view is not loading, shows "dev", "pnpm run dev" and the state running, can stop, and its text is "RED\n100%\nx"
- **WHEN** the desktop sends `run_output` for "run-a" with `replace` false and the text "1mY\n", and one for "run-b" with the text "other"
- **THEN** the text is "RED\n100%\nxY\n"
- **WHEN** the desktop sends `run_output` for "run-a" with `replace` false and 700 lines of 99 "a" characters, each ending with "\n"
- **THEN** the text is at most 65536 bytes, does not contain "RED", starts with a whole line of 99 "a" characters, and ends with "\n"
- **WHEN** the user stops the run twice before an answer
- **THEN** the core sends exactly one `project_command` for P1 with `stop_run` "run-a", and the run view is pending and cannot stop
- **WHEN** the desktop answers `ok` false with the error "Unknown run"
- **THEN** the run view shows "Unknown run" and is not pending
- **WHEN** the user stops the run again, taps Show on the run "run-c" of P1 before the answer, and the desktop answers `ok` false with the error "Unknown run"
- **THEN** the run view of "run-c" is open and shows no error, P1's header shows "Unknown run", and the core sent `watch_run` "run-c"
- **WHEN** the user taps Show on "run-a" of P1 again
- **THEN** the run view of "run-a" is open and the core sends `watch_run` "run-a"
- **WHEN** the desktop sends `run_output` for "run-a" with state `failed`, the end label "Exit code 3", `replace` false and the text ""
- **THEN** the run view shows the state failed and "Exit code 3", cannot stop, and a stop sends nothing
- **WHEN** the connection is lost and the core reconnects to a desktop of version 5
- **THEN** on the new session the core sends `subscribe` and then `watch_run` "run-a"
- **WHEN** the desktop sends `run_missing` for "run-a"
- **THEN** the run view shows "This run is no longer available."
- **WHEN** the user closes the run view
- **THEN** the core sends `watch_run` with no run, and no run view is open
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core runs the_run_view_shows_clean_live_output_stops_the_run_and_follows_it_after_a_reconnect`

### Requirement: Threads of an archived workflow are listed by their lead and read-only without a button

A summary with `workflow_archived` and no `task_lead` SHALL be listed as a row. A summary with `workflow_archived` SHALL be read-only: the composer SHALL allow nothing, and `read_only` SHALL have the workflow notice and no button. `pills` SHALL have no "Workflow" pill for it. A summary with `workflow_thread` SHALL keep its existing behaviour: hidden from the list, a "Workflow" pill first, and the button "Chat with Workflow".

#### Scenario: A lead of an archived workflow is listed, read-only and has no Workflow pill or button

- **WHEN** the desktop sends a snapshot with a subtask lead L1 (`workflow_archived`, `task_threads`: L1 "Lead" idle; D1 "Designer" idle), its designer D1 (`task_lead` L1, `workflow_archived`), a workflow thread G (`workflow_threads`: G "Workflow"; L2 "TASK-9.1") and its subtask lead L2 (`workflow_thread` G, `task_threads`: L2 "Lead")
- **AND** the user opens L1 and sends "Hi", then opens D1 and sends "Hi"
- **THEN** the list rows are L1 and G, and not D1 or L2
- **AND** with L1 open, the pill labels are "Lead", "Designer", and with D1 open they are the same
- **AND** with L1 open and with D1 open, `read_only` has the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." and no button, and the composer allows neither send, steer, queue nor stop
- **AND** no `command` frame is sent
- **AND** with L2 open, the pill labels start with "Workflow" and `read_only` has the button "Chat with Workflow" with the target G
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_of_an_archived_workflow_is_listed_and_read_only_without_a_button`

### Requirement: The New thread part holds the chosen project's models and thinking levels

When the shell chooses a project, the core SHALL ask for its New thread options on version 6 or higher. The New thread part SHALL list the chosen project's models with the default marked, its thinking levels, its default level, and whether attaching is possible. An answer for another project SHALL be ignored. Below version 6 the core SHALL ask nothing and offer none of these. Details are in design.md, decision 4.

#### Scenario: New thread options follow the chosen project

- **WHEN** the core is paired on a session of version 6, the desktop sends a snapshot with the projects P1 and P2, and the shell chooses P1
- **THEN** the core sends `new_thread_options_request` for P1
- **WHEN** the desktop answers `new_thread_options` for P1 with the models "anthropic" / "claude-x" "Claude X" and "anthropic" / "claude-b" "Claude B", the default model "anthropic" / "claude-x", the thinking levels "low" and "high" and the default thinking level "high"
- **THEN** the New thread part lists those two models in that order, only "claude-x" marked as the default, the thinking levels "low" and "high", the default thinking level "high", and attaching is possible
- **WHEN** the shell chooses P2, and the desktop then answers a second `new_thread_options` for P1
- **THEN** the core sends `new_thread_options_request` for P2, and the New thread part lists no models and no thinking levels
- **WHEN** a core is paired on a session of version 5 and the shell chooses P1
- **THEN** it sends no `new_thread_options_request`, and its New thread part lists no models and no thinking levels and attaching is not possible
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread new_thread_options_follow_the_chosen_project`

### Requirement: A start uploads its attachments and then sends its picks

The New thread part SHALL hold its own attachments. A start SHALL upload them like a composer send, with its id as the command and no thread, then send `start_thread` with the upload ids and, on version 6 or higher, the picks. It SHALL be pending with the upload progress meanwhile. A refused upload or a lost connection SHALL send no `start_thread`, show the error and give the attachments back.

#### Scenario: A start with attachments uploads them and then starts with the picks

- **WHEN** the core is paired on a session of version 8 with the projects P1, the shell chooses P1, adds the image "a.png" (3 bytes) and the file "n.txt" (60000 bytes) to the New thread part, adds the file "x.txt" and removes it again
- **THEN** the New thread part lists "a.png" and "n.txt" and nothing else, and the open thread's composer has no attachment
- **WHEN** the shell starts a thread in P1 with environment local, the text "", the model "anthropic" / "claude-b" and the thinking level "low"
- **THEN** the core asks the shell for 16 random bytes, and with X as `s-` and those bytes in unpadded base64url, it sends `upload_start` "X-0" with command X, no thread, kind image, name "a.png" and size 3, and its chunk, and the New thread part is pending with the upload "1 of 2"
- **WHEN** the desktop answers `upload_result` "X-0" `ok` true, the core sends "X-1" in two chunks, and the desktop answers `upload_result` "X-1" `ok` true
- **THEN** the core sends one `start_thread` with id X, project "P1", environment `local`, kind `spec`, text "", model "anthropic" / "claude-b", thinking level "low" and the attachments "X-0" and "X-1"
- **WHEN** the desktop answers `command_result` X `ok` true with thread "P1:s9"
- **THEN** the core opens "P1:s9", and the New thread part has no attachment and no upload
- **WHEN** the shell adds the file "big.txt", starts a thread, and the desktop answers its `upload_result` `ok` false with "big.txt: File is larger than 25 MB."
- **THEN** the core sends no `start_thread`, and the New thread part is not pending, shows that error and lists "big.txt"
- **WHEN** the shell starts again and the connection is lost before the upload ends
- **THEN** the core sends no `start_thread`, and the New thread part is not pending, shows "Not sent: the connection was lost." and lists "big.txt"
- **WHEN** a core paired on a session of version 5 starts a thread in P1 with the text "Hi", the model "anthropic" / "claude-b" and the thinking level "low"
- **THEN** it sends `start_thread` with no model, no thinking level and no attachments
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_with_attachments_uploads_them_and_then_starts_with_the_picks`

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

### Requirement: A large thread loads older entries page by page

The core SHALL hold only the transcript pages the desktop sent and the pages it asked for. It SHALL ask for older entries only when the shell asks, with one `page_request` at a time, for the entries just before the lowest index it holds.

#### Scenario: A thread of 5000 entries pages older entries and never loads them all at once

- **WHEN** a paired core opens thread T, whose transcript has 5000 entries; the fake desktop's snapshot carries T's latest page, entries 4950 to 4999; and then, in each round, the shell sends the load-older event twice and the fake desktop answers the `page_request { thread, before }` it got with a `transcript_page` of the 50 entries `before - 50` to `before - 1`
- **THEN** before the first round the core has sent nothing after its `subscribe` for T, and the view holds 50 entries and has older entries
- **AND** in each round the core sends exactly one `page_request`, for T with `before` equal to the lowest index it holds; the view shows loading older until the page arrives; after it the view holds 50 more entries, in index order with no gap
- **AND** after 99 rounds the view holds entries 0 to 4999 in order, has no older entries and does not show loading older, and a further load-older event sends nothing
- **AND** every frame the core sent in the run is its one `subscribe` for T or one of the 99 `page_request` messages
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror a_thread_of_5000_entries_loads_older_entries_page_by_page`

### Requirement: The open thread's view carries its intent

The open thread's view SHALL always carry an intent: the open thread's intent as rendered markdown, with the note "Not confirmed yet." for an unconfirmed task. With no message, or with no intent from the desktop, it SHALL be the empty intent: the note "No intent yet. It shows the first message once there is one." and no blocks. It SHALL follow every change, show only the open thread's intent, and draw its diagrams like transcript diagrams.

#### Scenario: The open thread shows its intent and follows changes

- **WHEN** the online core with thread T open gets a snapshot for T whose `intent` is `{ kind: unconfirmed, text: "Show the **goal**." }`; then a change whose `intent` is `{ kind: understanding, text: "## Goal\n\nShow it.\n\n```mermaid\nflowchart TD\n  A-->B\n```" }`; then a change without `intent`; then a change whose `intent` is `{ kind: empty }`; then the user opens thread U; then a snapshot for U without `intent` arrives
- **THEN** after the snapshot, the view's `intent` has kind unconfirmed, the note "Not confirmed yet." and one paragraph block whose text is "Show the goal." with "goal" bold
- **AND** after the first change it has kind understanding, no note, a heading block "Goal", a paragraph "Show it." and a diagram block whose key is `diagram::key("flowchart TD\n  A-->B")`
- **AND** after the change without `intent` it is unchanged
- **AND** after the `empty` change it has kind empty, the note "No intent yet. It shows the first message once there is one." and no blocks
- **AND** with U open, before and after U's snapshot, the view's `intent` is the empty intent
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent the_open_thread_shows_its_intent_and_follows_changes`

#### Scenario: An intent change for the old thread does not reach a newly opened one

- **WHEN** the online core with thread A open applies A's snapshot with `intent` `{ kind: message, text: "A goal" }`; then the user opens thread B; then, before B's snapshot, a change arrives on the current `base` whose `intent` is `{ kind: understanding, text: "A confirmed" }`; then B's snapshot arrives with `intent` `{ kind: message, text: "B goal" }`
- **THEN** after the change, with B open, the view's `intent` is the empty intent
- **AND** after B's snapshot, the view's `intent` has kind message and one paragraph block "B goal"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent an_intent_change_for_the_old_thread_does_not_reach_a_new_one`

#### Scenario: A diagram in the intent draws like a transcript diagram

- **WHEN** thread T is open with no reply that holds a diagram, and a snapshot gives T the `intent` `{ kind: understanding, text: "```mermaid\nflowchart TD\n  A-->B\n```" }`; the shell sends `Appearance` light and `LoadImage` for the diagram's key
- **THEN** that key's image state is ready and the shell gets one image effect for it whose bytes start with the PNG signature
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent a_diagram_in_the_intent_draws_like_a_transcript_diagram`

### Requirement: The composer holds the open thread's model options

When a thread opens on version 7 or higher, the core SHALL ask for its model options, and ask again after a resync when it holds none. The composer SHALL list the open thread's models and thinking levels. An answer for another thread SHALL be ignored. Below version 7 the core SHALL ask nothing and list none. Details are in design.md, decision 4.

#### Scenario: Thread model options follow the open thread

- **WHEN** the core is paired on a session of version 7, the desktop sends a snapshot with the idle threads T1 and T2, and the shell opens T1
- **THEN** the core sends `thread_model_options_request` for T1
- **WHEN** the desktop answers `thread_model_options` for T1 with the models "anthropic" / "claude-x" "Claude X" and "anthropic" / "claude-b" "Claude B" and the thinking levels "low" and "high"
- **THEN** the composer lists those two models in that order and the thinking levels "low" and "high", and the user can pick
- **WHEN** the shell opens T2, and the desktop then answers a second `thread_model_options` for T1
- **THEN** the core sends `thread_model_options_request` for T2, and the composer lists no models and no thinking levels
- **WHEN** the core reconnects to a desktop of version 6 with T2 open
- **THEN** it sends no `thread_model_options_request`, and the composer lists no models and no thinking levels and the user cannot pick
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model thread_model_options_follow_the_open_thread`

### Requirement: An answer chosen on a notification goes to the desktop over a fresh session

On `NotificationAnswer { id, thread, card, option }`, the core SHALL send a `command` for `thread` with the action `answer`, the card and the option, and no text. It SHALL send it only on a session whose socket it connected after the answer arrived, so it SHALL reconnect when an older socket is open; a socket from before may have died while the app was suspended. On the desktop's `command_result`, the core SHALL ask the shell for `NotificationOutcome { id, error }`.

#### Scenario: A notification answer goes over a fresh session on a cold launch and while online

- **WHEN** a core with stored credentials gets `NotificationAnswer` with id `n1`, thread `w1:l`, card `r1` and option 1 before `Start`, then starts, loads its credentials, connects and opens a session with the fake desktop
- **THEN** the desktop reads exactly one `command` on that session, for thread `w1:l`, whose action is `answer` with card `r1`, option 1 and no text
- **WHEN** the desktop sends `command_result` with that command's id and `ok` true
- **THEN** the shell gets exactly one `NotificationOutcome`, with id `n1` and no error
- **WHEN** another core that is paired and online with an open session gets `NotificationAnswer` with id `n2`, thread `w1:a`, card `r2` and option 0
- **THEN** the shell gets `Close` for the open connection and `Connect` for a new one, and the desktop reads no `command` on the old session
- **AND** after the new session opens, the desktop reads one `command` for thread `w1:a` whose action is `answer` with card `r2`, option 0 and no text
- **WHEN** the core then gets `NotificationAnswer` with id `n3`, thread `w1:a`, card `r3` and option 2, and the desktop sends `command_result` with `ok` true for both commands
- **THEN** the desktop reads the `n3` answer on the same session, the shell gets no further `Connect`, and the shell gets `NotificationOutcome` for `n2` and for `n3`, each with no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core notification_answers a_notification_answer_goes_over_a_fresh_session_on_a_cold_launch_and_while_online`

### Requirement: A notification answer that does not land reports why

When an answer does not land, the core SHALL ask the shell for `NotificationOutcome` with an error, once per answer: the desktop's refusal; "The desktop is offline."; "The connection closed before the desktop confirmed the answer." when the session ends before the result; "The desktop did not answer in time." 20 seconds after the event; or "This phone is not paired.".

#### Scenario: A notification answer that does not land reports why

- **WHEN** a core gets `NotificationAnswer` with id `n1`, the answer reaches the desktop over a fresh session, and the desktop sends `command_result` with `ok` false and the error "Answered on the desktop: Not yet"
- **THEN** the shell gets exactly one `NotificationOutcome` for `n1`, with the error "Answered on the desktop: Not yet"
- **WHEN** a paired online core gets `NotificationAnswer` with id `n2`, connects again, and the relay sends that the desktop is offline
- **THEN** the shell gets exactly one `NotificationOutcome` for `n2`, with the error "The desktop is offline.", and the desktop reads no `command`
- **WHEN** a paired online core gets `NotificationAnswer` with id `n3`, connects again, and the new socket opens but the relay sends nothing more
- **THEN** after 19999 ms the shell has no `NotificationOutcome`, and after 20000 ms it has exactly one, for `n3`, with the error "The desktop did not answer in time."
- **WHEN** a core sends the answer of `NotificationAnswer` with id `n4` over a fresh session, and the socket then closes with code 1006 before any `command_result`
- **THEN** the shell gets exactly one `NotificationOutcome` for `n4`, with the error "The connection closed before the desktop confirmed the answer."
- **WHEN** a core with no stored credentials gets `NotificationAnswer` with id `n5` before `Start`, then starts and loads nothing
- **THEN** the shell gets exactly one `NotificationOutcome` for `n5`, with the error "This phone is not paired.", and asks for no socket operation
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core notification_answers a_notification_answer_that_does_not_land_reports_why`

### Requirement: A pending phone start survives a connection loss

On version 8 or higher, a session end after the `start_thread` went out SHALL keep the start pending with no error, and the next session of version 8 or higher SHALL send the same `start_thread` again, with the same id and attachments. The core SHALL stop pending and show "Not confirmed: the connection was lost." when it is replaced, refused or revoked, when the next handshake is incompatible, or when the ended or the next session is older than version 8.

#### Scenario: A start pending at a connection loss is sent again with the same id

- **WHEN** the core is paired on a session of version 8, the shell adds the image "a.png" (3 bytes) to the New thread part and starts a thread in P1 with the text "Hi", the upload "X-0" is answered `ok`, and the desktop reads one `start_thread` with id X and the attachments "X-0"
- **AND** the desktop goes offline
- **THEN** the New thread part is pending and has no error
- **WHEN** the desktop comes online and the handshake gives a new session of version 8
- **THEN** the desktop reads exactly one `start_thread` on the new session, equal to the first: id X, project "P1", text "Hi" and the attachments "X-0", and no `upload_start`
- **WHEN** the socket closes with code 1006, the retry timer fires and a new session of version 8 is up
- **THEN** the New thread part is still pending with no error, and the desktop reads exactly one `start_thread` with id X on that session
- **WHEN** the desktop answers `command_result` X with `ok` true and thread "P1:s9"
- **THEN** the core sends `subscribe` with thread "P1:s9", the New thread part is not pending and has no error, and the open thread view is "P1:s9"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_pending_at_a_connection_loss_is_sent_again_with_the_same_id`

#### Scenario: A pending start is given up when the core stops reconnecting or the desktop is too old

- **WHEN** the core is paired on a session of version 8, the user starts a thread in P1, and the socket closes with code 4409 (replaced)
- **THEN** the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **WHEN** separately a core is paired on a session of version 8, the user starts a thread, and the desktop refuses the next handshake because it revoked the phone
- **THEN** the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **WHEN** separately a core is paired on a session of version 8, the user starts a thread, the desktop goes offline, and the next handshake finds a desktop that supports only version 9
- **THEN** the state is incompatible, and the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **WHEN** separately a core is paired with a desktop that supports versions 1 to 7, the user starts a thread, and the desktop goes offline
- **THEN** the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **AND** when the desktop comes online and the handshake gives a new session, the desktop reads no `start_thread`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_pending_start_is_given_up_when_the_core_stops_reconnecting_or_the_desktop_is_too_old`

### Requirement: The view lists the threads that do not wait, only while the data is current

`ViewModel.settled_threads` SHALL be the sorted ids of every mirrored thread without `needs_you`, workers and subtask leads included, while the connection is `Online` and the mirror is current. In every other state it SHALL be `None`. A thread the mirror has not received yet SHALL not be in it.

#### Scenario: Settled threads follow the snapshot and later pages, and vanish when the data goes stale

- **WHEN** the core is online and gets a snapshot with threads `w:a` (needs you) and `w:b` (not), and then a change on the same sequence that adds a worker `w:k` of `w:b` (needs you) and a thread `w:c` (not)
- **THEN** `settled_threads` is `Some(["w:b"])` after the snapshot and `Some(["w:b","w:c"])` after the change
- **WHEN** a change clears `needs_you` of `w:a`
- **THEN** `settled_threads` is `Some(["w:a","w:b","w:c"])`
- **WHEN** the desktop goes offline, and then the socket reconnects before a new snapshot arrives
- **THEN** `settled_threads` is `None` in both states, and `Some` again after the new snapshot
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror settled_threads_follow_the_mirror_only_while_it_is_current`

### Requirement: The FFI object frees the socket stream of a closed connection

The FFI object SHALL hold the stream of socket events of a connection only while the connection is open. It SHALL drop the stream when the shell resolves it with `Closed`, and when the core asks the shell to close that connection. A later output for a dropped stream SHALL return an empty list and SHALL NOT change the core. The core's connect command SHALL end once its stream is dropped.

#### Scenario: Many reconnects leave only the live connection's stream

- **WHEN** a test loads stored credentials through the FFI object and then, 100 times, resolves the current connect request with `Closed { code: 1006 }` and sends the network-changed event
- **THEN** right after each `Closed` the FFI object holds no socket stream
- **AND** each network-changed event returns a new connect request
- **AND** after the last one the FFI object holds exactly one socket stream, the one of the newest connection
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi reconnects_hold_only_the_live_socket_stream`

#### Scenario: A connection the core closes itself frees its stream

- **WHEN** a test loads stored credentials through the FFI object, resolves the connect request with `Opened`, and resolves each heartbeat timer request until the core asks the shell to close the connection
- **THEN** the FFI object holds no socket stream
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi a_core_closed_connection_holds_no_socket_stream`

#### Scenario: A late event for a closed connection is ignored

- **WHEN** a test resolves a connect request with `Closed { code: 1006 }`, sends the network-changed event, and then resolves the old connect request again with `Opened` and with `Closed { code: 4447 }`, the code that ends the pairing
- **THEN** each late resolve returns an empty list
- **AND** the view bytes are the same as before the late resolves
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi a_late_event_for_a_closed_connection_is_ignored`

#### Scenario: The connect command ends once its stream is dropped

- **WHEN** a test runs the app's update with the start event and then with the loaded stored credentials, takes the connect request from the returned command, and resolves it with `Closed { code: 1006 }`
- **THEN** the command is not done while the test still holds the request
- **AND** the command is done after the test drops the request
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection the_connect_command_ends_when_its_stream_is_dropped`

### Requirement: A thread row carries a workflow thread's progress text

Each `ThreadRow` SHALL have an optional `workflow_progress`: the `workflow_progress` of its summary, unchanged. A row with it is a workflow row. A row without it SHALL be drawn as before. A state change that carries the thread SHALL update the row's text, or clear it when the summary has none.

#### Scenario: A workflow row carries the desktop's text and follows changes, other rows have none

- **WHEN** the desktop sends a snapshot with a workflow thread F with `workflow_progress` "1 of 4 merged - 1 failed - 1 running" and `workflow_threads` holding "Workflow" and "TASK-9.1", a plain thread P, and a lead L with `task_threads`
- **THEN** the row of F has `workflow_progress` "1 of 4 merged - 1 failed - 1 running"
- **AND** the rows of P and L have no `workflow_progress`
- **WHEN** the desktop sends a state change whose `threads` holds F with `workflow_progress` "2 of 4 merged - 1 needs you"
- **THEN** the row of F has `workflow_progress` "2 of 4 merged - 1 needs you"
- **WHEN** the desktop sends a state change whose `threads` holds F with no `workflow_progress`
- **THEN** the row of F has no `workflow_progress`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_rows_carry_the_progress_text_and_follow_changes`

### Requirement: The backlog list sorts, groups and filters like the desktop Backlog view

The core SHALL compute the backlog list from the shown project's tasks with the rules of the desktop's `backlog-view-model.ts`: the search, the five sorts, the six groupings, the type, epic, priority, label, milestone and ready/blocked filters with their choices, the "show done" toggle and the blocked marks. A shared fixture SHALL prove that the core and the desktop functions give the same groups. Details are in design.md, decisions 1, 5 and 7.

#### Scenario: The core gives the desktop's groups for every fixture case

- **WHEN** the desktop test computes the generated part of `crates/pi-remote-core/tests/fixtures/backlog-view.json` from its summaries and cases with the desktop functions, as design.md, decision 7 says
- **THEN** it equals the stored generated part
- **WHEN** the Rust test runs each case of the fixture through a core paired on version 10, with the generated tasks as the shown project's list and the case's filter keys tapped in order
- **THEN** for each case the backlog view has the case's groups with their keys, labels and row ids in order, the case's filter choices with their keys, groups, labels and active flags in order, and a `blocked` mark on exactly the rows the case names as blocked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-phone-parity.spec.ts -g "the phone backlog fixture matches the desktop backlog view model" && node scripts/check-cargo-test.mjs pi-remote-core backlog backlog_view_matches_the_desktop_fixture`

### Requirement: The backlog screen watches the shown project and collects its pages

On version 10, opening the backlog SHALL ask for the projects and show the last shown project, or else the first. The core SHALL watch the shown project and show a list only once all pages of its newest revision arrived. It SHALL watch again after a reconnect and stop when the backlog closes. Below version 10 it SHALL offer no backlog and send no backlog message. Details are in design.md, decisions 4 and 6.

#### Scenario: The backlog watches the shown project and shows only complete lists

- **WHEN** the core is paired on a session of version 10, the desktop sends a snapshot with the projects P1, P2 and P3, and the shell sends `OpenBacklog`
- **THEN** `backlog_available` is true, the core sends `backlog_projects_request`, and the backlog view has the title "Backlog", no projects and the message "Loading tasks..."
- **WHEN** the desktop answers `backlog_projects` with no projects
- **THEN** the message is "No backlog yet" with the detail "None of your folders has a Backlog.md backlog."
- **WHEN** the shell sends `CloseBacklog` and `OpenBacklog`, and the desktop answers `backlog_projects` with P1 "One" and P2 "Two"
- **THEN** the core sends `backlog_watch` with no project, then `backlog_projects_request`, then `backlog_watch` for P1
- **AND** the view lists P1, selected, and P2, its title is "One", and its message is "Loading tasks..."
- **WHEN** the desktop sends a `backlog_list` for P1 with the revision 1, `start` 0, `total` 3, the statuses "To Do" and "Done", and the tasks TASK-1 and TASK-2, both "To Do"
- **THEN** the message is still "Loading tasks..." and there are no groups
- **WHEN** the desktop sends the revision 1 page with `start` 2 and the task TASK-3
- **THEN** the view has no message and one group "To Do" with TASK-1, TASK-2 and TASK-3
- **WHEN** the desktop sends a revision 2 page with `start` 0, `total` 2 and TASK-1, then a revision 1 page with `start` 1 and TASK-9, then a complete revision 3 list for P2
- **THEN** the view still shows TASK-1, TASK-2 and TASK-3
- **WHEN** the desktop sends the revision 2 page with `start` 1 and TASK-2
- **THEN** the view shows TASK-1 and TASK-2
- **WHEN** the shell sends `SearchBacklog` "x" and then `PickBacklogProject` P2
- **THEN** the core sends `backlog_watch` for P2, and the view's query is empty, its title is "Two" and its message is "Loading tasks..."
- **WHEN** the desktop sends a page for P2 with the problem `cli_missing` "Backlog.md CLI not found."
- **THEN** the message has the title "Backlog.md CLI not found", the detail "The Backlog view reads tasks through the backlog command. Install it with:" and the command "npm i -g backlog.md"
- **WHEN** the core reconnects on a new session of version 10
- **THEN** it sends `backlog_watch` for P2
- **WHEN** the shell sends `CloseBacklog`, then `OpenBacklog`, and the desktop answers `backlog_projects` with P1 and P2
- **THEN** the core sends `backlog_watch` with no project, then `backlog_projects_request`, then `backlog_watch` for P2, the last shown project
- **WHEN** the core reconnects to a desktop of version 9 while the backlog of P2 is open
- **THEN** `backlog_available` is false and the view has no backlog
- **WHEN** the shell then sends `PickBacklogProject` P1, `OpenBacklogTask` for P1 "TASK-1", `CloseBacklog` and `OpenBacklog`
- **THEN** the core sends no backlog message, and the view has no backlog
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core backlog the_backlog_watches_the_shown_project_and_shows_only_complete_lists`

### Requirement: The task detail follows the list and shows every section

Opening a task SHALL show the backlog of its project. When a complete list holds the task, the core SHALL ask for its text, and again after each new list. The detail SHALL show the desktop detail's properties and sections, with markdown blocks in which images are text and Mermaid fences are code. A task missing from the list SHALL show a not-found notice. An answer for another task SHALL be ignored. Details are in design.md, decisions 4 and 6.

#### Scenario: The open task is asked for after each list and shows every section

- **WHEN** the core is paired on a session of version 10 with the project P1, and the shell sends `OpenBacklogTask` for P1 "task-2"
- **THEN** the core sends `backlog_projects_request` and `backlog_watch` for P1, and the detail has the id "task-2" and is loading
- **WHEN** the desktop answers `backlog_projects` with P1 "One" and sends one complete list for P1 with the statuses "To Do" and "Done" and, in this order, TASK-1 ("Done"), TASK-2 ("To Do", the title "Two", the priority "high", the task type "bug", the label "ios", the dependencies TASK-1, TASK-3 and TASK-9, the parent TASK-5), TASK-4 ("To Do", the parent "task-2"), TASK-3 ("To Do", the parent "TASK-2") and TASK-5 ("To Do")
- **THEN** the core sends `backlog_task_request` for P1 "TASK-2"
- **AND** the detail has the id "TASK-2", the title "Two", the status "To Do", the priority "High", the type "Bug", the milestone "None", the labels "ios", the depends-on links TASK-1 (found, not open), TASK-3 (found, open) and TASK-9 (not found), the parent link TASK-5 (found, open), the subtask links TASK-3 and TASK-4 in that order, and it is loading
- **WHEN** the desktop answers `backlog_task_detail` for P1 "TASK-2" with the description "Do **it**.\n\n![shot](/tmp/shot.png)", the criteria "Works" (checked) and "Tested", the plan "```mermaid\ngraph TD\n```", the notes "Noted", the summary "Done", one comment "Fine" by "pi" at "2026-12-10T10:00:00Z", and the reference "src/a.ts"
- **THEN** the detail is not loading
- **AND** its description has a paragraph with a bold span "it", and no block of it is an image
- **AND** its plan is one code block of the language "mermaid", and no block of it is a diagram
- **AND** its criteria are "Works" checked and "Tested" not checked, its notes and summary are one paragraph each, its one comment has the author "pi", the date "2026-12-10T10:00:00Z" and one paragraph "Fine", and its references are "src/a.ts"
- **WHEN** the desktop answers `backlog_task_detail` for P1 "TASK-1"
- **THEN** the detail does not change
- **WHEN** the desktop sends a new complete list for P1 in which TASK-2 is "Done"
- **THEN** the core sends `backlog_task_request` for P1 "TASK-2" again, and the detail's status is "Done"
- **WHEN** the shell sends `OpenBacklogTask` for P1 "TASK-1", and the desktop answers it with the problem `cli_error` "boom"
- **THEN** the core sends `backlog_task_request` for P1 "TASK-1", no `backlog_watch`, and the detail has the id "TASK-1", the problem "boom" and is not loading
- **WHEN** the shell sends `OpenBacklogTask` for P1 "TASK-99"
- **THEN** the core sends no `backlog_task_request`, and the detail has the notice "TASK-99 was not found in One."
- **WHEN** the shell sends `CloseBacklogTask`
- **THEN** the view has a backlog and no detail
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core backlog the_open_task_is_asked_for_after_each_list_and_shows_every_section`

### Requirement: Rows and pills show the quiet mark after every higher mark

`ThreadIndicatorView` SHALL have `CiWaiting`, `CiWaitingRolledUp`, `Sleeping` and `SleepingRolledUp`. A row's indicator SHALL be, first match wins: `Waiting`, `Running`, `Ready`, `RunningRolledUp`, the quiet mark, `Failed`, `None`. A pill's SHALL be the same without `Ready`. `ThreadRow` and `PillView` SHALL carry `wakes_at` from the quiet mark. The stage badge and the folded project count SHALL not change.

#### Scenario: Rows get the quiet mark and higher marks win

- **WHEN** the desktop sends a snapshot with the threads: A stage "merge", quiet ci; B no stage, quiet ci rolled up; C stage "merge", quiet ci, `needs_you` true; D stage "merge", status Running, quiet ci; E stage "merge", `rolled_up_running` true, quiet ci rolled up; F stage "merge", no quiet mark; G quiet sleeping waking "2026-12-24T14:30:00.000Z"; H status Failed, quiet sleeping rolled up waking "2026-12-24T14:30:00.000Z"; J stage "ready", quiet sleeping; K `rolled_up_running` true, quiet sleeping
- **THEN** the row marks are: A `CiWaiting`, B `CiWaitingRolledUp`, C `Waiting`, D `Running`, E `RunningRolledUp`, F `None`, G `Sleeping`, H `SleepingRolledUp`, J `Ready`, K `RunningRolledUp`
- **AND** the snapshot carries no pause or gate-wait facts: the desktop resolves those marks and leaves `quiet_mark` out (see the desktop-remote-api scenario)
- **AND** G's and H's rows have `wakes_at` "2026-12-24T14:30:00.000Z", and A's has none
- **AND** A's stage badge is "Merge" with the neutral tone
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror quiet_mark_rows_get_their_mark_and_higher_marks_win`

#### Scenario: Pills get the quiet mark and higher marks win

- **WHEN** the desktop sends a lead L with `task_threads`: L "Lead" quiet ci; B "PR Babysitter" quiet ci waking "2026-12-24T14:30:00.000Z"; I "Implementer" status Running, quiet sleeping; D "Designer" `needs_you` true, quiet sleeping; R "Reviewer" quiet sleeping waking "2026-12-24T14:30:00.000Z"; H "Check docs" `rolled_up_running` true, quiet ci; F "Fixer" status Failed, quiet sleeping
- **AND** the user opens L
- **THEN** the pill marks are: "Lead" `CiWaiting`, "PR Babysitter" `CiWaiting`, "Implementer" `Running`, "Designer" `Waiting`, "Reviewer" `Sleeping`, "Check docs" `RunningRolledUp`, "Fixer" `Sleeping`
- **AND** the "PR Babysitter" and "Reviewer" pills have `wakes_at` "2026-12-24T14:30:00.000Z"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads pills_get_the_quiet_mark_and_higher_marks_win`

### Requirement: The New project part offers the desktop's suggested base folders

The view model SHALL have a New project part: whether New project is possible (online and fresh on version 11 or higher), the suggested folders, pending and the error. `OpenNewProject` SHALL send `new_project_options_request` when New project is possible. Each folder in the answer SHALL become a row with its path, a hint and whether it is the default; the first folder is the default. The hint rules are in design.md, decision 4.

#### Scenario: The New project part shows the desktop's folders with the default first

- **WHEN** the core is paired on a session of version 11 and the desktop sends a snapshot with the project P1
- **THEN** the New project part is possible, not pending, has no error and no folders
- **WHEN** the user sends `OpenNewProject`
- **THEN** the core sends one `new_project_options_request`
- **WHEN** the desktop answers with the folders `/a` (names "one", "two", "three", count 5), `/b` (name "two", count 1), `/c` (names "x" and "y", count 2) and `/d` (no names, count 0)
- **THEN** the folders are, in order: `/a` with the hint "Has one, two, three and 2 more" and the default mark, `/b` with "Has two", `/c` with "Has x and y", and `/d` with no hint, and only `/a` has the default mark
- **WHEN** the desktop goes offline
- **THEN** the New project part is not possible
- **WHEN** separately a core is paired on a session of version 10 and the user sends `OpenNewProject`
- **THEN** its New project part is not possible and the core sends no `new_project_options_request`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project the_new_project_part_shows_the_desktops_folders_with_the_default_first`

### Requirement: A create sends one command and opens the bootstrap thread

`CreateProject` SHALL send one `create_project` with the base folder, the name, the text and the id `s-` plus 16 shell random bytes in base64url. It SHALL send nothing when New project is not possible, when the trimmed name is empty, or when a thread start or a create is pending. A thread answer SHALL open the thread. A refusal SHALL show the desktop's error in the New project part and open nothing. The New thread part's error SHALL stay unchanged.

#### Scenario: A create sends the form and opens the new thread

- **WHEN** the core is paired on a session of version 11 with the project P1, and the user sends `CreateProject` with base folder `/a`, name "my-app" and text "A todo app", and then a second `CreateProject` and a thread start before the answer
- **THEN** the core asks the shell for 16 random bytes once and sends exactly one `create_project` with base folder `/a`, name "my-app", text "A todo app" and the id `s-` followed by those bytes in unpadded base64url, and no `start_thread`
- **AND** the New project part is pending and the New thread part is pending
- **WHEN** the desktop answers `command_result` with that id, `ok` true and thread "P9:s1", and then a change lists the project P9 and the thread "P9:s1"
- **THEN** the core sends `subscribe` with thread "P9:s1", the New project part is not pending, and the open thread view is "P9:s1"
- **WHEN** the user sends `CreateProject` with the name "  "
- **THEN** the core sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project a_create_sends_the_form_and_opens_the_new_thread`

#### Scenario: A refused create shows the desktop's error and opens nothing

- **WHEN** the core is paired on a session of version 11, the user sends `CreateProject` with base folder `/a` and name "taken", and the desktop answers `ok` false with the error "/a/taken already exists and is not empty."
- **THEN** the New project part shows that error and is not pending, the New thread part has no error, the core sends no `subscribe`, and no thread is open
- **WHEN** the user sends `CreateProject` again with the name "fresh"
- **THEN** the New project part has no error while the create is pending
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project a_refused_create_shows_the_error_and_opens_nothing`

### Requirement: A pending create survives a connection loss

A session end after the `create_project` went out SHALL keep the create pending with no error. The next session of version 11 or higher SHALL send the same `create_project` again with the same id. When the next session is older than version 11, or the core stops reconnecting, the core SHALL stop pending and show "Not confirmed: the connection was lost." in the New project part, and send no `create_project`.

#### Scenario: A pending create is sent again with the same id, and given up on an older desktop

- **WHEN** the core is paired on a session of version 11, the user sends `CreateProject` with base folder `/a` and name "my-app", the desktop reads the `create_project` with id X, and the desktop goes offline
- **THEN** the New project part is pending and has no error
- **WHEN** the desktop comes online and the handshake gives a new session of version 11
- **THEN** the desktop reads exactly one `create_project` on the new session, equal to the first, with id X
- **WHEN** separately a core is paired on a session of version 11, the user sends `CreateProject`, the desktop goes offline, and the next handshake finds a desktop that supports versions 1 to 10
- **THEN** the New project part is not pending and shows "Not confirmed: the connection was lost.", the New thread part has no error, and the desktop reads no `create_project` on the new session
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project a_pending_create_is_sent_again_and_given_up_on_an_older_desktop`

### Requirement: The thread view shows the open thread's queue and its actions

`ThreadView.queue` SHALL follow the open thread's `queue` from snapshots and changes, and clear when another thread opens. Queue actions SHALL be allowed only on a writable thread with no pending command, online on a fresh view of a version 12 desktop. Each action SHALL be offered when allowed and the desktop's flag allows it. `SteerQueued` and `RemoveQueued` SHALL send their command only when offered. A refusal SHALL show as the composer error.

#### Scenario: The open thread's queue follows the desktop and its actions are gated

- **WHEN** a version 12 desktop is online, the phone opens thread "T", and the snapshot's queue holds "q1" ("Run the tests", 2 attachments, `can_steer` and `can_edit`) and "q2" ("Fix this line", neither flag)
- **THEN** `ThreadView.queue` holds "q1" and "q2" in order with their texts and attachment counts; "q1" has `can_steer`, `can_edit` and `can_delete`; "q2" has only `can_delete`
- **AND** `SteerQueued` for "q2" sends nothing, `SteerQueued` for "q1" sends `steer_queued` for "q1", and while it waits every item has all three actions false
- **AND** when the desktop refuses with "The queued message is gone.", the composer error is that text, and `RemoveQueued` for "q2" sends `remove_queued` for "q2"
- **AND** a change with a queue of only "q2" leaves only "q2" in the view, and a change with an empty queue empties it
- **AND** the queue is empty after the phone opens another thread
- **AND** on an online version 11 desktop, on a stale view of a version 12 desktop, and on a read-only worker thread, the items show with all three actions false, and `SteerQueued` and `RemoveQueued` send nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core queue the_open_threads_queue_follows_the_desktop_and_its_actions_are_gated`

### Requirement: The phone edits a queued message in its own composer

`EditQueued { message, draft }` SHALL start an edit of an editable item: fill the composer with its text and send nothing. While editing, the composer SHALL offer only Queue, which sends `edit_queued` and ends the edit. `CancelQueuedEdit` SHALL end the edit and fill the composer with `draft`. When the message leaves the queue or another thread opens, the edit SHALL end with no fill. Each fill SHALL get a new `fill.id`.

#### Scenario: Editing a queued message fills the composer, re-queues, cancels, and ends when the message leaves

- **WHEN** a version 12 desktop is online with a running thread "T" whose queue holds "q1" ("Run the tests", `can_edit`) and "q2" ("Fix this line", no `can_edit`), and the user sends `EditQueued` for "q2" with draft "half"
- **THEN** nothing changes and nothing is sent
- **AND** after `EditQueued` for "q1" with draft "half", `composer.editing` is true, `composer.fill` has text "Run the tests", "q1" has `editing` true, every item has `can_edit` false, `can_send` and `can_steer` are false, `can_queue` is true, and nothing was sent
- **AND** `Queue` with text "Run all tests" sends exactly one `edit_queued` for "q1" with text "Run all tests" and no `queue` command, and `composer.editing` is false afterwards
- **AND** after the desktop answers `ok`, `EditQueued` for "q1" with draft "half" and then `CancelQueuedEdit` leave `composer.editing` false and `composer.fill` with text "half" and a higher `id` than before, and send nothing
- **AND** after a new `EditQueued` for "q1", a change whose queue no longer holds "q1" ends the edit, and `composer.fill` is unchanged
- **AND** when a change adds "q3" (`can_edit`) and the user sends `EditQueued` for "q3", opening another thread ends the edit, and `composer.fill` is unchanged
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core queue editing_a_queued_message_fills_the_composer_requeues_cancels_and_ends`

### Requirement: The open workflow thread's view carries its board

When the desktop sends a board for the open thread, the view SHALL carry it with every text ready to show, worded like the desktop board, and with the approval messages as rendered markdown. It SHALL follow every change. A change for the old thread SHALL NOT reach a newly opened one. A thread with no board SHALL have none. Texts and fields are in design.md, Decision 5.

#### Scenario: The open workflow thread shows its board and follows changes

- **WHEN** the online core with thread W open gets a snapshot for W whose `workflow` is the board of "The phone gets the workflow board as the desktop computes it, live" (desktop-remote-api), with L as `"ws:lead"`
- **THEN** the view's `workflow` has the title "Workflow: TASK-1", the done text "1 of 6 done" with `merged` 1 and `total` 6, the counts ["1 needs you", "1 failed"] and the slots text "1 of 1 slots in use"
- **AND** its attention items are ("TASK-1.3 failed", "Third", kind failed, no lead) and ("TASK-1.1 needs you", "First", kind needs you, lead "ws:lead")
- **AND** step 1 has the number 1, the name "Plans", no "after" text, the progress "1 of 3 done", `complete` false, the fold "1 done", and the rows TASK-1.1 "Needs you", TASK-1.2 "Done" folded, and TASK-1.3 "Failed" with the error "Gate failed."; only TASK-1.2 is folded
- **AND** step 2 has the name "Checkout", the "after" text "after TASK-1.1", the progress "0 of 3 done", no fold and no folded row
- **AND** the designs block has one approval titled "First" whose blocks are one paragraph "Two scenarios.", the button "Approve 1 design", not approving and no error
- **WHEN** a change brings a board whose "Plans" rows are all `done` and which has two approvals
- **THEN** step 1 has `complete` true, the progress "3 of 3 done" and no fold, and the button reads "Approve 2 designs"
- **WHEN** the user opens thread U; then, before U's snapshot, a change on the current `base` brings a board; then U's snapshot arrives without `workflow`
- **THEN** with U open the view has no `workflow`, before and after U's snapshot
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core workflow_board the_open_workflow_thread_shows_its_board_and_follows_changes`

### Requirement: The user approves the listed designs from the board

`ApproveDesigns` SHALL send one `answer` with option 0 and no text for each listed approval, to the approval's own thread and card. While any of them waits, or while the view is stale, it SHALL send nothing, and the designs block SHALL show that it is approving. A refused answer SHALL show the desktop's error in the designs block, not in the composer. Opening another thread SHALL clear that error.

#### Scenario: Approve designs answers each listed design through its own lead

- **WHEN** the online core with W open shows a board with the approvals (thread "ws:l1", card "r1") and (thread "ws:l2", card "r2"), and the user sends `ApproveDesigns`
- **THEN** the core sends a command for thread "ws:l1" with `answer` (card "r1", option 0, no text) and one for thread "ws:l2" with `answer` (card "r2", option 0, no text), and the designs block shows approving
- **AND** a second `ApproveDesigns` while they wait sends nothing
- **WHEN** the result for "r1" is ok and the result for "r2" is refused with "This card is already closed."
- **THEN** the designs block is no longer approving and shows the error "This card is already closed.", and the composer has no error
- **WHEN** the user opens thread U and then W again, and W's snapshot arrives with the same board
- **THEN** the designs block has no error
- **WHEN** the desktop goes offline, so the view is stale, and the user sends `ApproveDesigns`
- **THEN** the core sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core workflow_board approve_designs_answers_each_listed_design_through_its_own_lead`

### Requirement: The phone archives a thread from its list and asks first when it is not done

`ArchiveThread { thread }` SHALL send the `archive` command at once for a thread whose stage is Done, Merged or Closed. For any other thread it SHALL open the shared confirmation with the title `Archive "<title>"? It is not done.` and the button "Archive". `ConfirmAction` SHALL send the archive and `CancelConfirm` SHALL send nothing. From the moment the archive is sent, the thread's row SHALL be out of the list. It SHALL stay out after the desktop takes the archive, until a `state_change` removes the thread. A refused archive SHALL put the row back and show its error on the thread's project header. A snapshot that still has the thread SHALL list its row again. Each row SHALL say in `archive_asks` whether its archive asks first.

#### Scenario: A finished thread archives at once and a thread that is not done asks first

- **WHEN** a version 9 desktop is online with project "P1" and threads "D" (stage "done", title "Ship it"), "M" (stage "merged"), "X" (stage "closed"), "B" (stage "build", title "Build it") and "N" (no stage, title "Plain chat"), and the user sends `ArchiveThread` for "D", "M" and "X"
- **THEN** three `archive` commands are sent at once, for "D", "M" and "X", and no confirmation opens
- **AND** `ArchiveThread` for "B" sends nothing and opens the confirmation with title `Archive "Build it"? It is not done.` and button "Archive"; `CancelConfirm` closes it and sends nothing
- **AND** `ArchiveThread` for "N" opens the confirmation with title `Archive "Plain chat"? It is not done.`, and `ConfirmAction` closes it and sends one `archive` command for "N"
- **AND** when the desktop answers the archive of "N" with `ok` false and the error "Disk full", project "P1" shows the error "Disk full"; after a `state_change` that removes "D", the list no longer has the row "D"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive a_finished_thread_archives_at_once_and_one_not_done_asks_first`

#### Scenario: An archived row leaves the list at once and returns when the desktop refuses

- **WHEN** a current desktop is online with project "P1" and threads "D" (stage "done"), "M" (stage "merged"), "X" (stage "closed"), "B" (stage "build") and "N" (no stage)
- **THEN** the rows "D", "M" and "X" have `archive_asks` false, and the rows "B" and "N" have it true
- **AND WHEN** the user sends `ArchiveThread` for "D"
- **THEN** the list has no row "D" before the desktop answers
- **AND** after the desktop answers with `ok` true, the list still has no row "D", also before the `state_change` that removes "D" and after it
- **AND WHEN** the user sends `ArchiveThread` for "M" and the desktop answers with `ok` false and the error "Disk full"
- **THEN** the list has no row "M" before the answer; after it, the row "M" is listed with `can_archive` true and project "P1" shows the error "Disk full"
- **AND WHEN** the user sends `ArchiveThread` for "B"
- **THEN** the row "B" is listed while the confirmation is open, and the list has no row "B" after `ConfirmAction`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive an_archived_row_leaves_the_list_at_once_and_returns_when_the_desktop_refuses`

#### Scenario: A snapshot that still has a taken archive lists the row again

- **WHEN** the user sends `ArchiveThread` for the finished thread "D", the desktop answers with `ok` true, and the desktop then sends a snapshot that still has "D"
- **THEN** the list has no row "D" before the snapshot, and has the row "D" after it
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive a_snapshot_that_still_has_a_taken_archive_lists_the_row_again`

### Requirement: A worker or helper pill carries the model mark of its provider

Each `PillView` SHALL have an optional `model_mark`: `Claude`, `Openai` or `Generic`. A worker or helper pill (from the lead's `task_threads`, not the lead's own) SHALL get the mark of its `provider` with the desktop's map: "anthropic" and "claude-bridge" give `Claude`, "openai" and "openai-codex" give `Openai`, others give `Generic`. Without `provider` it SHALL get none. Lead, Workflow and `workflow_threads` pills SHALL get none.

#### Scenario: Worker and helper pills get the mark of their provider, leads and workflow pills get none

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" provider "claude-bridge"; D "Designer" provider "anthropic"; B "PR Babysitter" provider "claude-bridge"; I "Implementer" provider "openai"; R "Reviewer" provider "openai-codex"; H "Check docs" provider "openrouter"; O "Old helper" with no provider; `workflow_threads`: L "Workflow" provider "claude-bridge"; S1 "TASK-9.1" provider "claude-bridge"), the members with `task_lead` L, and a subtask lead S1 with `workflow_thread` L and `task_threads`: S1 "Lead" provider "claude-bridge"; I1 "Implementer" provider "openai-codex", and a workflow thread F with no `task_threads` and `workflow_threads`: F "Workflow" provider "claude-bridge"; S2 "TASK-9.2" provider "openai"
- **AND** the user opens L, then opens S1 with `OpenThread`, then opens F with `OpenThread`
- **THEN** with L open, the pills L, D, B, I, R, H, O, S1 have the marks: none, `Claude`, `Claude`, `Openai`, `Openai`, `Generic`, none, none
- **AND** with S1 open, the pills "Workflow", "Lead", "Implementer" have the marks: none, none, `Openai`
- **AND** with F open, the pills "Workflow", "TASK-9.2" have the marks: none, none
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads worker_and_helper_pills_get_the_model_mark_of_their_provider`

### Requirement: The phone has no demo mode

The core SHALL have no demo host, demo events or demo state, and the pairing screen no "Try demo" button. Pairing SHALL be the only way past the pairing screen. The core, the iOS app and `docs/remote-architecture.md` SHALL not mention a demo, and the iOS app SHALL have no seams `PI_TEST_COMPOSER` and `PI_TEST_NEW_THREAD`.

#### Scenario: No demo and no demo test seam is left in the core, the iOS app or the remote architecture doc

- **WHEN** `git grep` searches the tracked files under `crates/pi-remote-core` and `apps/ios`, and the file `docs/remote-architecture.md`, for "demo" in any case, and for `PI_TEST_COMPOSER` and `PI_TEST_NEW_THREAD`
- **THEN** it finds nothing
- **Verified by:** `sh -c '! git grep -n -i -E "demo|PI_TEST_COMPOSER|PI_TEST_NEW_THREAD" -- crates/pi-remote-core apps/ios docs/remote-architecture.md'`

### Requirement: The core sends the phone's push token to the desktop on each new session

The shell SHALL pass each APNs device token it gets to the core with the event `PushToken { token }`, as lowercase hex. The core SHALL keep the latest token in memory. It SHALL send `push_registration` with the token at once when a session with the desktop is open, and again each time a new session opens.

#### Scenario: The token goes to the desktop at once and again on each new session

- **WHEN** a paired core gets `PushToken` with token T1 before its session opens, then its session opens, then it gets `PushToken` with token T2, then the desktop goes offline and comes back and a new session opens
- **THEN** the fake desktop reads `push_registration` with T1 once after the first session opens, then `push_registration` with T2, then `push_registration` with T2 once after the new session opens
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push the_push_token_goes_to_the_desktop_on_every_session`

### Requirement: Archive is offered only when a current desktop can take it

A thread row's `can_archive` SHALL be true only online on a fresh view of a version 9 desktop. A row whose archive waits for an answer SHALL not be listed. `ArchiveThread` SHALL send nothing when it is false. A lost connection SHALL end a waiting archive without an error on the project header.

#### Scenario: Archive is offered only on a fresh online version 9 desktop, once per row

- **WHEN** the phone's rows are read on an online version 8 desktop, on a stale view of a version 9 desktop, offline, and online on a fresh version 9 desktop
- **THEN** every row has `can_archive` false in the first three cases, and `ArchiveThread` for a finished thread sends nothing there; every row has `can_archive` true in the last
- **AND** on the version 9 desktop, after `ArchiveThread` for a finished thread "D", the row "D" is not listed and a second `ArchiveThread` for "D" sends nothing
- **AND** when the connection is lost before the answer, the row "D" is listed again and project "P1" shows no error
- **AND** after the core reconnects and the desktop sends the same snapshot again, project "P1" still shows no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive archive_is_offered_only_on_a_fresh_online_version_9_desktop`

### Requirement: The view shows the merge queue and gates its actions

`ViewModel.merge_queue` SHALL follow the desktop's `merge_queue`, and each `ThreadRow.merge_status` its summary's `merge_status`, from snapshots and changes. `ThreadView.merge_queue` SHALL show the open thread's place: lane label, status text, head and step start. `LeaveMergeQueue` and `ResumeMergeLane` SHALL be offered and send their command only online on a fresh view of a desktop on version 14 or higher, with no merge queue command pending. A refusal SHALL show as `merge_queue_error`.

`ViewModel.merge_queue_row` SHALL always be there. Its `summary_text` and `attention` SHALL come from the shared client core's Merge queue row (`pi_client_core::merge_queue`) over the lanes, with no merged records: a lane with activity Paused is paused, a head task is merging, a task with no position is fixing, and every other task waits. So `summary_text` is "Empty" for no lane; else the parts that are not zero, in this order, joined with ", ": "Lane paused" or "<n> lanes paused", "<n> merging", "<n> waiting", "<n> fixing". `attention` is true when a lane is paused or a task is being fixed. The row SHALL also carry `chips`, the chip list of the shared summary as it comes: one chip per count above zero, with its kind (`Paused` for lanes, `Merging`, `Waiting` and `Fixing` for tasks) and its count, in that order. Each entry of `merge_queue` SHALL carry `kind`, the chip that counts the task, from the same rule of the shared client core (`Entry::chip_kind`) that counts the chips: `Fixing` for a task with no position, else `Merging` for a head task, else `Waiting`, and never `Paused`. So the number of entries of a kind is the count of the chip of that kind. `open` SHALL start false, `ToggleMergeQueue` SHALL flip it, and it SHALL NOT be saved or sent. The row of a thread that is in a lane SHALL carry `queue_mark` from the shared client core's `mark`: the text "Fixing" with `attention` true, "Head", or the place.

#### Scenario: The merge queue follows the desktop and its actions are gated

- **WHEN** a version 14 desktop is online and its snapshot's `merge_queue` holds the lane "acme/widgets:jk" with A (`w1:a`, position 1, head, "Updating the branch"), B (`w1:b`, position 2, "Waiting for its turn") and E (`w1:e`, no position, "Fixing CI"), and the paused lane "acme/old:jk" with `paused_text` "Paused after 3 ejects in a row"; the summaries of A, B and E carry `merge_status` "Approved for merge - updating with base", "Approved for merge - 2 of 2 in queue" and "Approved for merge - fixing CI", and a plain thread P has none; and the phone opens thread `w1:b`
- **THEN** `merge_queue` holds both lanes in that order with their entries; A, B and E have `can_leave` true; the old lane has `can_resume` true and the widgets lane `can_resume` false
- **AND** the rows of A, B and E have those `merge_status` texts and the row of P has none
- **AND** `ThreadView.merge_queue` has the label "acme/widgets into jk", the status text "Approved for merge - 2 of 2 in queue" and head false
- **AND** `LeaveMergeQueue` for `w1:b` sends one `command` with `leave_merge_queue` for `w1:b`, and while it waits every `can_leave` and `can_resume` is false; when the desktop refuses with "This task is not in the merge queue.", `merge_queue_error` is that text
- **AND** `ResumeMergeLane` for "acme/old:jk" sends one `resume_merge_lane` for that lane
- **AND** a change whose `merge_queue` holds only the widgets lane with A and E, and whose `threads` hold B with no `merge_status`, leaves only that lane in the view, B's row has no `merge_status`, and `ThreadView.merge_queue` is none
- **AND** on an online version 13 desktop and on a stale view of a version 14 desktop the lanes show with every `can_leave` and `can_resume` false, and both events send nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue the_merge_queue_follows_the_desktop_and_its_actions_are_gated`

#### Scenario: The Merge queue row is always there, shows the shared summary and opens on a toggle

- **WHEN** a desktop is online with no lane; then a second phone gets the lanes of the scenario "The merge queue follows the desktop and its actions are gated"; then a change leaves only the widgets lane with A (position 1, head) and B (position 2); then a change leaves only two paused lanes with no task
- **THEN** with no lane `merge_queue_row` has `summary_text` "Empty", `attention` false, no chip and `open` false; `ToggleMergeQueue` makes `open` true and a second one false, and both write nothing to the store and send nothing to the desktop
- **AND** with the lanes of the first scenario `summary_text` is "Lane paused, 1 merging, 1 waiting, 1 fixing", `attention` is true and the chips are paused 1, merging 1, waiting 1 and fixing 1, in that order; after `ToggleMergeQueue`, `open` is true and `merge_queue` still holds both lanes
- **AND** after the first change `summary_text` is "1 merging, 1 waiting", `attention` is false and the chips are merging 1 and waiting 1
- **AND** after the second change `summary_text` is "2 lanes paused", `attention` is true and the one chip is paused 2
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue the_merge_queue_row_is_always_there_with_the_desktop_summary_and_opens_on_a_toggle`

#### Scenario: Each task has the kind its chip counts

- **WHEN** the phone has the lanes and threads of the scenario "The merge queue follows the desktop and its actions are gated"
- **THEN** the entries of `merge_queue` have the `kind` values `Merging` for A, `Waiting` for B and `Fixing` for E
- **AND** for each of `Merging`, `Waiting` and `Fixing` the number of entries of that kind equals the count of the chip of that kind in `merge_queue_row.chips`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue each_task_has_the_kind_its_chip_counts`

#### Scenario: A queued thread's row carries the queue mark

- **WHEN** the phone has the lanes and threads of the scenario "The merge queue follows the desktop and its actions are gated"
- **THEN** the row of A has the `queue_mark` text "Head" with `attention` false, B's is "2" with `attention` false, and E's is "Fixing" with `attention` true
- **AND** the row of P has no `queue_mark`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue a_queued_thread_row_carries_the_desktop_queue_mark`

#### Scenario: The shared summary carries the counts its text is built from

- **WHEN** the shared client core's `summary` runs over no lane, and then over three lanes: one active with a head task, two waiting tasks and one fixing task; one paused with a head task; and one paused with no task; and then over one lane with one fixing and one waiting task
- **THEN** for no lane the summary has no chip
- **AND** for the three lanes the text is "2 lanes paused, 2 merging, 2 waiting, 1 fixing" and the chips are paused 2, merging 2, waiting 2 and fixing 1, in that order
- **AND** for the one lane the chips are waiting 1 and fixing 1: a count of zero has no chip
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-core merge_queue summary_carries_the_counts_its_text_is_built_from`

### Requirement: The card and the question records show the raising thread's label

The core SHALL show a card's `from` as the card view's `from`, and a question entry's `from` as the question item's `from`. Both SHALL be none when the desktop sends no `from`. An answer to the card SHALL still go to the card's `thread`.

#### Scenario: A sub-thread card and its record show the raising thread's label

- **WHEN** the open thread `t` gets a snapshot with card `q1` (thread `r`, from "Reviewer", heading "Allow a forced git command?", options "Allow once" and "Refuse", close dismiss) and the entries 10 (user) and 11 (waiting question `q1`, from "Reviewer"), and then the user ticks "Allow once" and sends
- **THEN** the view shows card `q1` with `from` "Reviewer" and no subtask, and the question item 11 has `from` "Reviewer"
- **AND** the core sent one answer for card `q1` to thread `r` with the option "Allow once"
- **WHEN** a change brings a card `q2` and an entry 12 (waiting question `q2`), both with no `from`
- **THEN** card `q2` and question item 12 have no `from`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards a_sub_thread_card_and_its_record_show_the_raising_threads_label`

### Requirement: Unpair tells the relay first when the phone is proven

When the core gets `Unpair` while it has credentials, its socket is open, and the relay sent `presence` on that socket, the core SHALL send the text `{"type":"unpair"}` on that socket and only then close it. In any other state it SHALL send no `unpair` text. The rest of `Unpair` SHALL stay as it is: the core forgets its credentials, closes the socket and never connects again by itself.

#### Scenario: Unpair sends the relay unpair before the close only on a proven socket

- **WHEN** a paired core is online (the relay sent `presence` on its socket) and gets `Unpair`
- **THEN** its last text is `{"type":"unpair"}` on the current connection, the shell gets that text before the `Close` of that connection, and the store is deleted
- **WHEN** a paired core whose socket closed with 1006 and is waiting to reconnect gets `Unpair`, and another paired core whose new socket got its `challenge` but no `presence` yet gets `Unpair`
- **THEN** neither sends a `{"type":"unpair"}` text, and both delete the store
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core unpair_relay unpair_tells_the_relay_first_only_on_a_proven_socket`

### Requirement: The card names the entry of its context and Show context scrolls to it

The card view SHALL have `context`: the index of the open thread's loaded `question` entry whose id is the card's id, that has no outcome and at least one section. It SHALL be none when there is no such entry. The event `ShowCardContext` SHALL, when the card has a context, stop following the bottom, drop a pending settle, and raise `scroll.to_context` by one. With no context it SHALL change nothing.

#### Scenario: The card points at its record, and Show context leaves the bottom

- **WHEN** the open thread `T` has 50 loaded entries and the view is at the bottom, and a change brings card `c1` and entry 50, a waiting question `c1` with one unnamed section
- **THEN** the card view has `context` 50
- **WHEN** the user sends `ShowCardContext`
- **THEN** `scroll.to_context` is one higher
- **AND** a geometry sample with grown content (top 1200, bottom 2000, content 2400) does not raise `scroll.to_bottom`
- **WHEN** a snapshot holds card `c1` and entry 50 as a waiting question `c1` with no section
- **THEN** the card view has no `context`, and `ShowCardContext` leaves `scroll.to_context` as it was
- **WHEN** a snapshot holds card `c1` and no question entry `c1`
- **THEN** the card view has no `context`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards the_card_points_at_its_record_and_show_context_leaves_the_bottom`

### Requirement: The FFI object requests no render when the view did not change

After each `update` and `resolve`, the FFI object SHALL encode the view when the core's effects hold a render request. It SHALL drop every render request when the encoded view equals the last view it sent, and otherwise keep exactly one. `view()` SHALL return the bytes of the last view it sent, and build them only when it has sent none.

#### Scenario: An event that changes nothing visible requests no render

- **WHEN** a test drives the FFI object to the connecting state with stored credentials, reads the view, sends `Event::CloseRunMenu` and `Event::CancelConfirm` while no run menu and no confirmation are open, sends the quiet `Event::EditDraft` with thread `T` and text `draft`, and then resolves the connect request with a socket closed with code 1006
- **THEN** the three events return no render request, and `view()` returns the same bytes as before them, so it does not show the draft yet
- **AND** the closed socket returns exactly one render request, and the view decoded from `view()` then shows the connection as reconnecting, attempt 1, and the draft `draft` for thread `T`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi an_event_that_changes_nothing_visible_requests_no_render`

### Requirement: The core shows the open thread's MCP wait as a card

The thread view SHALL have an MCP card for the first MCP wait of the open thread when no question card shows. The card SHALL name the server, say what is going on, hold the last thing that went wrong, and offer the actions of the wait's state: a sign-in, check again for a failed server, and "Continue without it" always. The message box SHALL stay usable. A button SHALL do nothing while the core is not connected or while an earlier command of this card waits for its result.

#### Scenario: The card follows the wait and sends its actions

- **WHEN** a paired core has a read-only thread open, and changes bring the wait m1 for "github" in turn in the states `needs_sign_in` with the error "The user denied access", `starting`, `on_mac`, `failed` with the error "refused", and `checking`
- **THEN** the card's heading is `Waiting for MCP server "github"` each time; "Continue without it" is offered each time; the sign-in button is "Sign in", none, "Sign in here", none and none; check again is offered only in `failed`; the status lines are none, "Starting sign-in...", "Sign-in is open on the Mac.", none and "Connecting..."; and the message is the error in the first and fourth
- **WHEN** the user taps check again in `failed` and the desktop refuses with "This card is closed.", and then taps "Continue without it" and the desktop accepts and sends an empty list
- **THEN** the desktop gets `check_again` and then `skip` for m1, the card shows "This card is closed." after the first, and there is no MCP card after the second
- **WHEN** the thread has the wait m1 and an open question card
- **THEN** only the question card shows, and the MCP card shows after the question card is gone
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits the_card_follows_the_wait_and_sends_its_actions`

### Requirement: The core opens and closes the sign-in page

After a tap on the card's sign-in button, the core SHALL ask the app to open the wait's sign-in page as soon as the wait has a link. It SHALL NOT open a page the user did not ask for on this phone. When the user closes the page, or it cannot open, the card SHALL stay and say so, and the sign-in SHALL be cancelled on the desktop. The core SHALL close the page when the wait or its link is gone or another thread opens.

#### Scenario: A sign-in opens the page and sends the caught redirect

- **WHEN** the open thread has the wait m1 in `needs_sign_in`, the user taps "Sign in", the desktop accepts it and changes the wait to `sign_in_open` with a link, and the app answers the page with a caught redirect
- **THEN** the desktop gets `sign_in`, the app is asked once to open the page with that link and redirect address, the desktop then gets one `finish_sign_in` with exactly the caught URL, and the card's status is "Finishing sign-in on the Mac..."
- **WHEN** the wait goes back to `needs_sign_in` with an error and the user taps "Sign in" again
- **THEN** the card showed that error before the tap, and the desktop gets a second `sign_in`
- **WHEN** another core opens a thread whose wait is already in `sign_in_open`
- **THEN** no page opens until the user taps "Sign in", and then it opens without a new command
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits a_sign_in_opens_the_page_and_sends_the_caught_redirect`

#### Scenario: A closed page keeps the card, and an ended wait closes the page

- **WHEN** the page of the wait m1 is open and the app answers that the user closed it
- **THEN** the card shows "You closed the sign-in page.", the desktop gets `cancel_sign_in`, and after the wait is back in `needs_sign_in` the card still shows that text and offers "Sign in"
- **WHEN** in a second run the app answers that the page could not open
- **THEN** the card shows "The sign-in page could not open." and the desktop gets `cancel_sign_in`
- **WHEN** in further runs, with the page open, the wait goes away, the wait goes back to `needs_sign_in` with the error "Timed out", and another thread is opened
- **THEN** each time the app is asked once to close the page and the desktop gets no `cancel_sign_in`, and in the second the card shows "Timed out"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits a_closed_page_keeps_the_card_and_an_ended_wait_closes_the_page`

### Requirement: The core hands the caught redirect to the desktop once

The core SHALL send the caught redirect to the desktop once. Without a session it SHALL keep it in memory only, and SHALL send it after the next snapshot in which the wait still has the same link. The core SHALL NOT save the redirect.

#### Scenario: A redirect caught while offline is sent after the reconnect

- **WHEN** the page of the wait m1 is open, the socket closes, the app answers with a caught redirect, and the core connects again and gets a snapshot with m1 and the same link
- **THEN** the desktop gets exactly one `finish_sign_in` with the caught URL, after that snapshot
- **AND** when the snapshot has no wait, or m1 with another link, the desktop gets none
- **AND** in each case no byte string the core asked the app to store contains the caught `code`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits a_redirect_caught_while_offline_is_sent_after_the_reconnect`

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

### Requirement: A pick shows at once and sends a command

The user SHALL be able to pick only when the composer lists options, the view is current, the thread is not running and no other command of the open thread waits for its answer. A pick SHALL show at once and send `set_model` or `set_thinking_level`. It SHALL NOT block another pick, a message or a queue change. A refused pick SHALL show the old value and the desktop's reason. A lost connection SHALL drop each unanswered pick in the same way.

#### Scenario: A pick shows at once, and a refused pick shows the old value and the reason

- **GIVEN** the core holds the options of the scenario "Thread model options follow the open thread" for the open idle thread T1, whose summary has the model "anthropic:claude-x" and the thinking level "low"
- **WHEN** the shell picks the model "anthropic" / "claude-b"
- **THEN** the core sends `command` "c1" for T1 with `set_model` "anthropic" / "claude-b", the composer shows the model "anthropic:claude-b", is not pending, and the user can pick
- **WHEN** the shell picks the thinking level "high" before the answer comes
- **THEN** the core sends `command` "c2" for T1 with `set_thinking_level` "high", and the composer shows "high"
- **WHEN** the desktop answers `command_result` "c2" `ok` false with "Unknown thinking level."
- **THEN** the composer shows the thinking level "low", the model "anthropic:claude-b" and the error "Unknown thinking level."
- **WHEN** the connection closes before the answer to "c1"
- **THEN** the composer shows the model "anthropic:claude-x" and the error "Not confirmed: the connection was lost."
- **WHEN** the core is online again and the desktop sends a change that makes T1 running
- **THEN** the user cannot pick, and a pick sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model a_pick_shows_at_once_and_a_refused_pick_shows_the_old_value`

### Requirement: An accepted pick never flips back

When the desktop accepts a pick, the core SHALL keep showing it until the thread's state has that value. A state with another value SHALL NOT end it, because that state can come from an older pick. The core SHALL stop holding an accepted pick after 2 seconds, so a pick that the desktop adjusted, or a change made elsewhere, shows within 2 seconds.

#### Scenario: The chip keeps the pick when the answer comes before the state change

- **GIVEN** T1 is open and idle with the model "anthropic:claude-x" and the thinking level "low"
- **WHEN** the shell picks the model "anthropic" / "claude-b", and the desktop answers `ok` true before it sends a state change
- **THEN** the composer still shows "anthropic:claude-b"
- **WHEN** a state change for T1 arrives that has a new title and still the model "anthropic:claude-x"
- **THEN** the composer still shows "anthropic:claude-b"
- **WHEN** the state change with "anthropic:claude-b" arrives, and later one with "anthropic:claude-x"
- **THEN** the composer shows "anthropic:claude-b" and then "anthropic:claude-x"
- **WHEN** the shell picks the thinking level "high", the desktop answers `ok` true, and 2 seconds pass with no state change
- **THEN** the composer shows "high" until then, and "low" after
- **WHEN** the shell picks the thinking level "medium" and then "high", the desktop answers `ok` true to both, and then sends a state change with "medium"
- **THEN** the composer still shows "high"
- **WHEN** the state change with "high" arrives, and later one with "low"
- **THEN** the composer shows "high" and then "low"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model an_accepted_pick_never_flips_back_before_the_state_change`

### Requirement: A refused archive shows its error also after the desktop removed the thread

When the desktop removes a thread, lists it again and then refuses the phone's archive of it, the phone SHALL keep the row out of the list until the refusal. It SHALL then list the row and show the error on the thread's project header.

#### Scenario: A refusal after the desktop took the thread out still shows its error

- **WHEN** the user sends `ArchiveThread` for the finished thread "D", the desktop sends a `state_change` that removes "D", then a `state_change` that lists "D" again, and then answers the archive with `ok` false and the error "Disk full"
- **THEN** the list has no row "D" before the answer
- **AND** after the answer the list has the row "D" with `can_archive` true, and project "P1" shows the error "Disk full"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive a_refusal_after_the_desktop_took_the_thread_out_still_shows_its_error`

### Requirement: From version 18 the core asks for several pages at once

From protocol version 18 the core SHALL ask for the first page of an image alone and then keep up to 6 requests unanswered until it has asked for every page. After a new snapshot it SHALL go on from the bytes it has, and start again from 0 when the image's total changed.

#### Scenario: A two-megabyte image needs nine waits and continues after a reconnect

- **WHEN** a version 18 desktop with pages of 48900 bytes answers, in each round, every request it has, for an image of 2160219 bytes
- **THEN** the image is ready after 9 rounds, no round has more than 6 requests, and the pieces join to the image
- **WHEN** a second such image has its first 7 pages, the connection is lost, and a new snapshot arrives
- **THEN** the core asks for the page at offset 342300, and the pieces join to the image with no piece sent twice
- **WHEN** the same happens to a third image, and the first page after the snapshot has another `total`
- **THEN** the core asks for offset 0 again, and the pieces from there join to the new image
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core images a_two_megabyte_image_needs_nine_waits_and_continues_after_a_reconnect`

### Requirement: A large image waits for a tap and lets others pass

When the desktop answers with only a size, the image's state SHALL be held with that size, and the core SHALL ask for it with `large` only after `LoadLargeImage`. While a large image loads, the core SHALL load other images the shell asks for first.

#### Scenario: A held image loads after a tap and steps aside for a small one

- **WHEN** the shell sends `LoadImage` for `file:/tmp/big.gif` on a version 18 session, and the desktop answers with an empty page and `total` 5000000
- **THEN** its state is held with 5000000 bytes, and a second `LoadImage` for it sends nothing
- **WHEN** the shell sends `LoadLargeImage` for it, the desktop answers the first page, and the shell sends `LoadImage` for `file:/tmp/small.png`
- **THEN** the requests for the GIF have `large`, the core asks for `small.png` and for no further page of the GIF until `small.png` is ready, and then goes on with the GIF until it is ready
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core images a_held_image_loads_after_a_tap_and_steps_aside_for_a_small_one`

### Requirement: An image path in text adds an image block

In an assistant entry, a user entry and a question section, the core SHALL add an image block, marked as named, for each image path the shared rule finds in plain text, inline code or a link target. The block SHALL come after the paragraph, heading, list item text or table that names it, once per text, and not for an image the text embeds. Fenced code, the intent, design approvals and backlog texts SHALL get none.

#### Scenario: Image paths in text add named image blocks once

- **WHEN** the text ``Saved to /tmp/a_b.png.``, then the list items `` `/tmp/my shot.png` `` and `[x](/tmp/c.gif)`, then a fence with `/tmp/d.png`, then `Again /tmp/a_b.png`, `![E](/tmp/e%20f.png)` and `` `/tmp/e f.png` `` as paragraphs, is parsed as a reply
- **THEN** a named image block for `/tmp/a_b.png` follows the first paragraph, one for `/tmp/my shot.png` the first item, one for `/tmp/c.gif` the second item, there is one image block for `e f.png`, not named, and there is no other image block
- **AND** every paragraph, item and code block is the same as without image paths, and the same text parsed as an intent has only the embedded image
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown image_paths_in_text_add_named_image_blocks_once`

### Requirement: The core runs the full-screen viewer

`OpenImage` with an entry and a key SHALL open the viewer on that image. The viewer SHALL list the loaded transcript's images in order, each once per entry, without diagrams and failed images. A change of the list SHALL NOT move the user's place. When the current image fails, the viewer SHALL go to the next one in the direction of the last swipe, else the other way, else close. The current image SHALL load first, then its neighbours. Leaving the thread SHALL close the viewer.

#### Scenario: The viewer lists the thread's images, keeps its place and skips a failed one

- **WHEN** thread T holds a user entry with the attachments a1 and a2 and the path `/tmp/p.png`, a reply with a diagram and `![](/tmp/q.png)`, a question record whose loaded section shows `/tmp/r.png`, and a reply that shows `/tmp/p.png` again, and the shell opens `/tmp/p.png` of the last reply
- **THEN** the viewer lists a1, a2, p, q, r and p, its place is the last one, and the core asks for that p and then for r, before images the shell asked for earlier
- **WHEN** a new reply with `/tmp/s.png` arrives
- **THEN** s is last in the list and the place is unchanged
- **WHEN** the shell swipes to r and `/tmp/r.png` is missing
- **THEN** the list has no r and the place is q
- **WHEN** the shell sends `CloseViewer`
- **THEN** there is no viewer
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core viewer the_viewer_lists_the_threads_images_keeps_its_place_and_skips_a_failed_one`

### Requirement: The viewer reaches images that are not loaded yet

While the viewer's place is one of its first two images and the thread has older entries, the core SHALL ask for older entries, again and again until an image comes or the start is reached. While the viewer is open, the core SHALL ask for the texts of question records it does not have, one at a time, nearest to the place first. The viewer SHALL say when it loads older entries.

#### Scenario: Older images and closed question cards join the viewer by themselves

- **WHEN** the loaded entries have one image and a closed question record with one unloaded section, and the shell opens that image
- **THEN** the core asks for older entries and for that section
- **WHEN** the section's text names an image, the next older page has no image, and the page after that has three
- **THEN** the core asked for both pages without another event of the shell, the viewer lists the five images in transcript order with its place unchanged, and it asks for no further page
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core viewer older_images_and_closed_question_cards_join_the_viewer_by_themselves`

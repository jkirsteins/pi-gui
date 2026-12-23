## ADDED Requirements

### Requirement: A paired phone keeps its pairing on an incompatible desktop and recovers by itself

When a phone with saved credentials gets an incompatible reply, the core SHALL show incompatible with both ranges, keep its credentials, keep the relay socket open and start no retry. The view SHALL keep the last thread list and transcript, stale and read-only. After the next `online` presence it SHALL run a new handshake, as after any `online` presence. A pairing attempt (no saved credentials) that gets an incompatible reply SHALL still close the socket, as today.

#### Scenario: A phone older and a phone newer than the desktop both get the update screen, and recover when the desktop is compatible again

- **WHEN** in two runs a paired core is online with thread T open and a snapshot that shows T's transcript, the relay sends `offline` presence, and then `online` presence for a restarted fake desktop with the same keys and registry whose versions are (a) 5 to 5, a desktop newer than the phone, and (b) 0 to 0, a desktop older than the phone
- **THEN** the desktop refuses the handshake as incompatible, and the core's state is incompatible with the phone range `SUPPORTED_VERSIONS` and the desktop range of that run
- **AND** the banner is "Update needed" with the detail (a) "Update this app. It speaks protocol 1 to 4, and the desktop speaks 5 to 5." and (b) "Update pi-gui on your Mac. This app speaks protocol 1 to 4, and the desktop speaks 0 to 0.", with the numbers 1 and 4 taken from `SUPPORTED_VERSIONS`, and the tone error
- **AND** the screen is threads, the view keeps the thread list and T's transcript and is stale, and every composer action is disabled
- **AND** the core requests no socket close and no new socket, also when the shell then reports foreground, and it neither writes nor deletes storage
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

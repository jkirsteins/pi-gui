# thread-cache Specification

## Purpose

TBD - created by archiving change instant-thread-open-from-cache. Update Purpose after archive.

## Requirements

### Requirement: A viewed thread opens at once from the core's cache

The shared client core SHALL keep, in memory only, the transcript and the draft of the open thread and of the 10 threads viewed before it, on both surfaces. Opening a thread it holds SHALL show that thread's rows and draft at once, before the host answers, and SHALL then take the host's answer. A thread SHALL enter the cache only once the host answered for it.

#### Scenario: A viewed thread shows its cached rows and draft while the host holds the open

- **WHEN** a surface (the phone core or the window core, driven by the shared suite against the fake host of `pi-client-core`) opens thread "t1", the host answers with the rows "a", "b" and "c", the user types "draft one", the surface opens "t2" and the host answers with the row "x", and then the surface opens "t1" again while the fake host holds the open
- **THEN** before the host answers, the surface shows the rows "a", "b" and "c", its composer text is "draft one", and it is not loading
- **AND** after the host answers with the rows "a", "b", "c" and "d" and the draft the surface last saved for "t1", the surface shows those four rows and its composer text is still "draft one"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_held_open_shows_the_cached_rows_and_draft && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_held_open_shows_the_cached_rows_and_draft`

### Requirement: A thread that is not cached opens with a loading state and takes typing

When a surface opens a thread the core does not hold, the core SHALL mark the thread loading until the host's first answer for it arrives, and SHALL show no rows of another thread. The composer SHALL take typed text at once, and the host's answer SHALL NOT replace that text.

#### Scenario: A cold open shows loading and keeps the text typed during it

- **WHEN** a surface opens thread "t3", which it never opened before, while the fake host holds the open, and the user types "hi"
- **THEN** before the host answers, the surface shows no rows, it is loading, and its composer text is "hi"
- **AND** after the host answers with the rows "p" and "q" and an empty draft, the surface shows "p" and "q", it is not loading, and its composer text is still "hi"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_cold_open_shows_loading_and_keeps_typed_text && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_cold_open_shows_loading_and_keeps_typed_text`

### Requirement: The cache keeps only the 10 threads viewed before the open one

When a thread is opened and the core then holds more than 10 threads besides the open one, the core SHALL drop the transcript and the draft of the thread viewed least recently.

#### Scenario: The twelfth open drops the first threads and keeps the last ten

- **WHEN** a surface opens the threads "t1" to "t12" one after another, the host answers each open with one row named after the thread, and the user types a draft named after the thread in each, for example "draft t5" in "t5"; then the surface opens "t1" and then "t3", while the fake host holds both opens
- **THEN** while held, "t1" shows no rows, it is loading, and its composer text is empty
- **AND** while held, "t3" shows the row "t3", it is not loading, and its composer text is "draft t3"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_the_cache_keeps_the_ten_threads_viewed_before_the_open_one && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_the_cache_keeps_the_ten_threads_viewed_before_the_open_one`

#### Scenario: A reopened thread keeps its place in the cache before the host answers

- **WHEN** a surface opens the threads "t1" to "t11" one after another and the host answers each open with one row named after the thread; then the surface opens "t1" again while the fake host holds that open, and never releases it; then the surface opens "t12" and the host answers; then the surface opens "t1" and then "t2" while the fake host holds both opens
- **THEN** while held, "t1" shows the row "t1" and is not loading
- **AND** while held, "t2" shows no rows and is loading
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_a_reopened_thread_keeps_its_place_before_the_host_answers && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_a_reopened_thread_keeps_its_place_before_the_host_answers`

### Requirement: The window core keeps a newer local draft over an older host draft

When main's draft arrives after a window open, the core SHALL show it only if it holds no newer text for the thread: no typing since the click, none in an earlier unanswered open, no unconfirmed save. Else it SHALL keep its text; typed text gets main's non-empty draft and a new line in front if the composer was empty at the open, caret at the end. The kept text SHALL be saved. An answer to a left open SHALL merge and save that open's typed text.

#### Scenario: Text typed during a left open, and an edit whose save is in flight, survive main's older draft

- **WHEN** core tests drive the window client, in the cases (a) to (f): (a) the window opens Bravo with main's draft not known yet, the user types "typed", the window opens Alpha before main answers, opens Bravo again, and main answers with "saved B"; (b) main holds "old A" for Alpha, the user types "unsaved A", the window opens Bravo (which sends the save of "unsaved A"), opens Alpha again before that save ended, and main answers with "old A"; (c) as in (a) up to opening Alpha, and then main's answer to the Bravo selection arrives with "saved B"; (d) as in (b) up to opening Bravo, and then the Bravo selection fails, so the window shows Alpha again with main's draft "old A" while the save of "unsaved A" has not ended; (e) the user types "A was saved" in Alpha, the window opens Bravo (which sends that save), main ends the save with an answer for the window's current thread Bravo, another window clears Alpha's draft, and the window opens Alpha again and main answers with an empty draft; (f) as in (e), but the window opens Alpha again before the save of "A was saved" ends, the save then ends, and main answers the Alpha selection with an empty draft
- **THEN** in (a) the composer shows "saved B", a new line and "typed", and the debounce timer then saves that text for Bravo
- **AND** in (b) the composer still shows "unsaved A", and no second save of "unsaved A" is sent
- **AND** in (c) the next call into the draft core returns a save of "saved B", a new line and "typed" for Bravo, and the composer still shows Alpha's text
- **AND** in (d) the composer shows "unsaved A"
- **AND** in (e) the composer shows an empty text and no save is armed
- **AND** in (f) the composer shows an empty text and no save is armed
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-wasm draft_open typing_during_a_left_open_is_kept_and_saved && node scripts/check-cargo-test.mjs pi-client-wasm draft_open a_reopen_while_a_save_is_in_flight_keeps_the_newer_text && node scripts/check-cargo-test.mjs pi-client-wasm draft_open a_left_open_is_resolved_by_its_own_answer && node scripts/check-cargo-test.mjs pi-client-wasm draft_open a_failed_selection_keeps_the_newer_text && node scripts/check-cargo-test.mjs pi-client-wasm draft_open a_save_answered_for_another_thread_counts_as_saved && node scripts/check-cargo-test.mjs pi-client-wasm draft_open a_save_confirmed_during_a_reopen_counts_as_saved`

### Requirement: A phone snapshot of the open thread merges into the rows shown

On the phone, a snapshot page for the open thread SHALL keep the rows held before the page's first index and replace the rest, when the page starts at or before the end of the rows held; a page after that end SHALL replace all rows. An older page asked for before the snapshot SHALL be asked for again. A snapshot without a page SHALL keep the rows. Opening a thread, or opening the open thread again, SHALL NOT clear its rows.

#### Scenario: A resync keeps the older pages, asks again for a page in flight, and a page after a gap replaces the rows

- **WHEN** the phone opens thread T and the desktop answers with a snapshot whose page holds entries 100 to 149, the user loads the older page 50 to 99, and a snapshot for T arrives whose page holds entries 110 to 159, with a new text for entry 140; then the user asks for the page before 50, and before the desktop answers, a snapshot for T arrives whose page holds entries 120 to 169; and then a snapshot for T arrives whose page holds entries 300 to 349
- **THEN** after the first of these snapshots, the thread view shows entries 50 to 159, entry 140 has its new text, and older entries are available
- **AND** after the second, the phone sends a second `page_request` for T before 50, and when the desktop answers it with entries 0 to 49, the view shows entries 0 to 169 and is not loading older entries
- **AND** after the third, the thread view shows entries 300 to 349 and no other entry
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror snapshot_keeps_older_pages_and_replaces_rows_after_a_gap`

### Requirement: Phone rows the desktop has not confirmed are marked refreshing

The phone core SHALL mark the thread view `refreshing` while it shows rows of the open thread that no desktop page confirmed since the thread opened, since the session began, or since a snapshot listed the thread without its page. For such a snapshot the core SHALL keep the rows, mark them refreshing, and send `subscribe` for the thread again after 2 seconds, until a page arrives.

#### Scenario: A snapshot without the open thread's page keeps the rows refreshing and asks again

- **WHEN** the phone shows thread T with rows from a snapshot, the socket closes, the phone reconnects, and the desktop's first snapshot of the new session lists T but carries no page for it
- **THEN** the thread view still shows T's rows, it is refreshing, not loading, and not stale
- **AND** after the 2 second timer, the phone sends `subscribe` for T, and after a snapshot with T's page the view is not refreshing
- **AND** when then, in the same session, a change with a sequence gap makes the phone send `subscribe` for T and the answering snapshot lists T without its page, the view still shows T's rows, is refreshing, and after 2 seconds the phone sends `subscribe` for T again
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror a_snapshot_without_the_open_page_keeps_rows_refreshing_and_asks_again`

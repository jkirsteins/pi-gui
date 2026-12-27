## ADDED Requirements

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

### Requirement: A phone snapshot of the open thread merges into the rows shown

On the phone, a snapshot whose transcript page is for the open thread SHALL keep the rows held before the page's first index and replace the rows from that index on with the page, when the page starts at or before the end of the rows held. When the page starts after the end of the rows held, the page SHALL replace all rows. A snapshot without a transcript page SHALL leave the rows as they are. Opening a thread SHALL NOT clear the rows the core holds for it.

#### Scenario: A resync keeps the older pages, and a page after a gap replaces the rows

- **WHEN** the phone opens thread T and the desktop answers with a snapshot whose page holds entries 100 to 149, the user loads the older page 50 to 99, and a snapshot for T arrives whose page holds entries 110 to 159, with a new text for entry 140; and then a snapshot for T arrives whose page holds entries 300 to 349
- **THEN** after the first of these snapshots, the thread view shows entries 50 to 159, entry 140 has its new text, and older entries are available
- **AND** after the second, the thread view shows entries 300 to 349 and no other entry
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror snapshot_keeps_older_pages_and_replaces_rows_after_a_gap`

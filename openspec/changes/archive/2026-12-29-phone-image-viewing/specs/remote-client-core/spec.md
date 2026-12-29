## MODIFIED Requirements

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

## ADDED Requirements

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

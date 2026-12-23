## ADDED Requirements

### Requirement: Transcript entries carry image attachments, the tool call and the worked time

The projection SHALL give a user entry the names of its image attachments, a tool entry its tool name and whether it failed, and the entry the window draws its "Worked for" marker above the window's duration in milliseconds. A change SHALL be sent when only one of these fields changes.

#### Scenario: Entries carry attachment names, the tool call and the worked time

- **WHEN** the projection gets an idle thread's transcript holding: a user message "look" at 10:00:00 with an image attachment named "a.png", an image attachment with no name and a file attachment; a tool row "Read a.ts" of the tool "read" with status success at 10:00:20; a tool row "Ran tests" of the tool "bash" with status error at 10:00:40; an assistant message "Done" at 10:02:05; a user message "next" at 10:03:00 and an assistant message "ok" at 10:03:10
- **AND** the same transcript for a running thread
- **AND** a phone view with the idle thread open gets a state where only the status of "Ran tests" changed from running to error
- **THEN** the idle thread's entry 0 has `images` "a.png" and "Attachment 2", entry 1 has `tool` read, not failed, entry 2 has `tool` bash, failed, entry 3 has `worked_ms` 125000, entry 5 has `worked_ms` 10000, and no other entry has `images`, `tool` or `worked_ms`
- **AND** in the running thread entry 3 has `worked_ms` 125000 and entry 5 has none, because its turn still runs
- **AND** the phone view sends a `state_change` whose transcript holds entry 2 with `tool` bash, failed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "entries carry attachment names, the tool call and the worked time"`

### Requirement: The desktop sends the open thread's images in pages and refuses all others

The desktop SHALL answer an `image_request` for the subscribed thread with pages of the image, each message at most 65519 bytes, or with `image_missing`, and SHALL ignore one for another thread. It SHALL send only an image attachment of a projected user entry, or a local image file that the open thread's projected text names. Both SHALL be at most 4194304 bytes and start with a PNG, JPEG, GIF or WebP signature; a file SHALL also have an image extension and be a regular file.

#### Scenario: Image requests get pages of the open thread's images and image_missing for everything else

- **WHEN** a phone view is subscribed to thread T, whose user entry 0 has a 150000-byte PNG attachment, whose assistant entry 1 names, as markdown images, a 100000-byte PNG file `shot.png`, a 5000000-byte PNG file `big.png`, a text file `fake.png`, a folder `folder.png` and a missing `gone.png`, all in a temporary folder, and whose open question record's section names a 2000-byte JPEG file `note.jpg` in that folder
- **AND** the phone sends `image_request` for attachment 0 of entry 0, the file `shot.png` and the file `note.jpg`, each from offset 0 and then from each next offset until `total`
- **AND** the phone sends `image_request` for attachment 0 of entry 1, attachment 1 of entry 0, the files `big.png`, `fake.png`, `folder.png` and `gone.png`, a PNG file `other.png` in that folder that no entry names, the path `//host/share/x.png`, `shot.png` from an offset past its size, and `shot.png` for another thread
- **THEN** the pages of each of the first three images join to exactly its bytes, each page's `total` is that byte count, and each page message is at most 65519 bytes as UTF-8 JSON
- **AND** every request of the second group gets one `image_missing` naming the same image, except the request for another thread, which gets no answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-images.spec.ts -g "image requests get pages of the open thread's images and image_missing for everything else"`

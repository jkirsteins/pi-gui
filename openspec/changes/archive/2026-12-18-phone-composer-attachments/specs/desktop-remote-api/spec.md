## ADDED Requirements

### Requirement: The desktop puts phone uploads back together and checks them like its composer

The desktop SHALL put each phone upload together from its chunks, acknowledge every 8th chunk, and answer each upload once. Images SHALL pass the desktop composer's own checks (type, 10 MB, 30 MB together, 8192 pixels) and files SHALL be at most 25 MB. A refused upload SHALL get an error that names it and the reason, in the composer's words where it has them, and the desktop SHALL keep and write nothing for it. Details are in design.md, decision 3.

#### Scenario: Uploads are put back together and checked like the composer, and an invalid one leaves nothing

- **WHEN** a phone view with a fake host that has the idle thread "ws:idle" and the archived thread "ws:gone", an upload folder in a temporary folder, and a size reader that gives 100 by 100 pixels except 8193 by 10 for bytes the test marks
- **AND** the phone sends `upload_start` for "c1-0", command "c1", thread "ws:idle", kind image, name "a.png", and the size of a PNG of 960000 bytes, then its 20 chunks of 48000 bytes
- **THEN** the view sends `upload_ack` for "c1-0" with 384000 bytes after chunk 8 and with 768000 bytes after chunk 16, then `upload_result` for "c1-0" with `ok` true, and no other message
- **WHEN** the phone sends, each under its own upload id, an image whose bytes start like a HEIC file, an image of 10485761 bytes, three images of 10485760 bytes for command "c2" followed by a fourth of 12 bytes, a marked image, a file of 26214401 bytes, a chunk at the wrong offset, a chunk whose data is not base64, a chunk that passes the declared size, an upload for an unknown thread and one for "ws:gone"
- **THEN** the first three images of "c2" each get `upload_result` with `ok` true
- **AND** every other upload gets one `upload_result` with `ok` false and, in that order, the error "<name>: Image type is not supported. Use PNG, JPEG, GIF or WebP.", "<name>: Image is larger than 10 MB.", for the fourth image of "c2" "<name>: Images together are larger than 30 MB.", "<name>: Image is larger than 8192 pixels.", "<name>: File is larger than 25 MB.", three times "<name>: The upload was interrupted. Send again.", "<name>: Unknown thread" and "<name>: The thread is archived"
- **AND** an `upload_start` whose id is "a/b" gets no answer
- **AND** after all of this, the upload folder holds no file
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-uploads.spec.ts -g "uploads are put back together and checked like the composer, and an invalid one leaves nothing"`

### Requirement: Phone files are saved in the desktop's data folder with safe names when their message is sent

A phone file SHALL be saved under `remote-uploads/<thread folder>/` in the desktop's data folder only when its message is handled, with a safe name that never replaces a file, and SHALL become a file attachment like one added on the desktop. Until then it waits in `remote-uploads/.incoming/`. Dropped and disconnected uploads SHALL leave no file. Nothing SHALL be written outside `remote-uploads`. Details are in design.md, decision 5.

#### Scenario: Phone files land in the thread's folder with safe, unique names only when the message is sent

- **WHEN** the phone view completes, for command "c1" and thread "ws:idle", file uploads named `../../evil.txt`, `notes.txt`, `notes.txt`, `a/b\c:d.txt`, `..`, `.hidden` and a name of 300 characters that ends in ".md"
- **THEN** the folder `remote-uploads/ws_idle` does not exist yet
- **WHEN** the attachments of command "c1" are taken for "ws:idle" with those seven upload ids
- **THEN** `remote-uploads/ws_idle` holds exactly "evil.txt", "notes.txt", "notes (2).txt", "c_d.txt", "attachment", "hidden" and one name of at most 100 characters that ends in ".md", each with the bytes of its upload
- **AND** the seven attachments come in the order of the ids, each of kind file with the MIME type "application/octet-stream", its file's absolute path, the file's name and its byte count
- **AND** taking the same ids again gives the error "An attachment is missing. Send again."
- **WHEN** a file upload for command "c2" completes and then an `upload_start` for command "c3" arrives
- **THEN** the waiting file of "c2" is gone
- **WHEN** a file upload for "c3" completes and the view is disposed
- **THEN** `remote-uploads/.incoming` holds no file, and nothing outside `remote-uploads` was written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-uploads.spec.ts -g "phone files land in the thread's folder with safe, unique names only when the message is sent"`

### Requirement: A phone message with attachments takes the desktop composer's path

A phone `send`, `steer` or `queue` MAY name attachments, and then its text MAY be empty. Main SHALL check it as before, take its attachments, and hand text and attachments to the thread like a desktop composer submit, with the same delivery mode and marked as sent from the phone. A command naming an attachment that is missing, not its own, used already or listed twice SHALL get `ok` false and change nothing.

#### Scenario: A phone message with attachments takes the window's path

- **WHEN** a conversation owner on a fake store that records the driver's calls runs the phone command handler with a phone uploads store holding, for command "c1" and the idle thread, the complete PNG "a.png" and the file "n.txt"
- **AND** the phone sends the command "c1" with `send`, the text "" and the attachments "c1-0" and "c1-1"
- **THEN** it gets `ok` true, and the driver gets one user message for the idle thread with an image attachment "a.png" of MIME type "image/png" with the PNG's bytes as base64, then a file attachment whose path is `remote-uploads/ws_idle/n.txt` under the upload folder, marked as sent from the phone
- **AND** that call equals the driver call of a window composer submit of "" with the same two attachments, apart from the phone mark
- **WHEN** the phone sends, for the running thread, `steer` "s" with one image attachment and `queue` "q" with one file attachment
- **THEN** the driver's queued messages hold "s" as a steer and "q" as a follow-up, each with its attachment and marked as sent from the phone, the same as the window's queued messages for the same text and attachments apart from the mark
- **WHEN** the phone sends commands that name an unknown upload id, an upload of another command, an upload twice, the used id "c1-0" again, and `send` with the text "" and no attachment
- **THEN** each gets `ok` false with a non-empty error, and the driver gets no further call
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a phone message with attachments takes the window's path"`

## Why

The phone's composer can only send text. The desktop composer also takes images and files. The user asked on 2026-12-17 for the two composers to match: attach images and files on the phone and send them to a thread, like on the desktop.

This is TASK-360.34, part of the iOS epic TASK-360. The epic MVP left attachments out; the user has now asked for them. It builds on TASK-360.32 (composer polish) and TASK-360.33 (image transfer from the desktop to the phone, protocol version 2).

## What Changes

- **Protocol version 3.** Four new messages carry an attachment from the phone to the desktop: `upload_start`, `upload_chunk` (base64 bytes, 48000 bytes per chunk, so each frame stays under the 64 KB limit), `upload_ack` and `upload_result`. `send`, `steer` and `queue` get an optional list of attachment ids. A phone sends uploads only on a version 3 session. An older desktop or phone keeps working on version 2 or 1, and the phone then offers no attach button.
- **Desktop.** The desktop puts the chunks back together and checks each attachment with the desktop composer's own checks: images must be PNG, JPEG, GIF or WebP, at most 10 MB each, at most 30 MB together, at most 8192 pixels per side. Files may be up to 25 MB. An invalid attachment gets an error that names the reason, and nothing is kept or written. When the message arrives, the desktop saves each file under pi-gui's data folder, in `remote-uploads/<thread>/`, with a safe name that does not overwrite another file. The message then goes to the thread on the same path as a desktop composer message with attachments, marked as sent from the phone. This works for send, steer and queue.
- **Phone core.** The Rust core holds the composer's attachments and their bytes, uploads them one by one when the user sends, and then sends the message with their ids. It paces the upload: one frame every 50 ms at most and at most 32 chunks the desktop has not acknowledged. This keeps the phone far under the relay's limit (a burst of 100 frames, then 50 frames per second), also after a network stall. It shows upload progress and every failure in the composer view.
- **iOS app.** The composer's attach button opens a menu: Photo Library, Take Photo, Choose File. The composer shows images as thumbnails and files as chips, each with a remove button. HEIC photos and camera shots are turned into JPEG on the phone, and a picked file is read only up to 25 MB and one byte. That logic is plain Swift with a focused Swift test. The composer shows progress while it uploads. One focused UI test checks the attachments, the remove buttons, the attach menu and the progress line, using the composer's existing test seam.

Not changing: the desktop composer, how pi receives attachments, and the window's transcript. Nothing is written into a repository or a worktree. Removing old uploads from the data folder is a separate backlog task.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 3 with the upload messages and attachment ids on send, steer and queue.
- `desktop-remote-api`: the desktop receives uploads, checks them like its composer, saves phone files in its data folder, and sends a phone message with attachments on the composer's path.
- `remote-client-core`: composer attachments, paced uploads with progress, and failures.
- `ios-app`: the attach menu and pickers, the conversion of picks into attachments, thumbnails and file chips with remove buttons, and the upload progress line.

## Impact

- `crates/pi-remote-protocol`: `envelope.rs`, `lib.rs`, the generated TypeScript and Swift types, `README.md`, tests.
- `apps/desktop`: new `electron/remote/phone-uploads.ts`; `phone-view.ts`, `phone-commands.ts`, `electron/ipc/request-validation.ts`, `electron/ipc/composer-attachment-pixels.ts` (one new export), `electron/application/app-store.ts` (`submitPhoneMessage`), `electron/main.ts` (wiring), unit tests.
- `crates/pi-remote-core`: new `src/uploads.rs`; `app.rs`, `connection.rs`, `demo.rs`, `effects.rs`, `images.rs`, `lib.rs`, `view.rs`, tests. The core's Swift bindings are generated at build time and are not checked in.
- `apps/ios`: `Pi/Views/ComposerBar.swift` (attach menu, test seam values), `Pi/Theme/Theme.swift` (new tokens), new `Pi/Views/ComposerAttachments.swift` and `Pi/Shell/AttachmentReader.swift`, `project.yml` (camera usage text, the reader compiled into the UI test target too), `Pi/Info.plist`, new `PiUITests/AttachmentReaderTests.swift`, `PiUITests/DemoTests+Composer.swift`.

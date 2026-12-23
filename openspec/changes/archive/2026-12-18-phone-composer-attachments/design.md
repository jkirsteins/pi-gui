## Context

See proposal.md for why. The code this change touches, as it is today:

- **Protocol** (`crates/pi-remote-protocol`): `SUPPORTED_VERSIONS` is 1 to 2. Version 2 added the image messages (TASK-360.33), with `IMAGES_SINCE_VERSION` and `MAX_IMAGE_BYTES` in `lib.rs`. `Session::encrypt` refuses a message whose JSON is over `MAX_PLAINTEXT` (65519 bytes). A peer that gets a frame it cannot decode drops the session, so a new `Message` variant needs a new version (README, "How the envelope grows"). `ThreadAction::Send`, `Steer` and `Queue` carry only `text`.
- **Relay** (`apps/relay/src/limits.ts`, `worker.ts`): every frame, text or binary, spends one token of a bucket with `RATE_BURST` 100 and `RATE_PER_SECOND` 50, shared by every connection of one phone device. An empty bucket closes the socket with 4429. A frame over `MAX_FRAME_BYTES` (65535) closes it with 4413.
- **Desktop** (`apps/desktop/electron/remote/`): the bridge hands every decrypted message to main as JSON (`crates/pi-remote-node/src/bridge.rs`). `PhoneView.receive` handles `subscribe`, `page_request`, `section_request`, `image_request` and `command`. `handlePhoneCommand` checks a command with `expectPhoneCommand` (`electron/ipc/request-validation.ts`) and calls `host.submit(ref, text, deliverAs)`, which is `store.submitPhoneMessage`. That calls `conversationOwner.submitComposerToSession(ref, text, [], { deliverAs, userSubmit: true, allowCommands: false, sentFrom: "phone" })`: the attachments argument already exists and is always empty.
- **Desktop composer checks** (`apps/desktop/contracts/composer-attachments.ts`): `SUPPORTED_COMPOSER_IMAGE_TYPES` (PNG, JPEG, GIF, WebP), `COMPOSER_IMAGE_MAX_BYTES` (10 MB), `COMPOSER_IMAGE_MAX_BYTES_TOTAL` (30 MB), `COMPOSER_IMAGE_MAX_DIMENSION` (8192), the `...LimitError` functions and their messages, and `acceptComposerAttachments`. Pixels are read with Electron's `nativeImage` (`electron/ipc/composer-attachment-pixels.ts`, `main.ts` `readComposerImageAttachment`); when `nativeImage` cannot read the image, the pixel check is skipped. A desktop file attachment is a path: `{ id, kind: "file", name: basename, mimeType: "application/octet-stream" for every non-image, fsPath, sizeBytes }` (`main.ts` `readComposerAttachment`, `mimeTypeForPath`).
- **Core** (`crates/pi-remote-core`): `act()` sends `send`, `steer` and `queue` through `send_command`, which takes the next id `c<n>`. `images.rs` fetches images one at a time with `image_request`. `session_end()` runs whenever the session goes. The test `Shell` (`tests/common/mod.rs`) resolves timers on a simulated clock and logs every text and binary frame.
- **iOS**: `ComposerBar.swift` has a disabled "+" button with the identifier `composer-attach`, and a DEBUG seam, `seamed()`, that changes the drawn composer view from the `PI_TEST_COMPOSER` environment value ("stale", "pending", "many-options"). `CoreShell` caches every image effect's bytes by key and has `image(_ key:)`. The Xcode project has the targets `Pi` and `PiUITests` only. The epic rule of 2026-12-17 allows one focused simulator test per scenario through `ios.mjs test --only`.

Goals: the backlog criteria of TASK-360.34, with the decisions the user made in discuss (see the brief: phone files in pi-gui's data folder, 25 MB per file, the composer's image checks reused, HEIC turned into JPEG on the phone, paced uploads, cleanup out of scope).

Non-goals: everything under "Left out".

## Spikes

All spikes ran outside the worktree, in `/tmp/spike-360-34/`.

| #   | Question                                                                                                                                                                                                                  | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Does a 48000-byte chunk fit one frame? (`size.mjs`)                                                                                                                                                                       | The JSON of `upload_chunk` with 48000 bytes as base64, a 64-character id and the offset 26214400 is 64139 bytes, 1380 under the 65519-byte plaintext limit. The largest chunk that fits with that id is 49035 bytes. An `upload_start` with a 128-character command, a 512-character thread and a 1020-byte name is 1836 bytes.                                                                                                                                  |
| 2   | What are the relay's real limits?                                                                                                                                                                                         | `apps/relay/src/limits.ts`: `RATE_BURST` 100, `RATE_PER_SECOND` 50, `MAX_FRAME_BYTES` 65535. `worker.ts` `spend()` charges every frame, the text heartbeat "ping" included, before it routes it, and one phone device shares one bucket.                                                                                                                                                                                                                         |
| 3   | Does the pacing keep a 25 MB upload under the limit? (`bucket.mjs`, a token bucket fed by a model of the phone: one upload frame per 50 ms tick, at most 32 chunks not acknowledged, an ack per 8 chunks, a ping per 5 s) | Round trip 40 ms: 553 frames in 27.3 s, lowest bucket 98 of 100. Round trip 300 ms: 27.6 s, lowest 98. Round trip 1500 ms: 33.9 s, lowest 98. Round trip 40 ms with a 10-second stall whose frames all arrive at its end: 36.0 s, lowest 70. With image requests at one per round trip alongside: 40 ms round trip, lowest 97; 25 ms round trip (40 image requests per second), **cut off**. So the core holds image requests while an upload runs (decision 6). |
| 4   | Can a file name be claimed without replacing a file?                                                                                                                                                                      | `fs.link(staged, target)` fails with `EEXIST` when `target` exists, and leaves the existing file unchanged. On success the file appears at once and whole. Tested on APFS.                                                                                                                                                                                                                                                                                       |
| 5   | Does the composer path already take phone attachments? (read `electron/conversation/app-store-composer.ts`)                                                                                                               | Yes. `submitComposerToSession` with `sentFrom: "phone"` sets `keepsComposer`, so it never touches the desktop composer. Idle: `sendMessageToSession` passes the attachments to the optimistic transcript row and to `driver.sendUserMessage`. Running: `buildQueuedComposerMessage` keeps them on the queued steer or follow-up. The window's `submitComposer` accepts an empty text when there are attachments (line 594).                                      |
| 6   | Can the unit lane read pixels with `nativeImage`?                                                                                                                                                                         | No. The unit lane runs in Node through Playwright, without Electron, and `electron/remote/` modules do not import `electron` (only `bridge-process.ts` and `remote-identity.ts`, which no unit test loads). So the pixel reader is passed in (decision 4); main passes the composer's own reader.                                                                                                                                                                |
| 7   | Does the bridge filter messages?                                                                                                                                                                                          | No. `bridge.rs` passes every message that decrypts to main. A frame that does not decode drops the session, which is why the phone must check the version (decision 1).                                                                                                                                                                                                                                                                                          |
| 8   | Desktop unit tests run here?                                                                                                                                                                                              | Not run: the worktree has no `node_modules`, and the designer does not install into the worktree. The implementer runs them.                                                                                                                                                                                                                                                                                                                                     |
| 9   | Can the phone turn HEIC into JPEG without UIKit, on the simulator too? (`heic/conv.swift`, `heic/sim.swift`)                                                                                                              | Yes. ImageIO decodes a `sips`-made HEIC (type `public.heic`, 8 by 6) and encodes it as JPEG (`FF D8 FF`) on macOS, and the same binary built for `arm64-apple-ios18.0-simulator` does it inside the booted simulator (`simctl spawn`). `UIImage.jpegData(compressionQuality:)` also gives `FF D8 FF` there. `UTType(filenameExtension: "heic")` conforms to `.image`; `pdf` does not. Bytes that are not an image give an image source with 0 images.            |
| 10  | Can the test make its own HEIC? (`heic/enc.swift`)                                                                                                                                                                        | Yes. `CGImageDestination` for `UTType.heic` finalizes in the simulator and gives 467 bytes starting `00 00 00 24 66 74 79 70 68 65 69 63` (`ftypheic`). No binary fixture is needed.                                                                                                                                                                                                                                                                             |

## Decisions

1. **Protocol version 3.** `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 3 }`. New in `lib.rs`: `UPLOADS_SINCE_VERSION: u16 = 3`, `MAX_UPLOAD_BYTES: u32 = 26_214_400`, `UPLOAD_CHUNK_BYTES: u32 = 48_000`, `UPLOAD_ACK_EVERY: u32 = 8`, each with a doc comment. The phone sends an upload message or a non-empty `attachments` list only on a session of version 3 or higher, so an older desktop never sees one. The desktop sends `upload_ack` and `upload_result` only as answers. The README's `### Projection` section names the four messages, says they need version 3, and describes decisions 2, 5 and 6 in a short list; the README test's `PROJECTION_NAMES` gains the four names.

2. **Envelope types** (`envelope.rs`, `#[typeshare]`, doc comments on every item):

   ```rust
   #[serde(rename_all = "snake_case")]
   pub enum UploadKind { Image, File }

   // ThreadAction::Send, Steer and Queue each gain, after `text`:
   #[serde(default, skip_serializing_if = "Vec::is_empty")] attachments: Vec<String>,

   // Message gains, at the end:
   UploadStart { upload: String, command: String, thread: String, kind: UploadKind, name: String, size: u32 },
   UploadChunk { upload: String, offset: u32, data: String },          // data: standard base64 with padding
   UploadAck { upload: String, received: u32 },                        // bytes received so far
   UploadResult { upload: String, ok: bool,
       #[serde(default, skip_serializing_if = "Option::is_none")] error: Option<String> },
   ```

   Export `UploadKind` from `lib.rs`. Every `ThreadAction::Send { text }`, `Steer { text }` and `Queue { text }` in the workspace gets `attachments: Vec::new()` (or `..` in patterns). The exact JSON the test `upload_messages_have_the_documented_json_and_the_largest_chunk_fits_one_frame` (new `crates/pi-remote-protocol/tests/uploads.rs`) round-trips:

   - `{"type":"upload_start","content":{"upload":"c1-0","command":"c1","thread":"t","kind":"image","name":"a.png","size":100000}}`
   - `{"type":"upload_chunk","content":{"upload":"c1-0","offset":48000,"data":"AAEC"}}`
   - `{"type":"upload_ack","content":{"upload":"c1-0","received":384000}}`
   - `{"type":"upload_result","content":{"upload":"c1-0","ok":true}}`
   - `{"type":"upload_result","content":{"upload":"c1-1","ok":false,"error":"b.txt: File is larger than 25 MB."}}`
   - `{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"send","content":{"text":"","attachments":["c1-0","c1-1"]}}}}`
   - `{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"send","content":{"text":"hi"}}}}`

   The frame part of the test uses the `pair` helper of `tests/common` to open a phone and a desktop session. Regenerate the committed TypeScript and Swift with the crate's generator, and extend `generated_types_match_the_rust_envelope` with the new type names.

3. **Desktop: receiving uploads** (new `apps/desktop/electron/remote/phone-uploads.ts`). It never imports `electron`.

   ```ts
   export const PHONE_FILE_MAX_BYTES = 26_214_400; // same as MAX_UPLOAD_BYTES
   export const UPLOAD_ACK_EVERY = 8; // same as the crate's constant
   export const UPLOAD_INTERRUPTED = "The upload was interrupted. Send again.";
   export const ATTACHMENT_MISSING = "An attachment is missing. Send again.";
   export const UNSUPPORTED_IMAGE = "Image type is not supported. Use PNG, JPEG, GIF or WebP.";
   export const FILE_TOO_LARGE = "File is larger than 25 MB.";
   export type ImageSize = { readonly width: number; readonly height: number };
   export interface PhoneUploadsOptions {
     readonly root: string; // <data folder>/remote-uploads
     readonly snapshot: () => DesktopAppState;
     readonly measure: (bytes: Buffer) => ImageSize | undefined;
     readonly send: (message: Message) => void;
   }
   export class PhoneUploads {
     constructor(options: PhoneUploadsOptions);
     start(raw: unknown): void; // upload_start content
     chunk(raw: unknown): void; // upload_chunk content
     take(
       command: string,
       thread: string,
       ids: readonly string[],
     ): Promise<
       { readonly attachments: readonly ComposerAttachment[] } | { readonly error: string }
     >;
     dispose(): Promise<void>;
   }
   export function safeUploadName(name: string): string;
   export function threadFolderName(thread: string): string;
   ```

   State: at most one upload being received (`receiving`), and a list of complete uploads (`held`), all for one command. A held image keeps its finished `ComposerImageAttachment`; a held file keeps its sanitized name, size and the path of its waiting file.

   - **Ids.** An upload id matches `/^[A-Za-z0-9_-]{1,64}$/`. A `start` or `chunk` whose `upload` does not match gets no answer and changes nothing.
   - **Errors.** A failure sends `{ type: "upload_result", content: { upload, ok: false, error } }` with `error = cutChars(\`${name}: ${reason}\`, ERROR_MAX_CHARS)`, where `name` is the sanitized name (or "attachment" before the name is known), and forgets the upload.
   - **`start(raw)`.** In this order: check the shape (`command` a string of 1 to 128 characters, `thread` a non-empty string, `kind` "image" or "file", `name` a string, `size` an integer from 0); a bad shape fails with "Invalid upload". When `command` differs from the held uploads' command, drop all held uploads (decision 5). Drop `receiving`. Find the thread with `findSessionByKey(snapshot(), thread)`: none fails with "Unknown thread", `archivedAt` set fails with "The thread is archived". An image fails with `composerImageBytesLimitError(size)?.message`, then with `composerImageAggregateLimitError(heldImageBytes + size)?.message`, where `heldImageBytes` is `totalComposerImageBytes` of the held images. A file over `PHONE_FILE_MAX_BYTES` fails with `FILE_TOO_LARGE`. Then `receiving` is set; a size of 0 completes at once.
   - **`chunk(raw)`.** A chunk whose id is not the one being received is ignored: chunks the phone sent before it learned of a failure must not each get an answer. For the one being received, each of these fails with `UPLOAD_INTERRUPTED`: `offset` other than the bytes received, `data` not a string matching `/^[A-Za-z0-9+/]*={0,2}$/` with a length divisible by 4, decoded data that is empty while bytes are missing, or more bytes than `size` in total. Otherwise keep the bytes. When all bytes are in, complete. Else, after every `UPLOAD_ACK_EVERY`-th chunk of this upload, send `{ type: "upload_ack", content: { upload, received } }`.
   - **Completing an image.** `mime = sniffImageType(bytes.subarray(0, 12))`; when it is null or not a `mimeType` of `SUPPORTED_COMPOSER_IMAGE_TYPES`, fail with `UNSUPPORTED_IMAGE`. `measure(bytes)`; when it gives a size, fail with `composerImagePixelsLimitError(width, height)?.message`. Make `{ id: randomUUID(), kind: "image", name, mimeType: mime, data: bytes.toString("base64") }`, run `acceptComposerAttachments(heldImages, [it])` and fail with its error's message when it refuses. Hold it and send `upload_result` with `ok` true.
   - **Completing a file.** `mkdir(<root>/.incoming, { recursive: true })`, write the bytes to `<root>/.incoming/<randomUUID()>` with the flag `"wx"`, hold it and send `upload_result` with `ok` true. When the view was disposed or the upload was dropped during the write, delete the written file and send nothing.
   - **`dispose()`.** Forget `receiving`, delete every held file's waiting file, forget the held uploads, and ignore later calls.

4. **Pixel reader.** In `electron/ipc/composer-attachment-pixels.ts`, add `export function imageBufferSize(bytes: Buffer): { width: number; height: number } | undefined` (`nativeImage.createFromBuffer(bytes)`, undefined when empty, else `getSize()`), and make `nativeImageSize` call it. Main passes `imageBufferSize` as `measure`. The behaviour stays the composer's: no size means no pixel check.

5. **Desktop: saving files and taking attachments** (`PhoneUploads.take`).
   - Every id must be held, and its command and thread must equal the arguments; otherwise drop all held uploads of that command (deleting their waiting files) and return `{ error: ATTACHMENT_MISSING }`.
   - `folder = path.join(root, threadFolderName(thread))`, `mkdir(folder, { recursive: true })` only when there is a file.
   - In id order: an image gives its held attachment. A file claims a name: for `n` from 1 to 1000, the candidate is `safeName` for `n == 1` and `${stem} (${n})${ext}` after, with `ext = path.extname(safeName)` and `stem` the rest; `fs.link(waiting, path.join(folder, candidate))`; on `EEXIST` try the next `n`; on success `fs.unlink(waiting)`. The attachment is `{ id: randomUUID(), kind: "file", name: candidate, mimeType: "application/octet-stream", fsPath: path.join(folder, candidate), sizeBytes: size }`.
   - Then forget every held upload of that command; delete the waiting files of ones not named.
   - When any file operation throws, or no name is free after 1000, delete the files this call linked, drop the held uploads of the command, and return `{ error: "An attachment could not be saved." }`.
   - `threadFolderName(thread)`: replace every character outside `[A-Za-z0-9._-]` with `_`, then replace each leading `.` with `_`. "ws:idle" gives "ws_idle". A folder name never starts with a dot, so it never meets `.incoming`.
   - `safeUploadName(name)`: take the part after the last `/` or `\`; remove characters below U+0020 and U+007F; replace `:` with `_`; trim; remove leading dots and spaces (`/^[.\s]+/`); trim again. When it has more than 100 code points: keep `path.extname(result)` when that has at most 16 code points, cut the stem so the whole is 100 code points, and trim the stem's end. An empty result is "attachment". Images use the same function for their name.
   - Nothing is ever written outside `root`. The waiting files live in `<root>/.incoming`, the saved files in `<root>/<thread folder>`.

6. **Desktop: commands with attachments.**
   - `expectPhoneCommand`: for `send`, `steer` and `queue`, `content.attachments` is optional; when present it must be an array of strings that match the upload id pattern, with no duplicate ("An attachment is listed twice"), else a `TypeError`. The result carries `attachments` only when the list is not empty.
   - `PhoneCommandHost.submit` becomes `submit(sessionRef, text, deliverAs, attachments: readonly ComposerAttachment[])`, and the host gains `takeAttachments(command: string, thread: string, ids: readonly string[])` with the result type of `PhoneUploads.take`.
   - `handlePhoneCommand` for `send`, `steer` and `queue`: `ids = action.content.attachments ?? []`. "The message is empty" only when the text is blank and `ids` is empty. The command check, the `/` and `!` rule and `sendBlock` stay first and in the same order. Then, when `ids` is not empty, it returns a promise: `takeAttachments(id, command.thread, ids)`; an `error` becomes `result(id, error)`; else `run(() => host.submit(found.ref, text, deliverAs, attachments))` and `result(id)`. With no ids it behaves as today, calling `submit` with `[]`.
   - Export `phoneSubmitOptions(deliverAs: "steer" | "followUp" | undefined)` from `phone-commands.ts`, returning `{ ...(deliverAs ? { deliverAs } : {}), userSubmit: true, allowCommands: false, sentFrom: "phone" } as const`. `AppStore.submitPhoneMessage(sessionRef, text, deliverAs, attachments)` calls `submitComposerToSession(sessionRef, text, attachments, phoneSubmitOptions(deliverAs))`. The unit test of decision 9 uses the same function, so it tests the store's options.
   - `PhoneView`: `PhoneViewHost` gains `uploads: { readonly root: string; readonly measure: (bytes: Buffer) => ImageSize | undefined }`, and `PhoneViewHost.commands` is `Omit<PhoneCommandHost, "takeAttachments">`. The constructor makes one `PhoneUploads` with `send: (m) => { if (!this.disposed) host.send(m) }`. `receive` handles `upload_start` with `uploads.start(message.content)` and `upload_chunk` with `uploads.chunk(message.content)`. `command` passes `{ ...host.commands, takeAttachments: (c, t, ids) => this.uploads.take(c, t, ids) }`. `dispose` calls `uploads.dispose()` and logs a rejection as `[phone] uploads dispose failed`. `phone-fake-host.ts` gets an `uploads` field with a temporary root and a fake reader.
   - `main.ts`: `uploads: { root: path.join(configuredUserDataDir, "remote-uploads"), measure: imageBufferSize }` and `submit: (ref, text, deliverAs, attachments) => store.submitPhoneMessage(ref, text, deliverAs, attachments)`.

7. **Core: composer attachments** (new `crates/pi-remote-core/src/uploads.rs`, `pub(crate)`).

   ```rust
   // effects.rs
   #[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
   #[repr(C)]
   pub enum AttachKind { Image, File }
   Event::Attach { thread: String, kind: AttachKind, name: String, bytes: Vec<u8> }   // the thread the pick was made in (review fix R1.1)
   Event::RemoveAttachment { id: u32 }
   #[serde(skip)] #[facet(skip)] Event::UploadTick(u32)   // the generation the tick is for

   // view.rs
   pub struct ComposerAttachmentView { pub id: u32, pub kind: AttachKind, pub name: String, pub size: u32, pub key: Option<String> }
   pub struct UploadView { pub current: u32, pub count: u32, pub percent: u32 }
   // ComposerView gains:
   pub can_attach: bool,
   pub attachments: Vec<ComposerAttachmentView>,
   pub upload: Option<UploadView>,
   ```

   `Model.uploads: Uploads { drafts: Vec<Draft>, next_id: u32, outgoing: Option<Outgoing>, generation: u32 }` with `Draft { id, kind, name, bytes }`.
   - `can_attach`: a thread is open, `!stale()`, and `session_version() >= UPLOADS_SINCE_VERSION`. The demo's version stays 2.
   - `Attach`: nothing unless `can_attach` and `thread` is the open thread. Bytes over `MAX_UPLOAD_BYTES`: `composer_error = format!("{name} is larger than 25 MB.")`. Else `next_id += 1`, push the draft with that id, clear `composer_error`, and for an image send `Command::notify_shell(ImageOperation { key: format!("draft:{id}"), bytes })`. The view's `key` is `Some("draft:<id>")` for an image and `None` for a file. Draft keys never enter `images.states`.
   - `RemoveAttachment { id }`: remove that draft.
   - `OpenThread` and `CloseThread`: clear `drafts`. `outgoing` stays.

8. **Core: the outgoing send.**

   ```rust
   struct Outgoing {
       thread: String, command: String, action: ThreadAction,   // its attachments stay empty until the end
       drafts: Vec<Draft>, index: usize, started: bool,
       sent: u32, acked: u32, done_bytes: u64, total_bytes: u64, tick_pending: bool,
   }
   const UPLOAD_TICK_MS: u32 = 50;
   const UPLOAD_WINDOW_BYTES: u32 = 32 * UPLOAD_CHUNK_BYTES;
   ```

   - **Allowed.** `allowed()` gives `[false, false, false, stop]` while `outgoing` is for the open thread, and `send`, `steer` and `queue` false while `outgoing` exists and `drafts` is not empty.
   - **Start.** In `act()`, for `Send`, `Steer` and `Queue` with drafts: the action must be allowed and `can_attach` true; a blank text is fine. Then `command = format!("c{}", command_counter + 1)`, `command_counter += 1`, `outgoing = Some(..)` with the drafts moved in, `composer_error = None`, and schedule a tick. `Event::Send` with a shown card still answers the card; the drafts stay.
   - **Tick** (`Event::UploadTick(generation)`, a quiet event like `HeartbeatDue`): ignored unless `generation` is the current one and `outgoing` exists; sets `tick_pending = false`. For the current draft: when not `started`, send `upload_start` (`upload = format!("{command}-{index}")`, its kind, name and size), set `started`, schedule a tick. Else when `sent < size` and `sent - acked + len <= UPLOAD_WINDOW_BYTES` (`len = min(UPLOAD_CHUNK_BYTES, size - sent)`), send `upload_chunk` with `data_encoding::BASE64` of the bytes, add `len` to `sent`, and schedule a tick when `sent < size`. Else do nothing. A failed `transmit` fails the send with the connection text. "Schedule a tick" means `tick_pending = true` and a `TimerOperation { ms: UPLOAD_TICK_MS }` that sends `UploadTick(generation)`.
   - **`upload_ack`** for the current upload with `acked <= received <= sent`: `acked = received`; when `sent < size` and no tick is pending, schedule one. So a chunk is never sent sooner than 50 ms after the last upload frame.
   - **`upload_result`** for the current upload: when `ok` and `sent == size`: `done_bytes += size`, the next draft starts (`index += 1`, `started = false`, `sent = acked = 0`), and a tick is scheduled. After the last draft: take `outgoing`, `generation += 1`, fill the action's `attachments` with the upload ids in order, push `PendingCommand { id: command, open: thread, card: None }` and send the `command` with that id (refactor `send_command` so that it and this path share one function that takes the id). Then resume images. Any other answer fails the send with the error, or "The desktop refused the attachment." when there is none. An answer for another upload id is ignored.
   - **Failing** (`fn fail_upload(&mut self, message: String) -> Cmd`): take `outgoing`, `generation += 1`. When its thread is open: `composer_error = Some(message)` and `drafts = outgoing.drafts` followed by the current drafts. Else the drafts are dropped. Then resume images.
   - **`session_end()`** fails a running send with "Not sent: the connection was lost.".
   - **Images.** `request_image` sends nothing while `outgoing` exists; `current` and its bytes stay. "Resume images" means: when `current` exists, `request_image(current.bytes.len())`, else `pump_images()`.
   - **View.** `ComposerView.attachments` lists the drafts in order. `upload` is set while `outgoing` is for the open thread: `current = index + 1`, `count = drafts.len()`, `percent = (done_bytes + acked) * 100 / total_bytes` rounded down, and 0 when `total_bytes` is 0. `pending` is true also while `outgoing` is for the open thread.

9. **Tests.**
   - Core, new `crates/pi-remote-core/tests/uploads.rs`. The `FakeDesktop` of `tests/common` answers the handshake with a chosen version range (TASK-360.33 added this) so a version 2 session can be made. A helper records, for each binary frame, the `Shell.now` at which it was sent. The bucket of the pacing test reads `RATE_BURST` and `RATE_PER_SECOND` from `include_str!("../../../apps/relay/src/limits.ts")` and fails when it cannot find them. It feeds every logged text and binary frame at its send time. The stall part models the network: every frame sent during the 10 seconds is fed at the moment the stall ends.
   - Desktop, new `apps/desktop/tests/unit/phone-uploads.spec.ts`: `PhoneUploads` directly, with a temporary root, a fake `measure` that gives 8193 by 10 for buffers whose byte 20 is `0xee` and 100 by 100 for the rest, and `send` into an array. Test PNGs are the PNG signature followed by filler bytes. The HEIC case starts with `00 00 00 18 66 74 79 70 68 65 69 63`.
   - Desktop, `phone-commands.spec.ts`: the new test builds the conversation owner on the fake store of `cardConversation` (move its host into a shared helper in that file). The phone side's `submit` is `owner.submitComposerToSession(ref, text, attachments, phoneSubmitOptions(deliverAs))`. The window side sets `composerAttachmentsBySession` to the same attachments and calls `owner.submitComposer(ref, text, { deliverAs })`. Compare the recorded `sendUserMessage` and `replaceQueuedMessages` arguments with `sentFrom` removed, and the queued messages' ids, `createdAt` and `updatedAt` removed.
   - Update `overlapping_ranges_agree_on_the_highest_common_version` (versions.rs) to its new text.

10. **iOS shell.**
    - **Reader** (new `Pi/Shell/AttachmentReader.swift`). It imports only Foundation, ImageIO, UniformTypeIdentifiers and UIKit, and never `PiRemoteTypes`, so the UI test target can compile it too (decision 11):

      ```swift
      enum PickedKind: Equatable, Sendable { case image, file }
      struct PickedAttachment: Equatable, Sendable { let kind: PickedKind; let name: String; let bytes: Data }
      enum AttachmentReader {
          static let maxFileBytes = 26_214_400
          static func image(data: Data, name: String) -> PickedAttachment?
          static func cameraShot(_ image: UIImage) -> PickedAttachment?
          static func file(at url: URL) throws -> PickedAttachment
      }
      ```

      `image(data:name:)`: when the first bytes are a PNG (`89 50 4E 47 0D 0A 1A 0A`), JPEG (`FF D8 FF`), GIF (`GIF87a` or `GIF89a`) or WebP (`RIFF`, 4 bytes, `WEBP`) signature, return the data and name as they are. Else decode the first image with `CGImageSourceCreateWithData` and `CGImageSourceCreateImageAtIndex`; none gives nil. Encode it with `CGImageDestinationCreateWithData` for `UTType.jpeg` at `kCGImageDestinationLossyCompressionQuality` 0.9, and change the name's extension to `.jpg` (`(name as NSString).deletingPathExtension + ".jpg"`). `cameraShot`: `image.jpegData(compressionQuality: 0.9)` named "Photo.jpg", so the shot keeps its orientation. `file(at:)`: `FileHandle(forReadingFrom:)`, `read(upToCount: maxFileBytes + 1)`; when `UTType(filenameExtension: url.pathExtension)` conforms to `.image` and `image(data:name:)` gives an attachment, return it; else a file attachment with `url.lastPathComponent` and the bytes read. The view maps `PickedKind` to the core's `AttachKind` and sends `.attach(thread:kind:name:bytes:)` with the thread captured when the pick was made (review fix R1.1).

    - **Menu.** In `ComposerBar`, the "+" button becomes a `Menu`, disabled unless `composer.canAttach`, keeping the identifier `composer-attach` and the label "Attach files". Its items: a `PhotosPicker` labelled "Photo Library" for any number of images (each loaded as `Data` with `loadTransferable(type: Data.self)` and passed to `image(data:name:)`, named from the item's suggested name or "Photo"); "Take Photo", only when `UIImagePickerController.isSourceTypeAvailable(.camera)`, a `UIImagePickerController` with `.camera` in a `UIViewControllerRepresentable` that passes the shot to `cameraShot`; and "Choose File", a `.fileImporter` for `[.item]` with multiple selection that reads each URL inside `startAccessingSecurityScopedResource` with `file(at:)`. A pick that gives nil or throws is skipped. `hasInput` is also true when `composer.attachments` is not empty.
    - **Attachments row** (new `Pi/Views/ComposerAttachments.swift`), above the text field when there are attachments: a horizontal `ScrollView`. An image is a 56-point square thumbnail from `core.image(key)` (`scaledToFill`, clipped, `Theme.Radius.md`), or the `photo` symbol while the cache has none; identifier `attachment-<id>`, label the name. A file is a chip with the `doc` symbol, the name (one line, middle truncation) and the size (`ByteCountFormatter.string(fromByteCount:countStyle: .file)`); identifier `attachment-<id>`, label "<name>, <size>". Each has a remove button: `xmark.circle.fill`, `.minTouchTarget()`, label "Remove <name>", identifier `attachment-remove-<id>`, sending `.removeAttachment(id:)`. All values come from `Theme`.
    - **Progress.** When `composer.upload` is set, the bottom row shows, in place of the running spinner, a small `ProgressView` (the TASK-360.32 activity style) and the text "Uploading <current> of <count> - <percent>%" in `Theme.Font.meta` and `Theme.Palette.muted`; the container has the identifier `composer-upload` and that text as its label.
    - **Test seam.** `seamed()` in `ComposerBar.swift` (DEBUG only) gets two values. "attachments": `canAttach = true` and `attachments = [ComposerAttachmentView(id: 1, kind: .image, name: "photo.jpg", size: 1000, key: "draft:1"), ComposerAttachmentView(id: 2, kind: .file, name: "notes.txt", size: 2048, key: nil)]`. "uploading": `upload = UploadView(current: 1, count: 2, percent: 47)` and `pending = true`. These only change what the composer draws, as "stale" and "pending" do today; nothing reaches the core, and the demo stays on version 2.
    - `project.yml` and `Pi/Info.plist`: `NSCameraUsageDescription` becomes "Scan the pairing code that pi-gui shows on your Mac, and take photos to send to a thread." The photo picker needs no permission.
    - The iOS guardrails of TASK-360.20 apply: `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build` pass.

11. **iOS tests.** Only the two tests below, each run alone with `ios.mjs test --only`, which reuses the worktree's one simulator. Never run the whole PiUITests or DesktopE2ETests suite.
    - The project has only a UI test target. Rather than add a unit test target (which would also change `ios.mjs` lint, guardrails and signing), `project.yml` adds `Pi/Shell/AttachmentReader.swift` to the sources of `PiUITests`. A UI test bundle runs plain `XCTestCase` methods without launching the app. New `PiUITests/AttachmentReaderTests.swift` with `testPicksBecomeAttachmentsTheDesktopAccepts`. It makes its PNG, JPEG, GIF and HEIC inputs with `CGContext` and `CGImageDestination` (HEIC encoding works on the simulator, spike 10), the WebP header by hand, the camera shot with `UIGraphicsImageRenderer`, and the files in `FileManager.default.temporaryDirectory`, which it deletes at the end.
    - `testComposerShowsAttachmentsAndUploadProgress` in `PiUITests/DemoTests+Composer.swift`, using `launchDemo(environment:)` and `openThread(app, id: "demo-3")` as `testComposerShowsStaleAndPending` does. It dismisses the menu after it checks the items. The existing `LayoutTests` keep passing; they are not run as a check.

## Left out

- Removing old uploads from `remote-uploads`, including waiting files a crash leaves in `.incoming`: TASK-360.41, "Desktop cleans up files uploaded from the phone".
- Attachments with a card answer. While a card shows, Send answers the card and the attachments stay in the composer.
- Attachments in the demo. The demo stays on version 2, so its attach button is disabled.
- Getting the typed text back after a failed send. Text-only sends do not give it back today either.
- Keeping attachments when the user switches threads or the app restarts. The desktop composer keeps them per thread and saves them.
- Uploading while the app is in the background. iOS closes the socket and the send fails with "Not sent: the connection was lost.".
- Resuming an interrupted upload. The user sends again.
- Making large images smaller on the phone. An image over the composer's limits is refused, as on the desktop.
- A limit on the number of attachments in one message. The desktop composer has none.
- Pasting images into the phone composer, and a full-size preview on tap.

## Review bar

The scenario checks prove: the protocol's version range, the upload messages' JSON and that the largest chunk fits one frame; in the core, adding, showing, removing and refusing attachments and the version, demo and stale gates, the order and contents of upload frames, the progress numbers, the command with its upload ids for send, steer and queue, a send that continues after the user leaves the thread, the 50 ms spacing and the 32-chunk window against a bucket with the relay's real numbers (also during a stall), image requests held during an upload, and every failure path with its text and returned attachments; on the desktop, reassembly and acks, every refusal with the composer's own messages and with no file left, the folder and file names and their safety, collisions, dropped and disposed uploads, and that a phone message with attachments makes the same driver calls as the window's submit for send, steer and queue.

On iOS they prove that picks become the right attachments (types kept, HEIC and camera shots to JPEG, the 25 MB read cap, image files as images) and that the composer draws the thumbnail, the chip, the remove buttons with their size and labels, the attach menu's items and the progress line.

They do not prove: the look (colours, spacing, thumbnail size); that the system photo picker, camera and file importer hand their picks to the reader; that tapping a remove button removes the attachment on screen (the seam's attachments are not in the core; the core's removal is a cargo check); the real `nativeImage` reader (tests pass a fake; main passes the composer's own function); the wiring in `main.ts` and `app-store.ts` beyond `phoneSubmitOptions`; real relay and network behaviour; phone memory with many large attachments; and what pi does with the attachments, which does not change. These gaps are accepted risks.

## Open Questions

None.

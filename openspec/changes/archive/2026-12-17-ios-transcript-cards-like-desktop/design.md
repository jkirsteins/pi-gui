## Context

See proposal.md for why. The code this change touches, as it is today:

- **Protocol** (`crates/pi-remote-protocol/src/envelope.rs`): `TranscriptEntry` has `index`, `kind`, `text`, `streaming` and `question`. `SUPPORTED_VERSIONS` is 1 to 1. A peer that gets a frame it cannot decode closes the session (`Session::decrypt`), so a new `Message` variant needs a new protocol version (README, "How the envelope grows"). Nobody checks `Session::version()` yet.
- **Desktop** (`apps/desktop/electron/remote/`): `phone-projection.ts` keeps user and assistant texts, tool labels and question records. `phone-view.ts` answers `page_request` and `section_request` from the last projection. User image attachments live in the transcript as base64 (`SessionTranscriptImageAttachment.data`). The window serves local markdown images through `localImageResponse` (`electron/conversation/local-images.ts`): `localImagePath`, an extension list, `O_NONBLOCK`, a regular-file check and a signature sniff. The window's "Worked for" markers come from `buildDisplayTimelineItems` in `src/features/conversation/timeline-turns.ts`.
- **Core** (`crates/pi-remote-core`): `markdown.rs` turns an image into its source text. `items.rs` makes message, reply, question and tool-group items; a message item holds raw text. `mirror.rs` caches parsed assistant replies. The shell gets the view model as bincode on every render.
- **iOS**: `MessageView` is a raw-text bubble. `ToolGroupView` uses `DisclosureGroup` and a wrench icon. `CardBar` draws bordered option buttons. `Theme.swift` (TASK-360.31) has the palette, spacing, radii, fonts and `minTouchTarget()`.

Goals: the backlog criteria of TASK-360.33, as changed by the split below.

Non-goals: the composer and the card row frame (TASK-360.32); attachments from the phone (TASK-360.34); remote images; everything under "Left out".

**Split with TASK-360.32** (decided by the user on 2026-12-17). TASK-360.32 built the card row's frame inside the composer box in `CardBar.swift`: the rounded inset bar, the heading, the chevron that shows and hides the options (open at first), the dismiss x, and their 44-point targets. This change styles only the answer controls inside that frame: the option buttons and their container (decision 13). So backlog criterion #6 becomes: "the card's answer controls match the desktop". TASK-360.32 is merged into `jk` (merge commit b75c34c2) with simulator reuse in `ios.mjs test`, `ios.mjs prune-simulators`, the new `CardBar` frame, `ComposerBar(core:, composer:, card:)` and `StreamingMark`. This design is based on that version of `CardBar.swift`, `ThreadScreen.swift` and `LayoutTests.swift`; the worktree does not have it yet, so the first task merges `jk`. TASK-360.32 also replaced the skipped `testComposerSendsSteersQueuesAndStops`; this change does not touch composer tests.

## Spikes

| #   | Question                                                                                               | Result                                                                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Does merman 0.12.5 build in this workspace and draw our diagrams? (lead, `/tmp/mermaid-spike-360-33/`) | Yes. 12 of 12 real diagrams (flowchart, sequence, state, class, ER, gantt, pie, mindmap) look nearly the same as mermaid.js (`compare/`). It builds for `aarch64-apple-ios` and `-sim` with Rust 1.95. mermaid-rs-renderer and mermaid-svg looked clearly different.           |
| 2   | Which features does a flowchart need? (scratch copy of this workspace, `/tmp/spike-360-33-design/ws`)  | With only the `diagram-*` features, a flowchart fails: "render session lacks capability `layout-elk`". Adding `layout-dagre` fixes it. All 12 sample diagrams then render, mindmap included, without `layout-cytoscape`.                                                       |
| 3   | One dependency or two?                                                                                 | `merman` alone is enough: `merman::svg::export::{NativeFontContext, NativeFontLimits, RasterOptions}` and `merman::PngRequest` are re-exported. `cargo check` passes for the host and for `x86_64-unknown-linux-gnu` (the portability check).                                  |
| 4   | Theme API                                                                                              | `Renderer::builder().with_site_config(MermaidConfig::from_value(json))` with `{"theme": "default" or "dark"}` gives Mermaid's own themes, as the desktop uses. `with_native_theme` gives merman's "studio" presets, which do not look like the desktop, so it is not used.     |
| 5   | Can a diagram change the theme?                                                                        | Yes, `%%{init: {"theme": "forest"}}%%` wins by default. With `"secure"` set to the desktop's `SECURE_KEYS` list, the dark output of the directive version equals the plain one byte for byte.                                                                                  |
| 6   | Background and sharpness                                                                               | The dark theme paints a `#333` canvas. `"themeVariables": {"background": "transparent"}` gives a transparent PNG. Scale 1 is blurry on a phone; `RasterOptions::with_scale(2.0)` is sharp. Sizes for one large flowchart: 32 KB at scale 1, 66 KB at 2, 110 KB at 3.           |
| 7   | Font                                                                                                   | `NativeFontContext::from_font_bytes([Inter-Regular.ttf])` (Inter 4.1, OFL 1.1, 411,640 bytes) draws every label in Inter: proportional and close to the desktop. Building the context takes under 1 ms. Without a font context, PNG export fails with `FontSourceUnavailable`. |
| 8   | Speed (release, host M1 Max, renderer built once)                                                      | 10 to 150 ms per diagram at scale 1; a small flowchart about 22 ms; scale 2 adds little. Ten renders of a small flowchart: 216 ms. Fast enough to draw on demand on the main thread, one diagram at a time.                                                                    |
| 9   | Errors                                                                                                 | A parse error is one line, for example `Diagram parse error (flowchart-v2): unexpected end of input; expected node identifier, edge label`. An unknown type gives `Unsupported diagram type: quadrantChart; enable the ...`.                                                   |
| 10  | A full test of the final interface (scratch `tests/dspike.rs`)                                         | Light and dark bytes differ; dark with and without the forest directive are equal; the PNG signature is present; the broken flowchart error is one line. Passed.                                                                                                               |
| 11  | Binary size (decision 14)                                                                              | Measured, see decision 14.                                                                                                                                                                                                                                                     |
| 12  | Lockfile                                                                                               | 118 new crates (312 to 430). Duplicate versions are small (`phf` 0.13 and 0.14, `miniz_oxide` 0.8 and 0.9, `syn` 1 and 2).                                                                                                                                                     |

## Decisions

1. **Protocol version 2.** `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 2 }`. New in `lib.rs`: `pub const IMAGES_SINCE_VERSION: u16 = 2;` and `pub const MAX_IMAGE_BYTES: u32 = 4_194_304;`. An older peer negotiates version 1 and never sees an image message: the phone sends `image_request` only on a session of version 2 or higher (decision 9), and the desktop sends image messages only as answers. The README's "How the envelope grows" rule stays as it is, and the `### Projection` section gains the three messages, version 2 and the paging rules of decision 4.

2. **Envelope types** (`envelope.rs`, all `#[typeshare]`, doc comments on every item):

   ```rust
   pub struct ToolCall { pub name: String, pub failed: bool }

   // TranscriptEntry gains, after `question`:
   #[serde(default, skip_serializing_if = "Vec::is_empty")] pub images: Vec<String>,
   #[serde(default, skip_serializing_if = "Option::is_none")] pub tool: Option<ToolCall>,
   #[serde(default, skip_serializing_if = "Option::is_none")] pub worked_ms: Option<u32>,

   #[serde(tag = "type", content = "content", rename_all = "snake_case")]
   pub enum ImageSource { Attachment { entry: u32, index: u32 }, File { path: String } }

   pub struct ImagePage { pub thread: String, pub image: ImageSource, pub offset: u32, pub total: u32, pub data: String, pub attempt: u32 }

   // Message gains, at the end:
   ImageRequest { thread: String, image: ImageSource, offset: u32, attempt: u32 },
   ImagePage(ImagePage),
   ImageMissing { thread: String, image: ImageSource, offset: u32, attempt: u32 },   // the offset and attempt of the request it answers
   ```

   `data` is standard base64 with padding. `attempt` is set by the phone for each transfer attempt and echoed by the desktop in every answer (review fix R2.1); the JSON below is as of review fix round 1, and tasks.md R2.1 gives the final strings with `attempt`. `index` of an attachment counts only image attachments. The exact JSON the generated-types test writes:

   - entry: `{"index":4,"kind":"user","text":"look","streaming":false,"images":["a.png"],"tool":{"name":"bash","failed":true},"worked_ms":125000}`
   - `{"type":"image_request","content":{"thread":"t","image":{"type":"attachment","content":{"entry":0,"index":0}},"offset":0}}`
   - `{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":48000}}`
   - `{"type":"image_page","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":0,"total":3,"data":"AAEC"}}`
   - `{"type":"image_missing","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":0}}`

   Regenerate the committed TypeScript and Swift with the crate's generator. Every struct literal of `TranscriptEntry` in the core, the demo and the tests gets the three fields.

3. **Projection fields** (`phone-projection.ts`).
   - Move the marker loop of `buildDisplayTimelineItems` into a new `apps/desktop/contracts/turn-markers.ts`: `export function turnMarkerPositions(transcript: readonly TimelineTranscriptItem[], lastTurnRunning: boolean): ReadonlyMap<number, TimelineTurnMarker>`, with `MIN_WORKED_DURATION_MS` and `startsTurn`. It returns the map `markersBefore` builds today. `buildDisplayTimelineItems` calls it; its behaviour does not change (`timeline-turns.spec.ts` keeps passing).
   - `keepTranscript(transcript, openIds, running)` first drops pins (`kind === "pin"`), as `splitPinnedCards` does, and calls `turnMarkerPositions(items, running)`. The window computes markers after it hides some question records, but a question is never a marker position and never starts or ends a turn, so the positions name the same items. While it walks the items, a marker at item `i` becomes `workedMs` of the first kept entry at or after `i`; a marker with no kept entry after it is dropped.
   - A kept user message gets `images`: for each attachment with `kind === "image"`, `cutChars(name ?? \`Attachment ${position + 1}\`, LABEL_MAX_CHARS)`, where `position`is the index in the whole`attachments`list; and`imageData`: the base64 strings in the same order.
   - A kept tool row gets `tool: { name: item.toolName, failed: item.status === "error" }`.
   - `projectTranscript(transcript, status, openIds)` passes `status === "running"` and writes `images` (when not empty), `tool` and `worked_ms` into each entry. `PhoneTranscript` gains `attachments: ReadonlyMap<number, readonly string[]>` (entry index to base64 data, only entries with images), built by a new `projectAttachments(transcript, openIds)` next to `projectQuestionSections`. `phone-view.ts` fills it in `refresh`.
   - `sameEntry` in `phone-view.ts` becomes `sameJson(left, right)`, so a change in any field is sent.

4. **Image answers** (new `apps/desktop/electron/remote/phone-images.ts`).
   - `export async function imageMessage(projection: PhoneProjection | undefined, thread: string, image: ImageSource, offset: number): Promise<Message | undefined>`. `phone-view.ts` handles `case "image_request"` like `command`: it calls `imageMessage(this.lastProjection, ...)` and sends the result when there is one and the view is not disposed; a rejection is logged as `[phone] image failed`.
   - Undefined (no answer) when there is no transcript or `transcript.thread !== thread`. Every other failure is `{ type: "image_missing", content: { thread, image, offset } }`, echoing the request's offset and attempt; every `image_page` echoes the attempt too (review fix R2.1).
   - `offset` must be an integer `>= 0`. Attachment: `entry` and `index` integers, `data = transcript.attachments.get(entry)?.[index]`, `bytes = Buffer.from(data, "base64")`. File: `path` a string; `localImagePath(path)` not null; extension in `IMAGE_EXTENSIONS`; referenced, that is `path` occurs as a substring of the text of a projected entry of kind user or assistant (never a tool label or a question heading), or of any section `markdown` in `transcript.questions`; then one `FileHandle` opened with `O_RDONLY | O_NONBLOCK`, `stat().isFile()`, `size <= MAX_IMAGE_BYTES`, and the page read by `readImagePage` (review fix R1.2): at offset 0 the page is read once and its own first 12 bytes are sniffed, so page 0 is always the bytes that were checked; at a later offset the 12-byte head is sniffed and then the page is read; the handle is closed in `finally`.
   - Both kinds: size `<= MAX_IMAGE_BYTES` (4194304, a constant in this file), `sniffImageType(first 12 bytes)` not null, `offset < size`.
   - Page size: `overhead = messageBytes(page with data "")`, `room = Math.floor((MAX_PLAINTEXT_BYTES - overhead) / 4) * 3`; missing when `room <= 0`; `end = Math.min(size, offset + room)`; `data = bytes.subarray(offset, end).toString("base64")`, `total = size`.
   - Export `sniffImageType` and `IMAGE_EXTENSIONS` from `electron/conversation/local-images.ts`; `localImageResponse` keeps working as it does.

5. **Markdown images** (`markdown.rs`). `fn local_image(src: &str) -> bool` copies `localImageSource`: `src` starts with `/` not followed by `/` or `\`, or matches a drive letter, `:` and `/` or `\`, or starts with `file://` in any letter case. `fn display_source(src) -> String` undoes percent-encoding and returns `src` unchanged when that fails (as `localImageDisplaySource`). `Tag::Image { dest_url, .. }` now collects the alt text from the `Text` and `Code` events inside it (the `Skip::Image` state holds the depth and the alt `String`). At `TagEnd::Image` at depth 0:
   - local and not in a table cell or heading: when a frame owns the text, push `BlockView::Image { key: format!("file:{dest_url}"), alt, source: display_source(dest_url) }` to the frame's `after`; else call `flush_loose()` (this emits the text before as a paragraph or quote) and `emit` the image block.
   - otherwise: push the alt text plain (followed by one space when it is not empty), then `display_source(dest_url)` for a local source or `dest_url` for a remote one as a code span.
     The HTML rule does not change.

6. **Mermaid blocks.** At `TagEnd::CodeBlock`, when `language == "mermaid"` and the text is not streaming, emit `BlockView::Diagram { key: diagram::key(&code), source: code_without_its_last_newline }` instead of a code block. Streaming text keeps the plain code block.

7. **Items** (`items.rs`, `mirror.rs`). `Mirror::refresh_replies` caches user entries too (rename to `refresh_blocks`; the cache key stays the entry index, and a user entry is never streaming). A user entry becomes `ItemView::Message { index, blocks, attachments }` with `AttachmentView { key: format!("att:{thread}:{index}:{n}"), name }` for each name in `images`. Before the item of an entry with `worked_ms`, push `ItemView::Worked { index, label }`; `fn worked_label(ms: u32) -> String` copies `formatWorkedDuration` (`Worked for ` + `Ns` under a minute, `Mm Ss` or `Mm` under an hour, else `Hh Mm` or `Hh`; seconds are `max(1, round(ms / 1000))`). `ToolRowView` drops `running` and gets `status`, `glyph` and `meta`, as the desktop's `TimelineToolCallItem`:
   - glyph from the tool name, matched as a substring without letter case, in this order: `write`, `edit`, `patch`, `apply` -> Diff; `bash`, `shell`, `exec`, `terminal`, `command`, `run` -> Terminal; `read`, `view`, `cat`, `open`, `file`, `glob`, `grep`, `search`, `ls` -> File; anything else, and no tool name -> Spark;
   - status: Running while the entry streams, else Failed when `tool.failed`, else Done; the status words are `running`, `done` and `failed`;
   - meta: the tool name, a space, a middle dot (`'\u{b7}'`), a space and the status word; only the status word when the entry has no `tool`. The group's `running` is any row with status running.

8. **View model** (`view.rs`, all `Facet, Serialize, Deserialize`, `#[repr(C)]` on enums):

   ```rust
   pub struct AttachmentView { pub key: String, pub name: String }
   pub enum ToolGlyphView { Diff, Terminal, File, Spark }
   pub enum ToolStatusView { Running, Done, Failed }
   pub struct ToolRowView { pub index: u32, pub label: String, pub status: ToolStatusView, pub glyph: ToolGlyphView, pub meta: String }
   ItemView::Message { index: u32, blocks: Vec<BlockView>, attachments: Vec<AttachmentView> }
   ItemView::Worked { index: u32, label: String }
   BlockView::Image { key: String, alt: String, source: String }
   BlockView::Diagram { key: String, source: String }
   pub enum ImageStateView { Loading, Ready, Failed { message: String } }
   pub struct ImageStatusView { pub key: String, pub state: ImageStateView }
   ThreadView.images: Vec<ImageStatusView>   // sorted by key
   Event::LoadImage { key: String }
   Event::Appearance { dark: bool }
   Effect::Image(ImageOperation)   // ImageOperation { key: String, bytes: Vec<u8> }, Output = ()
   ```

   The image effect is a `notify_shell`. Bytes never travel in the view model: the view model is sent on every render, and decoding megabytes of bincode in Swift on every streaming tick would be slow.

9. **Image loading** (new `src/images.rs`, `pub(crate)`). `Images { states: BTreeMap<String, ImageState>, queue: VecDeque<String>, current: Option<Transfer> }`, `ImageState { Loading, Ready, Failed(String) }`, `Transfer { key, source: ImageSource, total: Option<u32>, bytes: Vec<u8> }`; `Model.images: Images`, `Model.dark: bool`.
   - Keys: `att:<thread>:<entry>:<n>` is split from the right (`rsplitn(3, ':')`), because thread ids may hold `:`; a thread that is not the open one fails the image. `file:<path>` is a file. `mermaid:<hex>` is a diagram (decision 10).
   - `LoadImage` for an attachment or file: Ready becomes Loading and is queued; Loading and Failed do nothing; unknown becomes Loading and is queued. When the session version (`self.session.as_ref().map(Session::version)`; the demo counts as version 2) is below `IMAGES_SINCE_VERSION`, the image is `Failed(String::new())` at once and nothing is queued.
   - `fn pump(&mut self) -> Cmd`: when there is no `current`, the queue is not empty and the core is not stale, pop the next key, set `current` and send `image_request` at offset 0. Called after `LoadImage`, after a transfer ends, and after a snapshot.
   - `ImagePage`: ignored unless the thread is open, `image == current.source` and `offset == current.bytes.len()`. Fails the image when `total > MAX_IMAGE_BYTES`, `total` differs from the first page's, `data` is not base64 (`data_encoding::BASE64`), `bytes + new > total`, or the decoded page is empty while `bytes < total`. When `bytes == total`: Ready, `notify_shell(ImageOperation { key, bytes })` with the bytes moved out, `current = None`, `pump()`. Else send the next request at `bytes.len()`.
   - Every transfer start and every restart takes a new attempt number from a counter that forgetting images keeps; each request carries it, and a page or `image_missing` whose attempt is not the current one is ignored (review fix R2.1).
   - `ImageMissing` for `current` whose `offset` equals the bytes held: Failed with an empty message, `pump()`. A late answer to a request a restart abandoned has another offset and is ignored.
   - When the session's version is below 2, `pump()` and the snapshot restart send nothing: they fail `current` and every queued image (review fix R1.3).
   - A snapshot that applies: when `current` is set, clear its bytes and total and send its request at offset 0; else `pump()`.
   - `OpenThread` and `CloseThread`: `images = Images::default()`.
   - The view lists `states` as `ImageStatusView` in key order.

10. **Diagrams** (new `pub mod diagram` in `src/diagram.rs`). Its interface is two functions and nothing else from the core, so a future Rust desktop can take the file as it is:

    ```rust
    pub fn key(source: &str) -> String;                                 // "mermaid:" + hex of SHA-256[..16]
    pub fn render_png(source: &str, dark: bool) -> Result<Vec<u8>, String>;  // Err = first line of the error
    ```

    `render_png` keeps a `thread_local!` with the font context and the two renderers, built on first use. Site config: `{"theme": "default" | "dark", "themeVariables": {"background": "transparent"}, "secure": [the desktop's SECURE_KEYS: "secure", "securityLevel", "startOnLoad", "maxTextSize", "suppressErrorRendering", "maxEdges", "theme", "themeVariables", "themeCSS", "darkMode", "useMaxWidth", "dompurifyConfig"]}`. Request: `PngRequest { svg: renderer.default_svg_request(), options: RasterOptions::default().with_scale(2.0).with_font_context(fonts.clone()) }` through `render_png_with(source, request, OperationControl::new())`. An empty first line becomes "Unknown error". The font is `crates/pi-remote-core/assets/Inter-Regular.ttf` (Inter 4.1, from the official release zip), with its licence as `assets/Inter-OFL.txt`; the TTF also carries the licence in its name table, which the OFL accepts for a font inside a binary.

    In the model: `LoadImage` for a `mermaid:` key finds the source in the open thread's cached blocks (replies, user messages and loaded sections) and does nothing when it finds none. Unknown or Ready: render now with `self.dark`; `Ok` sets Ready and sends the image effect, `Err(message)` sets `Failed(message)`. Loading cannot happen for a diagram. `Appearance { dark }` with a new value sets `dark` and renders every Ready diagram again, sending each new effect; the same value does nothing.

    `Cargo.toml`: `merman = { version = "=0.12.5", default-features = false, features = ["png", "native-fonts", "layout-dagre", "diagram-flowchart", "diagram-sequence", "diagram-state", "diagram-class", "diagram-er", "diagram-gantt", "diagram-pie", "diagram-mindmap", "diagram-timeline", "diagram-git-graph", "diagram-journey"] }` for every target. Any other diagram type fails with merman's "Unsupported diagram type" line and shows its source.

11. **Demo** (`demo.rs`). The thread "Update dependencies" (`demo-4`, failed) gets this transcript instead of `history(4)`: 0 user "The dependency update fails. Here is what I see." with `images: ["install-error.png"]`; 1 tool "Read package.json", tool `read`; 2 tool "Ran pnpm install", tool `bash`, failed; 3 assistant, `worked_ms: Some(125_000)`, with this text:

    ````text
    The install fails because two packages need different versions of `react`.

    ![The install log](/demo/install-log.png)

    ![The old lockfile](/demo/missing.png)

    ![Build status](https://example.com/badge.png)

    ```mermaid
    flowchart TD
      A[Update packages] --> B{Install works?}
      B -->|yes| C[Run tests]
      B -->|no| D[Pin react]
    ```

    ```mermaid
    flowchart TD
      A -->
    ```
    ````

    `DemoHost::handle` answers `ImageRequest` for `demo-4`: attachment 0 of entry 0 and the file `/demo/install-log.png` get the bytes of `diagram::render_png("pie title Packages\n  \"Updated\" : 12\n  \"Blocked\" : 2", false)`, built once, in pages of 4096 bytes; everything else gets `ImageMissing`. The demo stays at version 2 (decision 9).

    A slow image, so the UI test can see the placeholder: in `demo-3` ("Fix the contact form") entry 1's text becomes `The form posts to an old endpoint, so the server answers 404.\n\n![Requests per day](/demo/slow-chart.png)`. It is the only image in that thread, so it blocks no other image. `DemoHost` gets `slow_ticks: Option<u32>`: an `ImageRequest` for `/demo/slow-chart.png` in `demo-3` at offset 0 sets `slow_ticks` to 20 (8 seconds at 400 ms) instead of being answered. `tick()` counts it down and at 0 answers the offset-0 page, from the same pie PNG, only while `demo-3` is still open (else it drops it). Requests at later offsets are answered at once. A new request at offset 0 sets the count to 20 again and keeps that request's attempt, which the held page echoes; every demo answer echoes its request's attempt (review fix R2.1).

12. **iOS shell.** `CoreShell` gets `@Published private(set) var imageVersion = 0`, a private `NSCache<NSString, UIImage>` with `totalCostLimit` 64 MB (cost: byte count), and a private `broken: Set<String>`. `case .image(let operation)`: `UIImage(data:)` succeeds -> cache it, remove the key from `broken`; fails -> insert into `broken`; then `imageVersion += 1`. `func image(_ key: String) -> UIImage?` and `func isBroken(_ key: String) -> Bool` read them. `RootView` adds `.environmentObject(core)` to `content`, reads `@Environment(\.colorScheme)`, and sends `.appearance(dark: scheme == .dark)` in `.onAppear` and `.onChange(of: colorScheme)`.

13. **iOS views.** All colours, spaces, radii and fonts come from `Theme`; new tokens go into `Theme.swift`.
    - `Theme` additions: `Palette.codeComment/Keyword/String/Number/Function/Type` with GitHub default light and dark values (light `0x6e7781, 0xcf222e, 0x0a3069, 0x0550ae, 0x8250df, 0x953800`; dark `0x8b949e, 0xff7b72, 0xa5d6ff, 0x79c0ff, 0xd2a8ff, 0xffa657`); `Icon.diff = "plus.forwardslash.minus"`, `terminal = "terminal"`, `file = "doc.text"`, `spark = "sparkle"`, `Font.toolLabel = .footnote`, `Font.meta = .caption`.
    - New `TranscriptImage(key:, alt:, source:, maxHeight:)` in `Views/TranscriptImage.swift`, using `@EnvironmentObject var core: CoreShell`. It reads the state from `core.view.thread?.images`. Ready with a cached image: the image, `resizable().scaledToFit()`, `.frame(maxWidth: image.size.width, maxHeight: maxHeight)` so it never grows past its own size and fits the transcript width, clipped to `RoundedRectangle(cornerRadius: Theme.Radius.md)`, value "loaded". Failed, or Ready with `isBroken`: the fallback `Text` of the alt text, a space when the alt is not empty, and the source in monospaced, colour `Theme.Palette.muted`, value "failed". Otherwise: a 120 by 80 `RoundedRectangle` filled `Theme.Palette.surfaceMuted` with a small `ProgressView`, value "loading". Identifier `image-<key>`, accessibility label: alt, a space, source. `.task(id: "\(key)|\(core.imageVersion)|\(state)")` sends `.loadImage(key:)` when the state is not loading or failed and the cache has no image and the key is not broken. A `mermaid:` key with no state is sent even when the cache holds an image, because the core forgets diagram states when a thread opens and must draw it again in the current appearance (review fix R1.5).
    - `BlocksView` draws `.image` as `TranscriptImage` (max height 360) and `.diagram` as: when Ready with an image, the image at half its pixel size inside `ScrollView(.horizontal)`, identifier `diagram-<key>`, value "loaded"; when failed, the source as a `CodeBlock` of plain runs and `Text("Diagram could not be rendered: \(message)")` in `Theme.Palette.error`, caption, value "failed" on the container; else the loading placeholder, value "loading". The diagram view uses the same `.task` rule. `QuestionView` passes max height 160 for its images. Code tokens use the new palette colours; the code block background is `Theme.Palette.surfaceMuted` with `Theme.Radius.md`; quotes use a `Theme.Palette.line` bar; paragraph text is `Theme.Palette.text`.
    - `MessageView(index:, blocks:, attachments:)`: right aligned, a `Spacer(minLength: Theme.Space.xl * 2)` on the left; the bubble `VStack(alignment: .leading, spacing: Theme.Space.sm)` with a wrapped row of 88-point `TranscriptImage`s (`scaledToFill`, clipped, `Theme.Radius.xl`, `Theme.Palette.line` border) when there are attachments, then `BlocksView(blocks:)`; padding `Theme.Space.md` by `Theme.Space.lg`; background `Theme.Palette.surfaceMuted` in a `RoundedRectangle(cornerRadius: Theme.Radius.xl)`. Identifier `message-<index>` stays.
    - New `WorkedLine(index:, label:)` in `Views/WorkedLine.swift`: an `HStack` of a 1-point `Theme.Palette.line` rule, the label (`Theme.Font.meta`, `Theme.Palette.mutedSoft`, weight medium), and another rule; identifier `worked-<index>`, label the text.
    - `ToolGroupView`: a group of one is a `ToolRow`. A larger group is a `Button` whose label is a chevron (`chevron.right`, rotated 90 degrees when open), the summary in `Theme.Font.toolLabel` and `Theme.Palette.mutedStrong`, `.minTouchTarget()`, `.accessibilityLabel(summary)`, identifier `tools-<first>`; when open, the rows below it. `ToolRow`: the glyph (`ProgressView` small while running, else the `Theme.Icon` of the glyph, 14 points, `Theme.Palette.mutedSoft`, `Theme.Palette.error` when failed), the label `Text` (one line, `Theme.Font.toolLabel`, `Theme.Palette.mutedStrong`, `Theme.Palette.error` when failed), a 6-point status pip (`success` done, `error` failed, `mutedSoft` running), and the meta `Text` (`Theme.Font.meta`, `Theme.Palette.mutedSoft`, identifier `tool-meta-<index>`).
    - `QuestionView`: the desktop record look: `Theme.Palette.surface` fill, `Theme.Palette.line` border, `Theme.Radius.xl`; the subtask line in `Theme.Palette.muted` caption; the heading in `Theme.Palette.textStrong`; "Waiting for your answer" in `Theme.Palette.warning`; the outcome in `Theme.Palette.mutedSoft`. The header keeps its tap gesture and identifiers and gets `.frame(minHeight: Theme.Touch.target)`. Section buttons get `.minTouchTarget()`.
    - `CardBar` (the `jk` version): only the `if open { ... }` part changes. The horizontal `ScrollView` and `HStack` become `ViewThatFits(in: .vertical) { options; ScrollView { options }.frame(maxHeight: 240) }`, where `options` is a `VStack(alignment: .leading, spacing: Theme.Space.xxs)`, like the desktop's option grid; the container keeps the identifier `card-options`. Each option is a `Button` with `.buttonStyle(.plain)`: an `HStack(spacing: 10)` of a 16-point `RoundedRectangle(cornerRadius: 4)` mark (stroke 1.5 `Theme.Palette.muted`; when ticked filled `Theme.Palette.textStrong` with a white `checkmark` 9 points bold) and the label in `Theme.Palette.text`; padding `Theme.Space.sm` by `Theme.Space.sm`; when ticked a `Theme.Palette.line` border in `Theme.Radius.md`; `.frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)`; `.contentShape(Rectangle())`; identifier `card-option-<n>`; `.accessibilityValue(ticked ? "checked" : "unchecked")`; `.accessibilityAddTraits(ticked ? .isSelected : [])`. The options stack vertically, as the desktop's grid does. Nothing else in `CardBar` changes.
    - `ThreadScreen` (the `jk` version): the `.message` case passes `blocks` and `attachments`; a new `.worked` case draws `WorkedLine`; `ItemView.key` gets `case .worked(let index, _): "w\(index)"` and the `.message` pattern gets its third binding. The `.reply` case with `StreamingMark` stays. No other edit.

14. **Size** (measured 2026-12-17, MacBook Pro M1 Max, the commands of `apps/ios/README.md` "Markdown cost": release build for `aarch64-apple-ios`, copy, `strip -x`). Measured with `layout-cytoscape` too, which the final set drops, so the real numbers are at most these.

    | Release profile                                                   | Core before | Core after | Added    | gzip -9 added |
    | ----------------------------------------------------------------- | ----------- | ---------- | -------- | ------------- |
    | The repository's (unchanged)                                      | 3.34 MB     | 24.45 MB   | 21.11 MB | 9.26 MB       |
    | `lto = true`, `codegen-units = 1`, dependencies `opt-level = "s"` | 3.06 MB     | 19.93 MB   | 16.88 MB | 7.19 MB       |

    The lead's probe found about 13 MB with `opt-level = "s"` and LTO on the whole crate and no layout feature, which cannot draw a flowchart. The user chose to keep the repository's profile. `apps/ios/README.md` gets a `## Mermaid cost` section after "Markdown cost" with the first row, re-measured after the change, and the same commands.

15. **UI tests** (on the merged `jk`, which reuses one simulator per worktree). `DemoTests.testTranscriptDrawsLikeTheDesktop` and `DemoTests.testCardOptionsTickLikeCheckboxes`; `LayoutTests.testTranscriptControlsAreBigEnoughToTap`, a new function next to `testControlsAreBigEnoughToTap`. The loop of the private `tooSmall` that measures elements moves into `private func smallElements(_ queries: [XCUIElementQuery]) -> [String]`, which both use; `tooSmall` keeps its queries. The new test opens the three threads by id (`demo-2`, `demo-3`, `demo-4`), swipes the transcript down to the top and then up step by step until the last item shows, and at each step checks every hittable `button` under `app.element("transcript")` with the existing 43.5-point rule. The images test taps `tools-1` to unfold the tool rows before it reads `tool-meta-2`, and finds the diagrams with `identifier BEGINSWITH "diagram-mermaid:"`. It then taps Back, opens `demo-3`, waits up to 5 seconds for `image-file:/demo/slow-chart.png` and checks its value is "loading", then waits up to 20 seconds for the value "loaded". The placeholder shows from the first draw, before `LoadImage` is even sent, and stays for the 8 seconds the demo holds the first page, so the check does not race a short window.

## Left out

- An image viewer on tap (the desktop zooms an image): images show inline at fit size.
- The Mermaid "Show source" toggle: the source shows only when drawing fails.
- Diagrams inside a streaming reply: they draw when the reply finishes. The desktop draws a closed fence while the reply still streams.
- Tool call input and output when a row unfolds: the protocol does not carry them; the phone keeps its fold of a run of tool calls.
- The option list with "Chosen" of an answered question record: the protocol does not carry closed records' options.
- File attachment chips, "Sent from phone", summaries, custom messages and turn-change cards: not asked for.
- Faster loading of large images (desktop downscaling, several pages in flight): one page per round trip is about 48 KB.
- A release profile change that saves about 4 MB (the user kept the profile; TASK-360.14).

## Risks / Trade-offs

- [Binary size] +21 MB uncompressed, about +9 MB to download. The estimate was about 13 MB; the measured number is higher. -> The user accepted it; size tuning is on TASK-360.14.
- [Main-thread rendering] A diagram takes 10 to 150 ms on an M1 Max, more on a phone, and renders when it scrolls into view. -> One at a time, only on demand; a theme change redraws only ready diagrams.
- [Large images] A 4 MiB image needs about 88 round trips. -> The placeholder shows meanwhile; out of scope to speed up.
- [Path check by substring] A path that occurs in the text but not as an image source still passes the reference check. -> All other checks (local path, extension, regular file, signature, size) still apply, as for the window's own local images.
- [Shared files with TASK-360.32] `CardBar.swift`, `ThreadScreen.swift` and `LayoutTests.swift`. -> Edits are limited to decisions 13 and 15; merge `jk` when TASK-360.32 lands.

## Size

The change has 22 scenarios, but only 12 are new or changed. The other 10 are existing scenarios copied without change, because a modified requirement must repeat all its scenarios: 8 markdown scenarios moved into the requirement that replaces "Assistant replies become GitHub-style markdown blocks", the streaming-reply scenario, and the disjoint-version scenario.

The 12 new or changed ones: 2 protocol (versions, generated types), 2 desktop (entry fields, image answers), 5 core (items, markdown images, the cached-reply check, image loading, diagrams) and 3 iOS UI tests (transcript, card options, touch size).

Keep one change. The user decided in discuss not to split this task. Images and Mermaid share the new image state, the image effect, the `LoadImage` event and the iOS `TranscriptImage` view, so a split would build that plumbing in one slice and use it in the other.

## Review bar

The scenario checks prove: the protocol's version range, types and JSON; the desktop's projection fields and every refusal rule of the image handler, page sizes and byte-exact reassembly; the core's markdown blocks for images and diagrams, the item view, the image loading state machine with its failures and restarts, diagram rendering in both themes, theme locking and failure; that every listed diagram type draws and others fail as unsupported; and, in the simulator, that the demo's images, the loading placeholder of a slow image, fallbacks, diagrams, tool meta and worked line appear with the right states and texts, that a card option ticks and unticks, and that every transcript button is at least 44 points.

They do not prove: that the transcript and the card options look like the desktop (colours, spacing, fonts, image and diagram size), diagram accuracy against mermaid.js beyond the spike, speed on a phone, the final binary size on TestFlight, real relay throughput, or memory with many images. The user checks the look on the TestFlight build that every push to `jk` produces. These gaps are accepted risks.

## Open Questions

None. The user decided on 2026-12-17:

1. Keep the repository's release profile (+21.1 MB measured, decision 14). Size tuning is noted on TASK-360.14.
2. No per-message timestamps; the "Worked for" line is the only time display, and the phone keeps folding runs of tool calls.
3. Images up to 4 MiB, one page per round trip.

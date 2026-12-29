## Why

The phone's transcript does not look like the desktop's. User messages are raw text. Tool rows have no tool name, glyph or status. Markdown images show as their source text, so a screenshot the agent points to, or one the user pasted, cannot be seen. Mermaid diagrams show as code. The card's answer buttons are plain bordered buttons, not the desktop's checkbox rows. Some transcript controls are smaller than 44 points.

This is TASK-360.33, part of the iOS epic TASK-360. It builds on the shared theme of TASK-360.31. The user asked for it on 2026-12-17 ("Please make this goooooooood"), and asked for images and Mermaid to work.

## What Changes

- **Transcript content.** The core parses user messages as markdown, like the desktop. Tool rows carry the desktop's glyph, status and "tool - status" line, and a failed call shows as failed. A "Worked for 2m 5s" line sits above a turn's final reply, as on the desktop.
- **Images.** Local markdown images (absolute paths, Windows drive paths, `file://`) and image attachments of user messages show in the transcript. The desktop sends their bytes over the encrypted channel in pages under 64 KB. The desktop answers only for images the open thread's transcript holds, only image files, and only up to 4 MiB. The phone shows a placeholder while an image loads and the desktop's fallback (alt text and source) when it cannot be shown. A remote `http(s)` image shows the same fallback: no proxy and no direct fetch, as on the desktop.
- **Mermaid.** The core draws each finished Mermaid fence to a PNG in the phone's light or dark theme with the `merman` crate (0.12.5, MIT OR Apache-2.0). The diagram types are flowchart, sequence, state, class, ER, gantt, pie, mindmap, timeline, git graph and journey; any other type fails with an "unsupported diagram type" error. A diagram that cannot be drawn shows its source and the error line, like the desktop. The merman code sits in its own core module, `diagram`.
- **Card answer controls.** The options of the card above the composer tick and untick like the desktop's checkbox rows, and report their state. The card row's frame (the inset bar, its heading, chevron and dismiss x) is TASK-360.32, not this change.
- **Touch size.** Every button in the transcript is at least 44 x 44 points.
- **Protocol version 2.** The image messages are new envelope variants, so the protocol goes to version 2. A phone sends image requests only on a version 2 session. An older desktop or phone keeps working on version 1, and the phone then shows the fallback for desktop images. New entry fields are optional.

Not changing: the composer and the card row frame (TASK-360.32); attachments from the phone (TASK-360.34); remote images on both apps.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 2 with image request, page and missing messages; optional entry fields for image attachments, the tool call and the worked duration.
- `desktop-remote-api`: the projection fills the new entry fields, and the desktop answers image requests with strict checks.
- `remote-client-core`: user messages as markdown, tool row status and glyph, worked lines, markdown images, image loading page by page, and Mermaid diagrams drawn to PNG.
- `ios-app`: the transcript draws images with a loading placeholder and fallbacks, diagrams, tool rows and worked lines; card options tick and untick; 44-point transcript controls.

## Impact

- `crates/pi-remote-protocol`: `envelope.rs`, `lib.rs`, the generated TypeScript and Swift types, `README.md`, tests.
- `apps/desktop`: `electron/remote/phone-projection.ts`, `phone-view.ts`, a new `phone-images.ts`, `electron/conversation/local-images.ts` (export of the type sniffer), a new `contracts/turn-markers.ts` taken out of `src/features/conversation/timeline-turns.ts`, unit tests.
- `crates/pi-remote-core`: `markdown.rs`, `items.rs`, `mirror.rs`, `app.rs`, `view.rs`, `effects.rs`, `demo.rs`, new `images.rs` and `diagram.rs`, the bundled font under `assets/`, tests. New dependency `merman` 0.12.5. The iOS core grows by about 21 MB (measured in design.md, decision 14).
- `apps/ios`: `Pi/Views` (MessageView, ReplyView, ToolGroupView, QuestionView, the answer controls in CardBar, a new TranscriptImage view), `Pi/Shell/CoreShell.swift`, `RootView.swift`, `Pi/Theme/Theme.swift`, UI tests.

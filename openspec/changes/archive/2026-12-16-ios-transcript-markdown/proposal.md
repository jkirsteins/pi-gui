## Why

Agent replies are markdown, often with tables and code. The iOS app (epic TASK-360) shows them as plain paragraphs today, which is hard to read on a phone. Backlog task TASK-360.19 asks for GitHub-style markdown and syntax-highlighted code in the phone transcript. Epic decision 4 puts client logic in reusable Rust, so the Rust phone core parses and highlights, and SwiftUI only draws.

## What Changes

- The phone core (`crates/pi-remote-core`) parses each assistant entry with `pulldown-cmark` 0.13 into a flat list of blocks: paragraphs, headings, list items, quotes, code blocks, GitHub tables, footnotes and rules, with inline bold, italic, strikethrough, code and links. Task-list items carry a checked flag.
- A link keeps its target only for `http` and `https`, in any letter case. Any other link shows as plain text. Images, HTML blocks and inline HTML show as their source text.
- The core highlights code blocks with `syntect` 5.3 and `two-face` 0.5.3 (221 grammars). Each code line arrives as runs with a token class. An unknown or missing language arrives as plain runs. Swift maps classes to colours.
- A streaming entry is parsed again on each change, without highlighting. A finished entry is parsed and highlighted once and cached, so an unchanged finished entry is not processed again.
- The view model: an assistant entry becomes a new item `ItemView::Reply { index, streaming, blocks }`. A user entry stays `ItemView::Message`, now `{ index, text }`, with its raw text. Tool groups do not change.
- The iOS app draws the blocks. Links open in the system browser. A wide table and a long code line scroll sideways, so a reply never gets wider than the screen.
- The demo gets markdown: the reply that streams in "Add an offline banner" and the last reply in "Fix the contact form".
- The added stripped core size and the first-render time of a 480-line TypeScript block are measured and recorded in `apps/ios/README.md`.

Not changing: the desktop, the relay, the protocol crate and its wire format, user messages, tool groups, and cards (TASK-360.9).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: assistant entries become reply items with markdown blocks and highlighted code; streaming and caching rules.
- `ios-app`: the transcript draws markdown replies, the streaming reply keeps its layout, and the markdown cost is recorded.

## Impact

- `crates/pi-remote-core`: new dependencies (`pulldown-cmark`, and `syntect` + `two-face` split by target: Oniguruma on Apple, fancy-regex elsewhere), a new module `markdown`, new view types, a reply cache in the mirror, changes in `items.rs`, `view.rs`, `app.rs` and `demo.rs`, new tests in `tests/markdown.rs`, an example `examples/markdown_cost.rs`.
- `apps/ios`: a new `ReplyView.swift`, changes in `ThreadScreen.swift` and `MessageView.swift`, UI tests in `DemoTests.swift`, a `Markdown cost` section in `README.md`, a check `apps/ios/scripts/markdown-cost.test.mjs`.
- The stripped iOS core grows by about 1.65 MB (spike numbers from TASK-360.8).

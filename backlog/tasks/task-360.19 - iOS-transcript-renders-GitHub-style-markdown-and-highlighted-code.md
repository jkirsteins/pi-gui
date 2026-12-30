---
id: TASK-360.19
title: iOS transcript renders GitHub-style markdown and highlighted code
status: Done
assignee: []
created_date: '2026-12-15T22:06:50Z'
updated_date: '2026-12-16T13:01:05Z'
labels:
  - ios
  - remote
dependencies:
  - TASK-360.8
  - TASK-360.20
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 492000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Agent replies are markdown, often with tables and code. The user asked (2026-12-15) for rich rendering in the first iOS app: GitHub-style markdown plus syntax highlighting. TASK-360.8 grew to about 3000 lines, so the user split this part into its own subtask (2026-12-16). TASK-360.8 shows assistant text as plain paragraphs, and this task replaces that.

Decisions:
- Markdown is parsed in the Rust phone core (`crates/pi-remote-core`) with `pulldown-cmark`, into a small block list. SwiftUI only draws the blocks. Add no Swift markdown package. This follows epic decision 4: client logic in reusable Rust.
- Cover paragraphs, headings, lists, code blocks and quotes, with inline bold, italic, code and links. Add GitHub-style tables, strikethrough, task-list checkboxes and footnotes. A table too wide for the screen scrolls sideways.
- Syntax highlighting is done in the core with `syntect`; the core emits coloured runs. An unknown language shows as plain monospace.
- A streaming entry is parsed again as its text grows, with no incremental parser.
- Links open only for http and https, in the system browser.
- Images and raw HTML show as plain text.

The TASK-360.8 designer measured this in spikes: `syntect` with 221 grammars adds about 1.65 MB to the stripped core (1.19 MB -> 2.84 MB). The first render of a 480-line TypeScript block takes 63 to 100 ms on a heavily loaded machine, and a 40-line block 1.5 to 4 ms. The TASK-360.8 design had 3 scenarios for this part: markdown blocks, highlighted code, and markdown drawn in the app with safe links and sideways-scrolling tables. Start from those.

Needs: TASK-360.8 (the app and the transcript view models). TASK-360.9 (cards) waits on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.7, TASK-360.8, TASK-360.9
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The core turns an assistant entry into blocks for paragraphs, headings, lists, code blocks, quotes, GitHub tables, task lists and footnotes, with inline bold, italic, strikethrough, code and links, covered by cargo tests
- [ ] #2 Code blocks in a known language arrive as coloured runs, and an unknown language arrives as plain monospace text
- [ ] #3 The app draws these blocks; a wide table scrolls sideways, and a link opens in the system browser only for http and https
- [ ] #4 A streaming assistant entry re-renders as its text grows without breaking the layout
- [ ] #5 The app binary size added and the first-render time of a long code block are measured and recorded
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Carried over from the TASK-360.8 design (spikes run 2026-12-15 on this Mac: Xcode 27.0, iOS 26.3 simulator, Rust 1.95, in /tmp/ios-spike; the machine was heavily loaded, so times are upper bounds).

**Hand-off from TASK-360.8.** In TASK-360.8 a thread view item is `ItemView::Message { index, kind, streaming, text: String }`, drawn with `Text(verbatim:)`. Tool runs are already folded (`ItemView::Tools`). This task replaces `text` with `blocks: Vec<BlockView>` for assistant entries. User entries stay raw text and are never parsed.

**pulldown-cmark 0.13.6** (`default-features = false`) builds for aarch64-apple-ios-sim and x86_64-unknown-linux-gnu. With `ENABLE_TABLES | ENABLE_STRIKETHROUGH | ENABLE_TASKLISTS | ENABLE_FOOTNOTES` it emits `Table(alignments)`, `TableHead`/`TableRow`/`TableCell`, `Strikethrough`, `TaskListMarker(bool)` right after `Item`, `FootnoteReference(label)` and `FootnoteDefinition(label)`. Use `into_offset_iter()` to get source slices: images, HTML blocks and inline HTML can then show as their source text. An unclosed fence becomes a code block that runs to the end. Bare URLs without `<>` are not links (no GFM autolink literal). Tight list items have no `Paragraph` event, so open a text block on the first `Text`.

**Highlighter: syntect 5.3.0 + two-face 0.5.3** (221 grammars, including TypeScript, TSX, Swift, Kotlin and TOML; syntect's own default set has 75 and lacks TypeScript, Swift and TOML).
- Size, stripped iOS release cdylib (`cargo build --release --target aarch64-apple-ios`, then `strip -x`): core alone 1.19 MB; two-face + Oniguruma 2.84 MB; two-face + fancy-regex 3.91 MB; syntect defaults + fancy-regex 3.29 MB.
- First block in a fresh process, release build (includes the lazy grammar compile). Oniguruma: 480 lines of TypeScript 63 to 100 ms (40 to 56 ms on repeat), 480 lines of Rust 12 ms, 6 lines of TypeScript 22 ms, 40 lines of Swift, Rust or Python 1.5 to 4 ms. fancy-regex: 480 lines of TypeScript 374 to 438 ms, 6 lines 257 ms. A debug build is 5 to 10 times slower, so build the core in release for the app.
- **Target split.** Oniguruma is C. On Apple targets it links only with `IPHONEOS_DEPLOYMENT_TARGET=18.0` set (else `___chkstk_darwin` is undefined, because the onig_sys objects target iOS 27). `cargo check --target x86_64-unknown-linux-gnu` from this Mac fails with it (`x86_64-linux-gnu-gcc` not found). Use target-specific dependencies: `[target.'cfg(target_vendor = "apple")'.dependencies]` syntect `default-features = false, features = ["parsing", "regex-onig"]` and two-face `features = ["syntect-onig"]`; `[target.'cfg(not(target_vendor = "apple"))'.dependencies]` the same with `regex-fancy` and `syntect-fancy`. With that split, `cargo check -p pi-remote-core --lib --target x86_64-unknown-linux-gnu` passed, so `scripts/check-remote-core-portable.mjs` stays valid.
- **Token classes without a theme file.** Build a `syntect::highlighting::Theme` in code whose scope selectors set the foreground red channel to a class number. These selectors, in this order, gave the right classes for Rust `fn main() { let s = "hi"; } // done`, TypeScript `const x = 'y';` and Swift `let a = 1 // c`: `comment` -> Comment; `keyword - keyword.operator, storage` -> Keyword; `string` -> String; `constant.numeric, constant.language, constant.character` -> Number; `entity.name.function, support.function, variable.function` -> Function; `entity.name.type, entity.name.class, support.type, support.class` -> Type. Everything else is Plain. `find_syntax_by_token` resolves ts, typescript, tsx, swift, kotlin, toml, sh, bash, json, py, js, yaml, diff, go, c, html, css, sql and md, and returns None for unknown tokens.
- Highlight only once an entry has finished streaming, and cache the blocks per entry (text + streaming flag) in the mirror, so a finished entry is parsed and highlighted once. Re-parse a streaming entry without highlighting.

**Swift typegen lesson.** facet typegen writes a field or case name as-is. A field named `class` produced invalid Swift ("Keyword 'class' cannot be used as an identifier"). Use `token` for the run's class field and `Auto` (not `None`) for the "no alignment" case. A case named `Type` compiled fine as `.type`. Nested `Vec`s, `Option<bool>`, `u8` and enums with data all decoded in the app.

**XCUITest findings.** A link inside a SwiftUI `Text(AttributedString)` shows up as `app.links["<link text>"]`, and only spans with a `.link` attribute do. Tapping it brought `com.apple.mobilesafari` to the foreground (`XCUIApplication(bundleIdentifier:).wait(for: .runningForeground, timeout: 15)`). A horizontal `ScrollView` holding a `Grid` of 8 columns at 120 pt: the last header's frame was outside the 402 pt window, and inside it after two `swipeLeft()`. Calling `isHittable` on an off-screen element throws ("Activation point invalid"), so compare frames with `window.frame.contains(element.frame)`. Swift must never parse markdown itself: build spans with `AttributedString(span.text)`, not `AttributedString(markdown:)` or `Text` with a `LocalizedStringKey`. TASK-360.8 builds the app with Swift 6, complete concurrency checking and warnings as errors: UI test classes must be `@MainActor`.

**The three scenarios the TASK-360.8 design had for this part** (start from them):
1. A cargo test: an assistant entry with a level-2 heading; a paragraph with bold, italic, strikethrough, code and links to https, `mailto:`, `javascript:` and `HTTPS://` (only the http/https ones keep their link, in any letter case); a bullet list holding an ordered list that starts at 3 (markers `3.`, `4.`, depth 2); a task list; a quote; a table with left/center/right alignment and inline styles in its cells; a footnote reference shown as `[1]` plus its definition as a footnote block; an image and an HTML block shown as source text.
2. A cargo test: highlighting of `rust` and `ts` blocks with keyword/string/comment classes; runs that join back to the source line; plain runs for an unknown language and for no language; no highlighting while the entry streams, the same runs once it finishes, and a render counter that does not grow for an unchanged finished entry (thread-local, because cargo runs tests in parallel).
3. A UI test on the demo: a heading, a task item and a code line show; the link "form docs" exists and "unsafe link" is not a link; the table's last header lies outside the window until a swipe left; tapping the link opens Safari. Demo content for it: a markdown reply in thread demo-3 with a heading, bold, strikethrough, an https link and a `javascript:` link, a task list, a 6-column table, a footnote, a quote and a `ts` code block.

OpenSpec change: ios-transcript-markdown (Spec task, lead thread started 2026-12-16).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #165: https://github.com/jkirsteins/pi-gui/pull/165
<!-- SECTION:FINAL_SUMMARY:END -->

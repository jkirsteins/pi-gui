## 1. Core: blocks and markdown parsing

- [x] 1.1 Write `crates/pi-remote-core/tests/markdown.rs` with `markdown_blocks_cover_github_elements` (scenario "Every supported element becomes the right block") and see it fail
- [x] 1.2 Add the dependencies of design section 3 to `crates/pi-remote-core/Cargo.toml` (target split for syntect and two-face)
- [x] 1.3 Add the view types of design section 1 to `view.rs`; change `ItemView::Message` to `{ index, text }` and add `ItemView::Reply`
- [x] 1.4 Add `src/markdown.rs` with `render` and `render_count` and the parsing rules of design section 2; export it from `lib.rs`
- [x] 1.5 Run `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_blocks_cover_github_elements`, commit (with this OpenSpec change) and push; open the draft pull request against `jk`

## 2. Core: highlighting

- [x] 2.1 Write `code_blocks_arrive_as_highlighted_runs` in `tests/markdown.rs` and see it fail
- [x] 2.2 Add highlighting as in design section 3 (lazy syntax set, in-code theme, line-ending strip, run merge, plain fallback)
- [x] 2.3 Run `node scripts/check-cargo-test.mjs pi-remote-core markdown code_blocks_arrive_as_highlighted_runs`, commit and push

## 3. Core: reply items, streaming and the cache

- [x] 3.1 Update `tests/items.rs` `consecutive_tool_entries_fold_into_one_group` to the modified scenario, and write `streaming_reply_reparses_and_finished_reply_renders_once` in `tests/markdown.rs`; see them fail
- [x] 3.2 Add `Mirror::replies` and `refresh_replies`, call it in `RemoteCore::update`, and build `ItemView::Reply` / `ItemView::Message` in `items.rs` from the cache (design section 4)
- [x] 3.3 Fix other tests that read `ItemView::Message`; keep `tests/demo.rs` passing
- [x] 3.4 Run both checks, `pnpm check:rust` and `node scripts/check-remote-core-portable.mjs`, commit and push

## 4. App: drawing and demo content

- [x] 4.1 Change the demo content in `demo.rs` (design section 6)
- [x] 4.2 Write `testMarkdownReplyRenders` and change `testOpenThreadStreamsAndLoadsOlder` in `apps/ios/PiUITests/DemoTests.swift` (design section 7)
- [x] 4.3 Add `ReplyView.swift`, update `ThreadScreen.swift` and `MessageView.swift` (design section 5)
- [x] 4.4 Run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownReplyRenders`, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testOpenThreadStreamsAndLoadsOlder --no-build` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testToolCallsFold --no-build`, then `pnpm check:ios`; commit and push

## 5. Cost record

- [x] 5.1 Write `apps/ios/scripts/markdown-cost.test.mjs` (design section 8) and add it to `test:guards` in `package.json`; see it fail on the README without the section
- [x] 5.2 Add `crates/pi-remote-core/examples/markdown_cost.rs`
- [x] 5.3 Measure the size before (base `jk` in a temporary worktree outside this one) and after, and the first-render time; write the `## Markdown cost` section in `apps/ios/README.md`
- [x] 5.4 Run `node --test apps/ios/scripts/markdown-cost.test.mjs`, commit and push

## 6. Close

- [x] 6.1 Run every scenario check, `pnpm check:rust`, `pnpm check:ios`, `node scripts/check-remote-core-portable.mjs` and the full `node apps/ios/scripts/ios.mjs test`; report the commands and results

## Review fix round 1

Findings 1 and 2 have one cause: `Builder` in `crates/pi-remote-core/src/markdown.rs` keeps one shared `spans` buffer, and a block nested in an item or footnote either flushes the item early (`flush_item`) or writes into the same buffer. The fix replaces `item` and `footnote` with a stack of open text containers. Every nested block then goes to the container that holds it. The parser always closes every tag it opens, so no extra guard is needed.

- [x] R1.1 (finding 1, Rule 1: demonstrated defect, the probe prints FAIL for "list after code" and "list after nested list") and (finding 2, Rule 1: demonstrated defect, the probe prints FAIL for "footnote with table"). Restructure `Builder` in `markdown.rs`:
  - Add `enum FrameKind { Item(ItemHead), Footnote(String) }` and `struct Frame { kind: FrameKind, quote: bool, spans: Vec<SpanView>, after: Vec<BlockView> }`. Replace the fields `item: Option<ItemHead>` and `footnote: Option<String>` with `frames: Vec<Frame>`. Add `cell: Vec<SpanView>` to `TableState`.
  - Add `fn spans_mut(&mut self) -> &mut Vec<SpanView>`: the open table's `cell` when a table is open, else the top frame's `spans` when a frame is open, else `self.spans`. `push` reads and writes only through `spans_mut` (the merge with the last span included).
  - Add `fn emit(&mut self, block: BlockView)`: push to the top frame's `after` when a frame is open, else to `self.blocks`.
  - `Tag::Item`: compute the marker as today and push `Frame { kind: Item(ItemHead { depth, marker, checked: None }), quote: self.quote > 0, .. }`. Do not flush. `TaskListMarker` sets `checked` on the top frame when it is an `Item`.
  - `TagEnd::Item`: pop the frame. Build its block as `flush_item` does today (a `Quote` with the marker prefix when `frame.quote`, else a `ListItem`), call `emit` with it, then `emit` each block of `frame.after` in order.
  - `Tag::FootnoteDefinition(label)`: push `Frame { kind: Footnote(n.to_string()), quote: false, .. }`. `TagEnd::FootnoteDefinition`: pop it, `emit(BlockView::Footnote { label, spans })`, then `emit` each block of `after`.
  - `Tag::Paragraph | Tag::Heading`: when a frame is open and its spans are not empty, push a plain `"\n"` (as today, through `spans_mut`).
  - `TagEnd::Paragraph` when no frame and no table is open, and `TagEnd::Heading` when no frame is open: build the block from `self.spans` as today and `emit` it. Inside a frame they do nothing.
  - `TagEnd::CodeBlock`, `TagEnd::Table`, `Event::Rule` and `Tag::HtmlBlock` call `emit` with their block. `Tag::List`, `Tag::CodeBlock`, `Tag::Table`, `Tag::FootnoteDefinition`, `Event::Rule` and `Tag::HtmlBlock` no longer call `flush_item`. `TagEnd::TableCell` takes `table.cell` (not `self.spans`) into the row.
  - Delete `flush_item`. `flush_loose` and `finish` keep working on `self.spans` only, and `flush_loose` drops its `footnote`/`table` conditions where no longer needed (it runs only when no frame is open, because `TagEnd::Item` and `TagEnd::BlockQuote` call it after the pop).
- [x] R1.2 (finding 3, Rule 1: demonstrated defect, the probe prints FAIL for "footnote case"). Add `unicase = "2.10"` to `[dependencies]` of `crates/pi-remote-core/Cargo.toml` (pulldown-cmark already uses 2.10.0, so `Cargo.lock` gains no new package). Change `footnote_numbers` to `HashMap<UniCase<String>, usize>` and key `number()` with `UniCase::new(label.to_owned())`. pulldown-cmark matches footnote labels with `UniCase` (`firstpass.rs:1737`, `parse.rs:2055`), so the numbering then matches the parser.
- [x] R1.3 (findings 1 to 3, test). In `crates/pi-remote-core/tests/markdown.rs`, change `ELEMENTS` and `expected` of `markdown_blocks_cover_github_elements` to the amended scenario:
  - Replace the line `- first` with these lines: `- first`; a blank line; two spaces and three backticks followed by `text`; two spaces and `example`; two spaces and three backticks; a blank line; two spaces and `first again`. In `expected`, `item(1, "-", None, "first")` becomes `item(1, "-", None, "first\nfirst again")` followed by `BlockView::Code { language: "text".into(), lines: vec![vec![run("example", TokenView::Plain)]] }`. Move the helper `run` above this test.
  - Replace `Ref[^1].` with `Ref[^NOTE].` and the definition with `[^note]: The note.`, blank line, `    | A |`, `    |---|`, `    | B |`, blank line, `    More note.`. In `expected`, the footnote spans become `vec![span("The note.\nMore note.")]`, followed by `BlockView::Table { alignments: vec![AlignView::Auto], head: vec![cell(vec![span("A")])], rows: vec![vec![cell(vec![span("B")])]] }`.
  - Before the fix this test fails three ways: the text `first again` is a top-level paragraph, the footnote is numbered `2`, and the head cell is `The note.A`. Run `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_blocks_cover_github_elements` and `/tmp/pi-review-165.28b28M/probe` (rebuild it against the fixed crate if it is a stale binary); both must pass.
- [x] R1.4 (finding 4, Rule 3: a check gap inside the review bar, shown by the mutation in `/tmp/pi-review-165.28b28M/once-mutation`, which still passed). In `streaming_reply_reparses_and_finished_reply_renders_once`, add `let before = render_count();` just before the `push_change` with seq 3 (the finishing change). Replace `let count = render_count();` with `assert_eq!(render_count(), before + 1, "the finished reply renders once");`, and the last line with `assert_eq!(render_count(), before + 1);`. Apply the mutation from the once-mutation copy (an extra `markdown::render` before an uncached finished reply is stored in `Mirror::refresh_replies`) to the worktree, run the check and see it fail, then remove the mutation and see it pass.
- [x] R1.5 Commit the spec and design edits of this round (`openspec/changes/ios-transcript-markdown/specs/remote-client-core/spec.md`, `design.md`, `tasks.md`) with the fixes. Run `pnpm check:rust`, `node scripts/check-remote-core-portable.mjs`, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownReplyRenders` (the demo reply has a list, table and footnote, so the drawn result must not move) and the four markdown/items cargo checks. Push.

Refuted findings: none.

## Review fix round 2

Cause: since round 1, an open item or footnote frame takes all text, and `TagEnd::Paragraph` and `TagEnd::Heading` emit nothing while any frame is open. So the frame swallows every text block nested in it, not only its own paragraphs. The whole class is: a quote inside an item (the finding), a quote inside a footnote, and a heading inside an item or footnote. Before round 1, a heading inside an item was also merged into the item. The fix gives one rule: a frame owns the text only of paragraphs directly inside it. Any other text block nested in it is its own block, emitted into the frame's `after` list. A spike in `/tmp/md-r2-spike` (a copy of the worktree at b4a44899) passed with these exact edits: all `pi-remote-core` tests, clippy with `-D warnings`, the reviewer's case, a quote in a footnote, a heading in an item, a list inside a quote, and a quote under a nested item.

- [x] R2.1 (finding, Rule 1: a reproduced regression on lines the round-1 fix changed; `/tmp/pi-review-165-r1.VR3XFP/quote` exits 101). In `crates/pi-remote-core/src/markdown.rs`, apply exactly this diff (also saved as `/tmp/md-r2-spike/markdown-r2.diff`):
  - `Frame.quote` becomes `u32`: the quote depth when the frame opened (`quote: self.quote` for items and footnotes). `close_frame` tests `frame.quote > 0`.
  - `Builder` gets `heading: bool` (start `false`). `Tag::Heading` sets it to `true`. `TagEnd::Heading` sets it to `false` and always emits its block (`Quote` when `self.quote > 0`, else `Heading`), with no guard.
  - New `fn frame_owns_text(&self) -> bool { !self.heading && self.frames.last().is_some_and(|f| f.quote == self.quote) }`.
  - `spans_mut` returns the table cell when a table is open, the top frame's spans when `frame_owns_text()`, else `self.spans`.
  - `Tag::Paragraph` pushes the joining `"\n"` only when no table is open, `frame_owns_text()` holds and the frame's spans are not empty. `Tag::Heading` no longer joins.
  - `TagEnd::Paragraph` emits a block when no table is open and `!frame_owns_text()`.
  - `flush_loose` calls `self.emit(block)` instead of `self.blocks.push`.

```diff
@@ struct Frame
-    quote: bool,
+    quote: u32,
@@ struct Builder
     quote: u32,
+    heading: bool,
@@ Builder::new
             quote: 0,
+            heading: false,
@@ fn spans_mut
-        if let Some(table) = self.table.as_mut() {
-            &mut table.cell
-        } else if let Some(frame) = self.frames.last_mut() {
-            &mut frame.spans
-        } else {
-            &mut self.spans
+        let owns = self.frame_owns_text();
+        match (self.table.as_mut(), self.frames.last_mut()) {
+            (Some(table), _) => &mut table.cell,
+            (None, Some(frame)) if owns => &mut frame.spans,
+            _ => &mut self.spans,
         }
     }
 
+    fn frame_owns_text(&self) -> bool {
+        !self.heading && self.frames.last().is_some_and(|f| f.quote == self.quote)
+    }
+
@@ fn close_frame
-            FrameKind::Item(head) if frame.quote => {
+            FrameKind::Item(head) if frame.quote > 0 => {
@@ fn flush_loose
-            self.blocks.push(self.text_block(spans));
+            let block = self.text_block(spans);
+            self.emit(block);
@@ fn start
-            Tag::Paragraph | Tag::Heading { .. }
+            Tag::Heading { .. } => self.heading = true,
+            Tag::Paragraph
                 if self.table.is_none()
+                    && self.frame_owns_text()
                     && self.frames.last().is_some_and(|f| !f.spans.is_empty()) =>
@@ Tag::Item
-                    quote: self.quote > 0,
+                    quote: self.quote,
@@ Tag::FootnoteDefinition
-                    quote: false,
+                    quote: self.quote,
@@ fn end
-            TagEnd::Paragraph if self.frames.is_empty() && self.table.is_none() => {
+            TagEnd::Paragraph if self.table.is_none() && !self.frame_owns_text() => {
@@
-            TagEnd::Heading(level) if self.frames.is_empty() => {
+            TagEnd::Heading(level) => {
+                self.heading = false;
```

- [x] R2.2 (test for the finding's whole class). In `crates/pi-remote-core/tests/markdown.rs`, extend `markdown_blocks_cover_github_elements` to the amended scenario 2 (the diff is saved as `/tmp/md-r2-spike/test-r2.diff`):
  - In `ELEMENTS`, after the line `  first again`, add a blank line, `  > item quote`, a blank line and `  ### Item heading`, before `- second`.
  - In `ELEMENTS`, after the line `    More note.`, add a blank line and `    > quoted note`.
  - In `expected`, after the `Code` block of `example`, add `BlockView::Quote { spans: vec![span("item quote")] }` and `BlockView::Heading { level: 3, spans: vec![span("Item heading")] }`. After the footnote's `Table` (head `A`), add `BlockView::Quote { spans: vec![span("quoted note")] }`.
  - The spike shows this test fails on the code at b4a44899 (the frame merges the quote and heading text into the item and footnote) and passes after R2.1.
- [x] R2.3 Run `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_blocks_cover_github_elements`, `/tmp/pi-review-165-r1.VR3XFP/quote` (rebuilt against the fixed crate) and `/tmp/pi-review-165.28b28M/probe`, the other two markdown checks and the items check, `pnpm check:rust`, `node scripts/check-remote-core-portable.mjs`, and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownReplyRenders`. Commit the code, the test and this round's OpenSpec edits (`specs/remote-client-core/spec.md`, `design.md`, `tasks.md`) together, and push.

Refuted findings: none.

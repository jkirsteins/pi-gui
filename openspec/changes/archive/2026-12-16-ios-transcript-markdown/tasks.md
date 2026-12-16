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

### Round 2 amendment: one topic per scenario (the user's request)

The user rejected the round-2 amendment because scenario 2 packed about ten topics into one scenario. The scenarios are now split by topic (see the delta specs). This changes only tests and OpenSpec files: no product code changes. The inputs and expected blocks below were run against the code at cc0c4122 in `/tmp/md-r2-spike` and give exactly these results.

- [x] R2.4 In `crates/pi-remote-core/tests/markdown.rs`, delete `ELEMENTS` and `markdown_blocks_cover_github_elements`. Add one test per scenario. Each calls `render(<input>, false)` and asserts `assert_eq!(blocks, expected)` on the whole block list. Use the existing helpers (`span`, `bold`, `code`, `link`, `item`, `paragraph`, `cell`, `run`).
  - `markdown_headings_paragraphs_and_rules`: input `"## Heading two\n\nOne\ntwo\n\n---\n"`; expected `Heading { level: 2, spans: [span("Heading two")] }`, `paragraph("One two")`, `Rule`.
  - `markdown_inline_styles`: input ``"Some **bold**, *italic*, ~~gone~~ and `code`.\n"``; expected one `Paragraph` with the spans `span("Some ")`, `bold("bold")`, `span(", ")`, an italic `italic`, `span(", ")`, a strike `gone`, `span(" and ")`, `code("code")`, `span(".")`.
  - `markdown_links_keep_only_http_targets`: input `"[a](https://a.example) [b](HTTPS://b.example) [c](http://c.example) [m](mailto:x@y.example) [j](javascript:alert(1))\n"`; expected one `Paragraph` with the spans `link("a", Some("https://a.example"))`, `span(" ")`, `link("b", Some("HTTPS://b.example"))`, `span(" ")`, `link("c", Some("http://c.example"))`, `span(" m j")`.
  - `markdown_lists_nest_number_and_check`: input `"- first\n- second\n\n  3. three\n  4. four\n\n* [x] done\n* [ ] todo\n"`; expected `item(1, "-", None, "first")`, `item(1, "-", None, "second")`, `item(2, "3.", None, "three")`, `item(2, "4.", None, "four")`, `item(1, "-", Some(true), "done")`, `item(1, "-", Some(false), "todo")`.
  - `markdown_nested_blocks_follow_their_item_or_footnote`: input, line by line: `- first`, ``, two spaces + three backticks + `text`, `  example`, two spaces + three backticks, ``, `  first again`, ``, `  - nested`, ``, `  > item quote`, ``, `  ### Item heading`, `- second`, ``, `Ref[^n].`, ``, `[^n]: The note.`, ``, `    | A |`, `    |---|`, `    | B |`, ``, `    More note.`, ``, `    > quoted note`. Expected, in order: `item(1, "-", None, "first\nfirst again")`; `Code { language: "text", lines: [[run("example", Plain)]] }`; `item(2, "-", None, "nested")`; `Quote { spans: [span("item quote")] }`; `Heading { level: 3, spans: [span("Item heading")] }`; `item(1, "-", None, "second")`; `paragraph("Ref[1].")`; `Footnote { label: "1", spans: [span("The note.\nMore note.")] }`; `Table { alignments: [Auto], head: [cell([span("A")])], rows: [[cell([span("B")])]] }`; `Quote { spans: [span("quoted note")] }`.
  - `markdown_quotes`: input `"> a quote\n>\n> - item\n> - [x] done\n"`; assert three `Quote` blocks and compare the joined text of each block's spans with `a quote`, `- item` and `- [x] done` (the marker is a separate span, so compare joined text, not spans).
  - `markdown_tables_keep_alignment_and_styles`: input ``"| L | C | R | N |\n|:--|:-:|--:|---|\n| **b** | `c` | r | n |\n"``; expected the `Table` block the old test expected (alignments Left, Center, Right, Auto; head `L`, `C`, `R`, `N`; one row `bold("b")`, `code("c")`, `span("r")`, `span("n")`).
  - `markdown_footnotes_number_and_match_labels`: input `"See [^b] and [^A].\n\n[^a]: Note A.\n\n[^B]: Note B.\n"`; expected `paragraph("See [1] and [2].")`, `Footnote { label: "2", spans: [span("Note A.")] }`, `Footnote { label: "1", spans: [span("Note B.")] }`.
  - `markdown_images_and_html_show_source`: input `"![alt](img.png)\n\ntext <b> more\n\n<div>block</div>\n"`; expected `paragraph("![alt](img.png)")`, `paragraph("text <b> more")`, `paragraph("<div>block</div>")`.
- [x] R2.5 In the same file, split `code_blocks_arrive_as_highlighted_runs` into two tests and delete it:
  - `code_in_known_languages_is_coloured`: only the `rust` and `ts` sources. Keep the checks for language, two lines, non-empty lines, runs that join back to each source line, and the keyword, function, string and comment runs.
  - `code_in_unknown_languages_is_plain`: only the `nosuchlang` and empty-language sources. Assert the languages `nosuchlang` and `""`, and that each line equals `vec![run(<source line>, TokenView::Plain)]`.
- [x] R2.6 In the same file, split `streaming_reply_reparses_and_finished_reply_renders_once` into two tests and delete it:
  - `streaming_reply_reparses_as_it_grows`: the part up to and including the check of the grown streaming reply (paragraph, table, plain `ts` line).
  - `finished_reply_highlights_once_and_is_cached`: open a thread with entry 0 assistant, streaming, text ``"```ts\nconst x = 1;"``. Take `let before = render_count();`. Push a change that finishes entry 0 with the text ``"```ts\nconst x = 1;\n```\n"``. Assert not streaming, a keyword run `const` in the code line, and `render_count() == before + 1`. Push a change that adds user entry 1 `thanks`. Assert the blocks are equal to before and `render_count() == before + 1`. Apply the round-1 mutation (an extra `markdown::render` before an uncached finished reply is stored in `Mirror::refresh_replies`), see this test fail, and remove the mutation.
- [x] R2.7 In `apps/ios/PiUITests/DemoTests.swift`, split the tests as in design section 7. Remove the width loop and the code-line check from `testOpenThreadStreamsAndLoadsOlder` and keep the height growth check. Add `testStreamingReplyStaysInsideTheWindow`. Replace `testMarkdownReplyRenders` with `testMarkdownReplyDrawsBlocks`, `testMarkdownLinksOpenOnlyWhenSafe` and `testWideTableScrollsSideways`.
- [x] R2.8 Run every scenario check (the 14 `check-cargo-test.mjs` commands and the 6 `ios.mjs test --only` commands of the delta specs, plus `node --test apps/ios/scripts/markdown-cost.test.mjs`), `pnpm check:rust` and `pnpm check:ios`. Commit the tests with this round's OpenSpec edits (`specs/remote-client-core/spec.md`, `specs/ios-app/spec.md`, `design.md`, `tasks.md`) and push.

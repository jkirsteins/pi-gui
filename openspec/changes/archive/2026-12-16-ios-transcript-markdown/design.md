## Context

TASK-360.8 shows each transcript entry as `ItemView::Message { index, kind, streaming, text }`, drawn with `Text(verbatim:)`. Tool runs are already folded into `ItemView::Tools`. The view model is built in `RemoteCore::view` (`crates/pi-remote-core/src/app.rs`) from `model.mirror.entries` by `items::items`. `view` takes `&Model`, so a cache must be filled in `update`, not in `view`.

All decisions below come from TASK-360.19 and epic TASK-360 (decision 4: client logic in reusable Rust, SwiftUI only draws). They are not reopened here.

## Goals / Non-Goals

Goals: GitHub-style markdown and highlighted code for assistant replies on the phone; a streaming reply that keeps its layout; a recorded size and time cost.

Non-goals: the desktop, the relay, the protocol crate wire format, user messages, tool groups, cards (TASK-360.9), an incremental parser, GFM autolink literals (bare URLs), rendering images or HTML.

## Decisions

### 1. View types (in `view.rs`)

```rust
pub enum ItemView {
    Message { index: u32, text: String },                          // user entries only
    Reply { index: u32, streaming: bool, blocks: Vec<BlockView> }, // assistant entries
    Tools { summary: String, running: bool, tools: Vec<ToolRowView> }, // unchanged
}

pub enum BlockView {
    Paragraph { spans: Vec<SpanView> },
    Heading { level: u8, spans: Vec<SpanView> },
    ListItem { depth: u8, marker: String, checked: Option<bool>, spans: Vec<SpanView> },
    Quote { spans: Vec<SpanView> },
    Code { language: String, lines: Vec<Vec<RunView>> },
    Table { alignments: Vec<AlignView>, head: Vec<CellView>, rows: Vec<Vec<CellView>> },
    Footnote { label: String, spans: Vec<SpanView> },
    Rule,
}

pub struct SpanView { text: String, bold: bool, italic: bool, strike: bool, code: bool, link: Option<String> }
pub struct CellView { spans: Vec<SpanView> }
pub struct RunView { text: String, token: TokenView }
pub enum AlignView { Auto, Left, Center, Right }
pub enum TokenView { Plain, Comment, Keyword, String, Number, Function, Type }
```

- All types derive `Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq` and enums with data get `#[repr(C)]`, like the existing view types. Every item has a doc comment (`missing_docs` is denied).
- `SpanView` has four bools: add `#[allow(clippy::struct_excessive_bools, reason = "...")]`, like `ComposerView`.
- `Message` drops `kind` and `streaming`: a user entry is never streaming and its kind is known. `EntryKindView` stays, because `EntryView` uses it.
- Field `token`, not `class`, and case `Auto`, not `None`: the TASK-360.8 typegen spike showed `class` breaks Swift and `None` clashes with Optional.
- The blocks are flat (no recursion): a flat list is easy to draw in SwiftUI and avoids recursive types in the generated Swift.

### 2. Parsing rules (module `crates/pi-remote-core/src/markdown.rs`, public as `pi_remote_core::markdown`)

Public API: `pub fn render(text: &str, streaming: bool) -> Vec<BlockView>` and `pub fn render_count() -> u64`. `render_count` reads a `thread_local!` `Cell<u64>` that `render` increments. It is thread-local because cargo runs tests in parallel threads.

Parser: `pulldown_cmark::Parser::new_ext(text, ENABLE_TABLES | ENABLE_STRIKETHROUGH | ENABLE_TASKLISTS | ENABLE_FOOTNOTES).into_offset_iter()`.

- Paragraph, heading: one block each. Soft break -> a space. Hard break -> `\n`.
- Lists: one `ListItem` per item. `depth` is 1 for a top-level list and grows by 1 per nested list. `marker` is `-` for a bullet item and `<n>.` for an ordered item, counting from the list's start number. `checked` is `Some(bool)` when a `TaskListMarker` follows the item, else `None`. Tight items have no `Paragraph` event: open the item's text on the first inline event. Several paragraphs in one item join with `\n`. A nested list item, code block, table, HTML block or rule inside an item is emitted as its own block after the item's block, in source order, and the item's text continues after it (review fix round 1). Only a paragraph directly inside an item or footnote joins its text. A heading inside it, and a paragraph or heading inside a quote opened inside it, is its own block after it, like other nested blocks (review fix round 2).
- Quote: each paragraph, heading or list item inside a quote becomes a `Quote` block with its spans. A list item inside a quote starts with its marker and a space as a plain span. A code block inside a quote stays a `Code` block.
- Code: `language` is the first whitespace-separated word of the info string, or `""` for an indented block or a fence without info. Lines split on `\n`; the line endings are not part of the runs. A trailing line ending does not create an extra empty line. An empty line is one plain run with empty text. An unclosed fence runs to the end of the text (pulldown-cmark does this).
- Table: `Table(alignments)` maps `Alignment::None` -> `Auto`, `Left`, `Center`, `Right`. The `TableHead` cells go to `head`; each `TableRow` is one entry of `rows`.
- Footnotes: footnote labels get numbers `1, 2, ...` in the order they are first seen (reference or definition). Labels match without letter case, with `unicase::UniCase` exactly as pulldown-cmark matches them. Blocks inside a definition (a table, code) follow the footnote block, like blocks inside an item. A `FootnoteReference` becomes a plain span `[<n>]`. A `FootnoteDefinition` becomes a `Footnote { label: "<n>" }` block, holding the text of its paragraphs joined with `\n`, where it appears in the source.
- Rule: `Rule`.
- Links: inside a link, every span has `link = Some(dest)` only when `dest` starts with `http://` or `https://`, compared without letter case (`to_ascii_lowercase`). Otherwise the spans have `link = None` and keep the link text. Autolinks `<https://...>` follow the same rule. Email autolinks have no `http` scheme, so they stay plain.
- Images: the whole image (from `Start(Image)` to `End(Image)`) becomes one plain span with the source slice from the offset iterator. Inline HTML: a plain span with its source. An HTML block: a `Paragraph` with one plain span holding the block's source, with the trailing line ending trimmed.
- Inline styles: `Strong` -> bold, `Emphasis` -> italic, `Strikethrough` -> strike, `Code(text)` -> a span with `code = true`. Adjacent text events with the same style and link merge into one span.

### 3. Highlighting

- Dependencies in `crates/pi-remote-core/Cargo.toml`:
  - `pulldown-cmark = { version = "0.13.6", default-features = false }`
  - `[target.'cfg(target_vendor = "apple")'.dependencies]`: `syntect = { version = "5.3.0", default-features = false, features = ["parsing", "regex-onig"] }` and `two-face = { version = "0.5.3", default-features = false, features = ["syntect-onig"] }`
  - `[target.'cfg(not(target_vendor = "apple"))'.dependencies]`: the same with `regex-fancy` and `syntect-fancy`.
- A `LazyLock<SyntaxSet>` holds `two_face::syntax::extra_newlines()`. A `LazyLock<Theme>` holds a theme built in code: default foreground red 0, and these scope selectors in this order, each setting the foreground red channel to the class number: `comment` -> 1 Comment; `keyword - keyword.operator, storage` -> 2 Keyword; `string` -> 3 String; `constant.numeric, constant.language, constant.character` -> 4 Number; `entity.name.function, support.function, variable.function` -> 5 Function; `entity.name.type, entity.name.class, support.type, support.class` -> 6 Type. Any other value is Plain.
- `find_syntax_by_token(language)` picks the grammar. `None` (unknown) or an empty language -> one plain run per line.
- With a grammar, `HighlightLines` runs over `LinesWithEndings` of the block's text. Strip the line ending from the last run of each line. Merge adjacent runs of the same class. Drop empty runs, but keep one empty plain run for an empty line. A highlighting error falls back to plain runs for the whole block.
- A streaming `render` never highlights: every code line is one plain run.

### 4. Streaming and the cache

- `Mirror` gets `replies: HashMap<u32, CachedReply>` with `CachedReply { text: String, streaming: bool, blocks: Vec<BlockView> }`.
- `Mirror::refresh_replies(&mut self)`: for every assistant entry, keep the cached blocks when the cached text and streaming flag equal the entry's; else call `markdown::render(&entry.text, entry.streaming)` and store the result. Then drop cache entries whose index has no assistant entry. Clearing `entries` (open another thread, snapshot) is covered by this drop step.
- `RemoteCore::update` calls `model.mirror.refresh_replies()` after `model.handle(event)` on every event.
- `items::items` takes the mirror (or the entries and the cache) and builds `ItemView::Reply` with the cached blocks (cloned). It never calls `render` itself.
- The demo host feeds the same mirror, so the demo follows the same rules.

### 5. Drawing in SwiftUI

- New `apps/ios/Pi/Views/ReplyView.swift`: a `VStack(alignment: .leading, spacing: 8)` of the blocks, with `.accessibilityElement(children: .contain)` and `.accessibilityIdentifier("message-\(index)")`, full width, leading aligned.
- Spans -> one `AttributedString`: for each span, `AttributedString(span.text)`, then set bold or italic font, `strikethroughStyle = .single`, a monospaced font for code, and `link = URL(string:)` only when `span.link` is set. Draw with `Text(attributed)`. The default `openURL` opens http and https links in Safari. Never use `AttributedString(markdown:)` or a `LocalizedStringKey`.
- Heading: font `.title` (level 1), `.title2` (2), `.title3` (3), `.headline` (4 to 6).
- List item: `HStack(alignment: .firstTextBaseline)` with the marker text, or an SF Symbol `checkmark.square` / `square` when `checked` is set, then the text; leading padding `16 * (depth - 1)`.
- Quote: the text in `.secondary` with a 3 pt bar on the leading edge.
- Code: `ScrollView(.horizontal)` holding a `VStack(alignment: .leading, spacing: 0)` with one `Text` per line (monospaced, footnote size, no wrapping), each run coloured by its token, on a light background with rounded corners. One `Text` per line keeps each code line a separate static text for UI tests.
- Token colours: Plain `.primary`, Comment `.gray`, Keyword `.pink`, String `.red`, Number `.blue`, Function `.purple`, Type `.teal`.
- Table: `ScrollView(.horizontal)` with `.accessibilityIdentifier("table")`, holding a `Grid`: a bold header row, then the rows, each cell `.frame(minWidth: 120, alignment:)` from its column's alignment (`Auto` and `Left` -> leading, `Center` -> center, `Right` -> trailing), with dividers between rows.
- Footnote: `[label]` then the text, in `.footnote` font.
- Rule: `Divider()`.
- `ThreadScreen.swift`: the `key` of `.reply` is `"m\(index)"`; `.message(index, text)` draws `MessageView` with the user bubble only. `MessageView` loses its assistant branch.

### 6. Demo content (`crates/pi-remote-core/src/demo.rs`)

The `REPLY` constant that streams in demo-1 ("Add an offline banner") becomes markdown. The streaming splits on spaces and joins with spaces, so newlines inside it survive:

````text
Sure. I will start with the **failing test**, then change the code and run the checks again.

1. Read the form handler and the route it posts to.
2. Compare the payload with what the server expects.
3. Add a test that fails without the change.

```ts
const response = await fetch("/api/contact", { method: "POST", body: form, headers: { accept: "application/json" } });
expect(response.status).toBe(200);
```

At the end I write a short summary with the files I touched and the checks I ran.
````

The first code line is longer than the screen on purpose: it must scroll sideways, not widen the reply.

Entry 5 of demo-3 ("Fix the contact form") becomes:

````text
## Fixed the contact form

The form now posts to **/api/contact**, and the old ~~/contact.php~~ route is gone. See the [form docs](https://example.com/docs/form), and do not follow this [unsafe link](javascript:alert(1)).

- [x] Update the endpoint
- [ ] Add a rate limit

| Field | Type | Required | Max length | Checked by | Notes |
|:------|:----:|---------:|-----------:|------------|-------|
| name | string | yes | 80 | `validateName` | trimmed |
| email | string | yes | 254 | `validateEmail` | *lower-cased* |
| message | text | yes | 5000 | `validateMessage` | plain text |

> The old route answered 404 for every request.

```ts
export async function submit(form: FormData): Promise<Response> {
  return fetch("/api/contact", { method: "POST", body: form });
}
```

The tests pass.[^1]

[^1]: Ran `pnpm test`: 42 tests.
````

Six columns at 120 pt are 720 pt, wider than any iPhone window, so the last header "Notes" starts off screen. The reply is taller than the screen; the UI test scrolls the transcript to reach each element.

### 7. UI tests (`apps/ios/PiUITests/DemoTests.swift`)

One test per scenario. Each opens its demo thread and finds elements with the existing `reveal` helper (it swipes the transcript at most 10 times). Never call `isHittable` on an off-screen element (it throws).

- `testOpenThreadStreamsAndLoadsOlder` (changed back to one topic): `message-44` is `app.otherElements["message-44"]` (a container). It checks that the reply grows (its frame height at the end is larger than at the start), the composer during and after the run, and that "Question 0" shows after scrolling up. It no longer checks the width or the code line.
- `testStreamingReplyStaysInsideTheWindow` (new, the layout part moved out of the test above): open demo-1; read the height of `message-44`; every 0.5 s while `Stop` exists, assert `frame.minX >= window.frame.minX` and `frame.maxX <= window.frame.maxX`; after Send shows, assert the height grew and `app.staticTexts["expect(response.status).toBe(200);"]` exists.
- `testMarkdownReplyDrawsBlocks` (new, split from `testMarkdownReplyRenders`): open demo-3; reveal "Fixed the contact form", "Update the endpoint" and the static text whose label contains the `return fetch(...)` code line.
- `testMarkdownLinksOpenOnlyWhenSafe` (new, split): open demo-3; reveal `app.links["form docs"]`; assert `app.links["unsafe link"]` does not exist; reveal a static text whose label contains "unsafe link"; tap "form docs" and assert `XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").wait(for: .runningForeground, timeout: 15)`.
- `testWideTableScrollsSideways` (new, split): open demo-3; reveal `app.staticTexts["Notes"]`; assert `!app.windows.firstMatch.frame.contains(notes.frame)`; swipe left on `app.scrollViews["table"]` at most three times until the window frame contains it; assert it does.
- `testMarkdownReplyRenders` is deleted. `testToolCallsFold` is unchanged and must still pass.
- Every test class stays `@MainActor`.

### 8. Cost record

- Size: build the stripped iOS release core before and after: `IPHONEOS_DEPLOYMENT_TARGET=18.0 cargo build --release --locked -p pi-remote-core --target aarch64-apple-ios`, then copy `target/aarch64-apple-ios/release/libpi_remote_core.dylib` and run `strip -x` on the copy. "Before" is built from base branch `jk` in a temporary `git worktree` outside this worktree; "after" from this branch. MB means 10^6 bytes, two decimals.
- Time: `crates/pi-remote-core/examples/markdown_cost.rs` builds a finished reply holding one `ts` fence of 480 lines of realistic TypeScript (generated in the example by repeating a 12-line function 40 times), calls `markdown::render` once in a fresh process and prints `first render: <ms> ms`. Run it with `cargo run --release --locked -p pi-remote-core --example markdown_cost` on the Mac. It includes the lazy grammar load.
- Record in `apps/ios/README.md`, a new section at the end:

```markdown
## Markdown cost

| Measure                                 | Value   |
| --------------------------------------- | ------- |
| Stripped iOS core before                | 1.19 MB |
| Stripped iOS core after                 | 2.84 MB |
| Added                                   | 1.65 MB |
| First render, 480-line TypeScript block | 63 ms   |

Measured on 2026-12-16, <machine>, with the commands below.
```

followed by the commands above. The numbers shown are the TASK-360.8 spike numbers; the implementer replaces them with the measured ones.

- `apps/ios/scripts/markdown-cost.test.mjs` (node:test): a function `readCost(markdown)` returns `{ before, after, added, renderMs, date }` or throws naming what is missing. Tests: the real README passes (all numbers positive, `|added - (after - before)| <= 0.01`, a date `YYYY-MM-DD` in a line starting `Measured on`); and fixtures with the section, a row, a number or the date removed each throw. Add the file to the `test:guards` list in `package.json`.

## Size

The change has 21 scenarios: 14 in `remote-client-core` and 7 in `ios-app`. The count grew in review fix round 2 because the user asked for one topic per scenario. The scope did not grow. The scenarios that were split into topics are now 9 markdown block scenarios, 2 highlighting scenarios, 2 streaming scenarios, 3 markdown UI scenarios and 1 streaming layout scenario.

Keep one change. Every scenario belongs to one user-visible feature, markdown replies on the phone, and the code for all of it is already built and in review. Epic slices would ship nothing on their own: blocks without drawing, or drawing without blocks. They would only move tests that already pass into other pull requests.

## Spikes

TASK-360.8 spikes (2026-12-15, in `/tmp/ios-spike`, recorded in TASK-360.19's notes): pulldown-cmark 0.13.6 builds for the iOS simulator and Linux and emits the table, task-list and footnote events used above; syntect 5.3 + two-face 0.5.3 with Oniguruma add about 1.65 MB to the stripped iOS core (1.19 -> 2.84 MB); 480 lines of TypeScript take 63 to 100 ms on first render in release on the loaded Mac; the target split keeps `cargo check --target x86_64-unknown-linux-gnu` working; facet typegen breaks on a field named `class`; XCUITest finds `Text(AttributedString)` links as `app.links[...]`, and tapping one opens Safari; a horizontal `ScrollView` of a wide `Grid` moves its last header into the window after swipes.

New spike for this change (2026-12-16, `/tmp/md-spike-36019`): `cargo run --release` on the Mac host (aarch64-apple-darwin, the target of `cargo test`) with the Apple-target dependencies (Oniguruma) built and ran without extra environment variables. The in-code theme gave: rust `fn` Keyword, `main` Function, `"hi"` String, `// done` Comment; ts `const` Keyword, `'y'` String; swift `let` Keyword, `1` Number, `// c` Comment. `find_syntax_by_token("nosuchlang")` returned None. Runs end with the line ending (`" done\n"`, `"\n"`), so the core must strip it. A 480-line block of long TypeScript lines took 234 ms on this loaded machine, consistent with an upper bound.

## Risks / Trade-offs

- The stripped core grows by about 1.65 MB. Accepted by the user in TASK-360.19.
- Re-parsing a whole streaming reply on each change is O(n) per change. Replies are short enough; an incremental parser is out of scope.
- The cache keeps a clone of each assistant text. A transcript page holds at most a few hundred entries, so this is small.
- Flat blocks lose some nesting (a list inside a quote, a code block inside a list item). This is accepted for the phone.

## Review bar

The scenario checks prove:

- the block list for every supported element, link safety, and image/HTML source text (core logic, cargo tests);
- token classes for known languages and plain runs for unknown and missing languages;
- re-parsing while streaming, highlighting once finished, and no re-render of an unchanged finished reply;
- in the app: the heading, a task item and a code line show; the safe link is a link and opens Safari; the unsafe link is not a link; a wide table starts off screen and scrolls into view; the streaming reply grows and stays within the window width;
- the README records the size and time numbers.

They leave out (accepted risk):

- colours, fonts, spacing and visual fidelity to GitHub; that each token colour is right on screen;
- rendering of footnotes, quotes, rules, strikethrough and table alignment on screen (checked only in the core);
- performance on a real device; the recorded numbers are measured once, not enforced against a limit;
- the exact URL Safari loads (only that Safari comes to the foreground).

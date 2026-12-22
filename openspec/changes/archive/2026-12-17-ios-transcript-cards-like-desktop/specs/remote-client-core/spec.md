## MODIFIED Requirements

### Requirement: The thread view gives drawable items and folds runs of tool calls

The open thread's view SHALL have `items` next to its raw `entries`. A user entry SHALL be a message item with markdown blocks and its image attachments. An assistant entry SHALL be a reply item with its streaming flag and blocks. An entry with a worked time SHALL get a worked item before it. A run of consecutive tool entries SHALL be one tool group, running when any row runs, summarised by its one label or "N tool calls". A tool row SHALL carry the desktop's glyph, status and meta text.

#### Scenario: Consecutive tool entries fold into one group

- **WHEN** the open thread T gets a snapshot whose transcript holds entry 10 (user, text `**bold** see`, images `a.png`), 11 (tool `Read a.ts`, tool `read`), 12 (tool `Ran tests`, streaming, tool `bash`), 13 (assistant `# Done`, worked 125000 ms) and 14 (tool `Edit a.ts`, tool `edit`, failed); and then a change carries T's transcript from index 12 with entry 12 done and a new entry 15 (tool `Ran tests again`, no tool call)
- **THEN** after the snapshot the items are, in order: a message for entry 10 with one paragraph of a bold span `bold` and a plain span ` see`, and one attachment named `a.png` with the key `att:T:10:0`; a running tool group with summary `2 tool calls` and rows 11 (`Read a.ts`, glyph file, done, meta `read` dot `done`) and 12 (`Ran tests`, glyph terminal, running, meta `bash` dot `running`); a worked item for entry 13 labelled `Worked for 2m 5s`; a reply for entry 13, not streaming, with one heading block of level 1 and one plain span `Done`; a tool group with summary `Edit a.ts` and row 14 (glyph diff, failed, meta `edit` dot `failed`)
- **AND** after the change the first group is not running, and the last group has summary `2 tool calls` and rows 14 and 15, row 15 with glyph spark, done and meta `done`
- **AND** the view's `entries` still hold entries 10 to 15 with their raw texts
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core items consecutive_tool_entries_fold_into_one_group`

### Requirement: A streaming reply is parsed again as it grows, and a finished reply is rendered once

The core SHALL parse a streaming assistant entry again on every change of its text, without highlighting. When the entry finishes, the core SHALL parse and highlight it once and cache the blocks. A user entry SHALL be parsed once and cached the same way. An unchanged finished or user entry SHALL NOT be parsed again when the view is built again. `markdown::render_count()` SHALL return how many times this thread has called `markdown::render`.

#### Scenario: A streaming reply is parsed again as it grows, without highlighting

- **WHEN** the open thread gets an assistant entry, streaming, with the text `Intro **bold`
- **THEN** the reply item is streaming, and its one block is a paragraph that shows `Intro **bold` as plain text
- **WHEN** a change grows the entry to `Intro **bold**`, a blank line, a table `| a | b |` with the row `| 1 | 2 |`, a blank line and an unclosed `ts` fence holding `const x = 1;`
- **THEN** the reply item is streaming, and its blocks are a paragraph with the plain span `Intro ` and the bold span `bold`, a table, and a code block of language `ts` whose one line is the single plain run `const x = 1;`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown streaming_reply_reparses_as_it_grows`

#### Scenario: A finished reply is highlighted once and not rendered again

- **WHEN** the open thread has a streaming assistant entry holding a `ts` fence with `const x = 1;`, and a change finishes the entry with the fence closed
- **THEN** the reply item is not streaming, its code line has a keyword run `const`, and `markdown::render_count()` grew by exactly 1 across the finishing change
- **WHEN** a further change adds a tool entry after it and the view is read again
- **THEN** `markdown::render_count()` has not grown since the finishing change, and the reply's blocks are equal to before
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown finished_reply_highlights_once_and_is_cached`

## ADDED Requirements

### Requirement: Message and reply text becomes GitHub-style markdown blocks

The core SHALL parse the text of a user or assistant entry as CommonMark with GitHub tables, strikethrough, task lists and footnotes into flat blocks. Spans SHALL carry bold, italic, strikethrough and code flags, and a link only for `http://` or `https://` targets in any letter case. HTML SHALL show as its source text. A local image SHALL become an image block; any other image SHALL show the desktop's inline fallback.

#### Scenario: Headings, paragraphs and rules are separate blocks

- **WHEN** `markdown::render` gets `## Heading two`, a paragraph `One` and `two` on two lines, and a thematic break `---`
- **THEN** the blocks are a heading of level 2 with the text `Heading two`, a paragraph with the text `One two`, and a rule
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_headings_paragraphs_and_rules`

#### Scenario: Inline styles become span flags

- **WHEN** `markdown::render` gets the paragraph ``Some **bold**, *italic*, ~~gone~~ and `code`.``
- **THEN** the paragraph's spans are `Some ` plain, `bold` bold, `, ` plain, `italic` italic, `, ` plain, `gone` strikethrough, `  and  ` plain, `code` code, and `.` plain
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_inline_styles`

#### Scenario: Only http and https links stay links

- **WHEN** `markdown::render` gets a paragraph with links `[a](https://a.example)`, `[b](HTTPS://b.example)`, `[c](http://c.example)`, `[m](mailto:x@y.example)` and `[j](javascript:alert(1))`
- **THEN** the spans `a`, `b` and `c` carry their targets exactly as written
- **AND** the texts `m` and `j` show in plain spans with no link
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_links_keep_only_http_targets`

#### Scenario: Lists nest, number from their start and carry task checks

- **WHEN** `markdown::render` gets a bullet list `first`, `second`, where `second` holds an ordered list starting at 3 with `three` and `four`; and then a task list with `[x] done` and `[ ] todo`
- **THEN** the blocks are list items, in order: `-` depth 1 `first`; `-` depth 1 `second`; `3.` depth 2 `three`; `4.` depth 2 `four`; `-` depth 1 `done` with checked `Some(true)`; `-` depth 1 `todo` with checked `Some(false)`
- **AND** the first four items have checked `None`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_lists_nest_number_and_check`

#### Scenario: Blocks nested in a list item or footnote follow it, and its text continues

- **WHEN** `markdown::render` gets a list item that holds, in order: the paragraph `first`, a `text` code block `example`, the paragraph `first again`, a nested item `nested`, a quote `item quote` and a heading `### Item heading`; then a second item `second`
- **AND** a reference `Ref[^n].` whose definition holds, in order: the paragraph `The note.`, a table with the head `A` and the row `B`, the paragraph `More note.` and a quote `quoted note`
- **THEN** the item's blocks are: a list item at depth 1 with the text `first` and `first again` joined by a newline; the code block; a list item at depth 2 `nested`; a quote `item quote`; a heading of level 3 `Item heading`; and a list item at depth 1 `second`
- **AND** the footnote's blocks are: a footnote with label `1` and the text `The note.` and `More note.` joined by a newline; a table whose head cell is exactly `A` and whose row cell is `B`; and a quote `quoted note`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_nested_blocks_follow_their_item_or_footnote`

#### Scenario: Each part of a quote is a quote block

- **WHEN** `markdown::render` gets a quote that holds the paragraph `a quote` and then a list `- item` and `- [x] done`
- **THEN** the blocks are three quotes, with the texts `a quote`, `- item` and `- [x] done`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_quotes`

#### Scenario: Tables keep their alignment and inline styles

- **WHEN** `markdown::render` gets a table with the head `L`, `C`, `R`, `N`, the alignments left, center, right and none, and one row with a bold `b`, a code `c`, `r` and `n`
- **THEN** the block is a table with alignments left, center, right and auto, head cells `L`, `C`, `R` and `N`, and one row whose cells are a bold span `b`, a code span `c`, and plain spans `r` and `n`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_tables_keep_alignment_and_styles`

#### Scenario: Footnotes are numbered by first sight and match labels without letter case

- **WHEN** `markdown::render` gets `See [^b] and [^A].` followed by the definitions `[^a]: Note A.` and then `[^B]: Note B.`
- **THEN** the paragraph's text is `See [1] and [2].`
- **AND** the footnotes follow in source order: label `2` with `Note A.`, then label `1` with `Note B.`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_footnotes_number_and_match_labels`

#### Scenario: Local images become image blocks, other images show the fallback, and HTML shows as source

- **WHEN** `markdown::render` gets the paragraph `Before ![A shot](/tmp/a%20b.png) after`, the paragraph `![Logo](https://x.example/l.png)`, the paragraph `![](C:\img\c.png)`, a list item `item ![F](file:///tmp/f.png)`, a table whose one cell is `![T](/tmp/t.png)`, the paragraph `text <b> more` and the HTML block `<div>block</div>`
- **THEN** the blocks are, in order: a paragraph `Before `; an image block with key `file:/tmp/a%20b.png`, alt `A shot` and source `/tmp/a b.png`; a paragraph ` after`; a paragraph with the plain span `Logo ` and the code span `https://x.example/l.png`; an image block with key `file:C:\img\c.png`, empty alt and source `C:\img\c.png`; a list item `item `; an image block with key `file:file:///tmp/f.png`, alt `F` and source `file:///tmp/f.png`; a table whose cell has the plain span `T ` and the code span `/tmp/t.png`; and two paragraphs, each with one plain span holding the source text `text <b> more` and `<div>block</div>`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_images_become_blocks_or_fallback_and_html_shows_source`

### Requirement: The core loads the images the shell shows, one at a time and page by page

The core SHALL fetch an image the shell asks for with `LoadImage`, one at a time in the order asked, page by page, and hand its bytes to the shell once through the image effect. A missing image or a bad page SHALL fail it. Below protocol version 2 it SHALL fail at once. A new snapshot SHALL restart the image in flight; opening or closing a thread SHALL forget all images. The thread view SHALL list each image's key and state.

#### Scenario: Images load in order, page by page, and fail cleanly

- **WHEN** the phone is online with a version 2 desktop and has thread T open, whose user entry 0 has the image `a.png` and whose assistant entry 1 shows `![s](/tmp/s.png)` and `![m](/tmp/m.png)`
- **AND** the shell sends `LoadImage` for `att:T:0:0`, `file:/tmp/s.png`, `file:/tmp/m.png` and `att:T:0:0` again
- **THEN** the desktop gets exactly one `image_request`, for attachment 0 of entry 0 at offset 0, and the view lists the three keys as loading
- **WHEN** the desktop answers a page at offset 0 with 48000 bytes and `total` 70000
- **THEN** the desktop gets an `image_request` for that attachment at offset 48000
- **WHEN** a new snapshot arrives
- **THEN** the desktop gets an `image_request` for that attachment at offset 0
- **WHEN** the desktop answers with pages of 48000 and 22000 bytes from offsets 0 and 48000
- **THEN** `att:T:0:0` is ready, the shell gets one image effect with key `att:T:0:0` and exactly the 70000 bytes, and the desktop gets an `image_request` for the file `/tmp/s.png` at offset 0
- **WHEN** the desktop answers `image_missing` for `/tmp/s.png`, and then a page for `/tmp/m.png` with `total` 5000000
- **THEN** both files are failed, and no further `image_request` is sent
- **WHEN** the shell sends `LoadImage` for `att:T:0:0` again
- **THEN** it is loading, and the desktop gets an `image_request` for it at offset 0
- **WHEN** the shell opens thread U
- **THEN** the view lists no image
- **AND** separately, a phone on a version 1 session that gets `LoadImage` for `file:/tmp/s.png` lists it as failed and sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core images images_load_in_order_page_by_page_and_fail_cleanly`

### Requirement: Finished Mermaid fences draw as PNG diagrams in the phone's theme

A `mermaid` code block in finished text SHALL be a diagram block with its source and key; in streaming text it SHALL stay a code block. On `LoadImage`, the core SHALL draw the diagram to PNG with merman and the bundled Inter font, in Mermaid's `default` or `dark` theme as the shell's `Appearance` says, and send the bytes through the image effect, or fail it with the error's first line. A diagram SHALL NOT change the theme. A new appearance SHALL redraw every ready diagram.

#### Scenario: A diagram draws in the light and the dark theme, and a broken one fails with its error

- **WHEN** `markdown::render` gets a mermaid fence `flowchart TD` / `A-->B` and a mermaid fence `flowchart TD` / `A-->` (broken), first as finished text and then as streaming text
- **THEN** the finished blocks are two diagram blocks with their sources and keys, and the streaming blocks are two code blocks of the language `mermaid`
- **WHEN** thread T is open with that finished text as its reply, the shell sends `Appearance` light and `LoadImage` for both keys
- **THEN** the first diagram is ready and the shell gets one image effect for its key whose bytes start with the PNG signature
- **AND** the second diagram is failed with a message of one line that is not empty, and no image effect names it
- **WHEN** the shell sends `Appearance` dark
- **THEN** the shell gets one image effect for the first key, with bytes that differ from the light ones
- **WHEN** the shell sends `Appearance` dark again
- **THEN** the shell gets no image effect
- **AND** `diagram::render_png` of `%%{init: {"theme": "forest"}}%%` / `flowchart TD` / `A-->B` in dark gives the same bytes as of `flowchart TD` / `A-->B` in dark
- **AND** `diagram::render_png` draws a small sample of each of flowchart, sequence, state, class, ER, gantt, pie, mindmap, timeline, git graph and journey to bytes that start with the PNG signature, and a `quadrantChart` fails with a message that starts with `Unsupported diagram type`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core diagrams a_diagram_draws_in_light_and_dark_and_a_broken_one_fails`

## REMOVED Requirements

### Requirement: Assistant replies become GitHub-style markdown blocks

**Reason**: User messages are now markdown too, and images are no longer source text.

**Migration**: Replaced by "Message and reply text becomes GitHub-style markdown blocks", which keeps every other scenario.

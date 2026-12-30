## MODIFIED Requirements

### Requirement: The thread view gives drawable items and folds runs of tool calls

The open thread's view SHALL have `items` next to its raw `entries`. A user entry SHALL be a message item with its raw text, not parsed. An assistant entry SHALL be a reply item with its streaming flag and markdown blocks. A run of consecutive tool entries SHALL be one tool group with one row per entry, running when any row runs, with a summary: the label for one row, "N tool calls" for N > 1 rows.

#### Scenario: Consecutive tool entries fold into one group

- **WHEN** the open thread T gets a snapshot whose transcript holds entry 10 (user, text `**not bold**`), 11 (tool `Read a.ts`), 12 (tool `Ran tests`, streaming), 13 (assistant `# Done`) and 14 (tool `Edit a.ts`); and then a change carries T's transcript from index 12 with entry 12 done and a new entry 15 (tool `Ran tests again`)
- **THEN** after the snapshot the items are, in order: a message for entry 10 with the text `**not bold**`; a running tool group with summary `2 tool calls` and rows 11 (`Read a.ts`, not running) and 12 (`Ran tests`, running); a reply for entry 13, not streaming, with one heading block of level 1 and one plain span `Done`; a tool group with summary `Edit a.ts` and row 14
- **AND** after the change the first group is not running, and the last group has summary `2 tool calls` and rows 14 and 15
- **AND** the view's `entries` still hold entries 10 to 15 with their raw texts
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core items consecutive_tool_entries_fold_into_one_group`

## ADDED Requirements

## ADDED Requirements

### Requirement: Assistant replies become GitHub-style markdown blocks

The core SHALL parse an assistant entry's text as CommonMark with GitHub tables, strikethrough, task lists and footnotes into a flat list of blocks: paragraph, heading, list item, quote, code, table, footnote and rule. Text SHALL be spans with bold, italic, strikethrough and code flags and an optional link. A span SHALL keep its link only for `http://` or `https://` targets, in any letter case. Images and HTML SHALL show as their source text.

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

#### Scenario: Images and HTML show as their source text

- **WHEN** `markdown::render` gets the paragraph `![alt](img.png)`, the paragraph `text <b> more` and the HTML block `<div>block</div>`
- **THEN** the blocks are three paragraphs, each with one plain span holding that exact source text
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_images_and_html_show_source`

### Requirement: Code blocks arrive as highlighted runs

A code block SHALL carry its language (the first word of the fence's info string, or an empty string) and one entry per source line. Each line SHALL be a list of runs with text and a token class: plain, comment, keyword, string, number, function or type. A line SHALL have at least one run, and its runs SHALL join back to the source line without its line ending. A language that the highlighter does not know, and a missing language, SHALL give one plain run per line.

#### Scenario: Code in a known language is coloured

- **WHEN** `markdown::render` gets a finished text with a `rust` block of the two lines `fn main() { let s = "hi"; } // done` and `let t = 2;`, and a `ts` block of the two lines `const x = 'y';` and `let z = 1;`
- **THEN** each block has its language and two lines, and the runs of each line join back to that source line
- **AND** in the rust block `fn` and `let` are keyword runs, `main` is a function run, `"hi"` is in a string run and `// done` is in a comment run
- **AND** in the ts block `const` is a keyword run and `'y'` is in a string run
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown code_in_known_languages_is_coloured`

#### Scenario: Code in an unknown or missing language is plain

- **WHEN** `markdown::render` gets a finished text with a block in the language `nosuchlang` and a block with no language, each of the two lines `fn main() { let s = 1; }` and `plain two`
- **THEN** the blocks have the languages `nosuchlang` and the empty string
- **AND** each line of both blocks is exactly one plain run holding that source line
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown code_in_unknown_languages_is_plain`

### Requirement: A streaming reply is parsed again as it grows, and a finished reply is rendered once

The core SHALL parse a streaming assistant entry again on every change of its text, without highlighting: its code lines are single plain runs. When the entry finishes, the core SHALL parse and highlight it once and cache the blocks with the entry's text and streaming flag. An unchanged finished entry SHALL NOT be parsed again when the view is built again. `markdown::render_count()` SHALL return how many times this thread has called `markdown::render`.

#### Scenario: A streaming reply is parsed again as it grows, without highlighting

- **WHEN** the open thread gets an assistant entry, streaming, with the text `Intro **bold`
- **THEN** the reply item is streaming, and its one block is a paragraph that shows `Intro **bold` as plain text
- **WHEN** a change grows the entry to `Intro **bold**`, a blank line, a table `| a | b |` with the row `| 1 | 2 |`, a blank line and an unclosed `ts` fence holding `const x = 1;`
- **THEN** the reply item is streaming, and its blocks are a paragraph with the plain span `Intro ` and the bold span `bold`, a table, and a code block of language `ts` whose one line is the single plain run `const x = 1;`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown streaming_reply_reparses_as_it_grows`

#### Scenario: A finished reply is highlighted once and not rendered again

- **WHEN** the open thread has a streaming assistant entry holding a `ts` fence with `const x = 1;`, and a change finishes the entry with the fence closed
- **THEN** the reply item is not streaming, its code line has a keyword run `const`, and `markdown::render_count()` grew by exactly 1 across the finishing change
- **WHEN** a further change adds a user entry after it and the view is read again
- **THEN** `markdown::render_count()` has not grown since the finishing change, and the reply's blocks are equal to before
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown finished_reply_highlights_once_and_is_cached`

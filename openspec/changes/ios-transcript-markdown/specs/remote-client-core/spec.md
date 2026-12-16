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

### Requirement: Assistant replies become GitHub-style markdown blocks

The core SHALL parse an assistant entry's text as CommonMark with GitHub tables, strikethrough, task lists and footnotes into a flat list of blocks: paragraph, heading, list item, quote, code, table, footnote and rule. Text SHALL be spans with bold, italic, strikethrough and code flags and an optional link. A span SHALL keep its link only for `http://` or `https://` targets, in any letter case. Images and HTML SHALL show as their source text.

#### Scenario: Every supported element becomes the right block

- **WHEN** `markdown::render` gets a finished text with: a level-2 heading; a paragraph with bold, italic, strikethrough and inline code, and links to `https://a.example`, `HTTPS://b.example`, `http://c.example`, `mailto:x@y.example` and `javascript:alert(1)`; a bullet list whose first item holds a paragraph, a fenced code block, a second paragraph, a quote and a level-3 heading, and whose second item holds an ordered list that starts at 3; a task list with one checked and one unchecked item; a quote; a table with left, center, right and no alignment and bold and code inside cells; a footnote reference `[^NOTE]` and its definition `[^note]`, which holds a paragraph, a table, a second paragraph and a quote; an image; an inline HTML tag; an HTML block; and a thematic break
- **THEN** the blocks are, in order: a heading of level 2; a paragraph whose styled spans carry the right flags, where the three http and https links keep their targets and the `mailto:` and `javascript:` links are plain spans with no link and with their link text; a list item with marker `-` at depth 1 whose text is its two paragraphs joined by a newline, then its code block, a quote block and a heading of level 3; a list item with marker `-` at depth 1 and items with markers `3.` and `4.` at depth 2; list items with checked `Some(true)` and `Some(false)`; a quote; a table with alignments left, center, right and auto, head cells, and cells with bold and code spans; a paragraph with the reference shown as the span `[1]`; a footnote block with label `1` whose text is its two paragraphs joined by a newline; the footnote's table, whose head cell holds only its own text, and the footnote's quote block; and a rule
- **AND** the image, the inline HTML tag and the HTML block show as spans holding their exact source text
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_blocks_cover_github_elements`

### Requirement: Code blocks arrive as highlighted runs

A code block SHALL carry its language (the first word of the fence's info string, or an empty string) and one entry per source line. Each line SHALL be a list of runs with text and a token class: plain, comment, keyword, string, number, function or type. A line SHALL have at least one run, and its runs SHALL join back to the source line without its line ending. A language that the highlighter does not know, and a missing language, SHALL give one plain run per line.

#### Scenario: Known languages are coloured and unknown languages are plain

- **WHEN** `markdown::render` gets a finished text with a `rust` block `fn main() { let s = "hi"; } // done`, a `ts` block `const x = 'y';`, a block in the language `nosuchlang` and a block with no language, each of two lines
- **THEN** in the rust block `fn` and `let` are keyword runs, `"hi"` is in string runs, `// done` is in comment runs and `main` is a function run
- **AND** in the ts block `const` is a keyword run and `'y'` is in string runs
- **AND** the `nosuchlang` block and the block without a language have exactly one plain run per line
- **AND** in every block the runs of each line join back to that source line
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown code_blocks_arrive_as_highlighted_runs`

### Requirement: A streaming reply is parsed again as it grows, and a finished reply is rendered once

The core SHALL parse a streaming assistant entry again on every change of its text, without highlighting: its code lines are single plain runs. When the entry finishes, the core SHALL parse and highlight it once and cache the blocks with the entry's text and streaming flag. An unchanged finished entry SHALL NOT be parsed again when the view is built again. `markdown::render_count()` SHALL return how many times this thread has called `markdown::render`.

#### Scenario: Streaming text re-parses plain, the finished reply highlights once

- **WHEN** the open thread gets an assistant entry, streaming, with the text `Intro **bold` and then a change that grows it to `Intro **bold**\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n` followed by an unclosed `ts` fence holding `const x = 1;`
- **THEN** after each change the reply item is streaming and its blocks match the current text: first a paragraph that shows `**bold` as plain text, then a paragraph with a bold span, a table, and a code block of language `ts` whose line is one plain run
- **WHEN** a change finishes the entry with the fence closed and the same code
- **THEN** the reply item is not streaming, its code line has a keyword run `const`, and `markdown::render_count()` grew by exactly 1 across the finishing change
- **WHEN** a further change adds a user entry after it and the view is read again
- **THEN** `markdown::render_count()` is the same as right after the finishing change, and the reply's blocks are equal to before
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core markdown streaming_reply_reparses_and_finished_reply_renders_once`

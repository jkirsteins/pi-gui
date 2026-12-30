//! Tests for markdown replies: blocks, highlighted code, streaming and the cache.

mod common;
use common::*;
use pi_remote_core::markdown::{render, render_count, render_entry};
use pi_remote_core::*;
use pi_remote_protocol::*;
use std::fmt::Write;

fn span(text: &str) -> SpanView {
    SpanView {
        text: text.into(),
        bold: false,
        italic: false,
        strike: false,
        code: false,
        link: None,
    }
}

fn bold(text: &str) -> SpanView {
    SpanView {
        bold: true,
        ..span(text)
    }
}

fn code(text: &str) -> SpanView {
    SpanView {
        code: true,
        ..span(text)
    }
}

fn link(text: &str, target: Option<&str>) -> SpanView {
    SpanView {
        link: target.map(str::to_owned),
        ..span(text)
    }
}

fn item(depth: u8, marker: &str, checked: Option<bool>, text: &str) -> BlockView {
    BlockView::ListItem {
        depth,
        marker: marker.into(),
        checked,
        spans: vec![span(text)],
    }
}

fn paragraph(text: &str) -> BlockView {
    BlockView::Paragraph {
        spans: vec![span(text)],
    }
}

fn cell(spans: Vec<SpanView>) -> CellView {
    CellView { spans }
}

fn run(text: &str, token: TokenView) -> RunView {
    RunView {
        text: text.into(),
        token,
    }
}

fn italic(text: &str) -> SpanView {
    SpanView {
        italic: true,
        ..span(text)
    }
}

fn strike(text: &str) -> SpanView {
    SpanView {
        strike: true,
        ..span(text)
    }
}

fn quote_text(block: &BlockView) -> String {
    match block {
        BlockView::Quote { spans } => spans.iter().map(|s| s.text.as_str()).collect(),
        other => panic!("a quote expected: {other:?}"),
    }
}

#[test]
fn markdown_headings_paragraphs_and_rules() {
    assert_eq!(
        render("## Heading two\n\nOne\ntwo\n\n---\n", false),
        vec![
            BlockView::Heading {
                level: 2,
                spans: vec![span("Heading two")]
            },
            paragraph("One two"),
            BlockView::Rule,
        ]
    );
}

#[test]
fn markdown_inline_styles() {
    assert_eq!(
        render("Some **bold**, *italic*, ~~gone~~ and `code`.\n", false),
        vec![BlockView::Paragraph {
            spans: vec![
                span("Some "),
                bold("bold"),
                span(", "),
                italic("italic"),
                span(", "),
                strike("gone"),
                span(" and "),
                code("code"),
                span("."),
            ]
        }]
    );
}

#[test]
fn markdown_links_keep_only_http_targets() {
    let text = "[a](https://a.example) [b](HTTPS://b.example) [c](http://c.example) [m](mailto:x@y.example) [j](javascript:alert(1))\n";
    assert_eq!(
        render(text, false),
        vec![BlockView::Paragraph {
            spans: vec![
                link("a", Some("https://a.example")),
                span(" "),
                link("b", Some("HTTPS://b.example")),
                span(" "),
                link("c", Some("http://c.example")),
                span(" m j"),
            ]
        }]
    );
}

#[test]
fn markdown_lists_nest_number_and_check() {
    let text = "- first\n- second\n\n  3. three\n  4. four\n\n* [x] done\n* [ ] todo\n";
    assert_eq!(
        render(text, false),
        vec![
            item(1, "-", None, "first"),
            item(1, "-", None, "second"),
            item(2, "3.", None, "three"),
            item(2, "4.", None, "four"),
            item(1, "-", Some(true), "done"),
            item(1, "-", Some(false), "todo"),
        ]
    );
}

#[test]
fn markdown_nested_blocks_follow_their_item_or_footnote() {
    let text = [
        "- first",
        "",
        "  ```text",
        "  example",
        "  ```",
        "",
        "  first again",
        "",
        "  - nested",
        "",
        "  > item quote",
        "",
        "  ### Item heading",
        "- second",
        "",
        "Ref[^n].",
        "",
        "[^n]: The note.",
        "",
        "    | A |",
        "    |---|",
        "    | B |",
        "",
        "    More note.",
        "",
        "    > quoted note",
        "",
    ]
    .join("\n");
    assert_eq!(
        render(&text, false),
        vec![
            item(1, "-", None, "first\nfirst again"),
            BlockView::Code {
                language: "text".into(),
                lines: vec![vec![run("example", TokenView::Plain)]],
            },
            item(2, "-", None, "nested"),
            BlockView::Quote {
                spans: vec![span("item quote")]
            },
            BlockView::Heading {
                level: 3,
                spans: vec![span("Item heading")]
            },
            item(1, "-", None, "second"),
            paragraph("Ref[1]."),
            BlockView::Footnote {
                label: "1".into(),
                spans: vec![span("The note.\nMore note.")]
            },
            BlockView::Table {
                alignments: vec![AlignView::Auto],
                head: vec![cell(vec![span("A")])],
                rows: vec![vec![cell(vec![span("B")])]],
            },
            BlockView::Quote {
                spans: vec![span("quoted note")]
            },
        ]
    );
}

#[test]
fn markdown_quotes() {
    let blocks = render("> a quote\n>\n> - item\n> - [x] done\n", false);
    let texts: Vec<String> = blocks.iter().map(quote_text).collect();
    assert_eq!(texts, vec!["a quote", "- item", "- [x] done"]);
}

#[test]
fn markdown_tables_keep_alignment_and_styles() {
    let text = "| L | C | R | N |\n|:--|:-:|--:|---|\n| **b** | `c` | r | n |\n";
    assert_eq!(
        render(text, false),
        vec![BlockView::Table {
            alignments: vec![
                AlignView::Left,
                AlignView::Center,
                AlignView::Right,
                AlignView::Auto,
            ],
            head: vec![
                cell(vec![span("L")]),
                cell(vec![span("C")]),
                cell(vec![span("R")]),
                cell(vec![span("N")]),
            ],
            rows: vec![vec![
                cell(vec![bold("b")]),
                cell(vec![code("c")]),
                cell(vec![span("r")]),
                cell(vec![span("n")]),
            ]],
        }]
    );
}

#[test]
fn markdown_footnotes_number_and_match_labels() {
    let text = "See [^b] and [^A].\n\n[^a]: Note A.\n\n[^B]: Note B.\n";
    assert_eq!(
        render(text, false),
        vec![
            paragraph("See [1] and [2]."),
            BlockView::Footnote {
                label: "2".into(),
                spans: vec![span("Note A.")]
            },
            BlockView::Footnote {
                label: "1".into(),
                spans: vec![span("Note B.")]
            },
        ]
    );
}

#[test]
fn markdown_images_become_blocks_or_fallback_and_html_shows_source() {
    let image = |key: &str, alt: &str, source: &str| BlockView::Image {
        key: key.into(),
        alt: alt.into(),
        source: source.into(),
        named: false,
    };
    let text = "Before ![A shot](/tmp/a%20b.png) after\n\n![Logo](https://x.example/l.png)\n\n![](C:\\img\\c.png)\n\n- item ![F](file:///tmp/f.png)\n\n| T |\n|---|\n| ![T](/tmp/t.png) |\n\ntext <b> more\n\n<div>block</div>\n";
    assert_eq!(
        render(text, false),
        vec![
            paragraph("Before "),
            image("file:/tmp/a%20b.png", "A shot", "/tmp/a b.png"),
            paragraph(" after"),
            BlockView::Paragraph {
                spans: vec![span("Logo "), code("https://x.example/l.png")]
            },
            image("file:C:\\img\\c.png", "", "C:\\img\\c.png"),
            item(1, "-", None, "item "),
            image("file:file:///tmp/f.png", "F", "file:///tmp/f.png"),
            BlockView::Table {
                alignments: vec![AlignView::Auto],
                head: vec![CellView {
                    spans: vec![span("T")]
                }],
                rows: vec![vec![CellView {
                    spans: vec![span("T "), code("/tmp/t.png")]
                }]],
            },
            paragraph("text <b> more"),
            paragraph("<div>block</div>"),
        ]
    );
}

fn runs_of(block: &BlockView) -> (&str, &Vec<Vec<RunView>>) {
    match block {
        BlockView::Code { language, lines } => (language, lines),
        other => panic!("a code block expected: {other:?}"),
    }
}

fn has(line: &[RunView], text: &str, token: TokenView) -> bool {
    line.iter()
        .any(|r| r.text.trim() == text && r.token == token)
}

fn joined(line: &[RunView]) -> String {
    line.iter().map(|r| r.text.as_str()).collect()
}

fn fenced(sources: &[(&str, &str, &str)]) -> String {
    let mut text = String::new();
    for (lang, a, b) in sources {
        writeln!(text, "```{lang}\n{a}\n{b}\n```\n").unwrap();
    }
    text
}

#[test]
fn code_in_known_languages_is_coloured() {
    let sources = [
        (
            "rust",
            "fn main() { let s = \"hi\"; } // done",
            "let t = 2;",
        ),
        ("ts", "const x = 'y';", "let z = 1;"),
    ];
    let blocks = render(&fenced(&sources), false);
    assert_eq!(blocks.len(), 2);
    for (block, (lang, a, b)) in blocks.iter().zip(sources) {
        let (language, lines) = runs_of(block);
        assert_eq!(language, lang);
        assert_eq!(lines.len(), 2);
        assert_eq!(joined(&lines[0]), a);
        assert_eq!(joined(&lines[1]), b);
        assert!(lines.iter().all(|l| !l.is_empty()));
    }
    let (_, rust) = runs_of(&blocks[0]);
    assert!(has(&rust[0], "fn", TokenView::Keyword));
    assert!(has(&rust[0], "let", TokenView::Keyword));
    assert!(has(&rust[0], "main", TokenView::Function));
    assert!(
        rust[0]
            .iter()
            .any(|r| r.text.contains("\"hi\"") && r.token == TokenView::String)
    );
    assert!(
        rust[0]
            .iter()
            .any(|r| r.text.contains("// done") && r.token == TokenView::Comment)
    );
    let (_, ts) = runs_of(&blocks[1]);
    assert!(has(&ts[0], "const", TokenView::Keyword));
    assert!(
        ts[0]
            .iter()
            .any(|r| r.text.contains("'y'") && r.token == TokenView::String)
    );
}

#[test]
fn code_in_unknown_languages_is_plain() {
    let sources = [
        ("nosuchlang", "fn main() { let s = 1; }", "plain two"),
        ("", "fn main() { let s = 1; }", "plain two"),
    ];
    let blocks = render(&fenced(&sources), false);
    assert_eq!(blocks.len(), 2);
    for (block, (lang, a, b)) in blocks.iter().zip(sources) {
        let (language, lines) = runs_of(block);
        assert_eq!(language, lang);
        assert_eq!(
            lines,
            &vec![
                vec![run(a, TokenView::Plain)],
                vec![run(b, TokenView::Plain)]
            ]
        );
    }
}

fn open_thread_with(entries: Vec<TranscriptEntry>) -> (FakeDesktop, Shell) {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Running)],
            Some(page("t", 0, entries)),
        ),
    );
    (desktop, shell)
}

fn reply_of(shell: &Shell, index: u32) -> (bool, Vec<BlockView>) {
    let items = shell.view().thread.unwrap().items;
    items
        .into_iter()
        .find_map(|item| match item {
            ItemView::Reply {
                index: i,
                streaming,
                blocks,
            } if i == index => Some((streaming, blocks)),
            _ => None,
        })
        .expect("the reply")
}

fn push_change(
    desktop: &mut FakeDesktop,
    shell: &mut Shell,
    seq: u32,
    start: u32,
    entries: Vec<TranscriptEntry>,
) {
    let mut next = change(seq, seq - 1);
    next.transcript = Some(page("t", start, entries));
    shell.deliver(desktop, &Message::StateChange(next));
}

#[test]
fn streaming_reply_reparses_as_it_grows() {
    let (mut desktop, mut shell) =
        open_thread_with(vec![entry(0, EntryKind::Assistant, "Intro **bold", true)]);
    let (streaming, blocks) = reply_of(&shell, 0);
    assert!(streaming);
    assert_eq!(blocks, vec![paragraph("Intro **bold")]);

    let grown = "Intro **bold**\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```ts\nconst x = 1;";
    push_change(
        &mut desktop,
        &mut shell,
        2,
        0,
        vec![entry(0, EntryKind::Assistant, grown, true)],
    );
    let (streaming, blocks) = reply_of(&shell, 0);
    assert!(streaming);
    assert_eq!(blocks.len(), 3);
    assert_eq!(
        blocks[0],
        BlockView::Paragraph {
            spans: vec![span("Intro "), bold("bold")]
        }
    );
    assert!(matches!(blocks[1], BlockView::Table { .. }));
    let (language, lines) = runs_of(&blocks[2]);
    assert_eq!(language, "ts");
    assert_eq!(lines, &vec![vec![run("const x = 1;", TokenView::Plain)]]);
}

#[test]
fn finished_reply_highlights_once_and_is_cached() {
    let (mut desktop, mut shell) = open_thread_with(vec![entry(
        0,
        EntryKind::Assistant,
        "```ts\nconst x = 1;",
        true,
    )]);
    let before = render_count();
    push_change(
        &mut desktop,
        &mut shell,
        2,
        0,
        vec![entry(
            0,
            EntryKind::Assistant,
            "```ts\nconst x = 1;\n```\n",
            false,
        )],
    );
    let (streaming, blocks) = reply_of(&shell, 0);
    assert!(!streaming);
    let (_, lines) = runs_of(&blocks[0]);
    assert!(has(&lines[0], "const", TokenView::Keyword));
    assert_eq!(
        render_count(),
        before + 1,
        "the finished reply renders once"
    );

    push_change(
        &mut desktop,
        &mut shell,
        3,
        1,
        vec![entry(1, EntryKind::Tool, "Ran tests", false)],
    );
    let (streaming, again) = reply_of(&shell, 0);
    assert!(!streaming);
    assert_eq!(again, blocks);
    assert_eq!(render_count(), before + 1);
}

#[test]
fn image_paths_in_text_add_named_image_blocks_once() {
    let text = "Saved to /tmp/a_b.png.\n\n- `/tmp/my shot.png`\n- [x](/tmp/c.gif)\n\n```\n/tmp/d.png\n```\n\nAgain /tmp/a_b.png\n\n![E](/tmp/e%20f.png)\n\n`/tmp/e f.png`\n";
    let blocks = render_entry(text, false);
    let images: Vec<(usize, &str, bool)> = blocks
        .iter()
        .enumerate()
        .filter_map(|(at, block)| match block {
            BlockView::Image { key, named, .. } => Some((at, key.as_str(), *named)),
            _ => None,
        })
        .collect();
    assert_eq!(
        images,
        [
            (1, "file:/tmp/a_b.png", true),
            (3, "file:/tmp/my shot.png", true),
            (5, "file:/tmp/c.gif", true),
            (8, "file:/tmp/e%20f.png", false),
        ]
    );

    let plain = render(text, false);
    let others: Vec<&BlockView> = blocks
        .iter()
        .filter(|block| !matches!(block, BlockView::Image { named: true, .. }))
        .collect();
    assert_eq!(others, plain.iter().collect::<Vec<_>>());
    assert_eq!(
        plain
            .iter()
            .filter(|block| matches!(block, BlockView::Image { .. }))
            .count(),
        1
    );
}

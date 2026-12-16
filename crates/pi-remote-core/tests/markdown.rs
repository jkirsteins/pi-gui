//! Tests for markdown replies: blocks, highlighted code, streaming and the cache.

mod common;
use common::*;
use pi_remote_core::markdown::{render, render_count};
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

const ELEMENTS: &str = "\
## Heading two

Some **bold**, *italic*, ~~gone~~ and `code` with [a](https://a.example) [b](HTTPS://b.example) [c](http://c.example) [m](mailto:x@y.example) [j](javascript:alert(1)).

- first

  ```text
  example
  ```

  first again

  > item quote

  ### Item heading
- second

  3. three
  4. four

* [x] done
* [ ] todo

> a quote

| L | C | R | N |
|:--|:-:|--:|---|
| **b** | `c` | r | n |

Ref[^NOTE].

[^note]: The note.

    | A |
    |---|
    | B |

    More note.

    > quoted note

![alt](img.png)

text <b> more

<div>block</div>

---
";

#[test]
fn markdown_blocks_cover_github_elements() {
    let blocks = render(ELEMENTS, false);
    let styled = vec![
        span("Some "),
        bold("bold"),
        span(", "),
        SpanView {
            italic: true,
            ..span("italic")
        },
        span(", "),
        SpanView {
            strike: true,
            ..span("gone")
        },
        span(" and "),
        code("code"),
        span(" with "),
        link("a", Some("https://a.example")),
        span(" "),
        link("b", Some("HTTPS://b.example")),
        span(" "),
        link("c", Some("http://c.example")),
        span(" m j."),
    ];
    let expected = vec![
        BlockView::Heading {
            level: 2,
            spans: vec![span("Heading two")],
        },
        BlockView::Paragraph { spans: styled },
        item(1, "-", None, "first\nfirst again"),
        BlockView::Code {
            language: "text".into(),
            lines: vec![vec![run("example", TokenView::Plain)]],
        },
        BlockView::Quote {
            spans: vec![span("item quote")],
        },
        BlockView::Heading {
            level: 3,
            spans: vec![span("Item heading")],
        },
        item(1, "-", None, "second"),
        item(2, "3.", None, "three"),
        item(2, "4.", None, "four"),
        item(1, "-", Some(true), "done"),
        item(1, "-", Some(false), "todo"),
        BlockView::Quote {
            spans: vec![span("a quote")],
        },
        BlockView::Table {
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
        },
        paragraph("Ref[1]."),
        BlockView::Footnote {
            label: "1".into(),
            spans: vec![span("The note.\nMore note.")],
        },
        BlockView::Table {
            alignments: vec![AlignView::Auto],
            head: vec![cell(vec![span("A")])],
            rows: vec![vec![cell(vec![span("B")])]],
        },
        BlockView::Quote {
            spans: vec![span("quoted note")],
        },
        paragraph("![alt](img.png)"),
        paragraph("text <b> more"),
        paragraph("<div>block</div>"),
        BlockView::Rule,
    ];
    assert_eq!(blocks, expected);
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

#[test]
fn code_blocks_arrive_as_highlighted_runs() {
    let sources = [
        (
            "rust",
            "fn main() { let s = \"hi\"; } // done",
            "let t = 2;",
        ),
        ("ts", "const x = 'y';", "let z = 1;"),
        ("nosuchlang", "fn main() { let s = 1; }", "plain two"),
        ("", "fn main() { let s = 1; }", "plain two"),
    ];
    let mut text = String::new();
    for (lang, a, b) in sources {
        writeln!(text, "```{lang}\n{a}\n{b}\n```\n").unwrap();
    }
    let blocks = render(&text, false);
    assert_eq!(blocks.len(), 4);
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
    for block in &blocks[2..] {
        let (_, lines) = runs_of(block);
        for line in lines {
            assert_eq!(line.len(), 1);
            assert_eq!(line[0].token, TokenView::Plain);
        }
    }
    let (_, unknown) = runs_of(&blocks[2]);
    assert_eq!(unknown[1], vec![run("plain two", TokenView::Plain)]);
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
fn streaming_reply_reparses_and_finished_reply_renders_once() {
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

    let finished = format!("{grown}\n```\n");
    let before = render_count();
    push_change(
        &mut desktop,
        &mut shell,
        3,
        0,
        vec![entry(0, EntryKind::Assistant, &finished, false)],
    );
    let (streaming, blocks) = reply_of(&shell, 0);
    assert!(!streaming);
    let (_, lines) = runs_of(&blocks[2]);
    assert!(has(&lines[0], "const", TokenView::Keyword));
    assert_eq!(
        render_count(),
        before + 1,
        "the finished reply renders once"
    );

    push_change(
        &mut desktop,
        &mut shell,
        4,
        1,
        vec![entry(1, EntryKind::User, "thanks", false)],
    );
    let (streaming, again) = reply_of(&shell, 0);
    assert!(!streaming);
    assert_eq!(again, blocks);
    assert_eq!(render_count(), before + 1);
}

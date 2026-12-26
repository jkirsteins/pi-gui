//! Tests for the transcript items of the view model.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn tool(
    index: u32,
    label: &str,
    status: ToolStatusView,
    glyph: ToolGlyphView,
    meta: &str,
) -> ToolRowView {
    ToolRowView {
        index,
        label: label.into(),
        status,
        glyph,
        meta: meta.into(),
        detail: None,
    }
}

fn call(name: &str, failed: bool) -> ToolCall {
    ToolCall {
        name: name.into(),
        failed,
        error: None,
    }
}

fn plain(text: &str, bold: bool) -> SpanView {
    SpanView {
        text: text.into(),
        bold,
        italic: false,
        strike: false,
        code: false,
        link: None,
    }
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn consecutive_tool_entries_fold_into_one_group() {
    use ToolGlyphView::{Diff, File, Spark, Terminal};
    use ToolStatusView::{Done, Failed, Running};
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    let transcript = page(
        "T",
        10,
        vec![
            TranscriptEntry {
                images: vec!["a.png".into()],
                ..entry(10, EntryKind::User, "**bold** see", false)
            },
            TranscriptEntry {
                tool: Some(call("read", false)),
                ..entry(11, EntryKind::Tool, "Read a.ts", false)
            },
            TranscriptEntry {
                tool: Some(call("bash", false)),
                ..entry(12, EntryKind::Tool, "Ran tests", true)
            },
            TranscriptEntry {
                worked_ms: Some(125_000),
                decision: None,
                ..entry(13, EntryKind::Assistant, "# Done", false)
            },
            TranscriptEntry {
                tool: Some(ToolCall {
                    error: Some("raw failure".into()),
                    ..call("edit", true)
                }),
                ..entry(14, EntryKind::Tool, "Edit a.ts", false)
            },
        ],
    );
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("T", "p", "T", ThreadStatus::Running)],
            Some(transcript),
        ),
    );
    let thread_view = shell.view().thread.unwrap();
    assert_eq!(
        thread_view.items,
        vec![
            ItemView::Message {
                index: 10,
                blocks: vec![BlockView::Paragraph {
                    spans: vec![plain("bold", true), plain(" see", false)]
                }],
                attachments: vec![AttachmentView {
                    key: "att:T:10:0".into(),
                    name: "a.png".into()
                }],
            },
            ItemView::Tools {
                summary: "2 tool calls".into(),
                running: true,
                tools: vec![
                    tool(11, "Read a.ts", Done, File, "read \u{b7} done"),
                    tool(12, "Ran tests", Running, Terminal, "bash \u{b7} running"),
                ]
            },
            ItemView::Worked {
                index: 13,
                label: "Worked for 2m 5s".into()
            },
            ItemView::Reply {
                index: 13,
                streaming: false,
                blocks: vec![BlockView::Heading {
                    level: 1,
                    spans: vec![plain("Done", false)]
                }]
            },
            ItemView::Tools {
                summary: "Edit a.ts".into(),
                running: false,
                tools: vec![ToolRowView {
                    detail: Some("raw failure".into()),
                    ..tool(14, "Edit a.ts", Failed, Diff, "edit \u{b7} failed")
                }]
            },
        ]
    );

    let mut next = change(2, 1);
    next.transcript = Some(page(
        "T",
        12,
        vec![
            TranscriptEntry {
                tool: Some(call("bash", false)),
                ..entry(12, EntryKind::Tool, "Ran tests", false)
            },
            TranscriptEntry {
                worked_ms: Some(125_000),
                decision: None,
                ..entry(13, EntryKind::Assistant, "# Done", false)
            },
            TranscriptEntry {
                tool: Some(call("edit", true)),
                ..entry(14, EntryKind::Tool, "Edit a.ts", false)
            },
            entry(15, EntryKind::Tool, "Ran tests again", false),
        ],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(next));
    let thread_view = shell.view().thread.unwrap();
    match (&thread_view.items[1], &thread_view.items[4]) {
        (
            ItemView::Tools { running: first, .. },
            ItemView::Tools {
                summary,
                running: last,
                tools,
            },
        ) => {
            assert!(!first);
            assert!(!last);
            assert_eq!(summary, "2 tool calls");
            assert_eq!(
                tools,
                &vec![
                    tool(14, "Edit a.ts", Failed, Diff, "edit \u{b7} failed"),
                    tool(15, "Ran tests again", Done, Spark, "done")
                ]
            );
        }
        other => panic!("two tool groups expected: {other:?}"),
    }
    let indexes: Vec<_> = thread_view.entries.iter().map(|e| e.index).collect();
    assert_eq!(indexes, (10..=15).collect::<Vec<_>>());
    assert_eq!(thread_view.entries[0].text, "**bold** see");
    assert_eq!(thread_view.entries[3].text, "# Done");
}

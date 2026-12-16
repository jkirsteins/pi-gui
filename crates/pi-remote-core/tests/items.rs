//! Tests for the transcript items of the view model.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn tool(index: u32, label: &str, running: bool) -> ToolRowView {
    ToolRowView {
        index,
        label: label.into(),
        running,
    }
}

#[test]
fn consecutive_tool_entries_fold_into_one_group() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    let transcript = page(
        "t",
        10,
        vec![
            entry(10, EntryKind::User, "**not bold**", false),
            entry(11, EntryKind::Tool, "Read a.ts", false),
            entry(12, EntryKind::Tool, "Ran tests", true),
            entry(13, EntryKind::Assistant, "# Done", false),
            entry(14, EntryKind::Tool, "Edit a.ts", false),
        ],
    );
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Running)],
            Some(transcript),
        ),
    );
    let thread_view = shell.view().thread.unwrap();
    assert_eq!(
        thread_view.items,
        vec![
            ItemView::Message {
                index: 10,
                text: "**not bold**".into()
            },
            ItemView::Tools {
                summary: "2 tool calls".into(),
                running: true,
                tools: vec![tool(11, "Read a.ts", false), tool(12, "Ran tests", true)]
            },
            ItemView::Reply {
                index: 13,
                streaming: false,
                blocks: vec![BlockView::Heading {
                    level: 1,
                    spans: vec![SpanView {
                        text: "Done".into(),
                        bold: false,
                        italic: false,
                        strike: false,
                        code: false,
                        link: None
                    }]
                }]
            },
            ItemView::Tools {
                summary: "Edit a.ts".into(),
                running: false,
                tools: vec![tool(14, "Edit a.ts", false)]
            },
        ]
    );

    let mut next = change(2, 1);
    next.transcript = Some(page(
        "t",
        12,
        vec![
            entry(12, EntryKind::Tool, "Ran tests", false),
            entry(13, EntryKind::Assistant, "# Done", false),
            entry(14, EntryKind::Tool, "Edit a.ts", false),
            entry(15, EntryKind::Tool, "Ran tests again", false),
        ],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(next));
    let thread_view = shell.view().thread.unwrap();
    match (&thread_view.items[1], &thread_view.items[3]) {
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
                    tool(14, "Edit a.ts", false),
                    tool(15, "Ran tests again", false)
                ]
            );
        }
        other => panic!("two tool groups expected: {other:?}"),
    }
    let indexes: Vec<_> = thread_view.entries.iter().map(|e| e.index).collect();
    assert_eq!(indexes, (10..=15).collect::<Vec<_>>());
    assert_eq!(thread_view.entries[0].text, "**not bold**");
    assert_eq!(thread_view.entries[3].text, "# Done");
}

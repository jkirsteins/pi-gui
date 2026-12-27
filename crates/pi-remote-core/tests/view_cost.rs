//! A benchmark of the view while a 50-entry thread streams. Run it with `node apps/ios/scripts/ios.mjs view-cost`.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;
use std::time::Instant;

const REPLY: &str = "Here is the plan for the change, in a few short steps.\n\n\
- Read `app.rs` and find the **render** path\n\
- Compare the new view with the last one\n\n\
```rust\nfn main() {\n    let view = core.view();\n    send(view);\n}\n```\n\n\
The second paragraph explains why the compare is cheap and where it lives in the code.\n\n\
The last paragraph says what the phone does with the result.";

const FRAMES: u32 = 200;

fn fixture_entries(last_text: &str) -> Vec<TranscriptEntry> {
    let mut entries: Vec<TranscriptEntry> = (0..49)
        .map(|i| match i % 3 {
            0 => entry(
                i,
                EntryKind::User,
                "Please look at the render path again.",
                false,
            ),
            1 => entry(i, EntryKind::Assistant, REPLY, false),
            _ => TranscriptEntry {
                tool: Some(ToolCall {
                    name: "read".into(),
                    failed: false,
                    error: None,
                }),
                ..entry(
                    i,
                    EntryKind::Tool,
                    "read crates/pi-remote-core/src/app.rs",
                    false,
                )
            },
        })
        .collect();
    entries.push(entry(49, EntryKind::Assistant, last_text, true));
    entries
}

fn paragraph_text(blocks: &[BlockView]) -> String {
    blocks
        .iter()
        .map(|block| match block {
            BlockView::Paragraph { spans } => spans.iter().map(|s| s.text.as_str()).collect(),
            other => panic!("only paragraphs expected: {other:?}"),
        })
        .collect::<Vec<String>>()
        .join("\n\n")
}

fn encode(view: &ViewModel) -> Vec<u8> {
    bincode::serialize(view).expect("the view encodes")
}

#[test]
fn view_cost() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("T", "p", "T", ThreadStatus::Running)],
            Some(page("T", 0, fixture_entries("Start"))),
        ),
    );
    let mut text = String::from("Start");
    let mut last_bytes = encode(&shell.view());
    let renders_before = shell.log.renders;
    let mut changed = 0;
    let mut last_reply_len = "Start".len();
    let mut total_ms = 0.0;
    for f in 0..FRAMES {
        text.push_str(if f % 20 == 19 { "\n\nword" } else { " word" });
        let mut frame = change(f + 2, f + 1);
        frame.transcript = Some(page(
            "T",
            49,
            vec![entry(49, EntryKind::Assistant, &text, true)],
        ));
        shell.deliver(&mut desktop, &Message::StateChange(frame));
        let started = Instant::now();
        let view = shell.view();
        let bytes = encode(&view);
        total_ms += started.elapsed().as_secs_f64() * 1000.0;
        let thread = view.thread.as_ref().expect("an open thread");
        assert_eq!(thread.items.len(), 50, "frame {f}: 50 items");
        let reply = match thread.items.last() {
            Some(ItemView::Reply { blocks, .. }) => paragraph_text(blocks),
            other => panic!("a reply item expected: {other:?}"),
        };
        assert_eq!(reply, text, "frame {f}: the reply shows the streamed text");
        assert!(reply.len() > last_reply_len, "frame {f}: the reply grew");
        last_reply_len = reply.len();
        assert_ne!(
            bytes, last_bytes,
            "frame {f}: the stream frame changes the view"
        );
        changed += 1;
        last_bytes = bytes;
        shell.text(r#"{"type":"noop"}"#);
        assert_eq!(
            encode(&shell.view()),
            last_bytes,
            "frame {f}: an unchanged frame leaves the view as it was"
        );
    }
    let renders = shell.log.renders - renders_before;
    assert_eq!(changed, 200);
    println!("view bytes: {}", last_bytes.len());
    println!("core view build: {:.4} ms", total_ms / f64::from(FRAMES));
    println!("render requests: {renders}");
    println!("changed views: {changed}");
    if let Ok(path) = std::env::var("VIEW_COST_OUT") {
        std::fs::create_dir_all(std::path::Path::new(&path).parent().unwrap()).unwrap();
        std::fs::write(path, &last_bytes).expect("the view is written");
    }
}

//! Tests for Mermaid diagrams: blocks, drawing in both themes and failures.

mod common;
use common::*;
use pi_remote_core::diagram::render_png;
use pi_remote_core::markdown::render;
use pi_remote_core::*;
use pi_remote_protocol::*;

const PNG: [u8; 8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const GOOD: &str = "flowchart TD\nA-->B";
const BROKEN: &str = "flowchart TD\nA-->";

fn text() -> String {
    format!("```mermaid\n{GOOD}\n```\n\n```mermaid\n{BROKEN}\n```\n")
}

fn diagram_keys(blocks: &[BlockView]) -> Vec<(String, String)> {
    blocks
        .iter()
        .map(|block| match block {
            BlockView::Diagram { key, source } => (key.clone(), source.clone()),
            other => panic!("a diagram expected: {other:?}"),
        })
        .collect()
}

fn state_of(shell: &Shell, key: &str) -> ImageStateView {
    shell
        .view()
        .thread
        .expect("a thread is open")
        .images
        .into_iter()
        .find(|image| image.key == key)
        .unwrap_or_else(|| panic!("{key} is listed"))
        .state
}

#[test]
fn a_diagram_draws_in_light_and_dark_and_a_broken_one_fails() {
    let finished = render(&text(), false);
    let diagrams = diagram_keys(&finished);
    assert_eq!(diagrams.len(), 2);
    assert_eq!(diagrams[0].1, GOOD);
    assert_eq!(diagrams[1].1, BROKEN);
    assert_eq!(diagrams[0].0, pi_remote_core::diagram::key(GOOD));
    assert!(diagrams[0].0.starts_with("mermaid:"));
    assert_ne!(diagrams[0].0, diagrams[1].0);
    let streaming = render(&text(), true);
    assert_eq!(streaming.len(), 2);
    for block in &streaming {
        assert!(matches!(block, BlockView::Code { language, .. } if language == "mermaid"));
    }

    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("T", "p", "Thread", ThreadStatus::Idle)],
            None,
        ),
    );
    shell.send(Event::OpenThread { thread: "T".into() });
    shell.deliver(
        &mut desktop,
        &snapshot(
            2,
            vec![project("p", "P")],
            vec![thread("T", "p", "Thread", ThreadStatus::Idle)],
            Some(page(
                "T",
                0,
                vec![entry(0, EntryKind::Assistant, &text(), false)],
            )),
        ),
    );
    shell.send(Event::Appearance { dark: false });
    let before = shell.images.len();
    shell.send(Event::LoadImage {
        key: diagrams[0].0.clone(),
    });
    shell.send(Event::LoadImage {
        key: diagrams[1].0.clone(),
    });
    assert_eq!(state_of(&shell, &diagrams[0].0), ImageStateView::Ready);
    let light: Vec<_> = shell.images[before..].to_vec();
    assert_eq!(light.len(), 1);
    assert_eq!(light[0].key, diagrams[0].0);
    assert_eq!(light[0].bytes[..8], PNG);
    match state_of(&shell, &diagrams[1].0) {
        ImageStateView::Failed { message } => {
            assert!(!message.is_empty());
            assert!(!message.contains('\n'));
        }
        other => panic!("a failure expected: {other:?}"),
    }

    let before = shell.images.len();
    shell.send(Event::Appearance { dark: true });
    let dark: Vec<_> = shell.images[before..].to_vec();
    assert_eq!(dark.len(), 1);
    assert_eq!(dark[0].key, diagrams[0].0);
    assert_ne!(dark[0].bytes, light[0].bytes);
    shell.send(Event::Appearance { dark: true });
    assert_eq!(shell.images.len(), before + 1);

    let forest = format!("%%{{init: {{\"theme\": \"forest\"}}}}%%\n{GOOD}");
    assert_eq!(
        render_png(&forest, true).expect("draws"),
        render_png(GOOD, true).expect("draws")
    );
    let samples = [
        "flowchart TD\n  A-->B\n",
        "sequenceDiagram\n  Alice->>Bob: Hi\n",
        "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Done\n",
        "classDiagram\n  class Animal {\n    +name: String\n  }\n",
        "erDiagram\n  USER ||--o{ ORDER : places\n",
        "gantt\n  dateFormat YYYY-MM-DD\n  section A\n  Task :a1, 2026-01-01, 3d\n",
        "pie\n  \"A\" : 1\n  \"B\" : 2\n",
        "mindmap\n  root\n    child\n",
        "timeline\n  2025 : One\n  2026 : Two\n",
        "gitGraph\n  commit\n  branch dev\n  commit\n",
        "journey\n  title Day\n  section Work\n    Code: 5: Me\n",
    ];
    for sample in samples {
        let bytes = render_png(sample, false).unwrap_or_else(|e| panic!("{sample}: {e}"));
        assert_eq!(bytes[..8], PNG, "{sample}");
    }
    let error = render_png("quadrantChart\n  title Reach\n", false).expect_err("unsupported");
    assert!(error.starts_with("Unsupported diagram type"), "{error}");
}

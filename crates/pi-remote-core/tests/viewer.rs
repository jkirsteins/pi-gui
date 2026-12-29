//! Tests for the full-screen image viewer.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn question(index: u32) -> TranscriptEntry {
    TranscriptEntry {
        question: Some(QuestionEntry {
            id: "q1".into(),
            subtask: None,
            from: None,
            outcome: Some("Done".into()),
            sections: vec![String::new()],
        }),
        ..entry(index, EntryKind::Question, "Which?", false)
    }
}

fn reply(index: u32, text: &str) -> TranscriptEntry {
    entry(index, EntryKind::Assistant, text, false)
}

fn show(desktop: &mut FakeDesktop, shell: &mut Shell, seq: u32, entries: Vec<TranscriptEntry>) {
    let start = entries[0].index;
    shell.deliver(
        desktop,
        &snapshot(
            seq,
            vec![project("p", "P")],
            vec![thread("T", "p", "T", ThreadStatus::Idle)],
            Some(page("T", start, entries)),
        ),
    );
}

fn online(entries: Vec<TranscriptEntry>) -> (FakeDesktop, Shell) {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    show(&mut desktop, &mut shell, 1, entries);
    desktop.read(&shell);
    (desktop, shell)
}

fn viewer(shell: &Shell) -> Option<ViewerView> {
    shell.view().thread.expect("a thread is open").viewer
}

fn names(shell: &Shell) -> Vec<String> {
    let viewer = viewer(shell).expect("the viewer is open");
    viewer.images.into_iter().map(|image| image.name).collect()
}

/// The place in the viewer's list.
fn place(shell: &Shell) -> usize {
    let viewer = viewer(shell).expect("the viewer is open");
    viewer
        .images
        .iter()
        .position(|image| image.id == viewer.current)
        .expect("the current image is listed")
}

fn image_requests(sent: &[Message]) -> Vec<(ImageSource, u32)> {
    sent.iter()
        .filter_map(|message| match message {
            Message::ImageRequest { image, attempt, .. } => Some((image.clone(), *attempt)),
            _ => None,
        })
        .collect()
}

fn whole(image: ImageSource, attempt: u32) -> Message {
    Message::ImagePage(ImagePage {
        thread: "T".into(),
        image,
        offset: 0,
        total: 1,
        data: data_encoding::BASE64.encode(b"x"),
        attempt,
    })
}

fn file(path: &str) -> ImageSource {
    ImageSource::File { path: path.into() }
}

fn section_page(text: &str) -> Message {
    Message::SectionPage(SectionPage {
        thread: "T".into(),
        question: "q1".into(),
        section: 0,
        offset: 0,
        total: u32::try_from(text.len()).unwrap(),
        text: text.into(),
    })
}

#[test]
fn the_viewer_lists_the_threads_images_keeps_its_place_and_skips_a_failed_one() {
    let entries = vec![
        TranscriptEntry {
            images: vec!["a1.png".into(), "a2.png".into()],
            ..entry(0, EntryKind::User, "see /tmp/p.png", false)
        },
        reply(
            1,
            "```mermaid\nflowchart LR\n  A --> B\n```\n\n![](/tmp/q.png)",
        ),
        question(2),
        reply(3, "![](/tmp/p.png)"),
    ];
    let (mut desktop, mut shell) = online(entries.clone());
    shell.send(Event::LoadSection {
        question: "q1".into(),
        section: 0,
    });
    shell.deliver(&mut desktop, &section_page("![](/tmp/r.png)"));
    for key in ["att:T:0:0", "att:T:0:1"] {
        shell.send(Event::LoadImage { key: key.into() });
    }
    let mut asked = image_requests(&desktop.read(&shell));
    assert_eq!(asked.len(), 1);

    shell.send(Event::OpenImage {
        entry: 3,
        key: "file:/tmp/p.png".into(),
    });
    assert_eq!(
        names(&shell),
        ["a1.png", "a2.png", "p.png", "q.png", "r.png", "p.png"]
    );
    assert_eq!(place(&shell), 5);
    for expected in [file("/tmp/p.png"), file("/tmp/r.png")] {
        let (image, attempt) = asked.remove(0);
        shell.deliver(&mut desktop, &whole(image, attempt));
        asked = image_requests(&desktop.read(&shell));
        assert_eq!(asked[0].0, expected);
    }

    let mut grown = entries;
    grown.push(reply(4, "![](/tmp/s.png)"));
    show(&mut desktop, &mut shell, 2, grown);
    assert_eq!(names(&shell).last().map(String::as_str), Some("s.png"));
    assert_eq!(place(&shell), 5);

    let (image, attempt) = image_requests(&desktop.read(&shell)).remove(0);
    assert_eq!(image, file("/tmp/r.png"));
    shell.send(Event::ShowImage {
        id: "2:file:/tmp/r.png".into(),
    });
    assert_eq!(place(&shell), 4);
    shell.deliver(
        &mut desktop,
        &Message::ImageMissing {
            thread: "T".into(),
            image,
            offset: 0,
            attempt,
        },
    );
    assert!(!names(&shell).contains(&"r.png".to_owned()));
    assert_eq!(place(&shell), 3);
    assert_eq!(names(&shell)[3], "q.png");

    shell.send(Event::CloseViewer);
    assert!(viewer(&shell).is_none());
}

#[test]
fn older_images_and_closed_question_cards_join_the_viewer_by_themselves() {
    let (mut desktop, mut shell) = online(vec![reply(10, "![](/tmp/a.png)"), question(11)]);
    let older = |before| Message::PageRequest {
        thread: "T".into(),
        before,
    };
    shell.send(Event::OpenImage {
        entry: 10,
        key: "file:/tmp/a.png".into(),
    });
    let sent = desktop.read(&shell);
    assert!(sent.contains(&older(10)), "{sent:?}");
    assert!(
        sent.contains(&Message::SectionRequest {
            thread: "T".into(),
            question: "q1".into(),
            section: 0,
            offset: 0,
        }),
        "{sent:?}"
    );
    assert!(viewer(&shell).expect("open").loading_older);

    shell.deliver(&mut desktop, &section_page("![](/tmp/b.png)"));
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page(
            "T",
            5,
            (5..10).map(|i| reply(i, "no image")).collect(),
        )),
    );
    let sent = desktop.read(&shell);
    assert!(sent.contains(&older(5)), "{sent:?}");

    let three = "![](/tmp/c.png) ![](/tmp/d.png) ![](/tmp/e.png)";
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page(
            "T",
            2,
            vec![reply(2, three), reply(3, "none"), reply(4, "none")],
        )),
    );
    assert_eq!(names(&shell), ["c.png", "d.png", "e.png", "a.png", "b.png"]);
    assert_eq!(place(&shell), 3);
    assert!(!viewer(&shell).expect("open").loading_older);
    let sent = desktop.read(&shell);
    assert!(
        !sent
            .iter()
            .any(|message| matches!(message, Message::PageRequest { .. })),
        "{sent:?}"
    );
}

#[test]
fn a_section_a_snapshot_dropped_is_asked_again() {
    let entries = || vec![reply(10, "![](/tmp/a.png)"), question(11)];
    let (mut desktop, mut shell) = online(entries());
    let request = Message::SectionRequest {
        thread: "T".into(),
        question: "q1".into(),
        section: 0,
        offset: 0,
    };
    shell.send(Event::OpenImage {
        entry: 10,
        key: "file:/tmp/a.png".into(),
    });
    let sent = desktop.read(&shell);
    assert!(sent.contains(&request), "{sent:?}");

    show(&mut desktop, &mut shell, 2, entries());
    let sent = desktop.read(&shell);
    assert!(sent.contains(&request), "{sent:?}");

    shell.deliver(&mut desktop, &section_page("![](/tmp/r.png)"));
    assert_eq!(names(&shell), ["a.png", "r.png"]);
}

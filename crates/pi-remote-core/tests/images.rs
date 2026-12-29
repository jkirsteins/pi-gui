//! Tests for loading images: order, paging, restarts and failures.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const TEXT: &str = "![s](/tmp/s.png)\n\n![m](/tmp/m.png)";

fn attachment() -> ImageSource {
    ImageSource::Attachment { entry: 0, index: 0 }
}

fn file(path: &str) -> ImageSource {
    ImageSource::File { path: path.into() }
}

fn requests(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<(ImageSource, u32, u32)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|message| match message {
            Message::ImageRequest {
                thread,
                image,
                offset,
                attempt,
                ..
            } => {
                assert_eq!(thread, "T");
                Some((image, offset, attempt))
            }
            _ => None,
        })
        .collect()
}

fn state(shell: &Shell, key: &str) -> Option<ImageStateView> {
    shell
        .view()
        .thread?
        .images
        .into_iter()
        .find(|image| image.key == key)
        .map(|image| image.state)
}

fn open(desktop: &mut FakeDesktop, shell: &mut Shell, seq: u32) {
    let entries = vec![
        TranscriptEntry {
            images: vec!["a.png".into()],
            ..entry(0, EntryKind::User, "look", false)
        },
        entry(1, EntryKind::Assistant, TEXT, false),
    ];
    shell.deliver(
        desktop,
        &snapshot(
            seq,
            vec![project("p", "P")],
            vec![thread("T", "p", "T", ThreadStatus::Idle)],
            Some(page("T", 0, entries)),
        ),
    );
}

fn page_of(image: ImageSource, offset: u32, total: u32, bytes: &[u8], attempt: u32) -> Message {
    Message::ImagePage(ImagePage {
        thread: "T".into(),
        image,
        offset,
        total,
        data: data_encoding::BASE64.encode(bytes),
        attempt,
    })
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn images_load_in_order_page_by_page_and_fail_cleanly() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    open(&mut desktop, &mut shell, 1);

    for key in [
        "att:T:0:0",
        "file:/tmp/s.png",
        "file:/tmp/m.png",
        "att:T:0:0",
    ] {
        shell.send(Event::LoadImage { key: key.into() });
    }
    assert_eq!(requests(&mut desktop, &shell), vec![(attachment(), 0, 1)]);
    for key in ["att:T:0:0", "file:/tmp/s.png", "file:/tmp/m.png"] {
        assert_eq!(state(&shell, key), Some(ImageStateView::Loading), "{key}");
    }

    let bytes: Vec<u8> = (0..70_000u32).map(|i| (i % 251) as u8).collect();
    shell.deliver(
        &mut desktop,
        &page_of(attachment(), 0, 70_000, &bytes[..48_000], 1),
    );
    assert_eq!(
        requests(&mut desktop, &shell),
        vec![(attachment(), 48_000, 1)]
    );

    open(&mut desktop, &mut shell, 2);
    assert_eq!(requests(&mut desktop, &shell), vec![(attachment(), 0, 2)]);
    assert_eq!(state(&shell, "att:T:0:0"), Some(ImageStateView::Loading));
    shell.deliver(
        &mut desktop,
        &Message::ImageMissing {
            thread: "T".into(),
            image: attachment(),
            offset: 48_000,
            attempt: 1,
        },
    );
    assert_eq!(state(&shell, "att:T:0:0"), Some(ImageStateView::Loading));
    assert!(requests(&mut desktop, &shell).is_empty());
    shell.deliver(
        &mut desktop,
        &Message::ImageMissing {
            thread: "T".into(),
            image: attachment(),
            offset: 0,
            attempt: 1,
        },
    );
    assert_eq!(state(&shell, "att:T:0:0"), Some(ImageStateView::Loading));
    shell.deliver(
        &mut desktop,
        &page_of(attachment(), 0, 70_000, &bytes[..48_000], 1),
    );
    assert!(requests(&mut desktop, &shell).is_empty());

    shell.deliver(
        &mut desktop,
        &page_of(attachment(), 0, 70_000, &bytes[..48_000], 2),
    );
    assert_eq!(
        requests(&mut desktop, &shell),
        vec![(attachment(), 48_000, 2)]
    );
    shell.deliver(
        &mut desktop,
        &page_of(attachment(), 48_000, 70_000, &bytes[48_000..], 2),
    );
    assert_eq!(state(&shell, "att:T:0:0"), Some(ImageStateView::Ready));
    assert_eq!(shell.images.len(), 1);
    assert_eq!(shell.images[0].key, "att:T:0:0");
    assert_eq!(shell.images[0].bytes, bytes);
    assert_eq!(
        requests(&mut desktop, &shell),
        vec![(file("/tmp/s.png"), 0, 3)]
    );

    shell.deliver(
        &mut desktop,
        &Message::ImageMissing {
            thread: "T".into(),
            image: file("/tmp/s.png"),
            offset: 0,
            attempt: 3,
        },
    );
    assert_eq!(
        requests(&mut desktop, &shell),
        vec![(file("/tmp/m.png"), 0, 4)]
    );
    shell.deliver(
        &mut desktop,
        &page_of(file("/tmp/m.png"), 0, 5_000_000, &[1, 2, 3], 4),
    );
    for key in ["file:/tmp/s.png", "file:/tmp/m.png"] {
        assert!(matches!(
            state(&shell, key),
            Some(ImageStateView::Failed { .. })
        ));
    }
    assert!(requests(&mut desktop, &shell).is_empty());

    shell.send(Event::LoadImage {
        key: "att:T:0:0".into(),
    });
    assert_eq!(state(&shell, "att:T:0:0"), Some(ImageStateView::Loading));
    assert_eq!(requests(&mut desktop, &shell), vec![(attachment(), 0, 5)]);

    shell.send(Event::OpenThread { thread: "U".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            3,
            vec![project("p", "P")],
            vec![
                thread("T", "p", "T", ThreadStatus::Idle),
                thread("U", "p", "U", ThreadStatus::Idle),
            ],
            Some(page("U", 0, vec![])),
        ),
    );
    assert_eq!(shell.view().thread.expect("U is open").id, "U");
    assert!(shell.view().thread.expect("U is open").images.is_empty());

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 1 };
    let mut shell = paired_online(&mut old);
    shell.send(Event::OpenThread { thread: "T".into() });
    old.read(&shell);
    open(&mut old, &mut shell, 1);
    shell.send(Event::LoadImage {
        key: "file:/tmp/s.png".into(),
    });
    assert!(matches!(
        state(&shell, "file:/tmp/s.png"),
        Some(ImageStateView::Failed { .. })
    ));
    assert!(requests(&mut old, &shell).is_empty());

    // a desktop that came back with version 1: the image in flight and the queued one fail, nothing is sent
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    open(&mut desktop, &mut shell, 1);
    for key in ["file:/tmp/s.png", "file:/tmp/m.png"] {
        shell.send(Event::LoadImage { key: key.into() });
    }
    assert_eq!(
        requests(&mut desktop, &shell),
        vec![(file("/tmp/s.png"), 0, 1)]
    );
    shell.closed(1006);
    shell.advance(500);
    let mut downgraded = desktop.restarted();
    downgraded.versions = VersionRange { min: 1, max: 1 };
    assert_eq!(shell.connect_and_handshake(&mut downgraded), Ok(false));
    downgraded.read(&shell);
    open(&mut downgraded, &mut shell, 1);
    assert!(requests(&mut downgraded, &shell).is_empty());
    for key in ["file:/tmp/s.png", "file:/tmp/m.png"] {
        assert!(matches!(
            state(&shell, key),
            Some(ImageStateView::Failed { .. })
        ));
    }
}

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
    desktop.versions = VersionRange { min: 1, max: 2 };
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
    let pieces = &shell.images[shell.images.len() - 2..];
    for (piece, offset) in pieces.iter().zip([0, 48_000]) {
        assert_eq!(
            (piece.key.as_str(), piece.offset, piece.total),
            ("att:T:0:0", offset, 70_000)
        );
    }
    assert_eq!(
        [pieces[0].bytes.as_slice(), pieces[1].bytes.as_slice()].concat(),
        bytes
    );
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

/// The bytes of a page of the version 18 desktop in these tests.
const PAGE: usize = 48_900;
const SIZE: usize = 2_160_219;

/// The image requests of the phone: path, offset, attempt and `large`.
fn asked(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<(String, u32, u32, bool)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|message| match message {
            Message::ImageRequest {
                image: ImageSource::File { path },
                offset,
                attempt,
                large,
                ..
            } => Some((path, offset, attempt, large)),
            _ => None,
        })
        .collect()
}

/// Answers one request with the page of `image` it asks for.
fn answer(
    desktop: &mut FakeDesktop,
    shell: &mut Shell,
    request: &(String, u32, u32, bool),
    image: &[u8],
) {
    let (path, offset, attempt, _) = request;
    let start = *offset as usize;
    let end = image.len().min(start + PAGE);
    let total = u32::try_from(image.len()).expect("a small test image");
    shell.deliver(
        desktop,
        &page_of(file(path), *offset, total, &image[start..end], *attempt),
    );
}

/// Answers every request in rounds until the phone asks for nothing; returns the rounds.
fn answer_all(
    desktop: &mut FakeDesktop,
    shell: &mut Shell,
    mut requests: Vec<(String, u32, u32, bool)>,
    image: &[u8],
) -> usize {
    let mut rounds = 0;
    while !requests.is_empty() {
        assert!(requests.len() <= 6, "{} requests at once", requests.len());
        rounds += 1;
        let mut next = Vec::new();
        for request in &requests {
            answer(desktop, shell, request, image);
            next.extend(asked(desktop, shell));
        }
        requests = next;
    }
    rounds
}

fn picture(seed: u32) -> Vec<u8> {
    (0..u32::try_from(SIZE).expect("a small test image"))
        .map(|i| (i.wrapping_add(seed) % 251) as u8)
        .collect()
}

/// The pieces of one image the shell got, joined as the shell joins them.
fn joined(shell: &Shell, key: &str) -> Vec<u8> {
    let mut bytes = Vec::new();
    for piece in shell.images.iter().filter(|piece| piece.key == key) {
        if piece.offset == 0 {
            bytes.clear();
        }
        assert_eq!(piece.offset as usize, bytes.len(), "a piece came twice");
        bytes.extend_from_slice(&piece.bytes);
    }
    bytes
}

fn open_empty(desktop: &mut FakeDesktop, shell: &mut Shell) {
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(shell);
    open(desktop, shell, 1);
}

/// Loads `path`, lets its first 7 pages arrive, loses the connection and reconnects. Returns the
/// new desktop and what the phone asks for after the snapshot.
fn reconnect_after_seven_pages(
    mut desktop: FakeDesktop,
    shell: &mut Shell,
    path: &str,
    image: &[u8],
) -> (FakeDesktop, Vec<(String, u32, u32, bool)>) {
    shell.send(Event::LoadImage {
        key: format!("file:{path}"),
    });
    let first = asked(&mut desktop, shell);
    answer(&mut desktop, shell, &first[0], image);
    for request in asked(&mut desktop, shell) {
        answer(&mut desktop, shell, &request, image);
    }
    assert_eq!(joined(shell, &format!("file:{path}")).len(), 7 * PAGE);
    shell.closed(1006);
    shell.advance(500);
    let mut desktop = desktop.restarted();
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    desktop.read(shell);
    open(&mut desktop, shell, 1);
    let requests = asked(&mut desktop, shell);
    (desktop, requests)
}

#[test]
fn a_two_megabyte_image_needs_nine_waits_and_continues_after_a_reconnect() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open_empty(&mut desktop, &mut shell);

    let image = picture(0);
    shell.send(Event::LoadImage {
        key: "file:/tmp/a.png".into(),
    });
    let requests = asked(&mut desktop, &shell);
    assert_eq!(requests.len(), 1);
    assert_eq!(answer_all(&mut desktop, &mut shell, requests, &image), 9);
    assert_eq!(
        state(&shell, "file:/tmp/a.png"),
        Some(ImageStateView::Ready)
    );
    assert_eq!(joined(&shell, "file:/tmp/a.png"), image);

    let second = picture(1);
    let (mut desktop, requests) =
        reconnect_after_seven_pages(desktop, &mut shell, "/tmp/b.png", &second);
    assert_eq!(requests.len(), 1);
    assert_eq!(requests[0].1, 342_300);
    answer_all(&mut desktop, &mut shell, requests, &second);
    assert_eq!(joined(&shell, "file:/tmp/b.png"), second);

    let (mut desktop, requests) =
        reconnect_after_seven_pages(desktop, &mut shell, "/tmp/c.png", &picture(2));
    let mut changed = picture(3);
    changed.push(7);
    answer(&mut desktop, &mut shell, &requests[0], &changed);
    let again = asked(&mut desktop, &shell);
    assert_eq!(again.len(), 1);
    assert_eq!(again[0].1, 0);
    answer_all(&mut desktop, &mut shell, again, &changed);
    assert_eq!(
        state(&shell, "file:/tmp/c.png"),
        Some(ImageStateView::Ready)
    );
    assert_eq!(joined(&shell, "file:/tmp/c.png"), changed);
}

#[test]
fn a_held_image_loads_after_a_tap_and_steps_aside_for_a_small_one() {
    const GIF: &str = "file:/tmp/big.gif";
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open_empty(&mut desktop, &mut shell);

    shell.send(Event::LoadImage { key: GIF.into() });
    let requests = asked(&mut desktop, &shell);
    assert_eq!(requests.len(), 1);
    assert!(!requests[0].3);
    shell.deliver(
        &mut desktop,
        &page_of(file("/tmp/big.gif"), 0, 5_000_000, &[], requests[0].2),
    );
    assert_eq!(
        state(&shell, GIF),
        Some(ImageStateView::Held { bytes: 5_000_000 })
    );
    shell.send(Event::LoadImage { key: GIF.into() });
    assert!(asked(&mut desktop, &shell).is_empty());

    let gif = vec![3; 5_000_000];
    shell.send(Event::LoadLargeImage { key: GIF.into() });
    let first = asked(&mut desktop, &shell);
    assert_eq!(first.len(), 1);
    answer(&mut desktop, &mut shell, &first[0], &gif);
    let in_flight = asked(&mut desktop, &shell);
    assert_eq!(in_flight.len(), 6);
    assert!(first.iter().chain(&in_flight).all(|request| request.3));

    shell.send(Event::LoadImage {
        key: "file:/tmp/small.png".into(),
    });
    let small = asked(&mut desktop, &shell);
    assert_eq!(small.len(), 1);
    assert_eq!(
        (small[0].0.as_str(), small[0].1, small[0].3),
        ("/tmp/small.png", 0, false)
    );
    for request in &in_flight {
        answer(&mut desktop, &mut shell, request, &gif);
    }
    assert!(asked(&mut desktop, &shell).is_empty());

    answer(&mut desktop, &mut shell, &small[0], &[1; 100]);
    assert_eq!(
        state(&shell, "file:/tmp/small.png"),
        Some(ImageStateView::Ready)
    );
    let rest = asked(&mut desktop, &shell);
    assert!(!rest.is_empty());
    assert!(rest.iter().all(|request| request.0 == "/tmp/big.gif"));
    answer_all(&mut desktop, &mut shell, rest, &gif);
    assert_eq!(state(&shell, GIF), Some(ImageStateView::Ready));
    assert_eq!(joined(&shell, GIF), gif);
}

#[test]
fn a_resumed_image_that_became_shorter_starts_again() {
    const KEY: &str = "file:/tmp/a.png";
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open_empty(&mut desktop, &mut shell);

    let image = picture(0)[..300_000].to_vec();
    shell.send(Event::LoadImage { key: KEY.into() });
    let first = asked(&mut desktop, &shell);
    answer(&mut desktop, &mut shell, &first[0], &image);
    let window = asked(&mut desktop, &shell);
    answer(&mut desktop, &mut shell, &window[0], &image);
    shell.closed(1006);
    shell.advance(500);
    let mut desktop = desktop.restarted();
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    desktop.read(&shell);
    open(&mut desktop, &mut shell, 1);
    let resumed = asked(&mut desktop, &shell);
    assert_eq!(resumed.len(), 1);
    let (_, offset, attempt, _) = resumed[0];
    assert_eq!(offset as usize, 2 * PAGE);

    shell.deliver(
        &mut desktop,
        &Message::ImageMissing {
            thread: "T".into(),
            image: file("/tmp/a.png"),
            offset,
            attempt,
        },
    );
    let again = asked(&mut desktop, &shell);
    assert_eq!(again.len(), 1);
    assert_eq!(again[0].1, 0);
    assert_ne!(again[0].2, attempt);

    let shorter = picture(1)[..20_000].to_vec();
    answer(&mut desktop, &mut shell, &again[0], &shorter);
    assert_eq!(state(&shell, KEY), Some(ImageStateView::Ready));
    let last = shell.images.last().expect("an image piece");
    assert_eq!((last.offset, last.total), (0, 20_000));
    assert_eq!(joined(&shell, KEY), shorter);
}

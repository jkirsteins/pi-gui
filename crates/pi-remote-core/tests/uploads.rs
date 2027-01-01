//! Tests for composer attachments and the paced upload that sends them.

#![allow(
    clippy::cast_possible_truncation,
    clippy::cast_precision_loss,
    reason = "the test sizes are far below the limits"
)]

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const LIMITS: &str = include_str!("../../../apps/relay/src/limits.ts");

fn online(versions: Option<VersionRange>, status: ThreadStatus) -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    if let Some(versions) = versions {
        desktop.versions = versions;
    }
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(
            0,
            vec![project("p", "P")],
            vec![
                thread("t", "p", "T", status),
                thread("u", "p", "U", ThreadStatus::Idle),
            ],
            None,
        ),
    );
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    (shell, desktop)
}

fn composer(shell: &Shell) -> ComposerView {
    shell.view().thread.expect("a thread is open").composer
}

fn names(shell: &Shell) -> Vec<String> {
    composer(shell)
        .attachments
        .into_iter()
        .map(|a| a.name)
        .collect()
}

fn pattern(len: usize) -> Vec<u8> {
    (0..len).map(|i| (i % 251) as u8).collect()
}

fn attach(shell: &mut Shell, kind: AttachKind, name: &str, bytes: Vec<u8>) {
    attach_in(shell, "t", kind, name, bytes);
}

fn attach_in(shell: &mut Shell, thread: &str, kind: AttachKind, name: &str, bytes: Vec<u8>) {
    shell.send(Event::Attach {
        thread: thread.into(),
        kind,
        name: name.into(),
        bytes,
    });
}

fn result(upload: &str, ok: bool, error: Option<&str>) -> Message {
    Message::UploadResult {
        upload: upload.into(),
        ok,
        error: error.map(str::to_owned),
    }
}

fn is_upload(message: &Message) -> bool {
    matches!(
        message,
        Message::UploadStart { .. } | Message::UploadChunk { .. }
    )
}

fn decode(data: &str) -> Vec<u8> {
    data_encoding::BASE64.decode(data.as_bytes()).unwrap()
}

#[test]
fn attachments_are_added_shown_removed_and_refused() {
    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    let view = composer(&shell);
    assert!(view.can_attach);
    assert!(view.attachments.is_empty());

    let png = pattern(1000);
    attach(&mut shell, AttachKind::Image, "a.png", png.clone());
    attach(&mut shell, AttachKind::File, "notes.txt", vec![7; 10]);
    assert_eq!(
        composer(&shell).attachments,
        vec![
            ComposerAttachmentView {
                id: 1,
                kind: AttachKind::Image,
                name: "a.png".into(),
                size: 1000,
                key: Some("draft:1".into())
            },
            ComposerAttachmentView {
                id: 2,
                kind: AttachKind::File,
                name: "notes.txt".into(),
                size: 10,
                key: None
            },
        ]
    );
    assert_eq!(shell.images.len(), 1);
    assert_eq!(shell.images[0].key, "draft:1");
    assert_eq!(shell.images[0].bytes, png);

    attach(&mut shell, AttachKind::File, "big.bin", vec![0; 26_214_401]);
    assert_eq!(names(&shell), ["a.png", "notes.txt"]);
    assert_eq!(
        composer(&shell).error.as_deref(),
        Some("big.bin is larger than 25 MB.")
    );

    shell.send(Event::RemoveAttachment { id: 1 });
    assert_eq!(names(&shell), ["notes.txt"]);

    shell.send(Event::OpenThread { thread: "u".into() });
    assert!(composer(&shell).attachments.is_empty());
    assert!(desktop.read(&shell).iter().all(|m| !is_upload(m)));
    let images = shell.images.len();
    attach(&mut shell, AttachKind::Image, "late.png", vec![1; 10]);
    assert!(composer(&shell).attachments.is_empty());
    assert_eq!(shell.images.len(), images);

    let (mut old, _desktop) = online(Some(VersionRange { min: 1, max: 2 }), ThreadStatus::Idle);
    assert!(!composer(&old).can_attach);
    attach(&mut old, AttachKind::File, "a.txt", vec![1]);
    assert!(composer(&old).attachments.is_empty());

    let (mut stale, _desktop) = online(None, ThreadStatus::Idle);
    stale.presence(false);
    let can = stale.view().thread.is_some_and(|t| t.composer.can_attach);
    assert!(!can);
    attach(&mut stale, AttachKind::File, "a.txt", vec![1]);
    assert!(
        stale
            .view()
            .thread
            .is_none_or(|t| t.composer.attachments.is_empty())
    );
}

/// Plays the desktop: acknowledges every 8th chunk, answers each finished upload and stops at the command.
fn drive(shell: &mut Shell, desktop: &mut FakeDesktop) -> Vec<Message> {
    let mut all = Vec::new();
    let mut size = 0usize;
    let mut got = 0usize;
    let mut chunks = 0u32;
    let mut upload = String::new();
    for _ in 0..4000 {
        let mut finished = false;
        shell.advance(50);
        for message in desktop.read(shell) {
            all.push(message.clone());
            match message {
                Message::UploadStart {
                    upload: id,
                    size: s,
                    ..
                } => {
                    upload = id;
                    size = s as usize;
                    got = 0;
                    chunks = 0;
                    if size == 0 {
                        shell.deliver(desktop, &result(&upload, true, None));
                    }
                }
                Message::UploadChunk { data, .. } => {
                    got += decode(&data).len();
                    chunks += 1;
                    if got == size {
                        shell.deliver(desktop, &result(&upload, true, None));
                    } else if chunks.is_multiple_of(8) {
                        shell.deliver(
                            desktop,
                            &Message::UploadAck {
                                upload: upload.clone(),
                                received: got as u32,
                            },
                        );
                    }
                }
                Message::Command { .. } => finished = true,
                _ => {}
            }
        }
        if finished {
            return all;
        }
    }
    panic!("the command never came");
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn attachments_upload_in_order_with_progress_and_then_the_message_is_sent() {
    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    let png = pattern(100_000);
    attach(&mut shell, AttachKind::Image, "a.png", png.clone());
    attach(&mut shell, AttachKind::File, "notes.txt", vec![5; 10]);
    shell.send(Event::Send {
        text: String::new(),
    });
    let id = message_id_sent(&shell);
    assert!(desktop.read(&shell).is_empty());

    let tick = |shell: &mut Shell, desktop: &mut FakeDesktop| {
        shell.advance(50);
        desktop.read(shell)
    };
    assert_eq!(
        tick(&mut shell, &mut desktop),
        vec![Message::UploadStart {
            upload: format!("{id}-0"),
            command: id.clone(),
            thread: Some("t".into()),
            kind: UploadKind::Image,
            name: "a.png".into(),
            size: 100_000
        }]
    );
    for offset in [0usize, 48_000, 96_000] {
        let end = (offset + 48_000).min(100_000);
        assert_eq!(
            tick(&mut shell, &mut desktop),
            vec![Message::UploadChunk {
                upload: format!("{id}-0"),
                offset: offset as u32,
                data: data_encoding::BASE64.encode(&png[offset..end])
            }]
        );
    }
    let view = composer(&shell);
    assert!(view.attachments.is_empty());
    assert!(view.pending);
    assert!(view.can_send);
    assert_eq!(
        view.upload,
        Some(UploadView {
            current: 1,
            count: 2,
            percent: 0
        })
    );
    shell.deliver(
        &mut desktop,
        &Message::UploadAck {
            upload: format!("{id}-0"),
            received: 48_000,
        },
    );
    assert_eq!(composer(&shell).upload.unwrap().percent, 47);
    shell.deliver(&mut desktop, &result(&format!("{id}-0"), true, None));
    assert_eq!(
        tick(&mut shell, &mut desktop),
        vec![Message::UploadStart {
            upload: format!("{id}-1"),
            command: id.clone(),
            thread: Some("t".into()),
            kind: UploadKind::File,
            name: "notes.txt".into(),
            size: 10
        }]
    );
    assert_eq!(
        tick(&mut shell, &mut desktop),
        vec![Message::UploadChunk {
            upload: format!("{id}-1"),
            offset: 0,
            data: data_encoding::BASE64.encode(&[5; 10])
        }]
    );
    assert_eq!(composer(&shell).upload.unwrap().current, 2);
    shell.deliver(&mut desktop, &result(&format!("{id}-1"), true, None));
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Command {
            id: id.clone(),
            thread: "t".into(),
            action: ThreadAction::Send {
                text: String::new(),
                attachments: vec![format!("{id}-0"), format!("{id}-1")]
            }
        }]
    );
    let view = composer(&shell);
    assert!(view.upload.is_none() && view.pending);
    shell.deliver(
        &mut desktop,
        &Message::CommandResult {
            id: id.clone(),
            ok: true,
            error: None,
            thread: None,
            run: None,
        },
    );
    let view = composer(&shell);
    assert!(!view.pending && view.error.is_none() && view.attachments.is_empty());

    for (kind, text) in [("steer", "s"), ("queue", "q")] {
        let (mut shell, mut desktop) = online(None, ThreadStatus::Running);
        attach(&mut shell, AttachKind::File, "n.txt", vec![1; 20]);
        shell.send(if kind == "steer" {
            Event::Steer { text: text.into() }
        } else {
            Event::Queue { text: text.into() }
        });
        let id = message_id_sent(&shell);
        let messages = drive(&mut shell, &mut desktop);
        let Some(Message::Command { action, .. }) = messages.last() else {
            panic!("no command");
        };
        let attachments = vec![format!("{id}-0")];
        let expected = if kind == "steer" {
            ThreadAction::Steer {
                text: text.into(),
                attachments,
            }
        } else {
            ThreadAction::Queue {
                text: text.into(),
                attachments,
            }
        };
        assert_eq!(*action, expected);
    }

    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    attach(&mut shell, AttachKind::File, "n.txt", vec![1; 20]);
    shell.send(Event::Send { text: "hi".into() });
    let id = message_id_sent(&shell);
    shell.advance(100);
    shell.send(Event::OpenThread { thread: "u".into() });
    let messages = drive(&mut shell, &mut desktop);
    let commands: Vec<_> = messages
        .iter()
        .filter_map(|m| match m {
            Message::Command { id, thread, action } => Some((id, thread, action)),
            _ => None,
        })
        .collect();
    assert_eq!(commands.len(), 1);
    assert_eq!(commands[0].1, "t");
    assert_eq!(
        *commands[0].2,
        ThreadAction::Send {
            text: "hi".into(),
            attachments: vec![format!("{id}-0")]
        }
    );

    let (mut shell, _desktop) = online(Some(VersionRange { min: 1, max: 3 }), ThreadStatus::Idle);
    attach(&mut shell, AttachKind::File, "n.txt", vec![1; 20]);
    shell.send(Event::Send { text: "hi".into() });
    shell.advance(100);
    let view = composer(&shell);
    assert!(!view.can_send && !view.can_steer && !view.can_queue);
    shell.send(Event::OpenThread { thread: "u".into() });
    attach_in(&mut shell, "u", AttachKind::File, "u.txt", vec![2; 5]);
    let view = composer(&shell);
    assert!(!view.can_send && !view.can_steer && !view.can_queue);
}

fn limit(name: &str) -> f64 {
    LIMITS
        .lines()
        .find_map(|line| {
            let rest = line.strip_prefix(&format!("export const {name} = "))?;
            rest.trim_end_matches(';').parse().ok()
        })
        .unwrap_or_else(|| panic!("{name} is not in limits.ts"))
}

struct Bucket {
    tokens: f64,
    at: u64,
    burst: f64,
    rate: f64,
}

impl Bucket {
    fn new() -> Self {
        let burst = limit("RATE_BURST");
        Self {
            tokens: burst,
            at: 0,
            burst,
            rate: limit("RATE_PER_SECOND"),
        }
    }

    fn feed(&mut self, at: u64) {
        let at = at.max(self.at);
        self.tokens = (self.tokens + (at - self.at) as f64 / 1000.0 * self.rate).min(self.burst);
        self.at = at;
        assert!(self.tokens >= 1.0, "the bucket ran out at {at} ms");
        self.tokens -= 1.0;
    }
}

/// Runs the shell in steps of 10 ms and records the time of every frame it sends.
struct Wire {
    times: Vec<u64>,
    text_times: Vec<u64>,
}

impl Wire {
    fn new() -> Self {
        Self {
            times: Vec::new(),
            text_times: Vec::new(),
        }
    }

    /// Records the time of the frames sent since the last call.
    fn sync(&mut self, shell: &Shell) {
        let missing = shell.log.binaries.len() - self.times.len();
        self.times.extend(vec![shell.now; missing]);
        let missing = shell.log.texts.len() - self.text_times.len();
        self.text_times.extend(vec![shell.now; missing]);
    }

    fn step(&mut self, shell: &mut Shell, ms: u64) {
        self.sync(shell);
        let target = shell.now + ms;
        while shell.now < target {
            shell.advance(1);
            self.sync(shell);
        }
    }
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_25_mb_upload_stays_under_the_relay_rate_limit_also_when_acknowledgements_stall() {
    let bytes = pattern(26_214_400);
    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    let mut wire = Wire::new();
    wire.times = vec![0; shell.log.binaries.len()];
    wire.text_times = vec![0; shell.log.texts.len()];
    attach(&mut shell, AttachKind::File, "big.bin", bytes.clone());
    shell.send(Event::Send {
        text: String::new(),
    });
    let id = message_id_sent(&shell);
    let mut frame_times = Vec::new();
    let mut chunks = 0u32;
    let mut got = 0usize;
    let mut done = false;
    let mut upload_times = Vec::new();
    while !done {
        wire.step(&mut shell, 10);
        let first = desktop.read_upto;
        for (i, message) in desktop.read(&shell).into_iter().enumerate() {
            let at = wire.times[first + i];
            frame_times.push(at);
            match message {
                Message::UploadStart { .. } => upload_times.push(at),
                Message::UploadChunk { offset, data, .. } => {
                    assert_eq!(offset as usize, got);
                    let part = decode(&data);
                    assert_eq!(part, bytes[got..got + part.len()]);
                    got += part.len();
                    chunks += 1;
                    upload_times.push(at);
                    if got == bytes.len() {
                        shell.deliver(&mut desktop, &result(&format!("{id}-0"), true, None));
                    } else if chunks.is_multiple_of(8) {
                        shell.deliver(
                            &mut desktop,
                            &Message::UploadAck {
                                upload: format!("{id}-0"),
                                received: got as u32,
                            },
                        );
                    }
                }
                Message::Command { .. } => done = true,
                _ => {}
            }
        }
        assert!(shell.now < 120_000, "the upload never ended");
    }
    assert_eq!(chunks, 547);
    for pair in upload_times.windows(2) {
        assert!(
            pair[1] - pair[0] >= 50,
            "frames {} ms apart",
            pair[1] - pair[0]
        );
    }
    let mut bucket = Bucket::new();
    let mut at: Vec<u64> = wire.times.iter().chain(&wire.text_times).copied().collect();
    at.sort_unstable();
    for time in at {
        bucket.feed(time);
    }

    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    let mut wire = Wire::new();
    wire.times = vec![0; shell.log.binaries.len()];
    wire.text_times = vec![0; shell.log.texts.len()];
    attach(&mut shell, AttachKind::File, "big.bin", bytes.clone());
    shell.send(Event::Send {
        text: String::new(),
    });
    let id = message_id_sent(&shell);
    let (mut got, mut chunks, mut acked) = (0usize, 0u32, 0usize);
    let mut silence_from = None;
    let mut chunks_at_full = None;
    let mut max_out = 0usize;
    let mut resumed = None;
    while resumed.is_none() {
        wire.step(&mut shell, 10);
        for message in desktop.read(&shell) {
            if let Message::UploadChunk { data, .. } = message {
                got += decode(&data).len();
                chunks += 1;
                if chunks == 8 {
                    acked = got;
                    shell.deliver(
                        &mut desktop,
                        &Message::UploadAck {
                            upload: format!("{id}-0"),
                            received: got as u32,
                        },
                    );
                    silence_from = Some(shell.now);
                }
                max_out = max_out.max(got - acked);
            }
        }
        if let Some(from) = silence_from {
            if shell.now >= from + 3_000 && chunks_at_full.is_none() {
                chunks_at_full = Some(chunks);
            }
            if shell.now >= from + 10_000 {
                assert_eq!(
                    Some(chunks),
                    chunks_at_full,
                    "chunks went out in the silence"
                );
                assert!(max_out <= 32 * 48_000);
                let before = chunks;
                let ack_at = shell.now;
                shell.deliver(
                    &mut desktop,
                    &Message::UploadAck {
                        upload: format!("{id}-0"),
                        received: 768_000,
                    },
                );
                for _ in 0..5 {
                    wire.step(&mut shell, 10);
                    for message in desktop.read(&shell) {
                        if matches!(message, Message::UploadChunk { .. }) {
                            chunks += 1;
                        }
                    }
                }
                assert!(chunks > before, "no chunk within one tick of the ack");
                resumed = Some(ack_at);
            }
        }
        assert!(shell.now < 120_000);
    }
    let from = silence_from.unwrap();
    let end = resumed.unwrap();
    let mut bucket = Bucket::new();
    let mut frames: Vec<u64> = wire
        .times
        .iter()
        .chain(&wire.text_times)
        .map(|&t| if t > from && t <= end { end } else { t })
        .collect();
    frames.sort_unstable();
    for time in frames {
        bucket.feed(time);
    }

    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    attach(&mut shell, AttachKind::File, "n.txt", vec![1; 20]);
    shell.send(Event::Send {
        text: String::new(),
    });
    shell.send(Event::LoadImage {
        key: "file:/tmp/s.png".into(),
    });
    let messages = drive(&mut shell, &mut desktop);
    let command_at = messages
        .iter()
        .position(|m| matches!(m, Message::Command { .. }))
        .unwrap();
    let requests: Vec<usize> = messages
        .iter()
        .enumerate()
        .filter(|(_, m)| matches!(m, Message::ImageRequest { .. }))
        .map(|(i, _)| i)
        .collect();
    assert_eq!(requests.len(), 1, "{messages:?}");
    assert!(requests[0] > command_at);
}

#[test]
fn a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back() {
    // from version 16 such a message waits in the list, so this needs an older desktop
    let (mut shell, mut desktop) =
        online(Some(VersionRange { min: 1, max: 3 }), ThreadStatus::Idle);
    attach(&mut shell, AttachKind::Image, "a.png", pattern(100));
    attach(&mut shell, AttachKind::File, "b.txt", vec![1; 10]);
    shell.send(Event::Send {
        text: String::new(),
    });
    shell.advance(100);
    let upload = started(&desktop.read(&shell));
    shell.deliver(
        &mut desktop,
        &result(&upload, false, Some("a.png: Image is larger than 10 MB.")),
    );
    let view = composer(&shell);
    assert_eq!(
        view.error.as_deref(),
        Some("a.png: Image is larger than 10 MB.")
    );
    assert!(!view.pending && view.upload.is_none());
    assert_eq!(names(&shell), ["a.png", "b.txt"]);
    shell.advance(1000);
    assert!(desktop.read(&shell).is_empty());

    let (mut shell, mut desktop) =
        online(Some(VersionRange { min: 1, max: 3 }), ThreadStatus::Idle);
    attach(&mut shell, AttachKind::Image, "a.png", pattern(100));
    attach(&mut shell, AttachKind::File, "b.txt", vec![1; 10]);
    shell.send(Event::Send {
        text: String::new(),
    });
    shell.advance(50);
    assert_eq!(desktop.read(&shell).len(), 1);
    shell.closed(1006);
    let view = shell.view().thread.expect("the thread stays open").composer;
    assert_eq!(
        view.error.as_deref(),
        Some("Not sent: the connection was lost.")
    );
    assert_eq!(
        view.attachments
            .iter()
            .map(|a| a.name.as_str())
            .collect::<Vec<_>>(),
        ["a.png", "b.txt"]
    );
    shell.advance(500);
    shell
        .connect_and_handshake(&mut desktop)
        .expect("reconnects");
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![
                thread("t", "p", "T", ThreadStatus::Idle),
                thread("u", "p", "U", ThreadStatus::Idle),
            ],
            None,
        ),
    );
    shell.advance(1000);
    let after = desktop.read(&shell);
    assert!(
        after
            .iter()
            .all(|m| !is_upload(m) && !matches!(m, Message::Command { .. })),
        "{after:?}"
    );

    let (mut shell, mut desktop) =
        online(Some(VersionRange { min: 1, max: 3 }), ThreadStatus::Idle);
    attach(&mut shell, AttachKind::File, "b.txt", vec![1; 10]);
    shell.send(Event::Send {
        text: String::new(),
    });
    shell.advance(100);
    shell.send(Event::OpenThread { thread: "u".into() });
    let upload = started(&desktop.read(&shell));
    shell.deliver(&mut desktop, &result(&upload, false, Some("b.txt: Nope")));
    let view = composer(&shell);
    assert!(view.error.is_none() && view.attachments.is_empty());
    shell.advance(1000);
    assert!(
        desktop
            .read(&shell)
            .iter()
            .all(|m| !matches!(m, Message::Command { .. }))
    );
}

fn started(messages: &[Message]) -> String {
    messages
        .iter()
        .find_map(|m| match m {
            Message::UploadStart { upload, .. } => Some(upload.clone()),
            _ => None,
        })
        .expect("a started upload")
}

fn two_threads() -> Message {
    snapshot(
        1,
        vec![project("p", "P")],
        vec![
            thread("t", "p", "T", ThreadStatus::Idle),
            thread("u", "p", "U", ThreadStatus::Idle),
        ],
        None,
    )
}

fn waiting_in_t(shell: &Shell) -> Vec<(String, Vec<String>)> {
    shell
        .view()
        .thread
        .expect("a thread is open")
        .waiting
        .into_iter()
        .map(|w| (w.text, w.attachments))
        .collect()
}

/// The frames of the upload of "a.png" for message `id`, run to their end.
fn upload_of_a_png(shell: &mut Shell, desktop: &mut FakeDesktop, id: &str, bytes: &[u8]) {
    let mut frames = desktop.read(shell);
    frames.retain(is_upload);
    for _ in 0..5 {
        shell.advance(50);
        frames.extend(desktop.read(shell).into_iter().filter(is_upload));
    }
    let mut sent = Vec::new();
    for frame in frames {
        match frame {
            Message::UploadStart { upload, name, .. } => {
                assert_eq!((upload, name), (format!("{id}-0"), "a.png".into()));
            }
            Message::UploadChunk { data, .. } => sent.extend(decode(&data)),
            _ => unreachable!(),
        }
    }
    assert_eq!(sent, bytes, "all bytes go from the start");
}

fn reconnect(shell: &mut Shell, desktop: &mut FakeDesktop) {
    shell.advance(500);
    shell.connect_and_handshake(desktop).expect("reconnects");
    desktop.read(shell);
    shell.deliver(desktop, &two_threads());
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_message_with_attachments_waits_and_uploads_again_after_a_loss() {
    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    let png = pattern(100);
    attach(&mut shell, AttachKind::Image, "a.png", png.clone());
    shell.send(Event::Send {
        text: "look".into(),
    });
    let mut first = desktop.read(&shell);
    for _ in 0..5 {
        if !first.is_empty() {
            break;
        }
        shell.advance(50);
        first = desktop.read(&shell);
    }
    let Some(Message::UploadStart { upload, .. }) = first.first() else {
        panic!("{first:?}");
    };
    let id = upload
        .strip_suffix("-0")
        .expect("the message id")
        .to_owned();
    let stores = shell.log.stores.len();
    shell.closed(1006);

    assert_eq!(
        waiting_in_t(&shell),
        [("look".to_owned(), vec!["a.png".to_owned()])]
    );
    let view = composer(&shell);
    assert!(view.error.is_none() && view.attachments.is_empty() && view.upload.is_none());
    assert_eq!(shell.log.stores.len(), stores, "nothing is stored");

    shell.send(Event::OpenThread { thread: "u".into() });
    reconnect(&mut shell, &mut desktop);
    upload_of_a_png(&mut shell, &mut desktop, &id, &png);
    let command = Message::Command {
        id: id.clone(),
        thread: "t".into(),
        action: ThreadAction::Send {
            text: "look".into(),
            attachments: vec![format!("{id}-0")],
        },
    };
    let uploaded = result(&format!("{id}-0"), true, None);
    shell.deliver(&mut desktop, &uploaded);
    assert_eq!(desktop.read(&shell), std::slice::from_ref(&command));

    shell.closed(1006);
    reconnect(&mut shell, &mut desktop);
    upload_of_a_png(&mut shell, &mut desktop, &id, &png);
    shell.deliver(&mut desktop, &uploaded);
    assert_eq!(desktop.read(&shell), [command]);
    shell.deliver(
        &mut desktop,
        &Message::CommandResult {
            id,
            ok: true,
            error: None,
            thread: None,
            run: None,
        },
    );
    shell.send(Event::OpenThread { thread: "t".into() });
    assert!(waiting_in_t(&shell).is_empty());

    // attached before the loss, sent while without a connection
    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    attach(&mut shell, AttachKind::Image, "a.png", png.clone());
    shell.closed(1006);
    shell.send(Event::Send {
        text: "later".into(),
    });
    assert_eq!(
        waiting_in_t(&shell),
        [("later".to_owned(), vec!["a.png".to_owned()])]
    );
    assert!(composer(&shell).attachments.is_empty());
    shell.advance(500);
    shell
        .connect_and_handshake(&mut desktop)
        .expect("reconnects");
    desktop.read(&shell);
    shell.deliver(&mut desktop, &two_threads());
    let mut frames = desktop.read(&shell);
    for _ in 0..5 {
        shell.advance(50);
        frames.extend(desktop.read(&shell));
    }
    let Some(Message::UploadStart { upload, .. }) = frames.first() else {
        panic!("{frames:?}");
    };
    let upload = upload.clone();
    shell.deliver(&mut desktop, &result(&upload, true, None));
    let sent = desktop.read(&shell);
    assert!(
        matches!(
            sent.as_slice(),
            [Message::Command { action: ThreadAction::Send { text, attachments }, .. }]
                if text == "later" && *attachments == [upload.clone()]
        ),
        "{sent:?}"
    );

    // the thread is not listed when its upload ends: nothing goes to it
    let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
    attach(&mut shell, AttachKind::Image, "a.png", png.clone());
    shell.closed(1006);
    shell.send(Event::Send {
        text: "look".into(),
    });
    shell.send(Event::OpenThread { thread: "u".into() });
    reconnect(&mut shell, &mut desktop);
    let mut frames = desktop.read(&shell);
    for _ in 0..5 {
        shell.advance(50);
        frames.extend(desktop.read(&shell));
    }
    let Some(Message::UploadStart { upload, .. }) = frames.first() else {
        panic!("{frames:?}");
    };
    let upload = upload.clone();
    let without_t = snapshot(
        2,
        vec![project("p", "P")],
        vec![thread("u", "p", "U", ThreadStatus::Idle)],
        None,
    );
    shell.deliver(&mut desktop, &without_t);
    shell.deliver(&mut desktop, &result(&upload, true, None));
    shell.advance(10_000);
    let after = desktop.read(&shell);
    assert!(
        after.iter().all(|m| !matches!(m, Message::Command { .. })),
        "{after:?}"
    );
    shell.deliver(&mut desktop, &two_threads());
    shell.send(Event::OpenThread { thread: "t".into() });
    let view = composer(&shell);
    assert_eq!((view.draft.as_str(), view.error), ("", None));
    let failed = shell.view().thread.expect("T is open").failed;
    let shown: Vec<_> = failed
        .iter()
        .map(|m| (m.text.as_str(), m.attachments.clone(), m.reason.as_str()))
        .collect();
    assert_eq!(
        shown,
        [(
            "look",
            vec!["a.png".to_owned()],
            "Not sent: the desktop does not list the thread."
        )]
    );
}

/// Takes every upload and answers every command, refusing the uploads of message `refused`.
fn serve(shell: &mut Shell, desktop: &mut FakeDesktop, refused: Option<&str>) -> Vec<Message> {
    let mut commands = Vec::new();
    let mut sizes = std::collections::HashMap::new();
    for _ in 0..200 {
        shell.advance(50);
        for message in desktop.read(shell) {
            match message {
                Message::UploadStart { upload, size, .. } => {
                    sizes.insert(upload, size as usize);
                }
                Message::UploadChunk { upload, data, .. } => {
                    let left = sizes.get_mut(&upload).expect("a started upload");
                    *left -= decode(&data).len();
                    if *left == 0 {
                        let ok = !refused.is_some_and(|id| upload.starts_with(id));
                        let error = (!ok).then_some("too big");
                        shell.deliver(desktop, &result(&upload, ok, error));
                    }
                }
                Message::Command { ref id, .. } => {
                    let answer = Message::CommandResult {
                        id: id.clone(),
                        ok: true,
                        error: None,
                        run: None,
                        thread: None,
                    };
                    commands.push(message);
                    shell.deliver(desktop, &answer);
                }
                _ => {}
            }
        }
    }
    commands
}

fn sends(commands: &[Message]) -> Vec<(String, String, Vec<String>)> {
    commands
        .iter()
        .map(|message| match message {
            Message::Command {
                thread,
                action: ThreadAction::Send { text, attachments },
                ..
            } => (thread.clone(), text.clone(), attachments.clone()),
            other => panic!("not a send: {other:?}"),
        })
        .collect()
}

#[test]
fn messages_sent_during_an_upload_go_out_after_it_with_their_own_files() {
    for (other_thread, refuse) in [(false, false), (true, false), (false, true)] {
        let (mut shell, mut desktop) = online(None, ThreadStatus::Idle);
        attach(&mut shell, AttachKind::Image, "a.png", pattern(100_000));
        shell.send(Event::Send { text: "one".into() });
        let one = message_id_sent(&shell);
        shell.advance(100);
        let second = if other_thread { "u" } else { "t" };
        if other_thread {
            shell.send(Event::OpenThread { thread: "u".into() });
        }
        attach_in(&mut shell, second, AttachKind::File, "b.txt", vec![1; 10]);
        shell.send(Event::Send { text: "two".into() });
        let two = message_id_sent(&shell);
        let mut expected = vec![("t".to_owned(), "one".to_owned(), vec![format!("{one}-0")])];
        expected.push((
            second.to_owned(),
            "two".to_owned(),
            vec![format!("{two}-0")],
        ));
        if !other_thread {
            shell.send(Event::Send {
                text: "three".into(),
            });
            expected.push(("t".to_owned(), "three".to_owned(), vec![]));
            let rows = shell.view().thread.expect("T is open").waiting;
            let shown: Vec<_> = rows
                .into_iter()
                .map(|w| (w.text, w.attachments, w.label))
                .collect();
            let sending = |text: &str, files: &[&str]| {
                let files = files.iter().map(|&f| f.to_owned()).collect::<Vec<_>>();
                (text.to_owned(), files, "Sending".to_owned())
            };
            assert_eq!(
                shown,
                [
                    sending("one", &["a.png"]),
                    sending("two", &["b.txt"]),
                    sending("three", &[]),
                ]
            );
            assert!(composer(&shell).attachments.is_empty());
        }

        let commands = serve(&mut shell, &mut desktop, refuse.then_some(one.as_str()));
        if refuse {
            expected.remove(0);
        }
        assert_eq!(sends(&commands), expected);
        if refuse {
            let failed = shell.view().thread.expect("T is open").failed;
            let shown: Vec<_> = failed
                .into_iter()
                .map(|m| (m.text, m.attachments, m.reason))
                .collect();
            assert_eq!(
                shown,
                [(
                    "one".to_owned(),
                    vec!["a.png".to_owned()],
                    "too big".to_owned()
                )]
            );
        }
    }
}
